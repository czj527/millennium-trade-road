import { describe, expect, it } from 'vitest';
import { lintScenarioPack } from '../scripts/lint_content';
import { buildSimulationReport, type DistributionStats } from '../scripts/report_sim';
import { AI_CLICHE_WORDLIST, scanAiCliches } from '../src/content/aiClicheWordlist';
import { seedMinimalPack } from '../src/content/scenarios/_seed-minimal';
import { createInitialState } from '../src/engine';
import { ERA_TIMELINE_DRAFT } from '../src/studio/eraTimelineDraft';
import { RAW_GRADE, computeEraGrade } from '../src/styles/eraFilters';
import {
  applyDateJump,
  buildPendingFromGameEvent,
  buildPendingFromNpcArc,
  ensureActSummaryPreview,
  exportPrettySnapshot,
  importStateSnapshot,
  mutateStateSnapshot,
  pushPhoneTemplateForDev,
  seasonForMonth,
} from '../src/ui/directorOps';

function expectOrderedStats(stats: DistributionStats): void {
  expect(stats.min).toBeLessThanOrEqual(stats.p25);
  expect(stats.p25).toBeLessThanOrEqual(stats.median);
  expect(stats.median).toBeLessThanOrEqual(stats.p75);
  expect(stats.p75).toBeLessThanOrEqual(stats.max);
  expect(stats.mean).toBeGreaterThanOrEqual(stats.min);
  expect(stats.mean).toBeLessThanOrEqual(stats.max);
}

describe('scanAiCliches 去 AI 味词表扫描', () => {
  it('命中已知套话并返回准确分类与字符下标', () => {
    const text = '推开铁门那一刻，命运的齿轮开始转动，他嘴角微微上扬。值得一提的是，他没回头。';
    const hits = scanAiCliches(text);
    expect(hits).toHaveLength(3);
    expect(hits[0]).toMatchObject({
      phrase: '命运的齿轮',
      category: 'grand_slogan',
      index: text.indexOf('命运的齿轮'),
    });
    expect(hits[1]).toMatchObject({
      phrase: '嘴角微微上扬',
      category: 'melodrama_body',
      index: text.indexOf('嘴角微微上扬'),
    });
    expect(hits[2]).toMatchObject({
      phrase: '值得一提的是',
      category: 'essay_connector',
      index: text.indexOf('值得一提的是'),
    });
  });

  it('词表本身无重复短语且均非空', () => {
    const phrases = AI_CLICHE_WORDLIST.map((entry) => entry.phrase);
    expect(phrases.length).toBeGreaterThanOrEqual(50);
    expect(new Set(phrases).size).toBe(phrases.length);
    for (const phrase of phrases) {
      expect(phrase.trim().length).toBeGreaterThan(0);
    }
  });

  it('具象朴实的中文文本与空串返回空数组', () => {
    expect(scanAiCliches('清晨五点，货运站卷帘门拉起，塑料绳捆着两箱打火机。')).toEqual([]);
    expect(scanAiCliches('')).toEqual([]);
  });
});

describe('ERA_TIMELINE_DRAFT 2000–2020 时代年表草图', () => {
  it('连续逐年覆盖 2000 至 2020 共 21 年且零 AI 套话', () => {
    const years = ERA_TIMELINE_DRAFT.map((beat) => beat.year);
    expect(years).toHaveLength(21);
    expect(years).toEqual(Array.from({ length: 21 }, (_, idx) => 2000 + idx));
    expect(new Set(ERA_TIMELINE_DRAFT.map((beat) => beat.id)).size).toBe(21);

    for (const beat of ERA_TIMELINE_DRAFT) {
      const joined = [beat.titleZh, beat.tag, beat.writingHookZh, ...Object.values(beat.layers)].join(' ');
      expect(scanAiCliches(joined), `${beat.year} 年条目录入命中套话预警`).toEqual([]);
    }
  });
});

describe('lintScenarioPack：RULE-STYLE 软预警', () => {
  it('_seed-minimal 无任何 RULE-STYLE warning', () => {
    const result = lintScenarioPack(seedMinimalPack);
    expect(result.ok).toBe(true);
    expect(result.warnings.filter((issue) => issue.ruleId === 'RULE-STYLE')).toEqual([]);
  });

  it('事件正文或手机短信含「命运的齿轮」时保持 ok: true 并输出 warning', () => {
    const badEventPack = structuredClone(seedMinimalPack);
    badEventPack.events[0].bodyZh += ' 就在此刻，命运的齿轮悄悄转动。';
    const eventResult = lintScenarioPack(badEventPack);
    expect(eventResult.ok).toBe(true);
    expect(eventResult.errors).toEqual([]);
    expect(eventResult.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ruleId: 'RULE-STYLE',
          severity: 'warning',
          path: 'events[0].bodyZh',
        }),
      ])
    );

    const badPhonePack = structuredClone(seedMinimalPack);
    badPhonePack.phoneFeed[0].bodyZh += ' 命运的齿轮开始加速。';
    const phoneResult = lintScenarioPack(badPhonePack);
    expect(phoneResult.ok).toBe(true);
    expect(phoneResult.errors).toEqual([]);
    expect(phoneResult.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ruleId: 'RULE-STYLE',
          severity: 'warning',
          path: 'phoneFeed[0].bodyZh',
        }),
      ])
    );
  });
});

describe('computeEraGrade 年代显影滤镜', () => {
  it('raw 预设返回中性滤镜参数且叠加层全为 0', () => {
    const grade = computeEraGrade(2000, { texturePreset: 'raw', memoryWarmth: true });
    expect(grade).toEqual(RAW_GRADE);
    expect(grade.tintOpacity).toBe(0);
    expect(grade.grainOpacity).toBe(0);
    expect(grade.vignetteOpacity).toBe(0);
    expect(grade.halftoneOpacity).toBe(0);
    expect(grade.paperOpacity).toBe(0);
  });

  it('film_grit 抬高颗粒强度，risograph 抬高半调网点强度', () => {
    const atlas = computeEraGrade(2005, { texturePreset: 'atlas' });
    const grit = computeEraGrade(2005, { texturePreset: 'film_grit' });
    const riso = computeEraGrade(2005, { texturePreset: 'risograph' });

    expect(grit.grainOpacity).toBeGreaterThan(atlas.grainOpacity);
    expect(riso.halftoneOpacity).toBeGreaterThan(atlas.halftoneOpacity);
  });

  it('2000 至 2018 年间平滑线性插值', () => {
    const y2000 = computeEraGrade(2000);
    const y2004 = computeEraGrade(2004);
    const y2008 = computeEraGrade(2008);
    const y2013 = computeEraGrade(2013);
    const y2018 = computeEraGrade(2018);

    expect(y2004.sepia).toBeCloseTo((y2000.sepia + y2008.sepia) / 2, 6);
    expect(y2004.grainOpacity).toBeCloseTo((y2000.grainOpacity + y2008.grainOpacity) / 2, 6);
    expect(y2000.sepia).toBeGreaterThan(y2004.sepia);
    expect(y2004.sepia).toBeGreaterThan(y2008.sepia);
    expect(y2008.sepia).toBeGreaterThan(y2013.sepia);
    expect(y2013.sepia).toBeGreaterThan(y2018.sepia);
    expect(y2000.grainOpacity).toBeGreaterThan(y2008.grainOpacity);
    expect(y2008.grainOpacity).toBeGreaterThan(y2013.grainOpacity);
    expect(y2013.grainOpacity).toBeGreaterThan(y2018.grainOpacity);
  });

  it('2018 年开启 memoryWarmth 时提升 sepia 暖色度', () => {
    const cool = computeEraGrade(2018, { memoryWarmth: false });
    const warm = computeEraGrade(2018, { memoryWarmth: true });
    expect(warm.sepia).toBeGreaterThan(cool.sepia);
  });
});

describe('directorOps 导演台状态工具', () => {
  it('seasonForMonth 正确映射 1–12 月', () => {
    expect(seasonForMonth(3)).toBe('spring');
    expect(seasonForMonth(7)).toBe('summer');
    expect(seasonForMonth(10)).toBe('autumn');
    expect(seasonForMonth(1)).toBe('winter');
    expect(seasonForMonth(12)).toBe('winter');
  });

  it('导出与反向导入存档快照完整往返，并拒绝空串与坏 JSON', () => {
    const base = createInitialState(seedMinimalPack, { seed: 7 });
    const modified = mutateStateSnapshot(seedMinimalPack, base, (draft) => {
      draft.cash = 4321;
      applyDateJump(draft, seedMinimalPack, 2003, 10);
      pushPhoneTemplateForDev(draft, seedMinimalPack, seedMinimalPack.phoneFeed[0]);
      ensureActSummaryPreview(draft, seedMinimalPack, seedMinimalPack.eraTimeline.acts[0].id);
    });
    expect(base.cash).toBe(seedMinimalPack.economy.startingCash);
    expect(modified.cash).toBe(4321);
    expect(modified.calendar.year).toBe(2003);
    expect(modified.calendar.season).toBe('autumn');
    expect(modified.phoneInbox.length).toBeGreaterThan(base.phoneInbox.length);
    expect(modified.actSummaries.length).toBeGreaterThanOrEqual(1);

    const json = exportPrettySnapshot(modified);
    const restored = importStateSnapshot(seedMinimalPack, json);
    expect(restored.ok).toBe(true);
    expect(restored.state?.cash).toBe(4321);
    expect(restored.state?.calendar.year).toBe(2003);
    expect(restored.state?.phoneInbox.length).toBe(modified.phoneInbox.length);

    expect(importStateSnapshot(seedMinimalPack, '   ').ok).toBe(false);
    expect(importStateSnapshot(seedMinimalPack, '{broken').ok).toBe(false);
  });

  it('正确构造事件与 NPC 弧线待决状态且缺失 arcId 返回 null', () => {
    const state = createInitialState(seedMinimalPack, { seed: 3 });
    const pendingEvent = buildPendingFromGameEvent(
      seedMinimalPack,
      state,
      seedMinimalPack.events[0],
      'event'
    );
    expect(pendingEvent.kind).toBe('event');
    expect(pendingEvent.eventId).toBe(seedMinimalPack.events[0].id);
    expect(pendingEvent.choices.length).toBe(seedMinimalPack.events[0].choices.length);

    const npc = seedMinimalPack.npcs[0];
    if (npc.arcNodes.length > 0) {
      const pendingArc = buildPendingFromNpcArc(seedMinimalPack, state, npc, npc.arcNodes[0].id);
      expect(pendingArc?.kind).toBe('npc_arc');
      expect(pendingArc?.npcId).toBe(npc.id);
    }
    expect(buildPendingFromNpcArc(seedMinimalPack, state, npc, '__nonexistent__')).toBeNull();
  });
});

describe('buildSimulationReport 批量仿真报告', () => {
  it('seedMinimalPack 5 种子全部完赛、零误触支线、全 ASCII 键名且分位单调合法', () => {
    const report = buildSimulationReport(seedMinimalPack, 5);
    expect(report.scenarioId).toBe('_seed-minimal');
    expect(report.seedCount).toBe(5);
    expect(report.completedCount).toBe(5);
    expect(report.completionRate).toBe(1);
    expect(report.lifeTracksTouchedCount).toBe(0);
    expect(report.coverage.clicheWarningCount).toBe(0);
    expect(report.clicheWarnings).toEqual([]);
    expectOrderedStats(report.netWorthStats);
    expectOrderedStats(report.cashStats);
    expectOrderedStats(report.tripsStats);

    const vehicleTotal = Object.values(report.vehicleDistribution).reduce((sum, n) => sum + n, 0);
    expect(vehicleTotal).toBe(5);
    expect(JSON.parse(JSON.stringify(report))).toEqual(report);
  });
});
