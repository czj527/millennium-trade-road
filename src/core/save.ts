import {
  CITY_IDS,
  GOOD_IDS,
  GOODS,
  PHASE_A,
  PHASE_B,
  ROCKET_STAGES,
  ROOM_SLOTS,
  STOCKS,
  STOCK_IDS,
  VEHICLES,
  getRoadLink,
  type CityId,
  type GoodId,
} from './balance';
import { validAutopilot, validRoute } from './commands';
import { routeDurationMs } from './economy';
import {
  createInitialRocketState,
  createInitialRoomState,
  createInitialStocksState,
  getRoomItem,
  rocketPhaseDurationMs,
  syncStocks,
} from './phaseB';
import { applyOfflineCatchUp, log } from './simulation';
import { createInitialState } from './state';
import type {
  GameState,
  OfflineReceipt,
  RocketState,
  RoomState,
  RoutePlan,
  StockNews,
  StockState,
  VehicleTier,
} from './types';

export const SAVE_KEY = 'millennium-trade-road.phase-b.v3';
export const BACKUP_SAVE_KEY = 'millennium-trade-road.phase-b.v3.backup';
export const LEGACY_V2_SAVE_KEY = 'millennium-trade-road.phase-a.v2';
export const LEGACY_SAVE_KEY = 'millennium-trade-road.phase-a.v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}
export interface LoadedGame {
  state: GameState;
  receipt: OfflineReceipt | null;
  recovered: boolean;
}

export interface ImportSaveResult {
  ok: boolean;
  state?: GameState;
  receipt?: OfflineReceipt | null;
  migratedFrom?: 1 | 2;
  error?: string;
}

const natural = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

const safeInt = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v);

const validFeed = (feed: unknown): feed is GameState['feed'] =>
  Array.isArray(feed) &&
  feed.length > 0 &&
  feed.length <= 24 &&
  feed.every(
    (entry) =>
      !!entry &&
      typeof entry === 'object' &&
      (entry.kind === 'delivery' ||
        entry.kind === 'factory' ||
        entry.kind === 'system' ||
        entry.kind === 'event' ||
        entry.kind === 'stock' ||
        entry.kind === 'room' ||
        entry.kind === 'rocket') &&
      typeof entry.text === 'string' &&
      natural(entry.atMs) &&
      natural(entry.id) &&
      (entry.amount === undefined || safeInt(entry.amount)),
  );

const validSaturation = (sat: unknown): sat is GameState['saturation'] =>
  !!sat &&
  typeof sat === 'object' &&
  !Array.isArray(sat) &&
  Object.values(sat).every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1);

const validMarketTip = (tip: unknown): tip is GameState['marketTip'] => {
  if (!tip) return true;
  if (typeof tip !== 'object') return false;
  const t = tip as Partial<NonNullable<GameState['marketTip']>>;
  return (
    !!t.goodId &&
    GOOD_IDS.includes(t.goodId) &&
    natural(t.expiresAtMs) &&
    natural(t.id) &&
    typeof t.title === 'string' &&
    typeof t.detail === 'string' &&
    (t.from === undefined || CITY_IDS.includes(t.from)) &&
    (t.to === undefined || CITY_IDS.includes(t.to)) &&
    (t.bonusRate === undefined || (typeof t.bonusRate === 'number' && t.bonusRate >= 0 && t.bonusRate <= 2)) &&
    (t.flatBonus === undefined || natural(t.flatBonus)) &&
    (t.accepted === undefined || typeof t.accepted === 'boolean')
  );
};

const validStockNews = (news: unknown): news is StockNews | null => {
  if (news === null) return true;
  if (!news || typeof news !== 'object') return false;
  const n = news as StockNews;
  return (
    natural(n.id) &&
    STOCK_IDS.includes(n.stockId) &&
    natural(n.atMs) &&
    natural(n.expiresAtMs) &&
    typeof n.impact === 'number' &&
    Number.isFinite(n.impact) &&
    n.impact >= -0.5 &&
    n.impact <= 0.5 &&
    typeof n.title === 'string'
  );
};

function validStocks(stocks: unknown): stocks is StockState {
  if (!stocks || typeof stocks !== 'object') return false;
  const s = stocks as StockState;
  if (
    !s.positions ||
    typeof s.positions !== 'object' ||
    !s.prices ||
    typeof s.prices !== 'object' ||
    !s.priceHistory ||
    typeof s.priceHistory !== 'object'
  ) {
    return false;
  }
  if (
    !safeInt(s.realizedPnl) ||
    !natural(s.totalBuys) ||
    !natural(s.totalSells) ||
    !natural(s.lifetimeFees) ||
    !natural(s.lastUpdateEpoch) ||
    !validStockNews(s.news)
  ) {
    return false;
  }
  for (const id of STOCK_IDS) {
    const pos = s.positions[id];
    const spec = STOCKS[id];
    const price = s.prices[id];
    const history = s.priceHistory[id];
    if (
      !pos ||
      typeof pos !== 'object' ||
      pos.stockId !== id ||
      !natural(pos.shares) ||
      !natural(pos.avgCost) ||
      !natural(pos.costBasis) ||
      (pos.shares === 0 && (pos.avgCost !== 0 || pos.costBasis !== 0))
    ) {
      return false;
    }
    if (!natural(price) || price < spec.minPrice || price > spec.maxPrice) return false;
    if (
      !Array.isArray(history) ||
      history.length === 0 ||
      history.length > PHASE_B.stockMaxHistoryLength ||
      !history.every((p) => natural(p) && p >= spec.minPrice && p <= spec.maxPrice)
    ) {
      return false;
    }
  }
  return true;
}

function validRoom(room: unknown): room is RoomState {
  if (!room || typeof room !== 'object') return false;
  const r = room as RoomState;
  if (!Array.isArray(r.owned) || !r.equipped || typeof r.equipped !== 'object' || !natural(r.lifetimeSpent)) {
    return false;
  }
  const ownedSet = new Set<string>();
  for (const id of r.owned) {
    if (typeof id !== 'string' || !getRoomItem(id) || ownedSet.has(id)) return false;
    ownedSet.add(id);
  }
  for (const slot of ROOM_SLOTS) {
    const eqId = r.equipped[slot];
    if (typeof eqId !== 'string') return false;
    const item = getRoomItem(eqId);
    if (!item || item.slot !== slot || !ownedSet.has(eqId)) return false;
  }
  return true;
}

function validRocket(rocket: unknown): rocket is RocketState {
  if (!rocket || typeof rocket !== 'object') return false;
  const r = rocket as RocketState;
  if (typeof r.unlocked !== 'boolean' || !r.stages || typeof r.stages !== 'object') return false;
  for (const stage of ROCKET_STAGES) {
    if (typeof r.stages[stage] !== 'boolean') return false;
  }
  if (
    r.phase !== 'idle' &&
    r.phase !== 'countdown' &&
    r.phase !== 'launching' &&
    r.phase !== 'landing'
  ) {
    return false;
  }
  if (
    !natural(r.phaseElapsedMs) ||
    !natural(r.cooldownRemainingMs) ||
    !natural(r.launches) ||
    !natural(r.lifetimeRewards) ||
    !natural(r.lifetimeSpent) ||
    !(r.lastLaunchAtMs === null || natural(r.lastLaunchAtMs))
  ) {
    return false;
  }
  if (r.cooldownRemainingMs > PHASE_B.rocketCooldownMs) return false;
  if (r.phase === 'idle') {
    if (r.phaseElapsedMs !== 0) return false;
  } else {
    if (r.phaseElapsedMs >= rocketPhaseDurationMs(r.phase)) return false;
    if (!ROCKET_STAGES.every((stage) => r.stages[stage])) return false;
  }
  return true;
}

interface LegacyV1State {
  schemaVersion: 1;
  cash: number;
  lifetimeNet: number;
  simTimeMs: number;
  lastTickAt: number;
  deliveries: number;
  factory: {
    built: boolean;
    progressMs: number;
    batches: number;
    lifetimeNet: number;
  };
  vehicle: {
    id: string;
    tier: VehicleTier;
    route: RoutePlan;
    pendingRoute: RoutePlan | null;
    progressMs: number;
    cargoQuantity: number;
    cargoCost: number;
    cargoUnitPrice: number;
    lockedProfit: number;
    durationMs: number;
    waitingForFunds: boolean;
    deliveries: number;
  };
  saturation: Partial<Record<string, number>>;
  marketTip: GameState['marketTip'];
  feed: GameState['feed'];
  nextId: number;
}

function normalizeMarketTip(tip: GameState['marketTip']): GameState['marketTip'] {
  if (!tip) return null;
  const good = GOODS[tip.goodId];
  return {
    id: tip.id,
    goodId: tip.goodId,
    from: tip.from && CITY_IDS.includes(tip.from) ? tip.from : good.origin,
    to: tip.to && CITY_IDS.includes(tip.to) ? tip.to : good.destinations[0],
    bonusRate: typeof tip.bonusRate === 'number' ? tip.bonusRate : PHASE_A.commissionBonusRate,
    flatBonus: typeof tip.flatBonus === 'number' ? tip.flatBonus : 180,
    title: tip.title,
    detail: tip.detail,
    expiresAtMs: tip.expiresAtMs,
    accepted: Boolean(tip.accepted),
  };
}

interface LegacyV2State {
  schemaVersion: 2;
  cash: number;
  lifetimeNet: number;
  simTimeMs: number;
  lastTickAt: number;
  deliveries: number;
  progression: Partial<GameState['progression']> & {
    shuttleUnlocked: boolean;
    shuttlePurchased: boolean;
    loopUnlocked: boolean;
    loopPurchased: boolean;
  };
  factory: Partial<GameState['factory']> & {
    built: boolean;
    progressMs: number;
    batches: number;
    lifetimeNet: number;
  };
  vehicle: Omit<GameState['vehicle'], 'cargoKind' | 'cargoCommissionBonus'> & {
    cargoKind?: GameState['vehicle']['cargoKind'];
    cargoCommissionBonus?: number;
  };
  saturation: Partial<Record<string, number>>;
  marketTip: GameState['marketTip'];
  feed: GameState['feed'];
  nextId: number;
}

function isLegacyV1State(value: unknown): value is LegacyV1State {
  if (!value || typeof value !== 'object') return false;
  const state = value as LegacyV1State;
  const { vehicle: v, factory: f, marketTip: tip } = state;
  return (
    state.schemaVersion === 1 &&
    !!v &&
    typeof v === 'object' &&
    !!f &&
    typeof f === 'object' &&
    [
      state.cash,
      state.simTimeMs,
      state.lastTickAt,
      state.lifetimeNet,
      state.nextId,
      state.deliveries,
      v.progressMs,
      v.cargoCost,
      v.cargoQuantity,
      v.lockedProfit,
      v.cargoUnitPrice,
      v.deliveries,
      f.progressMs,
      f.lifetimeNet,
      f.batches,
    ].every(natural) &&
    state.simTimeMs < Number.MAX_SAFE_INTEGER / 2 &&
    typeof f.built === 'boolean' &&
    f.progressMs <= PHASE_A.factoryCycleMs &&
    VEHICLES.some((spec) => spec.id === v.tier) &&
    VEHICLES.some(
      (spec) =>
        spec.cycleMs === v.durationMs ||
        routeDurationMs(spec.id, v.route.from, v.route.to) === v.durationMs,
    ) &&
    v.progressMs < v.durationMs &&
    v.cargoCost === v.cargoQuantity * v.cargoUnitPrice &&
    validRoute(v.route) &&
    (!v.pendingRoute || validRoute(v.pendingRoute)) &&
    validMarketTip(tip) &&
    validSaturation(state.saturation) &&
    validFeed(state.feed)
  );
}

function validBaseV2OrV3Core(state: LegacyV2State | GameState): boolean {
  const { vehicle: v, factory: f, progression: p, marketTip: tip } = state;
  if (!v || typeof v !== 'object' || !f || typeof f !== 'object' || !p || typeof p !== 'object') {
    return false;
  }

  const naturalsValid = [
    state.cash,
    state.simTimeMs,
    state.lastTickAt,
    state.lifetimeNet,
    state.nextId,
    state.deliveries,
    v.progressMs,
    v.arrivingMs,
    v.cargoCost,
    v.cargoQuantity,
    v.lockedProfit,
    v.cargoUnitPrice,
    v.deliveries,
    v.lastDeliveryNet,
    v.lastDeliveryAtMs,
    f.progressMs,
    f.lifetimeNet,
    f.batches,
  ].every(natural);

  if (!naturalsValid || state.simTimeMs >= Number.MAX_SAFE_INTEGER / 2) return false;

  const progressionValid =
    typeof p.shuttleUnlocked === 'boolean' &&
    typeof p.shuttlePurchased === 'boolean' &&
    typeof p.loopUnlocked === 'boolean' &&
    typeof p.loopPurchased === 'boolean' &&
    (p.smartUnlocked === undefined || typeof p.smartUnlocked === 'boolean') &&
    (p.smartPurchased === undefined || typeof p.smartPurchased === 'boolean');

  if (!progressionValid) return false;

  const factoryValid =
    typeof f.built === 'boolean' &&
    f.progressMs <= PHASE_A.factoryCycleMs &&
    (f.mode === undefined || f.mode === 'managed' || f.mode === 'self-operated') &&
    (f.rawStock === undefined ||
      (natural(f.rawStock) && f.rawStock <= PHASE_A.factoryRawCapBoxTruck)) &&
    (f.rawCostBasis === undefined || natural(f.rawCostBasis)) &&
    (f.finishedStock === undefined ||
      (natural(f.finishedStock) && f.finishedStock <= PHASE_A.factoryFinishedCapBoxTruck)) &&
    (f.finishedCostBasis === undefined || natural(f.finishedCostBasis)) &&
    (f.selfBatches === undefined || natural(f.selfBatches));
  if (!factoryValid) return false;

  const statusValid = v.status === 'docked' || v.status === 'traveling' || v.status === 'arriving';
  const citiesValid =
    CITY_IDS.includes(v.currentCity) &&
    (v.previousCity === null || CITY_IDS.includes(v.previousCity)) &&
    (v.lastDeliveryCity === null || CITY_IDS.includes(v.lastDeliveryCity));

  const cargoKind = v.cargoKind ?? 'standard';
  const cargoKindValid =
    cargoKind === 'standard' || cargoKind === 'factory-raw' || cargoKind === 'factory-finished';
  const commValid = v.cargoCommissionBonus === undefined || natural(v.cargoCommissionBonus);

  const cargoCostMatches =
    cargoKind === 'factory-finished'
      ? v.cargoCost >= 0
      : v.cargoCost === v.cargoQuantity * v.cargoUnitPrice;

  const cargoValid =
    cargoKindValid &&
    commValid &&
    cargoCostMatches &&
    ((v.cargoGoodId === null && v.cargoQuantity === 0 && v.cargoCost === 0 && v.lockedProfit === 0) ||
      (v.cargoGoodId !== null && GOOD_IDS.includes(v.cargoGoodId) && v.cargoQuantity > 0));

  const link = getRoadLink(v.route.from, v.route.to);
  const durationValid =
    v.durationMs > 0 &&
    VEHICLES.some((spec) => {
      if (spec.cycleMs === v.durationMs) return true;
      for (let k = 0; k <= PHASE_B.rocketMaxSpeedBonusLaunches; k++) {
        const speedMult = 1 - k * PHASE_B.rocketSpeedBonusPerLaunch;
        const expected = Math.round((spec.cycleMs * link.distanceFactor * speedMult) / 100) * 100;
        if (expected === v.durationMs) return true;
      }
      return false;
    });

  const timingValid =
    v.status === 'traveling'
      ? v.progressMs < v.durationMs && v.arrivingMs === 0
      : v.status === 'arriving'
        ? v.progressMs === 0 && v.arrivingMs < PHASE_A.arrivingDurationMs && v.cargoQuantity === 0
        : v.progressMs === 0 && v.arrivingMs === 0 && v.cargoQuantity === 0;

  const tierIdx = VEHICLES.findIndex((spec) => spec.id === v.tier);
  const pendingIdx =
    v.pendingTier === undefined || v.pendingTier === null
      ? -1
      : VEHICLES.findIndex((spec) => spec.id === v.pendingTier);
  const pendingValid =
    v.pendingTier === undefined ||
    v.pendingTier === null ||
    (pendingIdx > tierIdx && v.status === 'traveling');

  const vehicleValid =
    typeof v.id === 'string' &&
    v.id.length > 0 &&
    tierIdx >= 0 &&
    pendingValid &&
    statusValid &&
    citiesValid &&
    validRoute(v.route) &&
    validAutopilot(v.autopilot) &&
    cargoValid &&
    durationValid &&
    timingValid;

  return (
    vehicleValid &&
    validMarketTip(tip) &&
    validSaturation(state.saturation) &&
    validFeed(state.feed)
  );
}

function hydrateBatch2Defaults(state: GameState): void {
  if (state.vehicle.pendingTier === undefined) state.vehicle.pendingTier = null;
  if (state.vehicle.cargoKind === undefined) state.vehicle.cargoKind = 'standard';
  if (state.vehicle.cargoCommissionBonus === undefined) state.vehicle.cargoCommissionBonus = 0;

  if (state.factory.mode === undefined) state.factory.mode = 'managed';
  if (state.factory.selfBatches === undefined) state.factory.selfBatches = 0;
  if (state.factory.rawStock === undefined) state.factory.rawStock = 0;
  if (state.factory.rawCostBasis === undefined) state.factory.rawCostBasis = 0;
  if (state.factory.finishedStock === undefined) state.factory.finishedStock = 0;
  if (state.factory.finishedCostBasis === undefined) state.factory.finishedCostBasis = 0;

  if (state.progression.smartUnlocked === undefined) {
    state.progression.smartUnlocked =
      state.vehicle.autopilot?.mode === 'smart' ||
      (state.factory.built && state.lifetimeNet >= PHASE_A.smartUnlockNetWithFactory) ||
      state.vehicle.tier === 'box-truck' ||
      state.lifetimeNet >= PHASE_A.smartUnlockNet;
  }
  if (state.progression.smartPurchased === undefined) {
    state.progression.smartPurchased =
      state.progression.loopPurchased && state.vehicle.autopilot?.mode === 'smart';
  }

  state.marketTip = normalizeMarketTip(state.marketTip);
}

export function isLegacyV2State(value: unknown): value is LegacyV2State {
  if (!value || typeof value !== 'object') return false;
  const state = value as LegacyV2State;
  return state.schemaVersion === 2 && validBaseV2OrV3Core(state);
}

function migrateLegacyV2ToV3(legacy: LegacyV2State, sourceLabel = 'v2'): GameState {
  const rocket = createInitialRocketState();
  rocket.unlocked = legacy.factory.built;
  const smartUnlocked =
    legacy.progression.smartUnlocked ??
    (legacy.vehicle.autopilot?.mode === 'smart' ||
      (legacy.factory.built && legacy.lifetimeNet >= PHASE_A.smartUnlockNetWithFactory) ||
      legacy.vehicle.tier === 'box-truck' ||
      legacy.lifetimeNet >= PHASE_A.smartUnlockNet);
  const smartPurchased =
    legacy.progression.smartPurchased ??
    (legacy.progression.loopPurchased && legacy.vehicle.autopilot?.mode === 'smart');

  const migrated: GameState = {
    schemaVersion: 3,
    cash: legacy.cash,
    lifetimeNet: legacy.lifetimeNet,
    simTimeMs: legacy.simTimeMs,
    lastTickAt: legacy.lastTickAt,
    deliveries: legacy.deliveries,
    progression: {
      shuttleUnlocked: legacy.progression.shuttleUnlocked,
      shuttlePurchased: legacy.progression.shuttlePurchased,
      loopUnlocked: legacy.progression.loopUnlocked,
      loopPurchased: legacy.progression.loopPurchased,
      smartUnlocked,
      smartPurchased,
    },
    factory: {
      built: legacy.factory.built,
      mode: legacy.factory.mode ?? 'managed',
      progressMs: legacy.factory.progressMs,
      batches: legacy.factory.batches,
      selfBatches: legacy.factory.selfBatches ?? 0,
      lifetimeNet: legacy.factory.lifetimeNet,
      rawStock: legacy.factory.rawStock ?? 0,
      rawCostBasis: legacy.factory.rawCostBasis ?? 0,
      finishedStock: legacy.factory.finishedStock ?? 0,
      finishedCostBasis: legacy.factory.finishedCostBasis ?? 0,
    },
    vehicle: {
      ...legacy.vehicle,
      pendingTier: legacy.vehicle.pendingTier ?? null,
      cargoKind: legacy.vehicle.cargoKind ?? 'standard',
      cargoCommissionBonus: legacy.vehicle.cargoCommissionBonus ?? 0,
      route: { ...legacy.vehicle.route },
      autopilot: legacy.vehicle.autopilot
        ? legacy.vehicle.autopilot.mode === 'loop'
          ? { ...legacy.vehicle.autopilot, cities: [...legacy.vehicle.autopilot.cities] }
          : { ...legacy.vehicle.autopilot }
        : null,
    },
    saturation: { ...legacy.saturation },
    marketTip: normalizeMarketTip(legacy.marketTip),
    stocks: createInitialStocksState(),
    room: createInitialRoomState(),
    rocket,
    feed: legacy.feed.map((entry) => ({ ...entry })),
    nextId: legacy.nextId,
  };
  syncStocks(migrated, true);
  log(migrated, 'system', `${sourceLabel} 存档已无损升级至 v3（实业资产全部保留，已开启盘口、小屋与火箭系统）。`);
  return migrated;
}

function migrateLegacyV1ToV3(legacy: LegacyV1State): GameState {
  const to: CityId = legacy.vehicle.route.to === 'alley' ? 'tidal' : legacy.vehicle.route.to;
  const goodId: GoodId = legacy.vehicle.route.goodId;
  const v2: LegacyV2State = {
    schemaVersion: 2,
    cash: legacy.cash + legacy.vehicle.cargoCost,
    lifetimeNet: legacy.lifetimeNet,
    simTimeMs: legacy.simTimeMs,
    lastTickAt: legacy.lastTickAt,
    deliveries: legacy.deliveries,
    progression: {
      shuttleUnlocked:
        legacy.deliveries >= PHASE_A.shuttleUnlockDeliveries ||
        legacy.lifetimeNet >= PHASE_A.shuttleUnlockNet,
      shuttlePurchased: false,
      loopUnlocked:
        legacy.vehicle.tier !== 'trike' || legacy.lifetimeNet >= PHASE_A.loopUnlockNet,
      loopPurchased: false,
      smartUnlocked:
        (legacy.factory.built && legacy.lifetimeNet >= PHASE_A.smartUnlockNetWithFactory) ||
        legacy.vehicle.tier === 'box-truck' ||
        legacy.lifetimeNet >= PHASE_A.smartUnlockNet,
      smartPurchased: false,
    },
    factory: {
      built: legacy.factory.built,
      mode: 'managed',
      progressMs: legacy.factory.progressMs,
      batches: legacy.factory.batches,
      selfBatches: 0,
      lifetimeNet: legacy.factory.lifetimeNet,
      rawStock: 0,
      rawCostBasis: 0,
      finishedStock: 0,
      finishedCostBasis: 0,
    },
    vehicle: {
      id: typeof legacy.vehicle.id === 'string' && legacy.vehicle.id ? legacy.vehicle.id : 'night-runner-01',
      tier: legacy.vehicle.tier,
      pendingTier: null,
      status: 'docked',
      currentCity: 'alley',
      previousCity: null,
      route: { from: 'alley', to, goodId, autoCruise: false },
      autopilot: null,
      progressMs: 0,
      durationMs: routeDurationMs(legacy.vehicle.tier, 'alley', to),
      arrivingMs: 0,
      cargoGoodId: null,
      cargoKind: 'standard',
      cargoQuantity: 0,
      cargoCost: 0,
      cargoUnitPrice: 0,
      cargoCommissionBonus: 0,
      lockedProfit: 0,
      lastDeliveryNet: 0,
      lastDeliveryCity: null,
      lastDeliveryAtMs: 0,
      deliveries: legacy.vehicle.deliveries,
    },
    saturation: { ...legacy.saturation },
    marketTip: normalizeMarketTip(legacy.marketTip),
    feed: legacy.feed.map((entry) => ({ ...entry })),
    nextId: legacy.nextId,
  };
  const migrated = migrateLegacyV2ToV3(v2, 'v1');
  log(migrated, 'system', '旧版在途货款已退回现金并停靠巷口批发城。');
  return migrated;
}

export function isGameState(value: unknown): value is GameState {
  if (!value || typeof value !== 'object') return false;
  const state = value as GameState;
  if (state.schemaVersion !== 3) return false;
  return (
    validBaseV2OrV3Core(state) &&
    validStocks(state.stocks) &&
    validRoom(state.room) &&
    validRocket(state.rocket)
  );
}

function parseAndNormalizeSave(
  value: unknown,
): { state: GameState; migratedFrom?: 1 | 2 } | { error: string } {
  if (!value || typeof value !== 'object') {
    return { error: '存档内容不是有效的 JSON 对象' };
  }
  const version = (value as { schemaVersion?: unknown }).schemaVersion;
  if (version === 3) {
    if (!isGameState(value)) {
      return { error: 'v3 存档字段校验未通过，可能已损坏或被篡改' };
    }
    const clone = JSON.parse(JSON.stringify(value)) as GameState;
    hydrateBatch2Defaults(clone);
    return { state: clone };
  }
  if (version === 2) {
    if (!isLegacyV2State(value)) {
      return { error: 'v2 存档字段校验未通过，无法迁移' };
    }
    return { state: migrateLegacyV2ToV3(value, 'v2'), migratedFrom: 2 };
  }
  if (version === 1) {
    if (!isLegacyV1State(value)) {
      return { error: 'v1 存档字段校验未通过，无法迁移' };
    }
    return { state: migrateLegacyV1ToV3(value), migratedFrom: 1 };
  }
  return { error: `不支持的存档版本：${String(version)}` };
}

export function exportSaveJson(state: GameState): string {
  if (!isGameState(state)) {
    throw new Error('Cannot export invalid GameState');
  }
  return JSON.stringify(state, null, 2);
}

export function importSaveJson(raw: string, now = Date.now()): ImportSaveResult {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: '导入内容为空' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'JSON 语法解析失败，请检查文件完整性' };
  }
  const normalized = parseAndNormalizeSave(parsed);
  if ('error' in normalized) {
    return { ok: false, error: normalized.error };
  }
  const receipt = applyOfflineCatchUp(normalized.state, now);
  return {
    ok: true,
    state: normalized.state,
    receipt: receipt.appliedMs ? receipt : null,
    migratedFrom: normalized.migratedFrom,
  };
}

export function loadGame(storage: StorageLike, now = Date.now()): LoadedGame {
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (raw) {
      const value: unknown = JSON.parse(raw);
      if (!isGameState(value)) throw new Error('Invalid v3 save');
      hydrateBatch2Defaults(value);
      const receipt = applyOfflineCatchUp(value, now);
      if (receipt.appliedMs) saveGame(storage, value);
      return { state: value, receipt: receipt.appliedMs ? receipt : null, recovered: false };
    }

    const legacyV2Raw = storage.getItem(LEGACY_V2_SAVE_KEY);
    if (legacyV2Raw) {
      const v2Value: unknown = JSON.parse(legacyV2Raw);
      if (!isLegacyV2State(v2Value)) throw new Error('Invalid v2 save');
      const migrated = migrateLegacyV2ToV3(v2Value, 'v2');
      const receipt = applyOfflineCatchUp(migrated, now);
      saveGame(storage, migrated);
      return { state: migrated, receipt: receipt.appliedMs ? receipt : null, recovered: false };
    }

    const legacyV1Raw = storage.getItem(LEGACY_SAVE_KEY);
    if (!legacyV1Raw) return { state: createInitialState(now), receipt: null, recovered: false };

    const v1Value: unknown = JSON.parse(legacyV1Raw);
    if (!isLegacyV1State(v1Value)) throw new Error('Invalid v1 save');
    const migrated = migrateLegacyV1ToV3(v1Value);
    const receipt = applyOfflineCatchUp(migrated, now);
    saveGame(storage, migrated);
    return { state: migrated, receipt: receipt.appliedMs ? receipt : null, recovered: false };
  } catch {
    return { state: createInitialState(now), receipt: null, recovered: true };
  }
}

export function saveGame(storage: StorageLike, state: GameState): boolean {
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function backupAndClearSave(storage: StorageLike, state: GameState, now = Date.now()): boolean {
  try {
    storage.setItem(
      BACKUP_SAVE_KEY,
      JSON.stringify({ backedUpAt: now, state }),
    );
    storage.removeItem?.(SAVE_KEY);
    storage.removeItem?.(LEGACY_V2_SAVE_KEY);
    storage.removeItem?.(LEGACY_SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}
