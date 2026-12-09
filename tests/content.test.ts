import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeCompactGeo } from '../src/content/geoLoader';
import { seedMinimalPack } from '../src/content/scenarios/_seed-minimal';
import { createInitialState } from '../src/engine';
import { computeCommodityEconomics, isCommodityOnShelf } from '../src/engine/market';
import { lintScenarioPack } from '../scripts/lint_content';
import type { ClimateZoneId } from '../src/types/dsl';
import type { ScenarioPack, TownGeoRecord } from '../src/types/scenario';
import type { ContentLintResult } from '../src/types/state';

const pack = seedMinimalPack;
const TOWNS_CN_PATH = path.join(process.cwd(), 'public', 'data', 'towns-cn.json');

function clonePack(): ScenarioPack {
  return structuredClone(seedMinimalPack);
}

function hasRuleError(result: ContentLintResult, ruleId: string): boolean {
  return result.errors.some((issue) => issue.ruleId === ruleId);
}

function readTownsCn(): TownGeoRecord[] {
  const raw = JSON.parse(fs.readFileSync(TOWNS_CN_PATH, 'utf8')) as unknown;
  return decodeCompactGeo(raw);
}

function buildMegaPack(towns: TownGeoRecord[]): ScenarioPack {
  const base = structuredClone(seedMinimalPack);
  const beltIds = [...new Set(towns.map((town) => town.belt))];
  const climateZones: ClimateZoneId[] = [
    'south_coast',
    'jiangnan',
    'north_plain',
    'northeast',
    'southwest',
    'northwest',
  ];
  return {
    ...base,
    belts: beltIds.map((id, index) => ({
      id,
      nameZh: `${id}产业带`,
      defaultClimateZone: climateZones[index % climateZones.length],
    })),
    townsGeo: towns,
    townsLore: towns.map((town, index) => ({
      townId: town.id,
      climateZone: climateZones[index % climateZones.length],
      specialtyCommodityId: base.commodities[index % base.commodities.length].id,
      localSpecialtyNameZh: `${town.nameZh}特产`,
      loreBlurbZh: `${town.nameZh}的老街不长，南来北往的货担在此歇脚，镇上人家的日子过得不紧不慢。`,
      eraTags: ['market_day'],
      confidence: 'belt_fallback',
    })),
    economy: {
      ...base.economy,
      defaultStartTownId: towns[0].id,
      initialRevealRadiusKm: 120,
      initialMinRevealedCount: 3,
    },
  };
}

describe('Content Linter：种子包全绿', () => {
  it('lintScenarioPack(seedMinimalPack) 无 error', () => {
    const result = lintScenarioPack(pack);
    expect(result.scenarioId).toBe('_seed-minimal');
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('附 botSeeds 时 RULE-10 正向通过', () => {
    const result = lintScenarioPack(pack, { botSeeds: [1, 2] });
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });
});

describe('Content Linter：10 条规则各自反例均可捕获', () => {
  it('RULE-01 捕获悬空 belt / commodity / template / marketShock 引用', () => {
    const danglingBelt = clonePack();
    danglingBelt.commodities[0].productionBelts = ['belt_missing'];
    expect(hasRuleError(lintScenarioPack(danglingBelt), 'RULE-01')).toBe(true);

    const danglingTemplate = clonePack();
    danglingTemplate.events[1].choices[0].safeEffects = [
      { type: 'pushPhoneMsg', templateId: 'msg_missing' },
    ];
    expect(hasRuleError(lintScenarioPack(danglingTemplate), 'RULE-01')).toBe(true);

    const danglingCommodity = clonePack();
    danglingCommodity.phoneFeed[0].marketShock = {
      commodityId: 'seed_missing',
      priceMult: 1.2,
      durationDays: 10,
    };
    expect(hasRuleError(lintScenarioPack(danglingCommodity), 'RULE-01')).toBe(true);

    const shockOnNewYear = clonePack();
    shockOnNewYear.phoneFeed[1].marketShock = {
      commodityId: 'seed_fruit',
      priceMult: 1.2,
      durationDays: 10,
    };
    expect(hasRuleError(lintScenarioPack(shockOnNewYear), 'RULE-01')).toBe(true);

    const danglingInfraBelt = clonePack();
    danglingInfraBelt.eraTimeline.infraMilestones[0].affectedBelts = ['belt_missing'];
    expect(hasRuleError(lintScenarioPack(danglingInfraBelt), 'RULE-01')).toBe(true);

    // 空 affectedBelts 表示全剧本生效，必须合法
    const emptyInfraBelt = clonePack();
    emptyInfraBelt.eraTimeline.infraMilestones[0].affectedBelts = [];
    expect(lintScenarioPack(emptyInfraBelt).errors).toEqual([]);

    const companionBadCondition = clonePack();
    companionBadCondition.lifeTracks.companionEncounters[0].condition = {
      belts: ['belt_missing'],
      weatherIds: ['ghost_weather'],
      minNpcTrust: { ghost_npc: 'trusted' },
    };
    expect(hasRuleError(lintScenarioPack(companionBadCondition), 'RULE-01')).toBe(true);

    const companionBadSpeaker = clonePack();
    companionBadSpeaker.lifeTracks.companionEncounters[0].speakerId = 'missing_speaker';
    expect(hasRuleError(lintScenarioPack(companionBadSpeaker), 'RULE-01')).toBe(true);
  });

  it('RULE-01 肖像/群像允许图标 ID 或资源路径，非法仍报错', () => {
    const assetPathPack = clonePack();
    assetPathPack.npcs[0].portraitByEra.act_1 = '/assets/portraits/mentor.webp';
    assetPathPack.cameos[0].avatarSvgOrPath = 'assets/cameo/guest.svg';
    expect(lintScenarioPack(assetPathPack).errors).toEqual([]);

    const badPortrait = clonePack();
    badPortrait.npcs[0].portraitByEra.act_1 = 'missing_portrait_asset';
    expect(hasRuleError(lintScenarioPack(badPortrait), 'RULE-01')).toBe(true);

    const badAvatar = clonePack();
    badAvatar.cameos[0].avatarSvgOrPath = 'missing_avatar';
    expect(hasRuleError(lintScenarioPack(badAvatar), 'RULE-01')).toBe(true);
  });

  it('RULE-02 捕获非白名单模板变量', () => {
    const badPack = clonePack();
    badPack.phoneFeed[1].bodyZh += ' 今年的行情是 {marketIndex}。';
    const result = lintScenarioPack(badPack);
    expect(hasRuleError(result, 'RULE-02')).toBe(true);
    expect(result.errors.some((issue) => issue.message.includes('{marketIndex}'))).toBe(true);

    const badPhoneTitle = clonePack();
    badPhoneTitle.phoneFeed[1].titleZh = '{phoneTitleUnknown}';
    expect(hasRuleError(lintScenarioPack(badPhoneTitle), 'RULE-02')).toBe(true);

    const badCompanionTitle = clonePack();
    badCompanionTitle.lifeTracks.companionEncounters[0].titleZh = '{companionTitleUnknown}';
    expect(hasRuleError(lintScenarioPack(badCompanionTitle), 'RULE-02')).toBe(true);

    const badCompanionBody = clonePack();
    badCompanionBody.lifeTracks.companionEncounters[0].bodyZh += '{companionBodyUnknown}';
    expect(hasRuleError(lintScenarioPack(badCompanionBody), 'RULE-02')).toBe(true);

    const badChronicle = clonePack();
    badChronicle.events[1].choices[0].safeEffects = [
      { type: 'recordChronicle', tag: 'probe', textZh: '{chronicleUnknown}' },
    ];
    expect(hasRuleError(lintScenarioPack(badChronicle), 'RULE-02')).toBe(true);
  });

  it('RULE-03 捕获输了反赚的 riskOutcome', () => {
    const badPack = clonePack();
    const event = badPack.events.find((item) => item.id === 'evt_storm_road');
    const riskyChoice = event?.choices.find((choice) => choice.riskOutcome);
    expect(riskyChoice?.riskOutcome).toBeDefined();
    if (!riskyChoice || !riskyChoice.riskOutcome) return;
    riskyChoice.riskOutcome.loseEffects = [{ type: 'cash', delta: 30 }];
    expect(hasRuleError(lintScenarioPack(badPack), 'RULE-03')).toBe(true);

    const companionRisky = clonePack();
    const companionChoice = companionRisky.lifeTracks.companionEncounters[0].choices[0];
    companionChoice.riskOutcome = {
      winChance: 0.5,
      winTextZh: '茶喝得投机，还听来一桩好买卖。',
      winEffects: [{ type: 'cash', delta: 10 }],
      loseTextZh: '闲话听了一下午，反倒搭进去不少茶钱。',
      loseEffects: [{ type: 'cash', delta: 15 }],
    };
    expect(hasRuleError(lintScenarioPack(companionRisky), 'RULE-03')).toBe(true);
  });

  it('RULE-04 捕获非法生命周期与第一幕 T1 商品缺失', () => {
    const badPeak = clonePack();
    badPeak.commodities[2].lifecycle = {
      introYear: 2000,
      peakYears: [2006, 2004],
      sunsetYear: 2005,
    };
    expect(hasRuleError(lintScenarioPack(badPeak), 'RULE-04')).toBe(true);

    const peakAfterSunset = clonePack();
    peakAfterSunset.commodities[2].lifecycle = {
      introYear: 2000,
      peakYears: [2001, 2006],
      sunsetYear: 2005,
    };
    expect(hasRuleError(lintScenarioPack(peakAfterSunset), 'RULE-04')).toBe(true);

    const noTierOne = clonePack();
    for (const commodity of noTierOne.commodities) {
      if (commodity.tier === 1) {
        commodity.tier = 3;
      }
    }
    expect(hasRuleError(lintScenarioPack(noTierOne), 'RULE-04')).toBe(true);
  });

  it('RULE-05 捕获纪事空洞与空档位文案', () => {
    const missingDefault = clonePack();
    missingDefault.npcs[0].chronicleByAct = missingDefault.npcs[0].chronicleByAct.filter(
      (entry) => entry.requiredFlag !== undefined
    );
    expect(hasRuleError(lintScenarioPack(missingDefault), 'RULE-05')).toBe(true);

    const emptyTier = clonePack();
    emptyTier.npcs[0].chronicleByAct[0].byTrustTier.sworn = '   ';
    expect(hasRuleError(lintScenarioPack(emptyTier), 'RULE-05')).toBe(true);
  });

  it('RULE-06 捕获缺失永久婉拒选项的偶遇', () => {
    const badPack = clonePack();
    const encounter = badPack.lifeTracks.companionEncounters[0];
    encounter.choices = encounter.choices.filter(
      (choice) =>
        !(choice.safeEffects ?? []).some(
          (effect) => effect.type === 'setFlag' && effect.flag === badPack.lifeTracks.romanceDeclinedFlag
        )
    );
    expect(hasRuleError(lintScenarioPack(badPack), 'RULE-06')).toBe(true);
  });

  it('RULE-07 捕获风物缺失、长度越界与重复占位文本', () => {
    const missingLore = clonePack();
    missingLore.townsLore = missingLore.townsLore.slice(0, 5);
    expect(hasRuleError(lintScenarioPack(missingLore), 'RULE-07')).toBe(true);

    const tooShort = clonePack();
    tooShort.townsLore[0].loreBlurbZh = '太短了';
    expect(hasRuleError(lintScenarioPack(tooShort), 'RULE-07')).toBe(true);

    const duplicate = clonePack();
    duplicate.townsLore[1].loreBlurbZh = duplicate.townsLore[0].loreBlurbZh;
    expect(hasRuleError(lintScenarioPack(duplicate), 'RULE-07')).toBe(true);
  });

  it('RULE-08 捕获系统原生 Emoji', () => {
    const badPack = clonePack();
    badPack.commodities[0].nameZh = `鲜果${String.fromCodePoint(0x1f97e)}`;
    const result = lintScenarioPack(badPack);
    expect(hasRuleError(result, 'RULE-08')).toBe(true);
  });

  it('RULE-09 捕获非法 sellSpreadRatio', () => {
    const badSpread = clonePack();
    badSpread.economy.sellSpreadRatio = 1.2;
    expect(hasRuleError(lintScenarioPack(badSpread), 'RULE-09')).toBe(true);

    const zeroSpread = clonePack();
    zeroSpread.economy.sellSpreadRatio = 0;
    expect(hasRuleError(lintScenarioPack(zeroSpread), 'RULE-09')).toBe(true);
  });

  it('RULE-10 捕获 Bot 未超过起始现金', () => {
    const badPack = clonePack();
    for (const commodity of badPack.commodities) {
      commodity.productionBelts = [];
      commodity.demandBelts = [];
    }
    const result = lintScenarioPack(badPack, { botSeeds: [1] });
    expect(hasRuleError(result, 'RULE-10')).toBe(true);
  });
});

describe('真实地理底库 towns-cn.json（2,030 城）', () => {
  it('decodeCompactGeo 解码 2030 城并抽检字段', () => {
    const towns = readTownsCn();
    expect(towns).toHaveLength(2030);
    expect(new Set(towns.map((town) => town.id)).size).toBe(2030);

    const shanghai = towns.find((town) => town.id === 1796236);
    expect(shanghai).toMatchObject({
      nameEn: 'Shanghai',
      nameZh: '上海',
      countryCode: 'CN',
      adminRegion: 'Shanghai',
      population: 24874500,
      tier: 1,
      belt: 'yangtze-delta',
      legacySpecId: 'lfp_battery',
    });
    expect(shanghai?.lon).toBeCloseTo(121.4581, 4);
    expect(shanghai?.lat).toBeCloseTo(31.2222, 4);

    const burang = towns.find((town) => town.id === 1281593);
    expect(burang).toMatchObject({
      nameEn: 'Burang',
      nameZh: '普兰',
      countryCode: 'CN',
      adminRegion: 'Tibet',
      tier: 3,
      belt: 'southwest-tea',
    });

    for (const town of towns) {
      expect([1, 2, 3]).toContain(town.tier);
      expect(town.lon).toBeGreaterThanOrEqual(-180);
      expect(town.lon).toBeLessThanOrEqual(180);
      expect(town.lat).toBeGreaterThanOrEqual(-90);
      expect(town.lat).toBeLessThanOrEqual(90);
      expect(town.nameZh.length).toBeGreaterThan(0);
      expect(town.belt.length).toBeGreaterThan(0);
    }
  });

  it('2030 城 × 上架商品全部 sellPrice < buyPrice（0 同城套利）', () => {
    const towns = readTownsCn();
    const megaPack = buildMegaPack(towns);
    const state = createInitialState(megaPack, { seed: 1 });
    const loreById = new Map(megaPack.townsLore.map((lore) => [lore.townId, lore]));

    let checked = 0;
    for (const town of megaPack.townsGeo) {
      const lore = loreById.get(town.id);
      expect(lore).toBeDefined();
      if (!lore) continue;
      for (const commodity of megaPack.commodities) {
        if (!isCommodityOnShelf(commodity, state.calendar.year)) continue;
        const economics = computeCommodityEconomics(megaPack, state, town, lore, commodity);
        expect(
          economics.sellPrice,
          `${town.id}/${commodity.id} sell=${economics.sellPrice} buy=${economics.buyPrice}`
        ).toBeLessThan(economics.buyPrice);
        checked += 1;
      }
    }
    expect(checked).toBe(2030 * megaPack.commodities.length);

    const lint = lintScenarioPack(megaPack);
    expect(lint.errors.filter((issue) => issue.ruleId === 'RULE-09')).toEqual([]);
  });
});
