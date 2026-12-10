import { describe, expect, it } from 'vitest';
import { lintScenarioPack } from '../scripts/lint_content';
import { buildSimulationReport, type DistributionStats } from '../scripts/report_sim';
import { scanAiCliches } from '../src/content/aiClicheWordlist';
import { seedMinimalPack } from '../src/content/scenarios/_seed-minimal';
import { RAW_GRADE, computeEraGrade } from '../src/styles/eraFilters';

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
    const text = '推开铁门那一刻，命运的齿轮开始转动，他嘴角微微上扬。';
    const hits = scanAiCliches(text);
    expect(hits).toHaveLength(2);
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
  });

  it('具象朴实的中文文本与空串返回空数组', () => {
    expect(scanAiCliches('清晨五点，货运站卷帘门拉起，塑料绳捆着两箱打火机。')).toEqual([]);
    expect(scanAiCliches('')).toEqual([]);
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

describe('buildSimulationReport 批量仿真报告', () => {
  it('seedMinimalPack 5 种子全部完赛、零误触支线且分位单调合法', () => {
    const report = buildSimulationReport(seedMinimalPack, 5);
    expect(report.scenarioId).toBe('_seed-minimal');
    expect(report.seedCount).toBe(5);
    expect(report.completedCount).toBe(5);
    expect(report.completionRate).toBe(1);
    expect(report.lifeTracksTouchedCount).toBe(0);
    expectOrderedStats(report.netWorthStats);
    expectOrderedStats(report.cashStats);
    expectOrderedStats(report.tripsStats);

    const vehicleTotal = Object.values(report.vehicleDistribution).reduce((sum, n) => sum + n, 0);
    expect(vehicleTotal).toBe(5);
    expect(JSON.parse(JSON.stringify(report))).toEqual(report);
  });
});
