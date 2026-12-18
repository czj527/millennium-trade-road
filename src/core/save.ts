import { CITY_IDS, GOOD_IDS, PHASE_A, VEHICLES, type CityId, type GoodId } from './balance';
import { validAutopilot, validRoute } from './commands';
import { routeDurationMs } from './economy';
import { applyOfflineCatchUp, log } from './simulation';
import { createInitialState } from './state';
import type { GameState, OfflineReceipt, RoutePlan, VehicleTier } from './types';

export const SAVE_KEY = 'millennium-trade-road.phase-a.v2';
export const BACKUP_SAVE_KEY = 'millennium-trade-road.phase-a.v2.backup';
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

const natural = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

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
        entry.kind === 'event') &&
      typeof entry.text === 'string' &&
      natural(entry.atMs) &&
      natural(entry.id) &&
      (entry.amount === undefined ||
        (typeof entry.amount === 'number' && Number.isSafeInteger(entry.amount))),
  );

const validSaturation = (sat: unknown): sat is GameState['saturation'] =>
  !!sat &&
  typeof sat === 'object' &&
  !Array.isArray(sat) &&
  Object.values(sat).every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1);

const validMarketTip = (tip: unknown): tip is GameState['marketTip'] =>
  !tip ||
  (typeof tip === 'object' &&
    GOOD_IDS.includes((tip as NonNullable<GameState['marketTip']>).goodId) &&
    natural((tip as NonNullable<GameState['marketTip']>).expiresAtMs) &&
    natural((tip as NonNullable<GameState['marketTip']>).id) &&
    typeof (tip as NonNullable<GameState['marketTip']>).title === 'string' &&
    typeof (tip as NonNullable<GameState['marketTip']>).detail === 'string');

interface LegacyV1State {
  schemaVersion: 1;
  cash: number;
  lifetimeNet: number;
  simTimeMs: number;
  lastTickAt: number;
  deliveries: number;
  factory: GameState['factory'];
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

function migrateLegacyV1(legacy: LegacyV1State): GameState {
  const to: CityId = legacy.vehicle.route.to === 'alley' ? 'tidal' : legacy.vehicle.route.to;
  const goodId: GoodId = legacy.vehicle.route.goodId;
  const migrated: GameState = {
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
    },
    factory: { ...legacy.factory },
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
      cargoQuantity: 0,
      cargoCost: 0,
      cargoUnitPrice: 0,
      lockedProfit: 0,
      lastDeliveryNet: 0,
      lastDeliveryCity: null,
      lastDeliveryAtMs: 0,
      deliveries: legacy.vehicle.deliveries,
    },
    saturation: { ...legacy.saturation },
    marketTip: legacy.marketTip ? { ...legacy.marketTip } : null,
    feed: legacy.feed.map((entry) => ({ ...entry })),
    nextId: legacy.nextId,
  };
  log(migrated, 'system', '旧版存档已迁移，货款已退回现金并停靠巷口批发城。');
  return migrated;
}

export function isGameState(value: unknown): value is GameState {
  if (!value || typeof value !== 'object') return false;
  const state = value as GameState;
  const { vehicle: v, factory: f, progression: p, marketTip: tip } = state;
  if (state.schemaVersion !== 2 || !v || typeof v !== 'object' || !f || typeof f !== 'object' || !p || typeof p !== 'object') {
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
    typeof p.loopPurchased === 'boolean';

  if (!progressionValid) return false;

  const factoryValid = typeof f.built === 'boolean' && f.progressMs <= PHASE_A.factoryCycleMs;
  if (!factoryValid) return false;

  const statusValid = v.status === 'docked' || v.status === 'traveling' || v.status === 'arriving';
  const citiesValid =
    CITY_IDS.includes(v.currentCity) &&
    (v.previousCity === null || CITY_IDS.includes(v.previousCity)) &&
    (v.lastDeliveryCity === null || CITY_IDS.includes(v.lastDeliveryCity));

  const cargoValid =
    v.cargoCost === v.cargoQuantity * v.cargoUnitPrice &&
    ((v.cargoGoodId === null && v.cargoQuantity === 0 && v.cargoCost === 0 && v.lockedProfit === 0) ||
      (v.cargoGoodId !== null && GOOD_IDS.includes(v.cargoGoodId) && v.cargoQuantity > 0));

  const durationValid =
    v.durationMs > 0 &&
    VEHICLES.some(
      (spec) =>
        spec.cycleMs === v.durationMs ||
        routeDurationMs(spec.id, v.route.from, v.route.to) === v.durationMs,
    );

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

export function loadGame(storage: StorageLike, now = Date.now()): LoadedGame {
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (raw) {
      const value: unknown = JSON.parse(raw);
      if (!isGameState(value)) throw new Error('Invalid save');
      if (value.vehicle.pendingTier === undefined) {
        value.vehicle.pendingTier = null;
      }
      const receipt = applyOfflineCatchUp(value, now);
      if (receipt.appliedMs) saveGame(storage, value);
      return { state: value, receipt: receipt.appliedMs ? receipt : null, recovered: false };
    }

    const legacyRaw = storage.getItem(LEGACY_SAVE_KEY);
    if (!legacyRaw) return { state: createInitialState(now), receipt: null, recovered: false };

    const legacyValue: unknown = JSON.parse(legacyRaw);
    if (!isLegacyV1State(legacyValue)) throw new Error('Invalid legacy save');
    const migrated = migrateLegacyV1(legacyValue);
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
    storage.removeItem?.(LEGACY_SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}
