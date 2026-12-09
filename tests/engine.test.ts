import { describe, expect, it } from 'vitest';
import { seedMinimalPack } from '../src/content/scenarios/_seed-minimal';
import { GameEngine, createInitialState, serializeState } from '../src/engine';
import { advanceDays, findActForYear, getSeasonForMonth, isPastActEnd } from '../src/engine/calendar';
import { buildActSummary } from '../src/engine/chronicle';
import { applyEffects, evaluateCondition } from '../src/engine/dslRunner';
import {
  advanceFamilyMilestone,
  buyHousing,
  computeHousingPrice,
  computeMonthlyMortgage,
  optOutRomance,
} from '../src/engine/life';
import {
  computeCommodityEconomics,
  getLifecycleMult,
  getTownGeo,
  getTownLore,
  isCommodityOnShelf,
} from '../src/engine/market';
import {
  computeTrustTier,
  useNpcFavor,
} from '../src/engine/npcContacts';
import { deriveRngState, nextFloat, nextInt, pickWeighted } from '../src/engine/rng';
import { haversineKm } from '../src/engine/travel';
import { computeNetWorth } from '../src/engine/market';
import type { SeasonId } from '../src/types/dsl';
import type { NpcFavorSkillEffect, ScenarioPack } from '../src/types/scenario';
import type { GameState } from '../src/types/state';

const pack = seedMinimalPack;

function makeState(seed = 1): GameState {
  return createInitialState(pack, { seed });
}

function findCargoLot(state: GameState, commodityId: string) {
  return state.cargo.find((lot) => lot.commodityId === commodityId);
}

describe('确定性 PRNG', () => {
  it('同 seed 完全复现，不同 seed 序列不同', () => {
    const a = { rngState: deriveRngState(42) };
    const b = { rngState: deriveRngState(42) };
    const seqA = Array.from({ length: 64 }, () => nextFloat(a));
    const seqB = Array.from({ length: 64 }, () => nextFloat(b));
    expect(seqA).toEqual(seqB);
    expect(a.rngState).toBe(b.rngState);
    expect(deriveRngState(42)).not.toBe(deriveRngState(43));
    for (const value of seqA) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('nextInt 返回闭区间整数且两端可达', () => {
    const carrier = { rngState: deriveRngState(7) };
    let sawMin = false;
    let sawMax = false;
    for (let i = 0; i < 4000; i += 1) {
      const value = nextInt(carrier, 3, 7);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(3);
      expect(value).toBeLessThanOrEqual(7);
      if (value === 3) sawMin = true;
      if (value === 7) sawMax = true;
    }
    expect(sawMin).toBe(true);
    expect(sawMax).toBe(true);
    expect(nextInt({ rngState: 1 }, 5, 5)).toBe(5);
  });

  it('pickWeighted 边界：空表抛错、零/负权重跳过、全非正回退首项', () => {
    const carrier = { rngState: deriveRngState(3) };
    expect(() => pickWeighted(carrier, [])).toThrow();
    expect(
      pickWeighted(carrier, [
        { item: 'a', weight: 0 },
        { item: 'b', weight: 0 },
      ])
    ).toBe('a');
    for (let i = 0; i < 200; i += 1) {
      expect(
        pickWeighted(carrier, [
          { item: 'zero', weight: 0 },
          { item: 'only', weight: 1 },
          { item: 'negative', weight: -5 },
        ])
      ).toBe('only');
    }
    expect(pickWeighted(carrier, [{ item: 'first', weight: -1 }])).toBe('first');
  });
});

describe('历法、季节与基建', () => {
  it('月份到季节固定映射', () => {
    const expected: Record<number, SeasonId> = {
      1: 'winter',
      2: 'winter',
      3: 'spring',
      4: 'spring',
      5: 'spring',
      6: 'summer',
      7: 'summer',
      8: 'summer',
      9: 'autumn',
      10: 'autumn',
      11: 'autumn',
      12: 'winter',
    };
    for (let month = 1; month <= 12; month += 1) {
      expect(getSeasonForMonth(month)).toBe(expected[month]);
    }
  });

  it('findActForYear 匹配幕窗口，越界回退首/末幕', () => {
    const timeline = pack.eraTimeline;
    expect(findActForYear(timeline, 2000).id).toBe('act_1');
    expect(findActForYear(timeline, 2005).id).toBe('act_1');
    expect(findActForYear(timeline, 1999).id).toBe('act_1');
    expect(findActForYear(timeline, 2006).id).toBe('act_1');
  });

  it('跨月扣减载具维护费并发出 MONTH_ROLLED', () => {
    const engine = new GameEngine(pack, { seed: 1 });
    const result = engine.dispatch({ type: 'WAIT_DAYS', days: 30 });
    expect(result.ok).toBe(true);
    const state = engine.getState();
    expect(state.calendar.year).toBe(2000);
    expect(state.calendar.month).toBe(2);
    expect(state.calendar.day).toBe(1);
    expect(state.calendar.season).toBe('winter');
    expect(state.cash).toBe(pack.economy.startingCash - pack.vehicles[0].monthlyUpkeep);
    expect(state.townStocks).toEqual({});
    expect(state.routeHeat).toEqual({});
    const rolled = result.events.filter((event) => event.type === 'MONTH_ROLLED');
    expect(rolled).toHaveLength(1);
    expect(rolled[0]).toMatchObject({ upkeepPaid: 5, mortgagePaid: 0, familyUpkeepPaid: 0 });
  });

  it('跨季重掷 6 大气候带天气', () => {
    const engine = new GameEngine(pack, { seed: 2 });
    const result = engine.dispatch({ type: 'WAIT_DAYS', days: 60 });
    const state = engine.getState();
    expect(state.calendar.month).toBe(3);
    expect(state.calendar.season).toBe('spring');
    expect(result.events.filter((event) => event.type === 'SEASON_CHANGED')).toHaveLength(1);
    expect(result.events.filter((event) => event.type === 'WEATHER_UPDATED')).toHaveLength(1);
    expect(Object.keys(state.activeWeatherByZone).sort()).toEqual(
      ['jiangnan', 'north_plain', 'northeast', 'northwest', 'south_coast', 'southwest'].sort()
    );
    const weatherIds = pack.weather.weathers.map((weather) => weather.id);
    for (const weatherId of Object.values(state.activeWeatherByZone)) {
      expect(weatherIds).toContain(weatherId);
    }
  });

  it('拜年模板每年各投递一次且同年不重复', () => {
    const engine = new GameEngine(pack, { seed: 3 });
    const countNewYear = (): number =>
      engine.getState().phoneInbox.filter((message) => message.templateId === 'msg_new_year_hello')
        .length;

    engine.dispatch({ type: 'WAIT_DAYS', days: 30 }); // 2000-02-01
    expect(engine.getState().lastNewYearGreetingYear).toBe(2000);
    expect(countNewYear()).toBe(1);

    engine.dispatch({ type: 'WAIT_DAYS', days: 30 }); // 2000-03-01，同年不重复
    expect(countNewYear()).toBe(1);

    engine.dispatch({ type: 'WAIT_DAYS', days: 330 }); // 2001-02-01
    expect(engine.getState().lastNewYearGreetingYear).toBe(2001);
    expect(countNewYear()).toBe(2);

    engine.dispatch({ type: 'WAIT_DAYS', days: 360 }); // 2002-02-01
    expect(engine.getState().lastNewYearGreetingYear).toBe(2002);
    expect(countNewYear()).toBe(3);
  });

  it('跨幕生成纪事、抵达终点 completed 且拒绝推进类命令', () => {
    const engine = new GameEngine(pack, { seed: 4 });
    engine.dispatch({ type: 'WAIT_DAYS', days: 2159 });
    const beforeFinish = engine.getState();
    expect(beforeFinish.completed).toBe(false);
    expect(beforeFinish.calendar.year).toBe(2005);
    expect(beforeFinish.calendar.month).toBe(12);
    expect(beforeFinish.calendar.day).toBe(30);
    expect(beforeFinish.actSummaries).toHaveLength(0);

    const result = engine.dispatch({ type: 'WAIT_DAYS', days: 1 });
    const state = engine.getState();
    expect(state.completed).toBe(true);
    expect(state.calendar.year).toBe(2005);
    expect(state.calendar.month).toBe(12);
    expect(state.calendar.day).toBe(30);
    expect(state.actSummaries).toHaveLength(1);
    expect(state.actSummaries[0].actId).toBe('act_1');
    expect(state.actSummaries[0].startYear).toBe(2000);
    expect(state.actSummaries[0].endYear).toBe(2005);
    expect(result.events.some((event) => event.type === 'ACT_COMPLETED')).toBe(true);
    expect(result.events.some((event) => event.type === 'GAME_COMPLETED')).toBe(true);

    expect(engine.dispatch({ type: 'WAIT_DAYS', days: 1 }).error).toBe('GAME_COMPLETED');
    expect(
      engine.dispatch({ type: 'BUY_CARGO', commodityId: 'seed_fruit', qty: 1 }).error
    ).toBe('GAME_COMPLETED');
    expect(
      engine.dispatch({ type: 'SELL_CARGO', commodityId: 'seed_fruit', qty: 1 }).error
    ).toBe('GAME_COMPLETED');
    expect(
      engine.dispatch({ type: 'TRAVEL_TO', targetTownId: 1002, strategy: 'highway' }).error
    ).toBe('GAME_COMPLETED');
  });

  it('终点收口不滚月/不扣费/不换季/不拜年且纪事使用当前现金', () => {
    const state = makeState(51);
    state.calendar.year = 2005;
    state.calendar.month = 12;
    state.calendar.day = 30;
    state.calendar.season = 'winter';
    state.calendar.currentActId = 'act_1';
    state.calendar.phoneDevice = 'pager_bw';
    state.calendar.totalDaysElapsed = 2159;
    state.lastNewYearGreetingYear = 2005;
    state.cash = 777;
    const actStartCashBefore = state.actStartCash;

    const events = advanceDays(pack, state, 1);
    expect(state.completed).toBe(true);
    expect(state.calendar).toMatchObject({
      year: 2005,
      month: 12,
      day: 30,
      season: 'winter',
      currentActId: 'act_1',
      phoneDevice: 'pager_bw',
      totalDaysElapsed: 2159,
    });
    expect(events.filter((event) => event.type === 'ACT_COMPLETED')).toHaveLength(1);
    expect(events.filter((event) => event.type === 'GAME_COMPLETED')).toHaveLength(1);
    expect(events.some((event) => event.type === 'DAYS_ADVANCED')).toBe(false);
    expect(events.some((event) => event.type === 'MONTH_ROLLED')).toBe(false);
    expect(events.some((event) => event.type === 'SEASON_CHANGED')).toBe(false);
    expect(events.some((event) => event.type === 'WEATHER_UPDATED')).toBe(false);
    expect(events.some((event) => event.type === 'PHONE_MSG_RECEIVED')).toBe(false);
    expect(state.cash).toBe(777);
    expect(state.actSummaries).toHaveLength(1);
    expect(state.actSummaries[0].endCash).toBe(777);
    expect(state.actSummaries[0].startCash).toBe(actStartCashBefore);
    expect(state.actStartCash).toBe(777);

    // 已完成后再推进不重复收口
    expect(advanceDays(pack, state, 5)).toEqual([]);
    expect(state.actSummaries).toHaveLength(1);
    expect(state.cash).toBe(777);
  });

  it('endMonth<12 的末幕按 endMonth 收口并生成纪事', () => {
    const shortPack = structuredClone(pack);
    shortPack.eraTimeline.endYear = 2005;
    shortPack.eraTimeline.endMonth = 6;
    shortPack.eraTimeline.acts[0].endYear = 2005;

    const state = createInitialState(shortPack, { seed: 52 });
    advanceDays(shortPack, state, 1979); // 2005-06-30
    expect(state.completed).toBe(false);
    expect(state.calendar.year).toBe(2005);
    expect(state.calendar.month).toBe(6);
    expect(state.calendar.day).toBe(30);
    expect(state.calendar.totalDaysElapsed).toBe(1979);
    const cashBeforeFinish = state.cash;

    const events = advanceDays(shortPack, state, 1);
    expect(state.completed).toBe(true);
    expect(state.calendar).toMatchObject({ year: 2005, month: 6, day: 30, season: 'summer' });
    expect(state.calendar.totalDaysElapsed).toBe(1979);
    expect(events.filter((event) => event.type === 'ACT_COMPLETED')).toHaveLength(1);
    expect(events.filter((event) => event.type === 'GAME_COMPLETED')).toHaveLength(1);
    expect(events.some((event) => event.type === 'MONTH_ROLLED')).toBe(false);
    expect(events.some((event) => event.type === 'SEASON_CHANGED')).toBe(false);
    expect(events.some((event) => event.type === 'PHONE_MSG_RECEIVED')).toBe(false);
    expect(state.actSummaries).toHaveLength(1);
    expect(state.actSummaries[0].actId).toBe('act_1');
    expect(state.actSummaries[0].endYear).toBe(2005);
    expect(state.actSummaries[0].endCash).toBe(cashBeforeFinish);
    expect(state.cash).toBe(cashBeforeFinish);
  });

  it('isPastActEnd 支持末幕 endMonth 参数', () => {
    const act = pack.eraTimeline.acts[0];
    const calendar = {
      ...makeState(53).calendar,
      year: 2005,
      month: 7,
      day: 1,
    };
    expect(isPastActEnd(calendar, act, 30, 6)).toBe(true);
    expect(isPastActEnd({ ...calendar, month: 6, day: 30 }, act, 30, 6)).toBe(false);
    expect(isPastActEnd({ ...calendar, month: 6, day: 31 }, act, 30, 6)).toBe(true);
    expect(isPastActEnd(calendar, act, 30)).toBe(false);
  });
});

describe('天气与生命周期定价', () => {
  it('初始建档即覆盖 6 气候带且可按矩阵回退默认天气', () => {
    const state = makeState(5);
    const zoneKeys = Object.keys(state.activeWeatherByZone);
    expect(zoneKeys).toHaveLength(6);
    const weatherIds = pack.weather.weathers.map((weather) => weather.id);
    for (const weatherId of Object.values(state.activeWeatherByZone)) {
      expect(weatherIds).toContain(weatherId);
    }

    const fallbackPack = structuredClone(pack);
    fallbackPack.weather.climateSeasonMatrix = fallbackPack.weather.climateSeasonMatrix.map((row) => ({
      ...row,
      weights: {},
    }));
    const fallbackState = createInitialState(fallbackPack, { seed: 6 });
    for (const weatherId of Object.values(fallbackState.activeWeatherByZone)) {
      expect(weatherId).toBe(fallbackPack.weather.defaultWeatherId);
    }
  });

  it('双层定价：全部城镇全部上架商品 sellPrice < buyPrice', () => {
    const state = makeState(7);
    let checked = 0;
    for (const town of pack.townsGeo) {
      const lore = getTownLore(pack, town.id);
      expect(lore).toBeDefined();
      if (!lore) continue;
      for (const commodity of pack.commodities) {
        if (!isCommodityOnShelf(commodity, state.calendar.year)) continue;
        const economics = computeCommodityEconomics(pack, state, town, lore, commodity);
        expect(economics.sellPrice, `${town.id}/${commodity.id}`).toBeLessThan(economics.buyPrice);
        expect(economics.buyPrice).toBeGreaterThanOrEqual(2);
        expect(economics.sellPrice).toBeGreaterThanOrEqual(1);
        checked += 1;
      }
    }
    expect(checked).toBe(pack.townsGeo.length * pack.commodities.length);
  });

  it('热度内卷压低卖价后仍保持零同城套利', () => {
    const state = makeState(8);
    const town = getTownGeo(pack, 1001);
    const lore = getTownLore(pack, 1001);
    expect(town && lore).toBeTruthy();
    if (!town || !lore) return;
    state.routeHeat['1001:seed_fruit'] = 1;
    const economics = computeCommodityEconomics(pack, state, town, lore, pack.commodities[0]);
    expect(economics.sellPrice).toBeLessThan(economics.buyPrice);
  });

  it('生命周期倍率：导入/峰值/日落/地板', () => {
    const tea = pack.commodities.find((commodity) => commodity.id === 'seed_tea');
    expect(tea).toBeDefined();
    if (!tea) return;
    expect(getLifecycleMult(tea.lifecycle, 1999)).toBe(0);
    expect(getLifecycleMult(tea.lifecycle, 2000)).toBeCloseTo(0.9, 6);
    expect(getLifecycleMult(tea.lifecycle, 2001)).toBeCloseTo(1.12, 6);
    expect(getLifecycleMult(tea.lifecycle, 2003)).toBeCloseTo(1.12, 6);
    expect(getLifecycleMult(tea.lifecycle, 2004)).toBeCloseTo(1.0, 6);
    expect(getLifecycleMult(tea.lifecycle, 2005)).toBeCloseTo(0.85, 6);
    expect(getLifecycleMult(tea.lifecycle, 2006)).toBeCloseTo(0.7, 6);
    expect(getLifecycleMult(tea.lifecycle, 2020)).toBeCloseTo(0.4, 6);
    expect(isCommodityOnShelf(tea, 1999)).toBe(false);
    expect(isCommodityOnShelf(tea, 2000)).toBe(true);

    const ramp = { introYear: 2000, peakYears: [2004, 2006] as [number, number] };
    expect(getLifecycleMult(ramp, 2000)).toBeCloseTo(0.9, 6);
    expect(getLifecycleMult(ramp, 2002)).toBeCloseTo(1.01, 6);
    expect(getLifecycleMult(ramp, 2004)).toBeCloseTo(1.12, 6);
  });
});

describe('迷雾隐私：未访城镇零泄价', () => {
  it('fog / rumored 均不返回精确报价，粗略情报不含价格库存键', () => {
    const engine = new GameEngine(pack, { seed: 9 });
    expect(engine.getTownVisibility(1001)).toBe('visited');
    expect(engine.getTownVisibility(1002)).toBe('rumored');
    expect(engine.getTownVisibility(1006)).toBe('fog');

    expect(engine.getTownMarketQuote(1002)).toBeNull();
    expect(engine.getTownMarketQuote(1006)).toBeNull();
    expect(engine.getTownCoarseIntel(1001)).toBeNull();

    const fogIntel = engine.getTownCoarseIntel(1006);
    expect(fogIntel).not.toBeNull();
    expect(fogIntel?.visibility).toBe('fog');
    expect(fogIntel?.weatherId).toBeUndefined();
    expect(fogIntel?.specialtyHintBand).toBeUndefined();

    const rumoredIntel = engine.getTownCoarseIntel(1002);
    expect(rumoredIntel).not.toBeNull();
    expect(rumoredIntel?.visibility).toBe('rumored');
    expect(typeof rumoredIntel?.weatherId).toBe('string');
    expect(['low', 'normal', 'high']).toContain(rumoredIntel?.specialtyHintBand);

    const priceLikeKey = /price|stock|buy|sell|quote|cost/i;
    for (const intel of [fogIntel, rumoredIntel]) {
      expect(intel).not.toBeNull();
      if (!intel) continue;
      for (const key of Object.keys(intel)) {
        expect(priceLikeKey.test(key), `${key} 不应出现在粗略情报中`).toBe(false);
      }
    }

    const visited = engine.getTownMarketQuote(1001);
    expect(visited).not.toBeNull();
    expect(visited?.visibility).toBe('visited');
    expect(visited?.quotes.length).toBeGreaterThan(0);
  });
});

describe('路线、距离与赶路', () => {
  it('haversine 距离与旅行预览（天数/运费/航程）', () => {
    const distance = haversineKm(120, 30, 120.35, 30.12);
    expect(distance).toBeGreaterThan(35);
    expect(distance).toBeLessThan(38);

    const engine = new GameEngine(pack, { seed: 10 });
    const preview = engine.getTravelPreview(1002, 'highway');
    expect(preview).not.toBeNull();
    if (!preview) return;
    expect(preview.fromTownId).toBe(1001);
    expect(preview.toTownId).toBe(1002);
    expect(preview.distanceKm).toBe(distance);
    expect(preview.estimatedDays).toBe(pack.economy.minTripDays);
    expect(preview.fareCost).toBe(Math.max(0, Math.round(3 + distance * 0.35)));
    expect(preview.inRange).toBe(true);
    expect(preview.canAfford).toBe(true);
    expect(preview.weatherId).toBe(engine.getState().activeWeatherByZone.jiangnan);

    expect(engine.getTravelPreview(1001, 'highway')).toBeNull();
    const farPreview = engine.getTravelPreview(1006, 'highway');
    expect(farPreview).not.toBeNull();
    expect(farPreview?.distanceKm).toBeGreaterThan(180);
    expect(farPreview?.inRange).toBe(false);
  });

  it('TRAVEL_TO 扣运费、推进航程天数并累计统计', () => {
    const engine = new GameEngine(pack, { seed: 11 });
    const preview = engine.getTravelPreview(1002, 'highway');
    expect(preview).not.toBeNull();
    if (!preview) return;
    const startCash = engine.getState().cash;
    const result = engine.dispatch({ type: 'TRAVEL_TO', targetTownId: 1002, strategy: 'highway' });
    expect(result.ok).toBe(true);
    const state = engine.getState();
    expect(state.currentTownId).toBe(1002);
    expect(state.visitedTownIds).toContain(1002);
    expect(state.revealedTownIds).toContain(1002);
    expect(state.calendar.day).toBe(1 + preview.estimatedDays);
    expect(state.cash).toBe(startCash - preview.fareCost);
    expect(state.stats.totalTrips).toBe(1);
    expect(state.stats.totalDistanceKm).toBeCloseTo(preview.distanceKm, 1);
    expect(result.events.some((event) => event.type === 'TRIP_COMPLETED')).toBe(true);
    expect(state.activeTripBuffs).toEqual({ bypassWeather: false, cargoProtectionPct: 0 });
  });

  it('同城与超航程目标被拒绝', () => {
    const engine = new GameEngine(pack, { seed: 12 });
    expect(engine.dispatch({ type: 'TRAVEL_TO', targetTownId: 1001, strategy: 'highway' }).error).toBe(
      'SAME_TOWN'
    );
    expect(engine.dispatch({ type: 'TRAVEL_TO', targetTownId: 1006, strategy: 'highway' }).error).toBe(
      'OUT_OF_RANGE'
    );
  });
});

describe('统一 DSL：条件评估与 11 种效果', () => {
  it('条件字段全部为逻辑与', () => {
    const state = makeState(13);
    expect(evaluateCondition(pack, state, {})).toBe(true);
    expect(evaluateCondition(pack, state, { yearMin: 2000, yearMax: 2000 })).toBe(true);
    expect(evaluateCondition(pack, state, { yearMin: 2001 })).toBe(false);
    expect(evaluateCondition(pack, state, { yearMax: 1999 })).toBe(false);
    expect(evaluateCondition(pack, state, { months: [1] })).toBe(true);
    expect(evaluateCondition(pack, state, { months: [2] })).toBe(false);
    expect(evaluateCondition(pack, state, { seasons: ['winter'] })).toBe(true);
    expect(evaluateCondition(pack, state, { seasons: ['summer'] })).toBe(false);
    expect(evaluateCondition(pack, state, { townTiers: [2] })).toBe(true);
    expect(evaluateCondition(pack, state, { townTiers: [1] })).toBe(false);
    expect(evaluateCondition(pack, state, { belts: ['belt_alpha'] })).toBe(true);
    expect(evaluateCondition(pack, state, { belts: ['belt_beta'] })).toBe(false);
    expect(evaluateCondition(pack, state, { eraTags: ['orchard'] })).toBe(true);
    expect(evaluateCondition(pack, state, { eraTags: ['kiln'] })).toBe(false);

    state.activeWeatherByZone.jiangnan = 'storm';
    expect(evaluateCondition(pack, state, { weatherIds: ['storm'] })).toBe(true);
    expect(evaluateCondition(pack, state, { weatherIds: ['clear'] })).toBe(false);

    expect(evaluateCondition(pack, state, { minVehicleRank: 1 })).toBe(true);
    expect(evaluateCondition(pack, state, { minVehicleRank: 2 })).toBe(false);
    expect(evaluateCondition(pack, state, { minNetWorth: 600 })).toBe(true);
    expect(evaluateCondition(pack, state, { minNetWorth: 601 })).toBe(false);
    expect(evaluateCondition(pack, state, { hasCargoTrait: 'perishable' })).toBe(false);
    state.cargo.push({ commodityId: 'seed_fruit', qty: 1, avgUnitCost: 18, freshness: 100 });
    expect(evaluateCondition(pack, state, { hasCargoTrait: 'perishable' })).toBe(true);
    expect(evaluateCondition(pack, state, { hasCargoTrait: 'fragile' })).toBe(false);

    expect(evaluateCondition(pack, state, { requiredFlags: ['flag_a'] })).toBe(false);
    state.storyFlags.flag_a = true;
    expect(evaluateCondition(pack, state, { requiredFlags: ['flag_a'] })).toBe(true);
    expect(evaluateCondition(pack, state, { excludedFlags: ['flag_a'] })).toBe(false);
    expect(evaluateCondition(pack, state, { excludedFlags: ['flag_b'] })).toBe(true);

    expect(
      evaluateCondition(pack, state, { minNpcTrust: { npc_mentor: 'acquaintance' } })
    ).toBe(false);
    state.npcContacts.npc_mentor.trustScore = 20;
    expect(
      evaluateCondition(pack, state, { minNpcTrust: { npc_mentor: 'acquaintance' } })
    ).toBe(true);
    expect(evaluateCondition(pack, state, { minNpcTrust: { npc_mentor: 'trusted' } })).toBe(false);

    expect(evaluateCondition(pack, state, { lifeTrackActive: ['housing'] })).toBe(false);
    state.life.activeTracks.push('housing');
    expect(evaluateCondition(pack, state, { lifeTrackActive: ['housing'] })).toBe(true);

    expect(
      evaluateCondition(pack, state, {
        yearMin: 2000,
        yearMax: 2000,
        months: [1],
        seasons: ['winter'],
        townTiers: [2],
        belts: ['belt_alpha'],
      })
    ).toBe(true);
  });

  it('cash 效果扣款钳制为 0 并可正向累加', () => {
    const state = makeState(14);
    state.cash = 10;
    applyEffects(pack, state, [{ type: 'cash', delta: -50 }]);
    expect(state.cash).toBe(0);
    applyEffects(pack, state, [{ type: 'cash', delta: 25 }]);
    expect(state.cash).toBe(25);
  });

  it('cargo 效果支持加权合并与整批移除', () => {
    const state = makeState(15);
    applyEffects(pack, state, [{ type: 'cargo', commodityId: 'seed_fruit', qtyDelta: 3 }]);
    const lot = findCargoLot(state, 'seed_fruit');
    expect(lot).toMatchObject({ qty: 3, avgUnitCost: 18, freshness: 100 });
    let events = applyEffects(pack, state, [
      { type: 'cargo', commodityId: 'seed_fruit', qtyDelta: 1 },
    ]);
    expect(events).toEqual([]);
    const merged = findCargoLot(state, 'seed_fruit');
    expect(merged?.qty).toBe(4);
    expect(merged?.avgUnitCost).toBeCloseTo(18, 6);
    applyEffects(pack, state, [{ type: 'cargo', commodityId: 'seed_fruit', qtyDelta: -4 }]);
    expect(findCargoLot(state, 'seed_fruit')).toBeUndefined();
  });

  it('freshness 只作用于生鲜货且降到 0 时整批移除', () => {
    const state = makeState(16);
    state.cargo.push({ commodityId: 'seed_fruit', qty: 2, avgUnitCost: 18, freshness: 50 });
    state.cargo.push({ commodityId: 'seed_craft', qty: 2, avgUnitCost: 42, freshness: 100 });
    applyEffects(pack, state, [{ type: 'freshness', delta: -30 }]);
    expect(findCargoLot(state, 'seed_fruit')?.freshness).toBe(20);
    expect(findCargoLot(state, 'seed_craft')?.freshness).toBe(100);
    applyEffects(pack, state, [{ type: 'freshness', delta: 500 }]);
    expect(findCargoLot(state, 'seed_fruit')?.freshness).toBe(100);

    applyEffects(pack, state, [{ type: 'freshness', delta: -100 }]);
    expect(findCargoLot(state, 'seed_fruit')).toBeUndefined();
    expect(findCargoLot(state, 'seed_craft')?.freshness).toBe(100);
  });

  it('delayDays 复用历法推进', () => {
    const state = makeState(17);
    const events = applyEffects(pack, state, [{ type: 'delayDays', days: 5 }]);
    expect(state.calendar.day).toBe(6);
    expect(state.calendar.totalDaysElapsed).toBe(5);
    expect(events.filter((event) => event.type === 'DAYS_ADVANCED')).toHaveLength(5);
  });

  it('setFlag 默认写入 true 且支持显式 false', () => {
    const state = makeState(18);
    applyEffects(pack, state, [{ type: 'setFlag', flag: 'flag_default' }]);
    expect(state.storyFlags.flag_default).toBe(true);
    applyEffects(pack, state, [{ type: 'setFlag', flag: 'flag_explicit', value: false }]);
    expect(state.storyFlags.flag_explicit).toBe(false);
  });

  it('npcTrust 后台累加交情并标记已登场', () => {
    const state = makeState(19);
    state.npcContacts.npc_mentor.met = false;
    applyEffects(pack, state, [{ type: 'npcTrust', npcId: 'npc_mentor', delta: 30 }]);
    expect(state.npcContacts.npc_mentor.trustScore).toBe(30);
    expect(state.npcContacts.npc_mentor.met).toBe(true);
  });

  it('heat 支持指定商品与当前城全部商品', () => {
    const state = makeState(20);
    state.routeHeat['1001:seed_fruit'] = 0.5;
    state.routeHeat['1001:seed_craft'] = 0.2;
    state.routeHeat['1002:seed_fruit'] = 0.4;
    applyEffects(pack, state, [{ type: 'heat', commodityId: 'seed_fruit', delta: 0.2 }]);
    expect(state.routeHeat['1001:seed_fruit']).toBeCloseTo(0.7, 6);
    expect(state.routeHeat['1001:seed_craft']).toBeCloseTo(0.2, 6);
    expect(state.routeHeat['1002:seed_fruit']).toBeCloseTo(0.4, 6);
    applyEffects(pack, state, [{ type: 'heat', delta: -0.5 }]);
    expect(state.routeHeat['1001:seed_fruit']).toBeCloseTo(0.2, 6);
    expect(state.routeHeat['1001:seed_craft']).toBe(0);
    expect(state.routeHeat['1002:seed_fruit']).toBeCloseTo(0.4, 6);
  });

  it('revealTowns 只把 fog 升级为 rumored', () => {
    const state = makeState(21);
    expect(state.revealedTownIds).toHaveLength(4);
    applyEffects(pack, state, [{ type: 'revealTowns', count: 2, scope: 'nearby' }]);
    expect(state.revealedTownIds).toHaveLength(6);
    expect(state.revealedTownIds).toContain(1005);
    expect(state.revealedTownIds).toContain(1006);
    expect(state.visitedTownIds).toEqual([1001]);
  });

  it('pushPhoneMsg 渲染模板变量并入队', () => {
    const state = makeState(22);
    const events = applyEffects(pack, state, [
      { type: 'pushPhoneMsg', templateId: 'msg_new_year_hello' },
    ]);
    expect(state.phoneInbox).toHaveLength(1);
    const message = state.phoneInbox[0];
    expect(message.channel).toBe('new_year');
    expect(message.bodyZh).toContain('旅商');
    expect(message.bodyZh).toContain('2000');
    expect(message.bodyZh).toContain('云溪县');
    expect(state.triggeredPhoneTemplateIds).toContain('msg_new_year_hello');
    expect(events.some((event) => event.type === 'PHONE_MSG_RECEIVED')).toBe(true);
  });

  it('recordChronicle 渲染文本并写入当前幕', () => {
    const state = makeState(23);
    applyEffects(pack, state, [
      { type: 'recordChronicle', tag: 'milestone', textZh: '{currentTown}见闻', textEn: 'notes' },
    ]);
    expect(state.chronicle).toHaveLength(1);
    expect(state.chronicle[0]).toMatchObject({
      year: 2000,
      month: 1,
      actId: 'act_1',
      tag: 'milestone',
      textZh: '云溪县见闻',
      textEn: 'notes',
    });
  });

  it('grantFriendLoan 发放无息借款并记录余额', () => {
    const state = makeState(24);
    const cashBefore = state.cash;
    const events = applyEffects(pack, state, [
      { type: 'grantFriendLoan', npcId: 'npc_mentor', amount: 120 },
    ]);
    expect(state.cash).toBe(cashBefore + 120);
    expect(state.npcContacts.npc_mentor.friendLoanBalance).toBe(120);
    expect(state.npcContacts.npc_mentor.met).toBe(true);
    expect(events.some((event) => event.type === 'FRIEND_LOAN_GRANTED')).toBe(true);
  });
});

describe('隐性 NPC 人脉与手机隐私', () => {
  it('computeTrustTier 档位边界', () => {
    const thresholds = pack.economy.trustThresholds;
    expect(computeTrustTier(0, thresholds)).toBe('stranger');
    expect(computeTrustTier(thresholds.acquaintance - 1, thresholds)).toBe('stranger');
    expect(computeTrustTier(thresholds.acquaintance, thresholds)).toBe('acquaintance');
    expect(computeTrustTier(thresholds.trusted - 1, thresholds)).toBe('acquaintance');
    expect(computeTrustTier(thresholds.trusted, thresholds)).toBe('trusted');
    expect(computeTrustTier(thresholds.sworn - 1, thresholds)).toBe('trusted');
    expect(computeTrustTier(thresholds.sworn, thresholds)).toBe('sworn');
  });

  it('通讯录视图递归绝不含 trustScore', () => {
    const engine = new GameEngine(pack, { seed: 25 });
    engine.getState().npcContacts.npc_mentor.trustScore = 80;
    const contacts = engine.getPublicNpcContacts();
    expect(contacts).toHaveLength(1);
    const serialized = JSON.stringify(contacts);
    expect(serialized).not.toMatch(/trustScore/);
    const scan = (value: unknown): void => {
      if (Array.isArray(value)) {
        value.forEach(scan);
        return;
      }
      if (typeof value === 'object' && value !== null) {
        for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
          expect(key).not.toBe('trustScore');
          scan(item);
        }
      }
    };
    scan(contacts);
    expect(contacts[0].trustTier).toBe('sworn');
    expect(contacts[0].met).toBe(true);
  });

  it('后期登场 NPC 跨年后自动解锁 met 且 canUse 同时要求 met', () => {
    const latePack = structuredClone(pack);
    const lateNpc = structuredClone(latePack.npcs[0]);
    lateNpc.id = 'npc_late';
    lateNpc.nameZh = '晚到的同行';
    lateNpc.introYear = 2002;
    lateNpc.favorSkill.minTrustTier = 'stranger';
    latePack.npcs.push(lateNpc);

    const state = createInitialState(latePack, { seed: 50 });
    const engine = new GameEngine(latePack, state);
    expect(state.npcContacts.npc_late.met).toBe(false);
    // BRIEF 要求未来 NPC 不在通讯录外显；执行侧也禁止使用
    expect(engine.getPublicNpcContacts().some((view) => view.npcId === 'npc_late')).toBe(false);
    expect(useNpcFavor(latePack, state, 'npc_late').error).toBe('NPC_NOT_MET');

    // 已登场但 met=false 时，视图 canUse 必须为 false
    state.npcContacts.npc_mentor.met = false;
    const unmetMentor = engine.getPublicNpcContacts().find((view) => view.npcId === 'npc_mentor');
    expect(unmetMentor?.met).toBe(false);
    expect(unmetMentor?.favorSkill.canUse).toBe(false);
    state.npcContacts.npc_mentor.met = true;

    advanceDays(latePack, state, 360); // 2001-01-01
    expect(state.calendar.year).toBe(2001);
    expect(state.npcContacts.npc_late.met).toBe(false);
    expect(engine.getPublicNpcContacts().some((view) => view.npcId === 'npc_late')).toBe(false);

    advanceDays(latePack, state, 360); // 2002-01-01
    expect(state.calendar.year).toBe(2002);
    expect(state.npcContacts.npc_late.met).toBe(true);
    const lateView = engine.getPublicNpcContacts().find((view) => view.npcId === 'npc_late');
    expect(lateView?.met).toBe(true);
    expect(lateView?.favorSkill.canUse).toBe(true);
    expect(lateView?.favorSkill.unlocked).toBe(true);
    expect(useNpcFavor(latePack, state, 'npc_late').ok).toBe(true);
  });

  it('人情牌校验档位与冷却并执行 reveal_nearby', () => {
    const state = makeState(26);
    const lowTrust = useNpcFavor(pack, state, 'npc_mentor');
    expect(lowTrust.ok).toBe(false);
    expect(lowTrust.error).toBe('TRUST_TOO_LOW');

    state.npcContacts.npc_mentor.trustScore = 25;
    const used = useNpcFavor(pack, state, 'npc_mentor');
    expect(used.ok).toBe(true);
    expect(state.npcContacts.npc_mentor.favorCooldownDays).toBe(20);
    expect(state.revealedTownIds).toHaveLength(6);
    expect(used.events.some((event) => event.type === 'NPC_FAVOR_USED')).toBe(true);

    const cooldown = useNpcFavor(pack, state, 'npc_mentor');
    expect(cooldown.ok).toBe(false);
    expect(cooldown.error).toBe('FAVOR_COOLDOWN');

    advanceDays(pack, state, 20);
    expect(state.npcContacts.npc_mentor.favorCooldownDays).toBe(0);
    expect(useNpcFavor(pack, state, 'npc_mentor').ok).toBe(true);
  });
});

describe('可选人生支线：插值、按揭与零强制', () => {
  it('房价按年份边界钳制并线性插值', () => {
    const option = pack.lifeTracks.housingOptions[0];
    expect(computeHousingPrice(option, 1999)).toBe(18000);
    expect(computeHousingPrice(option, 2000)).toBe(18000);
    expect(computeHousingPrice(option, 2001)).toBe(19080);
    expect(computeHousingPrice(option, 2003)).toBe(21240);
    expect(computeHousingPrice(option, 2004)).toBe(22770);
    expect(computeHousingPrice(option, 2005)).toBe(24300);
    expect(computeHousingPrice(option, 2010)).toBe(24300);
  });

  it('等额本息与零利率月供', () => {
    expect(computeMonthlyMortgage(12000, 0, 12)).toBe(1000);
    const monthly = computeMonthlyMortgage(12600, 0.048, 120);
    expect(Number.isInteger(monthly)).toBe(true);
    expect(monthly).toBeGreaterThan(Math.ceil(12600 / 120));
  });

  it('未碰支线时五年纪事 lifeSnapshotsZh 为空', () => {
    const state = makeState(27);
    const act = pack.eraTimeline.acts[0];
    const summary = buildActSummary(pack, state, act);
    expect(summary.lifeSnapshotsZh).toEqual([]);
  });

  it('按揭买房只扣首付并只在实际购买后写摘要', () => {
    const state = makeState(28);
    state.cash = 100000;
    const option = pack.lifeTracks.housingOptions[0];
    const result = buyHousing(pack, state, option.id, 1001, true);
    expect(result.ok).toBe(true);
    const housing = state.life.ownedHousing[0];
    const price = computeHousingPrice(option, 2000);
    const down = Math.round(price * option.downPaymentRatio);
    expect(housing.purchasePrice).toBe(price);
    expect(state.cash).toBe(100000 - down);
    expect(housing.remainingPrincipal).toBe(price - down);
    expect(housing.monthlyPayment).toBe(computeMonthlyMortgage(price - down, option.mortgageAnnualRate, option.mortgageMonths));
    expect(housing.remainingMonths).toBe(option.mortgageMonths);
    expect(state.life.activeTracks).toContain('housing');

    const act = pack.eraTimeline.acts[0];
    expect(buildActSummary(pack, state, act).lifeSnapshotsZh).toHaveLength(1);

    const wrongScope = buyHousing(pack, state, option.id, 1005, false);
    expect(wrongScope.ok).toBe(false);
    expect(wrongScope.error).toBe('SCOPE_MISMATCH');
  });

  it('全款买房清空月供字段', () => {
    const state = makeState(29);
    state.cash = 100000;
    const option = pack.lifeTracks.housingOptions[0];
    const result = buyHousing(pack, state, option.id, 1001, false);
    expect(result.ok).toBe(true);
    expect(state.life.ownedHousing[0]).toMatchObject({
      remainingPrincipal: 0,
      monthlyPayment: 0,
      remainingMonths: 0,
    });
  });

  it('感情线永久婉拒与成家里程碑', () => {
    const optedOut = makeState(30);
    const optResult = optOutRomance(pack, optedOut);
    expect(optResult.ok).toBe(true);
    expect(optedOut.life.romanceOptedOut).toBe(true);
    expect(optedOut.life.partnerStatus).toBe('declined');
    expect(optedOut.storyFlags[pack.lifeTracks.romanceDeclinedFlag]).toBe(true);
    const marryBlocked = advanceFamilyMilestone(pack, optedOut, 'marry');
    expect(marryBlocked.error).toBe('ROMANCE_OPTED_OUT');

    const family = makeState(31);
    expect(advanceFamilyMilestone(pack, family, 'welcome_child').error).toBe('NOT_MARRIED');
    expect(advanceFamilyMilestone(pack, family, 'marry').ok).toBe(true);
    expect(family.life.partnerStatus).toBe('married');
    expect(advanceFamilyMilestone(pack, family, 'welcome_child').ok).toBe(true);
    expect(family.life.childCount).toBe(1);
    expect(family.life.activeTracks).toEqual(['partner', 'child']);
  });

  it('纪事按旗标优先选择分支文案且不泄露数值', () => {
    const state = makeState(32);
    const act = pack.eraTimeline.acts[0];
    const base = buildActSummary(pack, state, act);
    expect(base.npcRetrospectives).toHaveLength(1);
    expect(base.npcRetrospectives[0].summaryZh.length).toBeGreaterThan(0);

    state.storyFlags.mentor_helped = true;
    const flagged = buildActSummary(pack, state, act);
    expect(flagged.npcRetrospectives[0].summaryZh).toBe(
      '你帮陈师傅修过一回车，此后见面点头，话仍不多。'
    );
    expect(JSON.stringify(flagged.npcRetrospectives)).not.toMatch(/trustScore|0\.\d/);
  });
});

describe('引擎命令门面：载具升级、老友借款与手机已读', () => {
  it('UPGRADE_VEHICLE 校验升级方向、资金与解锁年份', () => {
    const engine = new GameEngine(pack, { seed: 40 });
    expect(engine.dispatch({ type: 'UPGRADE_VEHICLE', vehicleId: 'veh_van' }).error).toBe(
      'INSUFFICIENT_CASH'
    );
    expect(engine.dispatch({ type: 'UPGRADE_VEHICLE', vehicleId: 'veh_pack' }).error).toBe(
      'NOT_AN_UPGRADE'
    );
    expect(engine.dispatch({ type: 'UPGRADE_VEHICLE', vehicleId: 'ghost_vehicle' }).error).toBe(
      'UNKNOWN_VEHICLE'
    );

    const lockedPack = structuredClone(pack);
    const lockedVan = lockedPack.vehicles.find((vehicle) => vehicle.id === 'veh_van');
    expect(lockedVan).toBeDefined();
    if (lockedVan) lockedVan.unlockYear = 2001;
    const lockedState = createInitialState(lockedPack, { seed: 41 });
    lockedState.cash = 5000;
    const lockedEngine = new GameEngine(lockedPack, lockedState);
    expect(lockedEngine.dispatch({ type: 'UPGRADE_VEHICLE', vehicleId: 'veh_van' }).error).toBe(
      'VEHICLE_LOCKED'
    );

    const richState = createInitialState(pack, { seed: 42 });
    richState.cash = 1000;
    const richEngine = new GameEngine(pack, richState);
    const result = richEngine.dispatch({ type: 'UPGRADE_VEHICLE', vehicleId: 'veh_van' });
    expect(result.ok).toBe(true);
    expect(richEngine.getState().vehicleId).toBe('veh_van');
    expect(richEngine.getState().cash).toBe(1000 - 800);
    expect(result.events[0]).toMatchObject({
      type: 'VEHICLE_UPGRADED',
      fromVehicleId: 'veh_pack',
      toVehicleId: 'veh_van',
      cost: 800,
    });
  });

  it('REPAY_FRIEND_LOAN 校验金额、余额与现金上限', () => {
    const state = createInitialState(pack, { seed: 43 });
    state.cash = 200;
    state.npcContacts.npc_mentor.friendLoanBalance = 120;
    const engine = new GameEngine(pack, state);

    for (const amount of [0, -5, 1.5]) {
      expect(
        engine.dispatch({ type: 'REPAY_FRIEND_LOAN', npcId: 'npc_mentor', amount }).error,
        `amount=${amount}`
      ).toBe('INVALID_AMOUNT');
    }
    expect(
      engine.dispatch({ type: 'REPAY_FRIEND_LOAN', npcId: 'ghost_npc', amount: 10 }).error
    ).toBe('NO_FRIEND_LOAN');

    const overpay = engine.dispatch({ type: 'REPAY_FRIEND_LOAN', npcId: 'npc_mentor', amount: 500 });
    expect(overpay.ok).toBe(true);
    expect(state.cash).toBe(80);
    expect(state.npcContacts.npc_mentor.friendLoanBalance).toBe(0);
    expect(overpay.events[0]).toMatchObject({
      type: 'FRIEND_LOAN_REPAID',
      npcId: 'npc_mentor',
      amount: 120,
      remaining: 0,
    });
    expect(
      engine.dispatch({ type: 'REPAY_FRIEND_LOAN', npcId: 'npc_mentor', amount: 10 }).error
    ).toBe('NO_FRIEND_LOAN');

    state.npcContacts.npc_mentor.friendLoanBalance = 50;
    state.cash = 0;
    expect(
      engine.dispatch({ type: 'REPAY_FRIEND_LOAN', npcId: 'npc_mentor', amount: 10 }).error
    ).toBe('INSUFFICIENT_CASH');

    state.cash = 200;
    state.npcContacts.npc_mentor.friendLoanBalance = 50;
    expect(engine.dispatch({ type: 'REPAY_FRIEND_LOAN', npcId: 'npc_mentor', amount: 20 }).ok).toBe(
      true
    );
    expect(state.cash).toBe(180);
    expect(state.npcContacts.npc_mentor.friendLoanBalance).toBe(30);
  });

  it('MARK_PHONE_MSG_READ 标记已读并拒绝未知 uid', () => {
    const engine = new GameEngine(pack, { seed: 44 });
    engine.dispatch({ type: 'WAIT_DAYS', days: 30 });
    const message = engine
      .getState()
      .phoneInbox.find((item) => item.templateId === 'msg_new_year_hello');
    expect(message).toBeDefined();
    if (!message) return;
    expect(message.read).toBe(false);

    const result = engine.dispatch({ type: 'MARK_PHONE_MSG_READ', uid: message.uid });
    expect(result.ok).toBe(true);
    expect(message.read).toBe(true);
    expect(engine.dispatch({ type: 'MARK_PHONE_MSG_READ', uid: 'missing-uid' }).error).toBe(
      'UNKNOWN_MESSAGE'
    );
  });

  it('WAIT_DAYS 仅接受正整数天数，0.5 返回 INVALID_DAYS', () => {
    const engine = new GameEngine(pack, { seed: 45 });
    expect(engine.dispatch({ type: 'WAIT_DAYS', days: 0.5 }).error).toBe('INVALID_DAYS');
    expect(engine.dispatch({ type: 'WAIT_DAYS', days: 0 }).error).toBe('INVALID_DAYS');
    expect(engine.dispatch({ type: 'WAIT_DAYS', days: -3 }).error).toBe('INVALID_DAYS');
    const ok = engine.dispatch({ type: 'WAIT_DAYS', days: 2 });
    expect(ok.ok).toBe(true);
    expect(engine.getState().calendar.day).toBe(3);
  });
});

describe('NPC 人情牌：5 种技能效果', () => {
  function favorPack(effect: NpcFavorSkillEffect): ScenarioPack {
    const clone = structuredClone(pack);
    const npc = clone.npcs.find((item) => item.id === 'npc_mentor');
    if (!npc) throw new Error('seed pack 缺少 npc_mentor');
    npc.favorSkill.effect = effect;
    npc.favorSkill.minTrustTier = 'stranger';
    npc.favorSkill.cooldownDays = 5;
    return clone;
  }

  it('bypass_weather_trip 设置下趟行程免天气惩罚', () => {
    const favorScenario = favorPack({ kind: 'bypass_weather_trip' });
    const state = createInitialState(favorScenario);
    const result = useNpcFavor(favorScenario, state, 'npc_mentor');
    expect(result.ok).toBe(true);
    expect(state.activeTripBuffs.bypassWeather).toBe(true);
    expect(state.npcContacts.npc_mentor.favorCooldownDays).toBe(5);
  });

  it('protect_cargo_trip 取当前保护比例的最大值', () => {
    const favorScenario = favorPack({ kind: 'protect_cargo_trip', reductionPct: 0.5 });
    const state = createInitialState(favorScenario);
    state.activeTripBuffs.cargoProtectionPct = 0.7;
    expect(useNpcFavor(favorScenario, state, 'npc_mentor').ok).toBe(true);
    expect(state.activeTripBuffs.cargoProtectionPct).toBe(0.7);

    state.npcContacts.npc_mentor.favorCooldownDays = 0;
    state.activeTripBuffs.cargoProtectionPct = 0.1;
    expect(useNpcFavor(favorScenario, state, 'npc_mentor').ok).toBe(true);
    expect(state.activeTripBuffs.cargoProtectionPct).toBe(0.5);
  });

  it('preview_next_news 预读下一条未触发新闻', () => {
    const favorScenario = favorPack({ kind: 'preview_next_news' });
    const state = createInitialState(favorScenario);
    expect(state.previewedNewsTemplateId).toBeNull();
    expect(useNpcFavor(favorScenario, state, 'npc_mentor').ok).toBe(true);
    expect(state.previewedNewsTemplateId).toBe('msg_news_fruit_shock');

    state.npcContacts.npc_mentor.favorCooldownDays = 0;
    state.triggeredPhoneTemplateIds.push('msg_news_fruit_shock');
    expect(useNpcFavor(favorScenario, state, 'npc_mentor').ok).toBe(true);
    expect(state.previewedNewsTemplateId).toBeNull();
  });

  it('cool_heat 只降低当前城热度且下限为 0', () => {
    const favorScenario = favorPack({ kind: 'cool_heat', amount: 0.2 });
    const state = createInitialState(favorScenario);
    state.routeHeat = {
      '1001:seed_fruit': 0.6,
      '1001:seed_craft': 0.1,
      '1002:seed_fruit': 0.5,
    };
    expect(useNpcFavor(favorScenario, state, 'npc_mentor').ok).toBe(true);
    expect(state.routeHeat['1001:seed_fruit']).toBeCloseTo(0.4, 6);
    expect(state.routeHeat['1001:seed_craft']).toBe(0);
    expect(state.routeHeat['1002:seed_fruit']).toBeCloseTo(0.5, 6);
  });
});

describe('引擎门面确定性', () => {
  it('同 seed 两次完整推进得到完全相同状态', () => {
    const a = new GameEngine(pack, { seed: 99 });
    const b = new GameEngine(pack, { seed: 99 });
    a.dispatch({ type: 'WAIT_DAYS', days: 400 });
    b.dispatch({ type: 'WAIT_DAYS', days: 400 });
    expect(serializeState(a.getState())).toBe(serializeState(b.getState()));
    expect(a.getNetWorth()).toBe(b.getNetWorth());
    expect(a.getCurrentCargoWeightKg()).toBe(0);
    expect(computeNetWorth(pack, a.getState())).toBe(a.getNetWorth());
  });
});

describe('终审收口口径：净值、房贷先息后本与差异化拜年', () => {
  it('computeNetWorth 计入货仓有效卖价、房产当年估值与私家车，并扣除余本与老友借款', () => {
    const state = createInitialState(pack, { seed: 11 });
    state.cash = 10000;
    const engine = new GameEngine(pack, state);

    // 借入老友无息借款后，现金增加但净值应保持不变
    const beforeLoan = engine.getNetWorth();
    state.cash += 150;
    state.npcContacts.npc_mentor.friendLoanBalance += 150;
    expect(engine.getNetWorth()).toBe(beforeLoan);

    // 购买私家车（价 900），净值保持不变
    expect(engine.dispatch({ type: 'BUY_PERSONAL_CAR', carId: 'car_seed_sedan' }).ok).toBe(true);
    expect(engine.getNetWorth()).toBe(beforeLoan);

    // 按揭买老家房（2000 年估值等于购入价），净值保持不变；到 2005 年房价上涨（1.35x）后净值同步上升
    expect(
      engine.dispatch({ type: 'BUY_HOUSING', optionId: 'home_yunxi_walkup', townId: 1001, useMortgage: true }).ok
    ).toBe(true);
    expect(engine.getNetWorth()).toBe(beforeLoan);
    state.calendar.year = 2005;
    expect(engine.getNetWorth()).toBe(beforeLoan + Math.round(18000 * (1.35 - 1)));
  });

  it('按揭月供先扣当月利息再减本金；现金不足时有多少扣多少并顺延剩余期数', () => {
    const state = createInitialState(pack, { seed: 12 });
    state.cash = 20000;
    const engine = new GameEngine(pack, state);
    expect(
      engine.dispatch({ type: 'BUY_HOUSING', optionId: 'home_yunxi_walkup', townId: 1001, useMortgage: true }).ok
    ).toBe(true);
    const housing = state.life.ownedHousing[0];
    const initialPrincipal = housing.remainingPrincipal;
    const initialMonths = housing.remainingMonths;
    const monthlyPayment = housing.monthlyPayment;
    const expectedInterest = Math.round(initialPrincipal * (0.048 / 12));

    // 足额还款一个月
    engine.dispatch({ type: 'WAIT_DAYS', days: 30 });
    expect(housing.remainingPrincipal).toBe(initialPrincipal - (monthlyPayment - expectedInterest));
    expect(housing.remainingMonths).toBe(initialMonths - 1);

    // 现金归零断供一个月：不免债也不减剩余期数
    const principalBeforeShortfall = housing.remainingPrincipal;
    const monthsBeforeShortfall = housing.remainingMonths;
    state.cash = 0;
    engine.dispatch({ type: 'WAIT_DAYS', days: 30 });
    expect(housing.remainingPrincipal).toBe(principalBeforeShortfall);
    expect(housing.remainingMonths).toBe(monthsBeforeShortfall);
  });

  it('拜年短信按发件人每年只发最贴合当年处境且未发过的 1 条', () => {
    const customPack = structuredClone(pack);
    customPack.phoneFeed.push(
      {
        id: 'ny_2000_flagged',
        channel: 'new_year',
        senderId: 'system_press',
        condition: { yearMin: 2000, yearMax: 2000, requiredFlags: ['mentor_helped'] },
        titleZh: '千禧特别拜年',
        bodyZh: '{playerName}，听说你今年帮了陈师傅大忙。',
      },
      {
        id: 'ny_2001_year',
        channel: 'new_year',
        senderId: 'system_press',
        condition: { yearMin: 2001, yearMax: 2001 },
        titleZh: '2001 新春',
        bodyZh: '{playerName}，2001 年跑货顺风。',
      }
    );
    const state = createInitialState(customPack, { seed: 13 });
    state.storyFlags.mentor_helped = true;
    const engine = new GameEngine(customPack, state);

    engine.dispatch({ type: 'WAIT_DAYS', days: 30 }); // 2000-02-01
    const ny2000 = state.phoneInbox.filter((msg) => msg.channel === 'new_year' && msg.sentAt.year === 2000);
    expect(ny2000.map((msg) => msg.templateId)).toEqual(['ny_2000_flagged']);

    engine.dispatch({ type: 'WAIT_DAYS', days: 360 }); // 2001-02-01
    const ny2001 = state.phoneInbox.filter((msg) => msg.channel === 'new_year' && msg.sentAt.year === 2001);
    expect(ny2001.map((msg) => msg.templateId)).toEqual(['ny_2001_year']);

    engine.dispatch({ type: 'WAIT_DAYS', days: 360 }); // 2002-02-01，无专属时退回未发过的通用模板
    const ny2002 = state.phoneInbox.filter((msg) => msg.channel === 'new_year' && msg.sentAt.year === 2002);
    expect(ny2002.map((msg) => msg.templateId)).toEqual(['msg_new_year_hello']);
  });
});
