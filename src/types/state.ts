/**
 * 冻结契约：运行态 GameState、只读隐私视图 DTO、命令与细粒度事件通道
 * 依据 ARCH-001 第二节、GDD-001 第九节与 AGENTS.md 红线。
 */

import type {
  CargoTrait,
  ClimateZoneId,
  LifeTrackId,
  RouteStrategyId,
  SeasonId,
  TownTier,
  TrustTier,
} from './dsl';
import type { PhoneDeviceEra, PhoneMessageChannel } from './scenario';

export const SAVE_VERSION = 4 as const;
export const SAVE_STORAGE_KEY = 'millennium_trade_cn_v4' as const;

export interface CalendarState {
  year: number;
  /** 1..12 */
  month: number;
  /** 1..eraTimeline.daysPerMonth */
  day: number;
  season: SeasonId;
  totalDaysElapsed: number;
  currentActId: string;
  phoneDevice: PhoneDeviceEra;
}

export interface CargoLot {
  commodityId: string;
  qty: number;
  avgUnitCost: number;
  /** 0..100，耐储品固定为 100 */
  freshness: number;
}

export interface ActiveMarketShock {
  id: string;
  sourceTemplateId: string;
  commodityId: string;
  belt?: string;
  priceMult: number;
  remainingDays: number;
}

export interface ActiveTripBuffs {
  bypassWeather: boolean;
  /** 0..1，减少下趟行程的生鲜损耗与易碎破损率 */
  cargoProtectionPct: number;
}

/** 内部持久化态；严禁直接将 trustScore 透出给 UI 渲染 */
export interface NpcContactState {
  npcId: string;
  met: boolean;
  trustScore: number;
  favorCooldownDays: number;
  triggeredArcNodeIds: string[];
  friendLoanBalance: number;
}

export interface PhoneMessageRecord {
  uid: string;
  templateId: string;
  channel: PhoneMessageChannel;
  senderId: string;
  sentAt: { year: number; month: number; day: number };
  titleZh?: string;
  bodyZh: string;
  read: boolean;
}

export interface OwnedHousingState {
  optionId: string;
  townId: number;
  purchasedYear: number;
  purchasePrice: number;
  remainingPrincipal: number;
  monthlyPayment: number;
  remainingMonths: number;
}

export interface LifeState {
  activeTracks: LifeTrackId[];
  ownedHousing: OwnedHousingState[];
  ownedCarIds: string[];
  partnerStatus: 'none' | 'dating' | 'married' | 'declined';
  romanceOptedOut: boolean;
  childCount: number;
  familyLog: Array<{ year: number; month: number; textZh: string }>;
}

export interface ChronicleEntry {
  year: number;
  month: number;
  actId: string;
  tag: string;
  textZh: string;
  textEn?: string;
}

export interface NpcActRetrospective {
  npcId: string;
  nameZh: string;
  archetypeLabelZh: string;
  /** 已按玩家隐性交情档位与命运分支旗标挑选出的揭晓文本 */
  summaryZh: string;
}

export interface ActSummaryRecord {
  actId: string;
  titleZh: string;
  startYear: number;
  endYear: number;
  startCash: number;
  endCash: number;
  endNetWorth: number;
  totalTrips: number;
  totalDistanceKm: number;
  bestTradeProfit: number;
  bestTradeLabelZh: string;
  currentVehicleId: string;
  macroHeadlinesZh: string[];
  reviewPromptZh: string;
  highlights: ChronicleEntry[];
  npcRetrospectives: NpcActRetrospective[];
  lifeSnapshotsZh: string[];
}

export interface PendingEventChoiceView {
  index: number;
  labelZh: string;
  costHintZh?: string;
  hasRisk: boolean;
}

export interface PendingEventState {
  kind: 'event' | 'npc_arc' | 'companion';
  eventId: string;
  npcId?: string;
  titleZh: string;
  bodyZh: string;
  speakerId?: string;
  choices: PendingEventChoiceView[];
}

export interface TradeStatsState {
  totalTrips: number;
  totalDistanceKm: number;
  totalRevenue: number;
  totalProfit: number;
  bestTradeProfit: number;
  bestTradeLabelZh: string;
}

/** 按 townId -> (commodityId -> 剩余库存) 懒加载缓存，跨月重置 */
export type TownStockSnapshot = Record<number, Record<string, number>>;

export interface GameState {
  saveVersion: number;
  scenarioId: string;
  seed: number;
  /** 确定性伪随机数内部状态（uint32） */
  rngState: number;
  playerName: string;
  homeTownId: number;
  currentTownId: number;
  cash: number;
  vehicleId: string;
  calendar: CalendarState;
  visitedTownIds: number[];
  /** visitedTownIds 始终为 revealedTownIds 的子集 */
  revealedTownIds: number[];
  cargo: CargoLot[];
  activeWeatherByZone: Record<ClimateZoneId, string>;
  /** 键格式：`${townId}:${commodityId}`，值域 0..1 */
  routeHeat: Record<string, number>;
  activeShocks: ActiveMarketShock[];
  activeTripBuffs: ActiveTripBuffs;
  townStocks: TownStockSnapshot;
  npcContacts: Record<string, NpcContactState>;
  storyFlags: Record<string, boolean>;
  triggeredEventIds: string[];
  triggeredPhoneTemplateIds: string[];
  lastNewYearGreetingYear: number;
  phoneInbox: PhoneMessageRecord[];
  previewedNewsTemplateId: string | null;
  pendingEvent: PendingEventState | null;
  life: LifeState;
  chronicle: ChronicleEntry[];
  actSummaries: ActSummaryRecord[];
  stats: TradeStatsState;
  actStartCash: number;
  completed: boolean;
}

/* ==================== 对外隐私脱敏视图 DTO ==================== */

export type TownVisibility = 'fog' | 'rumored' | 'visited';
export type PriceHintBand = 'low' | 'normal' | 'high';

/** 未访城镇（fog / rumored）仅允许读取粗略风物传闻，严禁含精确价格或库存数字 */
export interface TownCoarseIntel {
  townId: number;
  nameZh: string;
  tier: TownTier;
  belt: string;
  visibility: Exclude<TownVisibility, 'visited'>;
  localSpecialtyNameZh: string;
  loreBlurbZh: string;
  climateZone: ClimateZoneId;
  weatherId?: string;
  specialtyHintBand?: PriceHintBand;
}

export interface CommodityQuote {
  commodityId: string;
  displayNameZh: string;
  buyPrice: number;
  sellPrice: number;
  stock: number;
  weightKg: number;
  trait: CargoTrait;
  /** 如 ['seasonal_hot', 'weather_surge', 'high_spoilage', 'sunset'] 等非 Emoji 标签键 */
  tags: string[];
}

export interface TownMarketView {
  townId: number;
  nameZh: string;
  tier: TownTier;
  belt: string;
  visibility: 'visited';
  localSpecialtyNameZh: string;
  loreBlurbZh: string;
  climateZone: ClimateZoneId;
  weatherId: string;
  quotes: CommodityQuote[];
}

/** 对外暴露的 NPC 通讯录视图：严禁包含 trustScore 数值字段 */
export interface PublicNpcContactView {
  npcId: string;
  nameZh: string;
  archetypeLabelZh: string;
  met: boolean;
  trustTier: TrustTier;
  portraitPath: string;
  favorSkill: {
    id: string;
    nameZh: string;
    descZh: string;
    unlocked: boolean;
    cooldownDays: number;
    canUse: boolean;
  };
  friendLoanBalance: number;
}

export interface TravelPreview {
  fromTownId: number;
  toTownId: number;
  strategy: RouteStrategyId;
  distanceKm: number;
  estimatedDays: number;
  fareCost: number;
  weatherId: string;
  canAfford: boolean;
  inRange: boolean;
  blockedReason?: string;
}

/* ==================== 命令、事件与辅助 DTO ==================== */

export interface NewGameOptions {
  seed?: number;
  playerName?: string;
  homeTownId?: number;
}

export type GameCommand =
  | { type: 'BUY_CARGO'; commodityId: string; qty: number }
  | { type: 'SELL_CARGO'; commodityId: string; qty: number }
  | { type: 'TRAVEL_TO'; targetTownId: number; strategy: RouteStrategyId }
  | { type: 'WAIT_DAYS'; days: number }
  | { type: 'UPGRADE_VEHICLE'; vehicleId: string }
  | { type: 'USE_NPC_FAVOR'; npcId: string }
  | { type: 'RESOLVE_EVENT'; choiceIndex: number }
  | { type: 'REPAY_FRIEND_LOAN'; npcId: string; amount: number }
  | { type: 'MARK_PHONE_MSG_READ'; uid: string }
  | { type: 'BUY_HOUSING'; optionId: string; townId: number; useMortgage: boolean }
  | { type: 'BUY_PERSONAL_CAR'; carId: string }
  | { type: 'OPT_OUT_ROMANCE' }
  | { type: 'ADVANCE_FAMILY_MILESTONE'; action: 'marry' | 'welcome_child' };

export type EngineEvent =
  | { type: 'TRADE_EXECUTED'; side: 'buy' | 'sell'; townId: number; commodityId: string; qty: number; unitPrice: number; total: number; profit?: number }
  | { type: 'TRIP_COMPLETED'; fromTownId: number; toTownId: number; strategy: RouteStrategyId; distanceKm: number; daysSpent: number; fareCost: number; weatherId: string; spoiledQty: number; brokenQty: number }
  | { type: 'DAYS_ADVANCED'; days: number; calendar: CalendarState }
  | { type: 'MONTH_ROLLED'; year: number; month: number; upkeepPaid: number; mortgagePaid: number; familyUpkeepPaid: number }
  | { type: 'SEASON_CHANGED'; season: SeasonId; year: number; month: number }
  | { type: 'WEATHER_UPDATED'; activeWeatherByZone: Record<ClimateZoneId, string> }
  | { type: 'VEHICLE_UPGRADED'; fromVehicleId: string; toVehicleId: string; cost: number }
  | { type: 'NPC_FAVOR_USED'; npcId: string; skillId: string }
  | { type: 'FRIEND_LOAN_GRANTED'; npcId: string; amount: number }
  | { type: 'FRIEND_LOAN_REPAID'; npcId: string; amount: number; remaining: number }
  | { type: 'EVENT_TRIGGERED'; event: PendingEventState }
  | { type: 'EVENT_RESOLVED'; eventId: string; choiceIndex: number; outcomeTextZh: string; won?: boolean }
  | { type: 'PHONE_MSG_RECEIVED'; message: PhoneMessageRecord }
  | { type: 'ACT_COMPLETED'; summary: ActSummaryRecord }
  | { type: 'GAME_COMPLETED'; finalNetWorth: number }
  | { type: 'LIFE_UPDATED'; track: LifeTrackId; detailZh: string };

export type EngineEventListener = (event: EngineEvent, state: GameState) => void;

export interface CommandResult {
  ok: boolean;
  error?: string;
  events: EngineEvent[];
  state: GameState;
}

export interface LoadSaveResult {
  status: 'ok' | 'migrated_reset' | 'corrupt_reset';
  messageZh?: string;
  state: GameState;
}

export type ContentLintSeverity = 'error' | 'warning';

export interface ContentLintIssue {
  ruleId: string;
  severity: ContentLintSeverity;
  message: string;
  path?: string;
}

export interface ContentLintResult {
  scenarioId: string;
  ok: boolean;
  errors: ContentLintIssue[];
  warnings: ContentLintIssue[];
}

export interface BotRunSummary {
  seed: number;
  scenarioId: string;
  completed: boolean;
  finalYear: number;
  finalMonth: number;
  finalCash: number;
  finalNetWorth: number;
  finalVehicleId: string;
  totalTrips: number;
  actSummariesCount: number;
  friendLoansTriggered: number;
  lifeTracksTouched: boolean;
}
