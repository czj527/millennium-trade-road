import type { CityId, GoodId, RocketStage, RoomSlot, StockId } from './balance';

export type VehicleTier = 'trike' | 'microvan' | 'box-truck';
export type VehicleStatus = 'docked' | 'traveling' | 'arriving';
export type FeedKind = 'delivery' | 'factory' | 'system' | 'event' | 'stock' | 'room' | 'rocket';
export type FactoryMode = 'managed' | 'self-operated';
export type CargoKind = 'standard' | 'factory-raw' | 'factory-finished';
export type HeatLevel = 'fresh' | 'warm' | 'hot';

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
  smartUnlocked: boolean;
  smartPurchased: boolean;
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
  cargoKind: CargoKind;
  cargoQuantity: number;
  cargoCost: number;
  cargoUnitPrice: number;
  cargoCommissionBonus: number;
  lockedProfit: number;
  lastDeliveryNet: number;
  lastDeliveryCity: CityId | null;
  lastDeliveryAtMs: number;
  deliveries: number;
}

export interface FactoryState {
  built: boolean;
  mode: FactoryMode;
  progressMs: number;
  batches: number;
  selfBatches: number;
  lifetimeNet: number;
  rawStock: number;
  rawCostBasis: number;
  finishedStock: number;
  finishedCostBasis: number;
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
  from: CityId;
  to: CityId;
  bonusRate: number;
  flatBonus: number;
  title: string;
  detail: string;
  expiresAtMs: number;
  accepted: boolean;
}

export interface StockPosition {
  stockId: StockId;
  shares: number;
  avgCost: number;
  costBasis: number;
}

export interface StockNews {
  id: number;
  stockId: StockId;
  atMs: number;
  expiresAtMs: number;
  impact: number;
  title: string;
}

export interface StockState {
  positions: Record<StockId, StockPosition>;
  prices: Record<StockId, number>;
  priceHistory: Record<StockId, number[]>;
  realizedPnl: number;
  totalBuys: number;
  totalSells: number;
  lifetimeFees: number;
  lastUpdateEpoch: number;
  news: StockNews | null;
}

export interface RoomState {
  owned: string[];
  equipped: Record<RoomSlot, string>;
  lifetimeSpent: number;
}

export type RocketPhase = 'idle' | 'countdown' | 'launching' | 'landing';

export interface RocketState {
  unlocked: boolean;
  stages: Record<RocketStage, boolean>;
  phase: RocketPhase;
  phaseElapsedMs: number;
  cooldownRemainingMs: number;
  launches: number;
  lifetimeRewards: number;
  lifetimeSpent: number;
  lastLaunchAtMs: number | null;
}

export interface GameState {
  schemaVersion: 3;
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
  stocks: StockState;
  room: RoomState;
  rocket: RocketState;
  feed: FeedEntry[];
  nextId: number;
}

export type Command =
  | { type: 'dispatch'; to: CityId; goodId: GoodId | null; quantity?: number; cargoKind?: CargoKind }
  | { type: 'purchase-automation'; tier: 'shuttle' | 'loop' | 'smart'; autoStart?: AutopilotPlan }
  | { type: 'set-autopilot'; autopilot: AutopilotPlan }
  | { type: 'take-over' }
  | { type: 'buy-vehicle'; tier: Exclude<VehicleTier, 'trike'> }
  | { type: 'build-factory' }
  | { type: 'set-factory-mode'; mode: FactoryMode }
  | { type: 'dismiss-event' }
  | { type: 'follow-event' }
  | { type: 'buy-stock'; stockId: StockId; shares: number }
  | { type: 'sell-stock'; stockId: StockId; shares: number }
  | { type: 'buy-room-item'; itemId: string }
  | { type: 'equip-room-item'; slot: RoomSlot; itemId: string }
  | { type: 'advance-rocket-stage'; stage?: RocketStage }
  | { type: 'launch-rocket' };

export interface CommandResult {
  ok: boolean;
  message: string;
}

export interface HeatExplain {
  heat: number;
  heatPct: number;
  retentionPct: number;
  cooldownSec: number;
  level: HeatLevel;
  label: string;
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
  cargoKind: CargoKind;
  buy: number;
  sell: number;
  margin: number;
  quantity: number;
  cost: number;
  gross: number;
  commissionBonus: number;
  net: number;
  netPerMin: number;
  heat: number;
  saturationFactor: number;
  marketFactor: number;
  cooldownSec: number;
  isOrigin: boolean;
  isDemand: boolean;
  hasCommission: boolean;
}

export interface TripQuoteSummary {
  from: CityId;
  to: CityId;
  durationMs: number;
  goods: TripGoodQuote[];
  best: TripGoodQuote;
  heat: number;
  cooldownSec: number;
  returnBest: RouteBestSummary;
  twoLegNet: number;
  twoLegDurationMs: number;
  twoLegNetPerMin: number;
  hasCommission: boolean;
  factorySupplyReady: boolean;
  factoryPickupReady: boolean;
}

export interface RouteBestSummary {
  from: CityId;
  to: CityId;
  goodId: GoodId;
  cargoKind: CargoKind;
  quantity: number;
  cost: number;
  net: number;
  netPerMin: number;
  durationMs: number;
  heat: number;
  commissionBonus: number;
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

export interface IndustrialValuationBreakdown {
  cash: number;
  cargo: number;
  vehicle: number;
  factory: number;
  rocket: number;
  room: number;
  productive: number;
  capBase: number;
  total: number;
  stockCap: number;
  stockInvested: number;
  stockRemainingCap: number;
  capRatio: number;
}

export interface StockSignalTerm {
  label: string;
  value: number;
}

export interface StockQuote {
  unlocked: boolean;
  stockId: StockId;
  ticker: string;
  name: string;
  sector: string;
  summary: string;
  price: number;
  basePrice: number;
  deltaPct: number;
  signalScore: number;
  signalBreakdown: StockSignalTerm[];
  sharesOwned: number;
  avgCost: number;
  costBasis: number;
  marketValue: number;
  unrealizedPnl: number;
  maxBuyableShares: number;
  maxBuyableByCap: number;
  maxBuyableByCash: number;
  feeRate: number;
  activeNews: StockNews | null;
  newsRampProgress: number;
  newsRampSteps: number;
  newsRampTotalSteps: number;
  newsRemainingMs: number;
  history: number[];
}

export interface RocketStageRequirement {
  stage: RocketStage;
  name: string;
  description: string;
  cost: number;
  minDeliveries: number;
  minFactoryBatches: number;
  built: boolean;
  prerequisitesMet: boolean;
  affordable: boolean;
  shortfall: number;
}

export interface RocketStatusSummary {
  unlocked: boolean;
  allStagesBuilt: boolean;
  nextStage: RocketStage | null;
  phase: RocketPhase;
  phaseElapsedMs: number;
  phaseDurationMs: number;
  phaseProgress: number;
  cooldownRemainingMs: number;
  relaunchCost: number;
  nextLaunchReward: number;
  canLaunch: boolean;
  launchBlockedReason: string | null;
  launches: number;
  lifetimeRewards: number;
  lifetimeSpent: number;
  stages: RocketStageRequirement[];
}
