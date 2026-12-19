import { describe, it, expect } from 'vitest';
import {
  CITY_IDS,
  CITIES,
  GOOD_IDS,
  GOODS,
  PHASE_A,
  PHASE_B,
  ROAD_LINKS,
  ROCKET_STAGES,
  ROCKET_STAGE_SPECS,
  ROOM_ITEMS,
  ROOM_SLOTS,
  STOCK_IDS,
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
import {
  computeStockSignalScore,
  getIndustrialValuation,
  getRocketStatus,
  getRoomItemLockReason,
  getRoomItemsBySlot,
  getStockQuote,
  getStockQuotes,
  getStockSignalBreakdown,
  isStocksUnlocked,
  newsRampProgress,
  rocketPhaseDurationMs,
  stockTradeFee,
  triggerStockNews,
} from './phaseB';
import { advanceGame, applyOfflineCatchUp, currentVehicleProgress } from './simulation';
import { createInitialState } from './state';
import {
  BACKUP_SAVE_KEY,
  LEGACY_SAVE_KEY,
  LEGACY_V2_SAVE_KEY,
  SAVE_KEY,
  backupAndClearSave,
  exportSaveJson,
  importSaveJson,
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
    expect(s.schemaVersion).toBe(3);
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
    expect(migrated.state.schemaVersion).toBe(3);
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

describe('阶段 B · 实业联动股票、个人小屋、可回收火箭与 v3 存档导入导出', () => {
  it('股票：建厂解锁、生产力锚定 20% 硬上限、本金隔离、手续费与离线不平仓', () => {
    const s = createInitialState(0);
    s.cash = 50_000;
    // 建厂前锁定盘口
    expect(isStocksUnlocked(s)).toBe(false);
    expect(dispatchCommand(s, { type: 'buy-stock', stockId: 'bay-logistics', shares: 1 }).ok).toBe(false);

    s.factory.built = true;
    expect(isStocksUnlocked(s)).toBe(true);
    const val0 = getIndustrialValuation(s);
    expect(val0.productive).toBe(PHASE_A.factoryCost);
    expect(val0.capBase).toBe(val0.productive + Math.min(s.cash, Math.floor(0.5 * val0.productive)));
    expect(val0.total).toBe(50_000 + PHASE_A.factoryCost);
    expect(val0.stockCap).toBe(Math.floor(val0.capBase * PHASE_B.stockCapRatio));
    expect(val0.capRatio).toBe(0.2);

    // 拒绝非法买卖
    expect(dispatchCommand(s, { type: 'buy-stock', stockId: 'bay-logistics', shares: 0 }).ok).toBe(false);
    expect(dispatchCommand(s, { type: 'buy-stock', stockId: 'bay-logistics', shares: 1.5 }).ok).toBe(false);
    expect(dispatchCommand(s, { type: 'sell-stock', stockId: 'bay-logistics', shares: 1 }).ok).toBe(false);

    // 买满上限
    const quote = getStockQuote(s, 'bay-logistics');
    expect(quote.unlocked).toBe(true);
    expect(quote.maxBuyableShares).toBeGreaterThan(0);
    const overRes = dispatchCommand(s, {
      type: 'buy-stock',
      stockId: 'bay-logistics',
      shares: quote.maxBuyableShares + 1,
    });
    expect(overRes.ok).toBe(false);

    const buyRes = dispatchCommand(s, {
      type: 'buy-stock',
      stockId: 'bay-logistics',
      shares: quote.maxBuyableShares,
    });
    expect(buyRes.ok).toBe(true);

    // 买入后持仓成本仍严格 <= 交易后实业估值 20%
    const valAfter = getIndustrialValuation(s);
    expect(valAfter.stockInvested).toBeLessThanOrEqual(valAfter.stockCap);
    expect(s.cash).toBeGreaterThanOrEqual(PHASE_A.reserve);
    expect(s.stocks.lifetimeFees).toBe(stockTradeFee(quote.maxBuyableShares * quote.price));

    // 再多买 1 股星穹动力也应被总仓位上限拦截
    expect(dispatchCommand(s, { type: 'buy-stock', stockId: 'aero-dynamics', shares: 1 }).ok).toBe(false);

    // 离线 12 小时补算：绝不自动平仓、不产生交易与新闻
    const sharesBefore = s.stocks.positions['bay-logistics'].shares;
    const basisBefore = s.stocks.positions['bay-logistics'].costBasis;
    const realizedBefore = s.stocks.realizedPnl;
    const newsBefore = s.stocks.news;
    const receipt = applyOfflineCatchUp(s, 12 * hour);
    expect(receipt.capped).toBe(false);
    expect(s.stocks.positions['bay-logistics'].shares).toBe(sharesBefore);
    expect(s.stocks.positions['bay-logistics'].costBasis).toBe(basisBefore);
    expect(s.stocks.realizedPnl).toBe(realizedBefore);
    expect(s.stocks.news).toEqual(newsBefore);
    expect(isGameState(s)).toBe(true);

    // 卖出部分与全部，账面成本与已实现盈亏精确闭合
    const half = Math.floor(sharesBefore / 2);
    expect(dispatchCommand(s, { type: 'sell-stock', stockId: 'bay-logistics', shares: half }).ok).toBe(true);
    expect(s.stocks.positions['bay-logistics'].shares).toBe(sharesBefore - half);
    expect(
      dispatchCommand(s, {
        type: 'sell-stock',
        stockId: 'bay-logistics',
        shares: sharesBefore - half,
      }).ok,
    ).toBe(true);
    expect(s.stocks.positions['bay-logistics'].shares).toBe(0);
    expect(s.stocks.positions['bay-logistics'].costBasis).toBe(0);
    expect(s.stocks.positions['bay-logistics'].avgCost).toBe(0);
    expect(isGameState(s)).toBe(true);
  });

  it('股票情报发酵机制：4 拍线性发酵 + 信号明细与总分精确一致', () => {
    const s = createInitialState(0);
    s.factory.built = true;
    s.deliveries = 30;
    s.factory.batches = 20;
    s.simTimeMs = 120_000;
    triggerStockNews(s, 'aero-dynamics', 0.08, '测试利好新闻');

    // 第 0 拍：尚未计入（给情报买家低位上车窗口）
    expect(newsRampProgress(s, 'aero-dynamics')).toBe(0);
    const q0 = getStockQuote(s, 'aero-dynamics');
    expect(q0.newsRampSteps).toBe(0);
    expect(q0.newsRampTotalSteps).toBe(4);
    expect(q0.signalScore).toBe(
      Number(getStockSignalBreakdown(s, 'aero-dynamics').reduce((a, b) => a + b.value, 0).toFixed(4)),
    );

    // 推进 2 拍（24s）：发酵一半
    advanceGame(s, 24_000);
    expect(newsRampProgress(s, 'aero-dynamics')).toBeCloseTo(0.5, 4);
    const q2 = getStockQuote(s, 'aero-dynamics');
    expect(q2.newsRampSteps).toBe(2);
    expect(q2.price).toBeGreaterThanOrEqual(q0.price);

    // 再推进 2 拍（48s 总计）：完全发酵到位
    advanceGame(s, 24_000);
    expect(newsRampProgress(s, 'aero-dynamics')).toBe(1);
    const q4 = getStockQuote(s, 'aero-dynamics');
    expect(q4.newsRampSteps).toBe(4);
    expect(q4.signalScore).toBe(
      Number(q4.signalBreakdown.reduce((a, b) => a + b.value, 0).toFixed(4)),
    );
    expect(q4.signalScore).toBeCloseTo(computeStockSignalScore(s, 'aero-dynamics'), 4);
  });

  it('股票信号联动：建厂与火箭发射显著正向驱动星穹动力价格', () => {
    const s = createInitialState(0);
    s.cash = 300_000;
    const beforeFactory = getStockQuote(s, 'aero-dynamics').price;
    expect(dispatchCommand(s, { type: 'build-factory' }).ok).toBe(true);
    const afterFactory = getStockQuote(s, 'aero-dynamics').price;
    expect(afterFactory).toBeGreaterThan(beforeFactory);

    s.deliveries = 95;
    s.factory.batches = 40;
    expect(dispatchCommand(s, { type: 'advance-rocket-stage', stage: 'pad' }).ok).toBe(true);
    expect(dispatchCommand(s, { type: 'advance-rocket-stage', stage: 'vehicle' }).ok).toBe(true);
    expect(dispatchCommand(s, { type: 'advance-rocket-stage', stage: 'fueling' }).ok).toBe(true);
    const beforeLaunch = getStockQuote(s, 'aero-dynamics').price;
    expect(dispatchCommand(s, { type: 'launch-rocket' }).ok).toBe(true);
    advanceGame(
      s,
      rocketPhaseDurationMs('countdown') +
        rocketPhaseDurationMs('launching') +
        rocketPhaseDurationMs('landing'),
    );
    const afterLaunch = getStockQuote(s, 'aero-dynamics').price;
    expect(afterLaunch).toBeGreaterThan(beforeLaunch);
    expect(getStockQuotes(s)).toHaveLength(2);
  });

  it('防反客为主回归：知情策略达标正反馈 (>=3%)、盲猜波动无利 (<=1%)、火箭占比 <=20%', () => {
    const calcRocketNet = (s: ReturnType<typeof createInitialState>) =>
      s.rocket.lifetimeRewards -
      (s.rocket.launches > 1 ? (s.rocket.launches - 1) * PHASE_B.rocketRelaunchCost : 0);

    const runScenario = (strategy: 'informed' | 'blind') => {
      const s = createInitialState(0);
      s.progression = {
        shuttleUnlocked: true,
        shuttlePurchased: true,
        loopUnlocked: true,
        loopPurchased: true,
      };
      dispatchCommand(s, { type: 'set-autopilot', autopilot: { mode: 'smart' } });
      const snaps = new Map<
        number,
        { industrialNet: number; tradeFactoryNet: number; rocketNet: number; stockPnl: number }
      >();

      for (let t = 1; t <= 180 * 6; t++) {
        advanceGame(s, 10_000);
        const next = nextVehicle(s);
        if (next && next.id !== 'trike') dispatchCommand(s, { type: 'buy-vehicle', tier: next.id });
        if (!s.factory.built) dispatchCommand(s, { type: 'build-factory' });
        if (s.rocket.unlocked && getRocketStatus(s).nextStage) {
          dispatchCommand(s, { type: 'advance-rocket-stage' });
        }
        if (getRocketStatus(s).canLaunch) {
          dispatchCommand(s, { type: 'launch-rocket' });
        }

        if (isStocksUnlocked(s)) {
          if (strategy === 'informed') {
            for (const stockId of STOCK_IDS) {
              const q = getStockQuote(s, stockId);
              if (
                q.sharesOwned > 0 &&
                (q.activeNews === null || q.newsRampProgress >= 1 || q.newsRemainingMs <= 12_000)
              ) {
                dispatchCommand(s, { type: 'sell-stock', stockId, shares: q.sharesOwned });
              } else if (
                q.sharesOwned === 0 &&
                q.activeNews !== null &&
                q.activeNews.impact >= 0.04 &&
                q.newsRampProgress < 0.3 &&
                q.maxBuyableShares > 0
              ) {
                dispatchCommand(s, { type: 'buy-stock', stockId, shares: q.maxBuyableShares });
              }
            }
          } else {
            // 盲猜波段策略：完全无视新闻，仅看价格相对于基准价的偏离
            for (const stockId of STOCK_IDS) {
              const q = getStockQuote(s, stockId);
              if (q.sharesOwned > 0 && q.price >= q.basePrice * 1.03) {
                dispatchCommand(s, { type: 'sell-stock', stockId, shares: q.sharesOwned });
              } else if (
                q.sharesOwned === 0 &&
                q.maxBuyableShares > 0 &&
                q.price <= q.basePrice * 0.98
              ) {
                dispatchCommand(s, { type: 'buy-stock', stockId, shares: q.maxBuyableShares });
              }
            }
          }
        }

        expect(s.cash).toBeGreaterThanOrEqual(0);
        expect(isGameState(s)).toBe(true);

        const min = t / 6;
        if ([15, 60, 120, 180].includes(min)) {
          const rocketNet = calcRocketNet(s);
          const tradeFactoryNet = s.lifetimeNet - rocketNet;
          const unrealized = STOCK_IDS.reduce(
            (sum, id) => sum + getStockQuote(s, id).unrealizedPnl,
            0,
          );
          const stockPnl = s.stocks.realizedPnl + unrealized;
          snaps.set(min, { industrialNet: s.lifetimeNet, tradeFactoryNet, rocketNet, stockPnl });
        }
      }
      return { s, snaps };
    };

    const informed = runScenario('informed');
    const blind = runScenario('blind');

    for (const min of [15, 60, 120, 180]) {
      const inf = informed.snaps.get(min)!;
      const bld = blind.snaps.get(min)!;
      console.info(
        `[balance] ${min}m tf=${inf.tradeFactoryNet}, rocket=${inf.rocketNet} (${((inf.rocketNet / Math.max(1, inf.industrialNet)) * 100).toFixed(1)}%), informedStock=${inf.stockPnl} (${((inf.stockPnl / Math.max(1, inf.tradeFactoryNet)) * 100).toFixed(1)}%), blindStock=${bld.stockPnl} (${((bld.stockPnl / Math.max(1, bld.tradeFactoryNet)) * 100).toFixed(1)}%), launches=${informed.s.rocket.launches}`,
      );
      expect(inf.stockPnl).toBeLessThan(inf.tradeFactoryNet * 0.25);
    }

    const inf180 = informed.snaps.get(180)!;
    const bld180 = blind.snaps.get(180)!;
    // 火箭净利占比 <= 20%
    expect(inf180.rocketNet).toBeLessThanOrEqual(inf180.industrialNet * 0.2);
    // 知情玩家在 180m 时代二周期获得真实正向回报（>= 3%）
    expect(inf180.stockPnl).toBeGreaterThanOrEqual(inf180.tradeFactoryNet * 0.03);
    // 盲猜波段无显著套利空间（<= 1%）
    expect(bld180.stockPnl).toBeLessThanOrEqual(bld180.tradeFactoryNet * 0.01);
    expect(informed.s.rocket.launches).toBeGreaterThanOrEqual(1);
    expect(informed.s.rocket.launches).toBeLessThanOrEqual(16);
  });

  it('个人空间与穿搭：5 槽位购置、穿戴切换、里程碑解锁门槛与实业估值计入', () => {
    const s = createInitialState(0);
    for (const slot of ROOM_SLOTS) {
      const items = getRoomItemsBySlot(slot);
      expect(items.length).toBeGreaterThanOrEqual(3);
      expect(items[0].tier).toBe(0);
      expect(items[0].price).toBe(0);
      expect(s.room.owned).toContain(items[0].id);
      expect(s.room.equipped[slot]).toBe(items[0].id);
    }

    const deskUpgrade = ROOM_ITEMS.find((i) => i.id === 'desk-dual')!;
    // 资金不足拒绝购买（需保留 reserve）
    expect(dispatchCommand(s, { type: 'buy-room-item', itemId: deskUpgrade.id }).ok).toBe(false);
    // 未拥有禁止装备
    expect(
      dispatchCommand(s, { type: 'equip-room-item', slot: 'desk', itemId: deskUpgrade.id }).ok,
    ).toBe(false);

    s.cash = 200_000;
    // 里程碑门槛拦截：工坊/发射坪/加注/首飞
    const founder = ROOM_ITEMS.find((i) => i.id === 'outfit-founder')!;
    const suite = ROOM_ITEMS.find((i) => i.id === 'wall-suite')!;
    const holo = ROOM_ITEMS.find((i) => i.id === 'desk-holo')!;
    const flight = ROOM_ITEMS.find((i) => i.id === 'outfit-flight')!;
    const museum = ROOM_ITEMS.find((i) => i.id === 'display-museum')!;
    expect(getRoomItemLockReason(s, founder)).toContain('工坊');
    expect(dispatchCommand(s, { type: 'buy-room-item', itemId: founder.id }).ok).toBe(false);
    expect(getRoomItemLockReason(s, suite)).toContain('发射坪');
    expect(getRoomItemLockReason(s, holo)).toContain('燃料加注');
    expect(getRoomItemLockReason(s, flight)).toContain('首飞回收');
    expect(getRoomItemLockReason(s, museum)).toContain('首飞回收');

    s.factory.built = true;
    expect(getRoomItemLockReason(s, founder)).toBeNull();
    expect(dispatchCommand(s, { type: 'buy-room-item', itemId: founder.id }).ok).toBe(true);

    s.rocket.stages.pad = true;
    expect(getRoomItemLockReason(s, suite)).toBeNull();
    s.rocket.stages.fueling = true;
    expect(getRoomItemLockReason(s, holo)).toBeNull();
    s.rocket.launches = 1;
    expect(getRoomItemLockReason(s, flight)).toBeNull();
    expect(getRoomItemLockReason(s, museum)).toBeNull();

    const valBefore = getIndustrialValuation(s).total;
    const capBaseBefore = getIndustrialValuation(s).capBase;
    const buyRes = dispatchCommand(s, { type: 'buy-room-item', itemId: deskUpgrade.id });
    expect(buyRes.ok).toBe(true);
    expect(s.room.equipped.desk).toBe('desk-dual');
    expect(s.room.lifetimeSpent).toBe(founder.price + deskUpgrade.price);
    expect(getIndustrialValuation(s).total).toBe(valBefore); // 现金转为小屋资产，展示总估值守恒
    expect(getIndustrialValuation(s).capBase).toBeLessThanOrEqual(capBaseBefore); // 小屋消费不抬高股票额度

    // 重复购买拒绝
    expect(dispatchCommand(s, { type: 'buy-room-item', itemId: deskUpgrade.id }).ok).toBe(false);
    // 槽位不匹配拒绝装备
    expect(
      dispatchCommand(s, { type: 'equip-room-item', slot: 'outfit', itemId: 'desk-dual' }).ok,
    ).toBe(false);
    // 可切回默认物品再切回来
    expect(
      dispatchCommand(s, { type: 'equip-room-item', slot: 'desk', itemId: 'desk-folding' }).ok,
    ).toBe(true);
    expect(s.room.equipped.desk).toBe('desk-folding');
    expect(
      dispatchCommand(s, { type: 'equip-room-item', slot: 'desk', itemId: 'desk-dual' }).ok,
    ).toBe(true);
    expect(s.room.equipped.desk).toBe('desk-dual');
    expect(isGameState(s)).toBe(true);
  });

  it('可回收火箭：3 阶段顺序建造、梯度门槛、发射/回收状态机与不重置时代一资产', () => {
    const s = createInitialState(0);
    s.cash = 300_000;

    // 建厂前锁定
    expect(getRocketStatus(s).unlocked).toBe(false);
    expect(dispatchCommand(s, { type: 'advance-rocket-stage' }).ok).toBe(false);
    expect(dispatchCommand(s, { type: 'launch-rocket' }).ok).toBe(false);

    // 建厂后解锁，但未达货运/工坊批次门槛不能建
    expect(dispatchCommand(s, { type: 'build-factory' }).ok).toBe(true);
    expect(getRocketStatus(s).unlocked).toBe(true);
    expect(dispatchCommand(s, { type: 'advance-rocket-stage', stage: 'pad' }).ok).toBe(false);

    // 购入箱式货车并模拟已有时代一资产
    expect(dispatchCommand(s, { type: 'buy-vehicle', tier: 'microvan' }).ok).toBe(true);
    expect(dispatchCommand(s, { type: 'buy-vehicle', tier: 'box-truck' }).ok).toBe(true);
    s.deliveries = 30;
    s.factory.batches = 10;

    // 不能跳过 pad 直接建 vehicle；pad 建成后未达 60/20 不能建 vehicle
    expect(dispatchCommand(s, { type: 'advance-rocket-stage', stage: 'vehicle' }).ok).toBe(false);
    expect(dispatchCommand(s, { type: 'advance-rocket-stage', stage: 'pad' }).ok).toBe(true);
    expect(dispatchCommand(s, { type: 'advance-rocket-stage', stage: 'vehicle' }).ok).toBe(false);

    s.deliveries = 60;
    s.factory.batches = 20;
    expect(dispatchCommand(s, { type: 'advance-rocket-stage', stage: 'vehicle' }).ok).toBe(true);
    expect(dispatchCommand(s, { type: 'advance-rocket-stage', stage: 'fueling' }).ok).toBe(false);

    s.deliveries = 90;
    s.factory.batches = 35;
    expect(dispatchCommand(s, { type: 'advance-rocket-stage', stage: 'fueling' }).ok).toBe(true);

    const expectedStageCost = ROCKET_STAGES.reduce((sum, st) => sum + ROCKET_STAGE_SPECS[st].cost, 0);
    expect(s.rocket.lifetimeSpent).toBe(expectedStageCost);
    expect(getRocketStatus(s).canLaunch).toBe(true);
    expect(getRocketStatus(s).relaunchCost).toBe(0); // 首飞免加注费

    // 首飞状态机：idle -> countdown (3s) -> launching (8s) -> landing (6s) -> idle + cooldown
    const cashBeforeLaunch = s.cash;
    const netBeforeLaunch = s.lifetimeNet;
    expect(dispatchCommand(s, { type: 'launch-rocket' }).ok).toBe(true);
    expect(s.rocket.phase).toBe('countdown');
    expect(dispatchCommand(s, { type: 'launch-rocket' }).ok).toBe(false); // 发射中拒绝重复发射

    advanceGame(s, 3_000);
    expect(s.rocket.phase).toBe('launching');
    expect(isGameState(s)).toBe(true);

    advanceGame(s, 8_000);
    expect(s.rocket.phase).toBe('landing');
    expect(isGameState(s)).toBe(true);

    advanceGame(s, 6_000);
    expect(s.rocket.phase).toBe('idle');
    expect(s.rocket.launches).toBe(1);
    expect(s.rocket.cooldownRemainingMs).toBe(PHASE_B.rocketCooldownMs);
    expect(s.cash).toBe(cashBeforeLaunch + PHASE_B.rocketFirstLaunchReward);
    expect(s.lifetimeNet).toBe(netBeforeLaunch + PHASE_B.rocketFirstLaunchReward);

    // 关键红线：发射回收永不重置时代一车队/工坊/路线/里程碑
    expect(s.vehicle.tier).toBe('box-truck');
    expect(s.factory.built).toBe(true);
    expect(s.factory.batches).toBeGreaterThanOrEqual(35);
    expect(s.deliveries).toBeGreaterThanOrEqual(90);

    // 冷却期禁止发射；冷却结束后复用发射仅收 fuel/refurbishment fee
    expect(dispatchCommand(s, { type: 'launch-rocket' }).ok).toBe(false);
    advanceGame(s, PHASE_B.rocketCooldownMs);
    expect(getRocketStatus(s).canLaunch).toBe(true);
    expect(getRocketStatus(s).relaunchCost).toBe(PHASE_B.rocketRelaunchCost);

    const cashBeforeRelaunch = s.cash;
    expect(dispatchCommand(s, { type: 'launch-rocket' }).ok).toBe(true);
    advanceGame(s, 3_000 + 8_000 + 6_000);
    expect(s.rocket.launches).toBe(2);
    expect(s.cash).toBe(
      cashBeforeRelaunch - PHASE_B.rocketRelaunchCost + PHASE_B.rocketRelaunchReward,
    );
    expect(isGameState(s)).toBe(true);
  });

  it('v2 -> v3 无损迁移与 JSON 便携导入导出往返校验', () => {
    const v2Save = {
      schemaVersion: 2,
      cash: 12_345,
      lifetimeNet: 24_000,
      simTimeMs: 420_000,
      lastTickAt: 500_000,
      deliveries: 18,
      progression: {
        shuttleUnlocked: true,
        shuttlePurchased: true,
        loopUnlocked: true,
        loopPurchased: false,
      },
      factory: { built: true, progressMs: 12_000, batches: 4, lifetimeNet: 2_800 },
      vehicle: {
        id: 'night-runner-01',
        tier: 'microvan',
        pendingTier: null,
        status: 'docked',
        currentCity: 'tidal',
        previousCity: 'alley',
        route: { from: 'alley', to: 'tidal', goodId: 'tea-base', autoCruise: true },
        autopilot: { mode: 'shuttle', a: 'alley', b: 'tidal' },
        progressMs: 0,
        durationMs: routeDurationMs('microvan', 'alley', 'tidal'),
        arrivingMs: 0,
        cargoGoodId: null,
        cargoQuantity: 0,
        cargoCost: 0,
        cargoUnitPrice: 0,
        lockedProfit: 0,
        lastDeliveryNet: 880,
        lastDeliveryCity: 'tidal',
        lastDeliveryAtMs: 418_400,
        deliveries: 18,
      },
      saturation: { 'alley:tidal:tea-base': 0.2 },
      marketTip: null,
      feed: [{ id: 1, atMs: 0, kind: 'system', text: 'v2 记录' }],
      nextId: 9,
    };

    const store = makeMemoryStorage({ [LEGACY_V2_SAVE_KEY]: JSON.stringify(v2Save) });
    const loaded = loadGame(store, 500_000);
    expect(loaded.recovered).toBe(false);
    expect(loaded.state.schemaVersion).toBe(3);
    expect(loaded.state.cash).toBe(12_345);
    expect(loaded.state.vehicle.tier).toBe('microvan');
    expect(loaded.state.factory.built).toBe(true);
    expect(loaded.state.factory.batches).toBe(4);
    expect(loaded.state.rocket.unlocked).toBe(true); // 建厂存档迁移后自动解锁火箭
    expect(loaded.state.saturation['alley:tidal:tea-base']).toBe(0.2);
    expect(isGameState(loaded.state)).toBe(true);

    // 导出 / 导入 v3 JSON 往返一致
    expect(dispatchCommand(loaded.state, { type: 'buy-room-item', itemId: 'decor-monstera' }).ok).toBe(true);
    const json = exportSaveJson(loaded.state);
    const imported = importSaveJson(json, 500_000);
    expect(imported.ok).toBe(true);
    expect(imported.migratedFrom).toBeUndefined();
    expect(imported.state).toEqual(loaded.state);

    // 导入 v2 JSON 自动迁移
    const importedV2 = importSaveJson(JSON.stringify(v2Save), 500_000);
    expect(importedV2.ok).toBe(true);
    expect(importedV2.migratedFrom).toBe(2);
    expect(importedV2.state?.schemaVersion).toBe(3);

    // 非法导入安全报错
    expect(importSaveJson('').ok).toBe(false);
    expect(importSaveJson('{broken').ok).toBe(false);
    expect(importSaveJson('{"schemaVersion":99}').ok).toBe(false);
    expect(importSaveJson('{"schemaVersion":3,"cash":-1}').ok).toBe(false);
  });
});
