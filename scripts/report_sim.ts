/**
 * 批量无头 Bot 仿真与剧本内容覆盖体检报告。
 *
 * - 供测试调用：`buildSimulationReport(pack, seedCount = 20)`
 * - 直接执行：`tsx scripts/report_sim.ts [--scenario <id>] [--seeds <n>] [--out <path>] [--no-file]`
 *   默认扫描 `listScenarios()` 中的全部剧本、每剧本跑 20 个确定性种子，
 *   并将完整 JSON 写入 `.local-evidence/sim-report.json`，终端仅输出精简中文摘要。
 */

import fs from 'node:fs';
import path from 'node:path';
import { scanAiCliches, type ClicheCategory } from '../src/content/aiClicheWordlist';
import { getScenario, listScenarios } from '../src/content/registry';
import { runHeadlessBot } from '../src/engine/botRunner';
import type { GameEventDef, PhoneMessageChannel, ScenarioPack } from '../src/types/scenario';
import { collectPlayerFacingCopy } from './lint_content';

const EVENT_CATEGORIES: readonly GameEventDef['category'][] = [
  'road',
  'market',
  'weather',
  'cameo',
  'spring_festival',
] as const;

const PHONE_CHANNELS: readonly PhoneMessageChannel[] = [
  'news',
  'new_year',
  'friend_dm',
  'social_feed',
  'urgent_contract',
] as const;

const MAX_CLICHE_SAMPLES = 30;
const DEFAULT_SEED_COUNT = 20;
const DEFAULT_OUT_RELATIVE = path.join('.local-evidence', 'sim-report.json');

export interface DistributionStats {
  min: number;
  p25: number;
  median: number;
  p75: number;
  max: number;
  mean: number;
}

export interface ClicheWarningSample {
  path: string;
  phrase: string;
  category: ClicheCategory;
  noteZh: string;
}

export interface ScenarioCoverageSummary {
  townsGeo: number;
  townsLore: number;
  belts: number;
  commodities: number;
  vehicles: number;
  npcs: number;
  cameos: number;
  eventsByCategory: Record<GameEventDef['category'], number>;
  companionEncounters: number;
  phoneByChannel: Record<PhoneMessageChannel, number>;
  newYearBySender: Record<string, number>;
  clicheWarningCount: number;
}

export interface SimulationReport {
  scenarioId: string;
  generatedAt: string;
  seedCount: number;
  startingCash: number;
  completionRate: number;
  completedCount: number;
  stagnantCount: number;
  lifeTracksTouchedCount: number;
  totalFriendLoans: number;
  netWorthStats: DistributionStats;
  cashStats: DistributionStats;
  tripsStats: DistributionStats;
  vehicleDistribution: Record<string, number>;
  coverage: ScenarioCoverageSummary;
  clicheWarnings: ClicheWarningSample[];
  flags: string[];
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function percentile(sortedAsc: readonly number[], ratio: number): number {
  if (sortedAsc.length === 0) return 0;
  const pos = (sortedAsc.length - 1) * ratio;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sortedAsc[lo];
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (pos - lo);
}

function computeDistributionStats(values: readonly number[]): DistributionStats {
  if (values.length === 0) {
    return { min: 0, p25: 0, median: 0, p75: 0, max: 0, mean: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, value) => acc + value, 0);
  return {
    min: Math.round(sorted[0]),
    p25: Math.round(percentile(sorted, 0.25)),
    median: Math.round(percentile(sorted, 0.5)),
    p75: Math.round(percentile(sorted, 0.75)),
    max: Math.round(sorted[sorted.length - 1]),
    mean: roundTo(sum / sorted.length, 2),
  };
}

/** 对单个 ScenarioPack 运行 seedCount 轮无头 Bot，并汇总覆盖率、套话预警与失衡标记 */
export function buildSimulationReport(pack: ScenarioPack, seedCount = DEFAULT_SEED_COUNT): SimulationReport {
  const normalizedSeeds = Math.max(1, Math.floor(seedCount));
  const startingCash = pack.economy.startingCash;

  const netWorths: number[] = [];
  const cashes: number[] = [];
  const trips: number[] = [];
  const vehicleDistribution: Record<string, number> = {};

  let completedCount = 0;
  let stagnantCount = 0;
  let lifeTracksTouchedCount = 0;
  let totalFriendLoans = 0;

  for (let seed = 1; seed <= normalizedSeeds; seed += 1) {
    const run = runHeadlessBot(pack, seed);
    if (run.completed) completedCount += 1;
    if (run.finalNetWorth <= startingCash) stagnantCount += 1;
    if (run.lifeTracksTouched) lifeTracksTouchedCount += 1;
    totalFriendLoans += run.friendLoansTriggered;

    netWorths.push(run.finalNetWorth);
    cashes.push(run.finalCash);
    trips.push(run.totalTrips);
    vehicleDistribution[run.finalVehicleId] = (vehicleDistribution[run.finalVehicleId] ?? 0) + 1;
  }

  const eventsByCategory: Record<GameEventDef['category'], number> = {
    road: 0,
    market: 0,
    weather: 0,
    cameo: 0,
    spring_festival: 0,
  };
  for (const event of pack.events) {
    eventsByCategory[event.category] = (eventsByCategory[event.category] ?? 0) + 1;
  }

  const phoneByChannel: Record<PhoneMessageChannel, number> = {
    news: 0,
    new_year: 0,
    friend_dm: 0,
    social_feed: 0,
    urgent_contract: 0,
  };
  const newYearBySender: Record<string, number> = {};
  for (const npc of pack.npcs) {
    newYearBySender[npc.id] = 0;
  }
  for (const template of pack.phoneFeed) {
    phoneByChannel[template.channel] = (phoneByChannel[template.channel] ?? 0) + 1;
    if (template.channel === 'new_year') {
      newYearBySender[template.senderId] = (newYearBySender[template.senderId] ?? 0) + 1;
    }
  }

  let totalClicheWarnings = 0;
  const clicheWarnings: ClicheWarningSample[] = [];
  for (const entry of collectPlayerFacingCopy(pack)) {
    for (const hit of scanAiCliches(entry.text)) {
      totalClicheWarnings += 1;
      if (clicheWarnings.length < MAX_CLICHE_SAMPLES) {
        clicheWarnings.push({
          path: entry.path,
          phrase: hit.phrase,
          category: hit.category,
          noteZh: hit.noteZh,
        });
      }
    }
  }

  const completionRate = roundTo(completedCount / normalizedSeeds, 4);
  const flags: string[] = [];

  if (completionRate < 1) {
    flags.push(
      `完赛率不足 100%：仅 ${completedCount}/${normalizedSeeds} 个种子抵达终点（${roundTo(completionRate * 100, 1)}%）`
    );
  }
  if (stagnantCount > 0) {
    flags.push(
      `有 ${stagnantCount}/${normalizedSeeds} 个种子终局净值未超过起始现金（${startingCash}）`
    );
  }
  if (lifeTracksTouchedCount > 0) {
    flags.push(
      `有 ${lifeTracksTouchedCount}/${normalizedSeeds} 个种子触碰了 lifeTracks 可选支线（违反零强制红线）`
    );
  }
  if (totalFriendLoans > 0) {
    flags.push(`累计触发老友救急借资 ${totalFriendLoans} 次，请留意前期现金流压力`);
  }
  for (const npc of pack.npcs) {
    if ((newYearBySender[npc.id] ?? 0) === 0) {
      flags.push(`主要 NPC「${npc.nameZh}」(${npc.id}) 缺少拜年短信（new_year）模板`);
    }
  }
  for (const category of EVENT_CATEGORIES) {
    if (eventsByCategory[category] === 0) {
      flags.push(`事件分类 ${category} 当前为 0 条`);
    }
  }
  if (totalClicheWarnings > 0) {
    flags.push(
      `文案命中 ${totalClicheWarnings} 处 AI 套话预警（JSON 报告保留前 ${clicheWarnings.length} 条样本）`
    );
  }

  return {
    scenarioId: pack.id,
    generatedAt: new Date().toISOString(),
    seedCount: normalizedSeeds,
    startingCash,
    completionRate,
    completedCount,
    stagnantCount,
    lifeTracksTouchedCount,
    totalFriendLoans,
    netWorthStats: computeDistributionStats(netWorths),
    cashStats: computeDistributionStats(cashes),
    tripsStats: computeDistributionStats(trips),
    vehicleDistribution,
    coverage: {
      townsGeo: pack.townsGeo.length,
      townsLore: pack.townsLore.length,
      belts: pack.belts.length,
      commodities: pack.commodities.length,
      vehicles: pack.vehicles.length,
      npcs: pack.npcs.length,
      cameos: pack.cameos.length,
      eventsByCategory,
      companionEncounters: pack.lifeTracks.companionEncounters.length,
      phoneByChannel,
      newYearBySender,
      clicheWarningCount: totalClicheWarnings,
    },
    clicheWarnings,
    flags,
  };
}

interface CliArgs {
  scenarioId?: string;
  seeds: number;
  outPath: string;
  noFile: boolean;
}

function parseCliArgs(argv: readonly string[]): CliArgs {
  let scenarioId: string | undefined;
  let seeds = DEFAULT_SEED_COUNT;
  let outPath = path.resolve(process.cwd(), DEFAULT_OUT_RELATIVE);
  let noFile = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--no-file') {
      noFile = true;
    } else if (arg === '--scenario') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('缺少 --scenario 参数值');
      }
      scenarioId = value;
      i += 1;
    } else if (arg === '--seeds') {
      const value = argv[i + 1];
      const parsed = Number(value);
      if (!value || !Number.isInteger(parsed) || parsed <= 0) {
        throw new Error(`--seeds 须为正整数，收到：${value ?? '(空)'}`);
      }
      seeds = parsed;
      i += 1;
    } else if (arg === '--out') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('缺少 --out 参数值');
      }
      outPath = path.resolve(process.cwd(), value);
      i += 1;
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }

  return { scenarioId, seeds, outPath, noFile };
}

function formatStatsLine(label: string, stats: DistributionStats): string {
  return `  ${label}: min=${stats.min} | p25=${stats.p25} | p50=${stats.median} | p75=${stats.p75} | max=${stats.max} | avg=${stats.mean}`;
}

function printSummary(pack: ScenarioPack, report: SimulationReport): void {
  const pct = roundTo(report.completionRate * 100, 1);
  const vehiclesText = Object.entries(report.vehicleDistribution)
    .map(([id, count]) => `${id}×${count}`)
    .join(', ');
  const eventsTotal = EVENT_CATEGORIES.reduce((sum, key) => sum + report.coverage.eventsByCategory[key], 0);
  const eventsDetail = EVENT_CATEGORIES.map((key) => `${key}:${report.coverage.eventsByCategory[key]}`).join(' ');
  const phoneTotal = PHONE_CHANNELS.reduce((sum, key) => sum + report.coverage.phoneByChannel[key], 0);
  const phoneDetail = PHONE_CHANNELS.map((key) => `${key}:${report.coverage.phoneByChannel[key]}`).join(' ');

  console.log(`\n=== 仿真体检报告：${pack.titleZh} (${report.scenarioId}) · ${report.seedCount} 种子 ===`);
  console.log(
    `  完赛: ${report.completedCount}/${report.seedCount} (${pct}%) | 停滞(<=起始 ${report.startingCash}): ${report.stagnantCount} | 误触支线: ${report.lifeTracksTouchedCount} | 救急借资: ${report.totalFriendLoans}`
  );
  console.log(formatStatsLine('终局净值', report.netWorthStats));
  console.log(formatStatsLine('终局现金', report.cashStats));
  console.log(formatStatsLine('累计行程', report.tripsStats));
  console.log(`  终局载具: ${vehiclesText || '无'}`);
  console.log(
    `  内容覆盖: 城${report.coverage.townsGeo}/风物${report.coverage.townsLore} | 带${report.coverage.belts} | 货${report.coverage.commodities} | 车${report.coverage.vehicles} | NPC ${report.coverage.npcs} | 群像${report.coverage.cameos} | 偶遇${report.coverage.companionEncounters} | 套话预警${report.coverage.clicheWarningCount}`
  );
  console.log(`  事件分布(${eventsTotal}): ${eventsDetail}`);
  console.log(`  手机模板(${phoneTotal}): ${phoneDetail}`);

  if (report.flags.length === 0) {
    console.log('  异常标记: 无');
  } else {
    console.log(`  异常标记 (${report.flags.length}):`);
    for (const flag of report.flags) {
      console.log(`   - ${flag}`);
    }
  }
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return /report_sim\.(ts|js)$/.test(entry.replace(/\\/g, '/'));
}

if (isDirectRun()) {
  let args: CliArgs;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`[report:sim] ${(error as Error).message}`);
    console.error('用法: tsx scripts/report_sim.ts [--scenario <id>] [--seeds <n>] [--out <path>] [--no-file]');
    process.exit(1);
  }

  let packs: ScenarioPack[];
  if (args.scenarioId !== undefined) {
    const found = getScenario(args.scenarioId);
    if (!found) {
      console.error(`[report:sim] 未找到剧本：${args.scenarioId}`);
      process.exit(1);
    }
    packs = [found];
  } else {
    packs = listScenarios();
  }

  if (packs.length === 0) {
    console.error('[report:sim] registry 中没有任何剧本');
    process.exit(1);
  }

  const reports: SimulationReport[] = [];
  for (const pack of packs) {
    const report = buildSimulationReport(pack, args.seeds);
    reports.push(report);
    printSummary(pack, report);
  }

  if (!args.noFile) {
    fs.mkdirSync(path.dirname(args.outPath), { recursive: true });
    const payload = {
      generatedAt: new Date().toISOString(),
      seedCount: args.seeds,
      scenarios: reports,
    };
    fs.writeFileSync(args.outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    const displayPath = path.relative(process.cwd(), args.outPath) || args.outPath;
    console.log(`\n[report:sim] JSON 报告已写入 ${displayPath.replace(/\\/g, '/')}`);
  }
}
