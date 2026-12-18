import { describe, it, expect } from 'vitest';
import {
  CITY_IDS,
  CITIES,
  GOOD_IDS,
  GOODS,
  PHASE_A,
  ROAD_LINKS,
  getRoadLink,
  type CityId,
} from './balance';
import { dispatchCommand } from './commands';
import {
  availableCapital,
  cityGoodsProfile,
  getRouteQuote,
  marketEpoch,
  nextVehicle,
  order,
  quoteSnapshotKey,
  quoteTrip,
  recommendedDestinations,
  routeBestSummary,
  routeDurationMs,
  vehicleUpgradeForecast,
} from './economy';
import { advanceGame, applyOfflineCatchUp, currentVehicleProgress } from './simulation';
import { createInitialState } from './state';
import {
  BACKUP_SAVE_KEY,
  LEGACY_SAVE_KEY,
  SAVE_KEY,
  backupAndClearSave,
  isGameState,
  loadGame,
  saveGame,
} from './save';

const hour = 3_600_000;

function makeMemoryStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    raw: data,
  };
}

describe('阶段 A V2 · 核心跑商循环与自动巡航', () => {
  it('开局停靠巷口批发城不自动发车；手动发车后抵达目标城真实停靠不瞬移', () => {
    const s = createInitialState(0);
    expect(s.schemaVersion).toBe(2);
    expect(s.vehicle.status).toBe('docked');
    expect(s.vehicle.currentCity).toBe('alley');
    expect(s.vehicle.autopilot).toBeNull();
    expect(currentVehicleProgress(s)).toBe(0);

    // 停靠时推进时间不会自动发车
    advanceGame(s, 120_000);
    expect(s.vehicle.status).toBe('docked');
    expect(s.vehicle.currentCity).toBe('alley');
    expect(s.deliveries).toBe(0);
    expect(s.lifetimeNet).toBe(0);
    expect(s.cash).toBe(PHASE_A.initialCash);
    expect(s.marketTip).not.toBeNull();

    // 手动发车前往潮汐港
    const dispatchRes = dispatchCommand(s, { type: 'dispatch', to: 'tidal', goodId: 'tea-base' });
    expect(dispatchRes.ok).toBe(true);
    expect(s.vehicle.status).toBe('traveling');
    expect(s.vehicle.currentCity).toBe('alley');
    expect(s.vehicle.cargoGoodId).toBe('tea-base');
    expect(s.vehicle.cargoQuantity).toBe(10);
    expect(availableCapital(s)).toBe(PHASE_A.initialCash);

    const dur = s.vehicle.durationMs;
    expect(dur).toBe(routeDurationMs('trike', 'alley', 'tidal'));
    advanceGame(s, dur - 1);
    expect(s.vehicle.status).toBe('traveling');
    expect(currentVehicleProgress(s)).toBeCloseTo((dur - 1) / dur, 4);
    expect(s.deliveries).toBe(0);

    // 抵达进入 arriving，真实停靠潮汐港
    const expectedProfit = s.vehicle.lockedProfit;
    advanceGame(s, 1);
    expect(s.vehicle.status).toBe('arriving');
    expect(currentVehicleProgress(s)).toBe(1);
    expect(s.vehicle.currentCity).toBe('tidal');
    expect(s.vehicle.previousCity).toBe('alley');
    expect(s.deliveries).toBe(1);
    expect(s.lifetimeNet).toBe(expectedProfit);
    expect(s.cash).toBe(PHASE_A.initialCash + expectedProfit);
    expect(s.vehicle.lastDeliveryCity).toBe('tidal');
    expect(s.vehicle.lastDeliveryNet).toBe(expectedProfit);

    // arriving 阶段玩家可零等待直接继续手动发车到玻璃湾
    const nextRes = dispatchCommand(s, {
      type: 'dispatch',
      to: 'glass',
      goodId: 'portable-power',
    });
    expect(nextRes.ok).toBe(true);
    expect(s.vehicle.status).toBe('traveling');
    expect(s.vehicle.route.from).toBe('tidal');
    expect(s.vehicle.route.to).toBe('glass');

    // 若不手动操作，arriving 结束后进入 docked 停靠等待
    advanceGame(s, s.vehicle.durationMs);
    expect(s.vehicle.status).toBe('arriving');
    advanceGame(s, PHASE_A.arrivingDurationMs);
    expect(s.vehicle.status).toBe('docked');
    expect(s.vehicle.currentCity).toBe('glass');
    expect(currentVehicleProgress(s)).toBe(0);
  });

  it('所有线路满饱和仍保留至少 62% 价差，且只扣毛利运营费', () => {
    for (const from of CITY_IDS) {
      for (const to of CITY_IDS) {
        if (from === to) continue;
        for (const good of GOOD_IDS) {
          for (let ms = 0; ms < 180_000; ms += 15_000) {
            const base = getRouteQuote(from, to, good, ms);
            const full = getRouteQuote(from, to, good, ms, 1);
            expect(full.sell - full.buy).toBeGreaterThanOrEqual(
              base.margin * PHASE_A.saturationFloor,
            );
            expect(base.margin).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('支持空车调拨且资金极低时不会卡死', () => {
    const s = createInitialState(0);
    s.cash = 10; // 不足以购买任何货品

    const failedCargo = dispatchCommand(s, { type: 'dispatch', to: 'night', goodId: 'tea-base' });
    expect(failedCargo.ok).toBe(false);
    expect(s.vehicle.status).toBe('docked');

    // 显式空车调拨（goodId: null 或 quantity: 0）
    const emptyRes = dispatchCommand(s, { type: 'dispatch', to: 'night', goodId: null });
    expect(emptyRes.ok).toBe(true);
    expect(s.vehicle.status).toBe('traveling');
    expect(s.vehicle.cargoQuantity).toBe(0);
    expect(s.vehicle.cargoCost).toBe(0);
    expect(s.vehicle.lockedProfit).toBe(0);

    advanceGame(s, s.vehicle.durationMs + PHASE_A.arrivingDurationMs);
    expect(s.vehicle.status).toBe('docked');
    expect(s.vehicle.currentCity).toBe('night');
    expect(s.deliveries).toBe(0); // 空车不计有效送达、不加饱和度
    expect(Object.keys(s.saturation)).toHaveLength(0);

    const emptyQtyZero = dispatchCommand(s, {
      type: 'dispatch',
      to: 'alley',
      goodId: 'night-snacks',
      quantity: 0,
    });
    expect(emptyQtyZero.ok).toBe(true);
    advanceGame(s, s.vehicle.durationMs + PHASE_A.arrivingDurationMs);
    expect(s.vehicle.currentCity).toBe('alley');
    expect(s.cash).toBe(10);
  });

  it('拒绝非法操作：同城发车、未解锁/超支购买巡航、跳级购车与重复建厂', () => {
    const s = createInitialState(0);
    expect(dispatchCommand(s, { type: 'dispatch', to: 'alley', goodId: 'tea-base' }).ok).toBe(
      false,
    );
    expect(dispatchCommand(s, { type: 'purchase-automation', tier: 'shuttle' }).ok).toBe(false);
    expect(dispatchCommand(s, { type: 'purchase-automation', tier: 'loop' }).ok).toBe(false);
    expect(
      dispatchCommand(s, { type: 'set-autopilot', autopilot: { mode: 'shuttle', a: 'alley', b: 'tidal' } })
        .ok,
    ).toBe(false);
    expect(dispatchCommand(s, { type: 'build-factory' }).ok).toBe(false);

    // 保留 PHASE_A.reserve：即使解锁了 L1，现金必须 >= shuttleCost + reserve
    s.progression.shuttleUnlocked = true;
    s.cash = PHASE_A.shuttleCost + PHASE_A.reserve - 1;
    expect(dispatchCommand(s, { type: 'purchase-automation', tier: 'shuttle' }).ok).toBe(false);

    s.cash = 50_000;
    expect(dispatchCommand(s, { type: 'buy-vehicle', tier: 'box-truck' }).ok).toBe(false);
    expect(dispatchCommand(s, { type: 'build-factory' }).ok).toBe(true);
    expect(dispatchCommand(s, { type: 'build-factory' }).ok).toBe(false);
    advanceGame(s, 60_000);
    expect(s.factory.batches).toBe(1);
    expect(s.factory.lifetimeNet).toBeGreaterThan(0);
  });

  it('L0 手动跑满 5 单 / ¥1,200 解锁 L1 副驾往返巡航并启用 A⇄B 自动跑商', () => {
    const s = createInitialState(0);
    const l0Log: Array<{ step: number; from: CityId; to: CityId; timeSec: number; net: number; totalNet: number }> = [];

    for (let i = 1; i <= 5; i++) {
      const from = s.vehicle.currentCity;
      const rec = recommendedDestinations(s)[0];
      const res = dispatchCommand(s, {
        type: 'dispatch',
        to: rec.to,
        goodId: rec.best.goodId,
      });
      expect(res.ok).toBe(true);
      const dur = s.vehicle.durationMs;
      advanceGame(s, dur + PHASE_A.arrivingDurationMs);
      l0Log.push({
        step: i,
        from,
        to: s.vehicle.currentCity,
        timeSec: Math.round(s.simTimeMs / 1000),
        net: s.vehicle.lastDeliveryNet,
        totalNet: s.lifetimeNet,
      });
    }

    console.info('L0 手动前 5 单轨迹:', l0Log);
    expect(s.deliveries).toBe(5);
    expect(s.progression.shuttleUnlocked).toBe(true);
    expect(s.progression.shuttlePurchased).toBe(false);

    // 付费开通 L1
    const buyL1 = dispatchCommand(s, { type: 'purchase-automation', tier: 'shuttle' });
    expect(buyL1.ok).toBe(true);
    expect(s.progression.shuttlePurchased).toBe(true);

    // 启用 shuttle 往返巡航，从当前城出发立即发车并双向来回跑商
    const enableShuttle = dispatchCommand(s, {
      type: 'set-autopilot',
      autopilot: { mode: 'shuttle', a: 'alley', b: 'tidal' },
    });
    expect(enableShuttle.ok).toBe(true);
    expect(s.vehicle.status).toBe('traveling');

    const visitedCities = new Set<CityId>();
    for (let t = 0; t < 6; t++) {
      advanceGame(s, 30_000);
      visitedCities.add(s.vehicle.currentCity);
      if (s.vehicle.previousCity) visitedCities.add(s.vehicle.previousCity);
    }
    expect(visitedCities.has('alley')).toBe(true);
    expect(visitedCities.has('tidal')).toBe(true);
    expect(s.deliveries).toBeGreaterThan(7);

    // 接管回归手动或手动 dispatch 都会清除 autopilot
    expect(dispatchCommand(s, { type: 'take-over' }).ok).toBe(true);
    expect(s.vehicle.autopilot).toBeNull();
    expect(s.vehicle.route.autoCruise).toBe(false);
  });

  it('换微面或达标 ¥4,800 解锁 L2 环线与 smart 智能巡航，且能规避高饱和线路', () => {
    // 路径 A：通过换购微面直接解锁 L2
    const viaVan = createInitialState(0);
    viaVan.cash = 10_000;
    expect(dispatchCommand(viaVan, { type: 'buy-vehicle', tier: 'microvan' }).ok).toBe(true);
    expect(viaVan.progression.loopUnlocked).toBe(true);

    // 路径 B：通过累计净赚达标 ¥4,800 解锁 L2 并购买启用 loop & smart
    const s = createInitialState(0);
    s.cash = 10_000;
    s.progression.shuttleUnlocked = true;
    s.progression.shuttlePurchased = true;
    s.lifetimeNet = 4_800;
    dispatchCommand(s, { type: 'dispatch', to: 'tidal', goodId: 'tea-base' });
    advanceGame(s, s.vehicle.durationMs + PHASE_A.arrivingDurationMs);
    expect(s.progression.loopUnlocked).toBe(true);

    expect(dispatchCommand(s, { type: 'purchase-automation', tier: 'loop' }).ok).toBe(true);
    expect(s.progression.loopPurchased).toBe(true);

    // 启用 3 城环线巡航
    expect(
      dispatchCommand(s, {
        type: 'set-autopilot',
        autopilot: { mode: 'loop', cities: ['alley', 'tidal', 'glass'], index: 0 },
      }).ok,
    ).toBe(true);
    const loopVisits: CityId[] = [];
    for (let i = 0; i < 4; i++) {
      advanceGame(s, s.vehicle.durationMs + PHASE_A.arrivingDurationMs);
      loopVisits.push(s.vehicle.currentCity);
    }
    expect(loopVisits).toEqual(['alley', 'tidal', 'glass', 'alley']);

    // 验证 smart 自动规避高饱和线路
    const smartState = createInitialState(0);
    smartState.cash = 20_000;
    smartState.progression = {
      shuttleUnlocked: true,
      shuttlePurchased: true,
      loopUnlocked: true,
      loopPurchased: true,
    };
    // 人为把 alley->tidal 与 alley->night 全货品拉满饱和，保留 alley->glass 0 饱和
    for (const goodId of GOOD_IDS) {
      smartState.saturation[`alley:tidal:${goodId}`] = 1;
      smartState.saturation[`alley:night:${goodId}`] = 1;
    }
    expect(dispatchCommand(smartState, { type: 'set-autopilot', autopilot: { mode: 'smart' } }).ok).toBe(
      true,
    );
    expect(smartState.vehicle.route.to).toBe('glass');

    // 在 arriving 阶段手动 dispatch 会零等待发车并清除原巡航
    advanceGame(smartState, smartState.vehicle.durationMs);
    expect(smartState.vehicle.status).toBe('arriving');
    expect(smartState.vehicle.autopilot).toEqual({ mode: 'smart' });
    const target = smartState.vehicle.currentCity === 'alley' ? 'night' : 'alley';
    expect(dispatchCommand(smartState, { type: 'dispatch', to: target, goodId: 'tea-base' }).ok).toBe(
      true,
    );
    expect(smartState.vehicle.status).toBe('traveling');
    expect(smartState.vehicle.autopilot).toBeNull();
    expect(smartState.vehicle.route.autoCruise).toBe(false);
  });

  it('变帧推进与整段推进一致，且随行货讯按停靠/在途分别处理', () => {
    const a = createInitialState(0);
    const b = createInitialState(0);
    a.progression.shuttleUnlocked = b.progression.shuttleUnlocked = true;
    a.progression.shuttlePurchased = b.progression.shuttlePurchased = true;
    dispatchCommand(a, {
      type: 'set-autopilot',
      autopilot: { mode: 'shuttle', a: 'alley', b: 'tidal' },
    });
    dispatchCommand(b, {
      type: 'set-autopilot',
      autopilot: { mode: 'shuttle', a: 'alley', b: 'tidal' },
    });

    advanceGame(a, 480_000);
    for (let t = 0; t < 480_000; t += 739) {
      advanceGame(b, Math.min(739, 480_000 - t));
      if (b.marketTip) dispatchCommand(b, { type: 'dismiss-event' });
    }
    expect(a.lifetimeNet).toBe(b.lifetimeNet);
    expect(a.vehicle).toEqual(b.vehicle);
    expect(a.cash).toBe(b.cash);

    // 停靠在他城先带最优货去货源地；停靠在货源地直接装该货；在途返回友好提示不抢控
    const evState = createInitialState(0);
    advanceGame(evState, PHASE_A.eventIntervalMs); // t=120s: blind-boxes (origin: night)
    expect(evState.marketTip?.goodId).toBe('blind-boxes');
    const goOrigin = dispatchCommand(evState, { type: 'follow-event' });
    expect(goOrigin.ok).toBe(true);
    expect(evState.vehicle.status).toBe('traveling');
    expect(evState.vehicle.route.to).toBe('night');
    expect(evState.marketTip).toBeNull();

    // 抵达夜市并停靠；快进到 t=240s 之前发车，验证在途触发货讯时不强行抢控
    advanceGame(evState, PHASE_A.eventIntervalMs - 10_000); // t=230s
    expect(evState.vehicle.status).toBe('docked');
    expect(evState.vehicle.currentCity).toBe('night');
    expect(dispatchCommand(evState, { type: 'dispatch', to: 'tidal', goodId: 'night-snacks' }).ok).toBe(
      true,
    );
    advanceGame(evState, 10_000); // t=240s, 仍在途且生成新货讯
    expect(evState.vehicle.status).toBe('traveling');
    expect(evState.marketTip).not.toBeNull();
    expect(dispatchCommand(evState, { type: 'follow-event' }).ok).toBe(false);

    // 到站后等待至货源地匹配的货讯（t=600s -> slot 5: night-snacks, origin: night）
    advanceGame(evState, 5 * PHASE_A.eventIntervalMs - evState.simTimeMs);
    expect(evState.vehicle.status).toBe('docked');
    expect(evState.vehicle.currentCity).toBe('tidal');
    // 调拨回夜市再看停靠货源地直接装该货发车
    dispatchCommand(evState, { type: 'dispatch', to: 'night', goodId: 'reclaimed-cells' });
    advanceGame(evState, 6 * PHASE_A.eventIntervalMs - evState.simTimeMs); // t=720s -> slot 6: portable-power; t=600s was slot 5
    // 直接验证 slot 7 (t=840s -> compute-chips, origin: glass) 或先去 glass
    dispatchCommand(evState, { type: 'dispatch', to: 'glass', goodId: 'blind-boxes' });
    advanceGame(evState, 7 * PHASE_A.eventIntervalMs - evState.simTimeMs); // t=840s -> compute-chips (origin: glass)
    expect(evState.vehicle.currentCity).toBe('glass');
    expect(evState.marketTip?.goodId).toBe('compute-chips');
    const directLoad = dispatchCommand(evState, { type: 'follow-event' });
    expect(directLoad.ok).toBe(true);
    expect(evState.vehicle.cargoGoodId).toBe('compute-chips');
    expect(evState.vehicle.route.to).toBe(GOODS['compute-chips'].destinations[0]);
  });

  it('离线补算边界：L0 未开巡航只完成当前在途一单即停靠；L1/L2 巡航 12h@75% 封顶且不吞本金', () => {
    // 1. L0 停靠状态离线：0 收益
    const dockedOffline = createInitialState(0);
    const dockedReceipt = applyOfflineCatchUp(dockedOffline, 4 * hour);
    expect(dockedReceipt.netEarned).toBe(0);
    expect(dockedOffline.deliveries).toBe(0);
    expect(dockedOffline.vehicle.status).toBe('docked');

    // 2. L0 在途状态离线：只完成这一单按 75% 结算后停靠目标城，不继续自动跑
    const inTransitOffline = createInitialState(0);
    dispatchCommand(inTransitOffline, { type: 'dispatch', to: 'tidal', goodId: 'tea-base' });
    const locked = inTransitOffline.vehicle.lockedProfit;
    const expectedOfflineNet = Math.floor(locked * PHASE_A.offlineEfficiency);
    const oneTripReceipt = applyOfflineCatchUp(inTransitOffline, 4 * hour);
    expect(oneTripReceipt.netEarned).toBe(expectedOfflineNet);
    expect(inTransitOffline.deliveries).toBe(1);
    expect(inTransitOffline.vehicle.status).toBe('docked');
    expect(inTransitOffline.vehicle.currentCity).toBe('tidal');
    expect(availableCapital(inTransitOffline)).toBe(PHASE_A.initialCash + expectedOfflineNet);

    // 3. L1/L2 开启巡航离线：12h 封顶 & 重复加载不重复结算
    const store = makeMemoryStorage();
    const autoState = createInitialState(0);
    autoState.progression = {
      shuttleUnlocked: true,
      shuttlePurchased: true,
      loopUnlocked: true,
      loopPurchased: true,
    };
    dispatchCommand(autoState, { type: 'set-autopilot', autopilot: { mode: 'smart' } });
    saveGame(store, autoState);

    const t0 = performance.now();
    const first = loadGame(store, 15 * hour);
    const elapsedCalcMs = performance.now() - t0;
    expect(elapsedCalcMs).toBeLessThan(200);
    expect(first.receipt?.capped).toBe(true);
    expect(first.receipt?.appliedMs).toBe(12 * hour);
    expect(first.receipt!.netEarned).toBeGreaterThan(5_000);
    expect(first.state.marketTip).toBeNull();
    expect(isGameState(first.state)).toBe(true);

    const next = loadGame(store, 15 * hour);
    expect(next.receipt).toBeNull();
    expect(next.state).toEqual(first.state);
    expect(applyOfflineCatchUp(next.state, 14 * hour).netEarned).toBe(0);
    expect(next.state.lastTickAt).toBe(15 * hour);
  });

  it('v2 存档严格校验与 v1 旧存档无损迁移到 v2', () => {
    // 损坏 v2 存档恢复
    const badV2 = makeMemoryStorage({ [SAVE_KEY]: '{"schemaVersion":2}' });
    expect(loadGame(badV2, 1000).recovered).toBe(true);

    // 损坏 v1 存档恢复
    const badV1 = makeMemoryStorage({ [LEGACY_SAVE_KEY]: '{"schemaVersion":1}' });
    expect(loadGame(badV1, 1000).recovered).toBe(true);

    // 合法 v1 旧存档：在途 cargoCost=560，cash=4000，deliveries=6，lifetimeNet=1500，tier='microvan'
    const v1Save = {
      schemaVersion: 1,
      cash: 4_000,
      lifetimeNet: 1_500,
      simTimeMs: 300_000,
      lastTickAt: 100_000,
      deliveries: 6,
      factory: { built: false, progressMs: 0, batches: 0, lifetimeNet: 0 },
      vehicle: {
        id: 'night-runner-01',
        tier: 'microvan',
        route: { from: 'alley', to: 'glass', goodId: 'data-cables', autoCruise: true },
        pendingRoute: null,
        progressMs: 12_000,
        cargoQuantity: 10,
        cargoCost: 560,
        cargoUnitPrice: 56,
        lockedProfit: 450,
        durationMs: routeDurationMs('microvan', 'alley', 'glass'),
        waitingForFunds: false,
        deliveries: 6,
      },
      saturation: { 'alley:glass:data-cables': 0.25 },
      marketTip: null,
      feed: [{ id: 1, atMs: 0, kind: 'system', text: '旧存档记录' }],
      nextId: 5,
    };

    const legacyStore = makeMemoryStorage({ [LEGACY_SAVE_KEY]: JSON.stringify(v1Save) });
    const migrated = loadGame(legacyStore, 100_000);
    expect(migrated.recovered).toBe(false);
    expect(migrated.state.schemaVersion).toBe(2);
    expect(migrated.state.cash).toBe(4_560); // 退回旧货款 560
    expect(migrated.state.vehicle.status).toBe('docked');
    expect(migrated.state.vehicle.currentCity).toBe('alley');
    expect(migrated.state.vehicle.tier).toBe('microvan');
    expect(migrated.state.progression.shuttleUnlocked).toBe(true); // deliveries 6 >= 5
    expect(migrated.state.progression.loopUnlocked).toBe(true); // tier !== 'trike'
    expect(migrated.state.progression.shuttlePurchased).toBe(false);
    expect(migrated.state.progression.loopPurchased).toBe(false);
    expect(isGameState(migrated.state)).toBe(true);
    expect(legacyStore.getItem(SAVE_KEY)).not.toBeNull();
  });

  it('quoteTrip、recommendedDestinations、routeBestSummary、cityGoodsProfile 与路网拓扑正确', () => {
    expect(ROAD_LINKS).toHaveLength(6);
    for (const cityId of CITY_IDS) {
      const city = CITIES[cityId];
      expect(city.tag.length).toBeGreaterThan(0);
      const profile = cityGoodsProfile(cityId);
      expect(profile.origins).toHaveLength(2);
      expect(profile.demands).toHaveLength(4);
      for (const to of CITY_IDS) {
        const ab = getRoadLink(cityId, to);
        const ba = getRoadLink(to, cityId);
        expect(ab.distanceFactor).toBe(ba.distanceFactor);
      }
    }

    const s = createInitialState(0);
    const recs = recommendedDestinations(s);
    expect(recs).toHaveLength(3);
    expect(recs[0].best.netPerMin).toBeGreaterThanOrEqual(recs[1].best.netPerMin);
    expect(recs[1].best.netPerMin).toBeGreaterThanOrEqual(recs[2].best.netPerMin);

    const trip = quoteTrip(s, 'glass');
    expect(trip.from).toBe('alley');
    expect(trip.goods).toHaveLength(8);
    expect(trip.best).toEqual(trip.goods[0]);
    expect(trip.goods[0].net).toBeGreaterThanOrEqual(trip.goods[1].net);

    const summary = routeBestSummary(s, 'tidal', 'glass');
    const expectedOffer = order(s, {
      from: 'tidal',
      to: 'glass',
      goodId: summary.goodId,
      autoCruise: true,
    });
    expect(summary.net).toBe(expectedOffer.net);
    expect(summary.netPerMin).toBe(expectedOffer.netPerMin);
  });

  for (const mode of ['shuttle', 'smart'] as const) {
    it(`L1/L2 挂机经济曲线（${mode}）15 / 60 / 180 分钟`, () => {
      const s = createInitialState(0);
      s.progression.shuttleUnlocked = true;
      s.progression.shuttlePurchased = true;
      if (mode === 'smart') {
        s.progression.loopUnlocked = true;
        s.progression.loopPurchased = true;
      }

      const plan =
        mode === 'shuttle'
          ? ({ mode: 'shuttle', a: 'alley', b: 'tidal' } as const)
          : ({ mode: 'smart' } as const);
      expect(dispatchCommand(s, { type: 'set-autopilot', autopilot: plan }).ok).toBe(true);

      let spent = 0;
      for (let t = 1; t <= 180 * 6; t++) {
        advanceGame(s, 10_000);
        if (mode === 'smart') {
          const next = nextVehicle(s);
          if (
            next &&
            next.id !== 'trike' &&
            dispatchCommand(s, { type: 'buy-vehicle', tier: next.id }).ok
          ) {
            spent += next.price;
          }
          if (!s.factory.built && dispatchCommand(s, { type: 'build-factory' }).ok) {
            spent += PHASE_A.factoryCost;
          }
        }
        expect(s.cash).toBeGreaterThanOrEqual(0);
        expect(availableCapital(s) + spent).toBe(PHASE_A.initialCash + s.lifetimeNet);
        if ([15, 60, 180].includes(t / 6)) {
          console.info(
            `[${mode}]`,
            t / 6,
            '分钟',
            s.deliveries,
            '单，净赚',
            s.lifetimeNet,
            '车型',
            s.vehicle.tier,
            '工坊',
            s.factory.batches,
            '批',
          );
          expect(isGameState(s)).toBe(true);
          expect(s.lifetimeNet).toBeLessThan((t / 6) * 6_500);
          expect(s.lifetimeNet).toBeGreaterThan(2_000);
        }
      }
    });
  }

  it('统一离散行情拍点：同一周期内地图/调度/实际锁单报价 100% 一致', () => {
    const s = createInitialState(0);
    const snap0 = quoteSnapshotKey(s);
    const rec0 = recommendedDestinations(s)[0];
    const trip0 = quoteTrip(s, rec0.to);

    // 周期内推进 7.5 秒（仍在同一 12s 拍点内）
    advanceGame(s, 7_500);
    expect(marketEpoch(s.simTimeMs)).toBe(0);
    expect(quoteSnapshotKey(s)).toBe(snap0);

    const recMid = recommendedDestinations(s)[0];
    const tripMid = quoteTrip(s, rec0.to);
    expect(recMid.best.net).toBe(rec0.best.net);
    expect(tripMid.best.net).toBe(trip0.best.net);

    // 实际发车锁定利润与画面报价一分不差
    const res = dispatchCommand(s, { type: 'dispatch', to: rec0.to, goodId: rec0.best.goodId });
    expect(res.ok).toBe(true);
    expect(s.vehicle.lockedProfit).toBe(rec0.best.net);
  });

  it('一键雇佣副驾并开启当前往返 + 在途购车到站交接 + 周转金预测 + 备份清档', () => {
    // 1. 雇佣副驾并立即开启往返（无需二次点击）
    const s = createInitialState(0);
    s.progression.shuttleUnlocked = true;
    const hire = dispatchCommand(s, {
      type: 'purchase-automation',
      tier: 'shuttle',
      autoStart: { mode: 'shuttle', a: 'alley', b: 'night' },
    });
    expect(hire.ok).toBe(true);
    expect(s.progression.shuttlePurchased).toBe(true);
    expect(s.vehicle.autopilot).toEqual({ mode: 'shuttle', a: 'alley', b: 'night' });
    expect(s.vehicle.status).toBe('traveling');
    expect(s.vehicle.route.to).toBe('night');

    // 2. 在途周转金预测与到站交车
    s.cash = 6_643;
    const fc = vehicleUpgradeForecast(s);
    expect(fc).not.toBeNull();
    expect(fc!.nextTier).toBe('microvan');
    expect(fc!.cashAfter).toBe(443);
    expect(fc!.deliversOnArrival).toBe(true);
    expect(fc!.expectedLoadQty).toBeGreaterThan(0);
    expect(fc!.recommendedWorkingCapital).toBe(fc!.sampleBuyPrice * fc!.nextCapacity);

    const buyInTransit = dispatchCommand(s, { type: 'buy-vehicle', tier: 'microvan' });
    expect(buyInTransit.ok).toBe(true);
    expect(s.vehicle.tier).toBe('trike'); // 在途保持原车
    expect(s.vehicle.pendingTier).toBe('microvan'); // 预订待交接
    expect(isGameState(s)).toBe(true);
    expect(dispatchCommand(s, { type: 'buy-vehicle', tier: 'box-truck' }).ok).toBe(false);

    // 本趟到站自动完成交车换装
    advanceGame(s, s.vehicle.durationMs);
    expect(s.vehicle.tier).toBe('microvan');
    expect(s.vehicle.pendingTier).toBeNull();

    // 3. 安全备份并清档
    const mem = makeMemoryStorage();
    saveGame(mem, s);
    expect(mem.getItem(SAVE_KEY)).not.toBeNull();
    expect(backupAndClearSave(mem, s, 999_999)).toBe(true);
    expect(mem.getItem(SAVE_KEY)).toBeNull();
    expect(mem.getItem(BACKUP_SAVE_KEY)).toContain('"backedUpAt":999999');
  });
});
