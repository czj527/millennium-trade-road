import type { CityId, GoodId } from './balance';

export type VehicleTier = 'trike' | 'microvan' | 'box-truck';
export type VehicleStatus = 'docked' | 'traveling' | 'arriving';
export type FeedKind = 'delivery' | 'factory' | 'system' | 'event';

export type AutopilotPlan =
  | null
  | { mode: 'shuttle'; a: CityId; b: CityId }
  | { mode: 'loop'; cities: CityId[]; index: number }
  | { mode: 'smart' };

export interface ProgressionState {
  shuttleUnlocked: boolean;
  shuttlePurchased: boolean;
  loopUnlocked: boolean;
  loopPurchased: boolean;
}

export interface RoutePlan {
  from: CityId;
  to: CityId;
  goodId: GoodId;
  autoCruise: boolean;
}

export interface VehicleState {
  id: string;
  tier: VehicleTier;
  pendingTier: VehicleTier | null;
  status: VehicleStatus;
  currentCity: CityId;
  previousCity: CityId | null;
  route: RoutePlan;
  autopilot: AutopilotPlan;
  progressMs: number;
  durationMs: number;
  arrivingMs: number;
  cargoGoodId: GoodId | null;
  cargoQuantity: number;
  cargoCost: number;
  cargoUnitPrice: number;
  lockedProfit: number;
  lastDeliveryNet: number;
  lastDeliveryCity: CityId | null;
  lastDeliveryAtMs: number;
  deliveries: number;
}

export interface FactoryState {
  built: boolean;
  progressMs: number;
  batches: number;
  lifetimeNet: number;
}

export interface FeedEntry {
  id: number;
  atMs: number;
  kind: FeedKind;
  text: string;
  amount?: number;
}

export interface RoadsideEvent {
  id: number;
  goodId: GoodId;
  title: string;
  detail: string;
  expiresAtMs: number;
}

export interface GameState {
  schemaVersion: 2;
  cash: number;
  lifetimeNet: number;
  simTimeMs: number;
  lastTickAt: number;
  deliveries: number;
  progression: ProgressionState;
  factory: FactoryState;
  vehicle: VehicleState;
  saturation: Partial<Record<string, number>>;
  marketTip: RoadsideEvent | null;
  feed: FeedEntry[];
  nextId: number;
}

export type Command =
  | { type: 'dispatch'; to: CityId; goodId: GoodId | null; quantity?: number }
  | { type: 'purchase-automation'; tier: 'shuttle' | 'loop'; autoStart?: AutopilotPlan }
  | { type: 'set-autopilot'; autopilot: AutopilotPlan }
  | { type: 'take-over' }
  | { type: 'buy-vehicle'; tier: Exclude<VehicleTier, 'trike'> }
  | { type: 'build-factory' }
  | { type: 'dismiss-event' }
  | { type: 'follow-event' };

export interface CommandResult {
  ok: boolean;
  message: string;
}

export interface RouteQuote {
  buy: number;
  sell: number;
  margin: number;
  saturationFactor: number;
  marketFactor: number;
}

export interface TripGoodQuote {
  goodId: GoodId;
  buy: number;
  sell: number;
  margin: number;
  quantity: number;
  cost: number;
  gross: number;
  net: number;
  netPerMin: number;
  heat: number;
  saturationFactor: number;
  marketFactor: number;
  isOrigin: boolean;
  isDemand: boolean;
}

export interface TripQuoteSummary {
  from: CityId;
  to: CityId;
  durationMs: number;
  goods: TripGoodQuote[];
  best: TripGoodQuote;
  heat: number;
}

export interface RouteBestSummary {
  from: CityId;
  to: CityId;
  goodId: GoodId;
  quantity: number;
  cost: number;
  net: number;
  netPerMin: number;
  durationMs: number;
  heat: number;
}

export interface CityGoodsProfile {
  origins: GoodId[];
  demands: GoodId[];
}

export interface OfflineReceipt {
  elapsedMs: number;
  appliedMs: number;
  netEarned: number;
  capped: boolean;
}

export interface VehicleUpgradeForecast {
  currentTier: VehicleTier;
  currentName: string;
  currentCapacity: number;
  currentCycleMs: number;
  nextTier: Exclude<VehicleTier, 'trike'>;
  nextName: string;
  nextCapacity: number;
  nextCycleMs: number;
  price: number;
  shortage: number;
  cashAfter: number;
  inTransitCost: number;
  inTransitProfit: number;
  nextDepartureCity: CityId;
  nextTargetCity: CityId;
  sampleGoodId: GoodId;
  sampleBuyPrice: number;
  expectedLoadQty: number;
  recommendedWorkingCapital: number;
  deliversOnArrival: boolean;
}
