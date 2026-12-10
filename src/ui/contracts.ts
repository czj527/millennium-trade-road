import type { RouteStrategyId, SeasonId, TrustTier } from '../types/dsl';
import type { ScenarioPack } from '../types/scenario';
import type {
  CommandResult,
  GameCommand,
  GameState,
  NewGameOptions,
  PriceHintBand,
  PublicNpcContactView,
  TownCoarseIntel,
  TownMarketView,
  TownVisibility,
  TravelPreview,
} from '../types/state';

export type HudTab = 'market' | 'life' | 'log';

export type PhoneTab = 'inbox' | 'contacts' | 'news';

export type IconId =
  | 'seed_fruit_icon'
  | 'seed_craft_icon'
  | 'seed_tea_icon'
  | 'veh_pack_icon'
  | 'veh_van_icon'
  | 'icon_portrait_mentor'
  | 'icon_portrait_guest'
  | 'map_pin'
  | 'fog'
  | 'rumor'
  | 'compass'
  | 'calendar'
  | 'weather_sun'
  | 'weather_rain'
  | 'weather_storm'
  | 'weather_snow'
  | 'weather_wind'
  | 'cargo'
  | 'coin'
  | 'scale'
  | 'phone'
  | 'signal'
  | 'battery'
  | 'mail'
  | 'stamp'
  | 'home'
  | 'car'
  | 'heart'
  | 'chronicle'
  | 'route'
  | 'sound_on'
  | 'sound_off'
  | 'fast_forward'
  | 'reset'
  | 'close'
  | 'check'
  | 'warn'
  | 'arrow_right'
  | 'clock'
  | 'spark'
  | 'search'
  | 'menu'
  | 'user'
  | 'shield'
  | 'chevron_up'
  | 'chevron_down'
  | 'skip';

export interface TravelAnimState {
  active: boolean;
  fromTownId: number;
  toTownId: number;
  strategy: RouteStrategyId;
  durationMs: number;
  startedAtMs: number;
  daysSpent: number;
}

export interface NoticeToast {
  id: number;
  tone: 'info' | 'success' | 'warn' | 'error';
  textZh: string;
}

export interface EventOutcomeBanner {
  eventId: string;
  outcomeTextZh: string;
  won?: boolean;
}

export interface GameController {
  pack: ScenarioPack;
  state: Readonly<GameState>;
  revision: number;
  needsStartModal: boolean;
  isDevMode: boolean;
  muted: boolean;
  selectedTownId: number;
  setSelectedTownId: (townId: number) => void;
  selectedStrategy: RouteStrategyId;
  setSelectedStrategy: (strategy: RouteStrategyId) => void;
  activeTab: HudTab;
  setActiveTab: (tab: HudTab) => void;
  phoneOpen: boolean;
  setPhoneOpen: (open: boolean) => void;
  phoneTab: PhoneTab;
  setPhoneTab: (tab: PhoneTab) => void;
  chronicleModalActId: string | null;
  openChronicleModal: (actId: string | null) => void;
  travelAnim: TravelAnimState | null;
  skipTravel: () => void;
  startTravel: (targetTownId: number, strategy?: RouteStrategyId) => CommandResult;
  dispatch: (command: GameCommand) => CommandResult;
  startNewGame: (options?: NewGameOptions) => void;
  resetSave: () => void;
  toggleMute: () => void;
  toasts: NoticeToast[];
  dismissToast: (id: number) => void;
  outcomeBanner: EventOutcomeBanner | null;
  dismissOutcomeBanner: () => void;
  loadNoticeZh: string | null;
  dismissLoadNotice: () => void;
  netWorth: number;
  cargoWeightKg: number;
  cargoCapacityKg: number;
  unreadPhoneCount: number;
  getTownVisibility: (townId: number) => TownVisibility;
  getTownMarketQuote: (townId: number) => TownMarketView | null;
  getTownCoarseIntel: (townId: number) => TownCoarseIntel | null;
  getPublicNpcContacts: () => PublicNpcContactView[];
  getTravelPreview: (targetTownId: number, strategy?: RouteStrategyId) => TravelPreview | null;
  /** 仅供 `?dev=1` 导演调试台重建引擎态与导出复现快照 */
  replaceStateForDev: (nextState: GameState) => void;
  exportSnapshotForDev: () => string;
}

export function formatCurrency(amount: number, symbol = '¥'): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  if (safe < 0) {
    return `-${symbol}${Math.abs(safe).toLocaleString('zh-CN')}`;
  }
  return `${symbol}${safe.toLocaleString('zh-CN')}`;
}

export function formatDateZh(cal: { year: number; month: number; day: number }): string {
  return `${cal.year}年${cal.month}月${cal.day}日`;
}

const SEASON_LABELS: Record<SeasonId, string> = {
  spring: '春季',
  summer: '夏季',
  autumn: '秋季',
  winter: '冬季',
};

export function formatSeasonZh(season: SeasonId): string {
  return SEASON_LABELS[season] ?? '春季';
}

const TRUST_TIER_LABELS: Record<TrustTier, string> = {
  stranger: '点头之交',
  acquaintance: '熟面孔',
  trusted: '信得过',
  sworn: '过命交情',
};

export function formatTrustTierZh(tier: TrustTier): string {
  return TRUST_TIER_LABELS[tier] ?? '点头之交';
}

export function formatHintBandZh(band?: PriceHintBand): string {
  if (band === 'low') return '行情偏低';
  if (band === 'high') return '行情偏高';
  if (band === 'normal') return '行情平稳';
  return '行情未明';
}

const QUOTE_TAG_LABELS: Record<string, string> = {
  seasonal_hot: '当季走俏',
  seasonal_low: '淡季偏低',
  weather_surge: '天气紧俏',
  high_spoilage: '高温易腐',
  sunset: '时代退潮',
  local_specialty: '本地特产',
};

export function formatQuoteTagZh(tag: string): string {
  return QUOTE_TAG_LABELS[tag] ?? tag;
}

const ERROR_MESSAGES: Record<string, string> = {
  GAME_COMPLETED: '本幕行程已收官，可回顾五年纪事或开启新档',
  PENDING_EVENT: '请先处理眼前的突发事件',
  INVALID_DAYS: '停留天数必须为正整数',
  INVALID_QTY: '交易数量必须为正整数',
  INVALID_AMOUNT: '金额必须为正整数',
  UNKNOWN_COMMODITY: '未找到该商品',
  NOT_AVAILABLE: '该商品尚未到上市年份',
  UNKNOWN_VEHICLE: '未找到指定载具',
  TIER_LOCKED: '当前载具运力等级不足，无法承运此类货物',
  OUT_OF_STOCK: '本地货栈库存不足',
  INSUFFICIENT_CASH: '手头现金不足',
  OVER_CAPACITY: '超出当前载具最大载重',
  NO_CARGO: '货舱里没有这批货物',
  INSUFFICIENT_CARGO: '持仓数量不足',
  SAME_TOWN: '已在当前城镇，无需出发',
  UNKNOWN_TARGET: '目标城镇不可用',
  OUT_OF_RANGE: '超出当前载具单程最大航程',
  NOT_AN_UPGRADE: '目标载具不高于当前座驾',
  VEHICLE_LOCKED: '该载具尚未到解锁年份',
  NPC_NOT_MET: '尚未结识这位行商老友',
  TRUST_TOO_LOW: '交情尚浅，对方暂未松口帮忙',
  FAVOR_COOLDOWN: '人情刚用过，过些日子再开口',
  UNKNOWN_FAVOR: '未找到该人情技能',
  NO_FRIEND_LOAN: '当前没有待还的老友借款',
  NO_PENDING_EVENT: '当前没有待处理事件',
  INVALID_CHOICE: '无效的选项序号',
  UNKNOWN_ARC_NODE: '未找到对应人物剧情节点',
  UNKNOWN_EVENT: '未找到对应事件',
  UNKNOWN_MESSAGE: '未找到该条消息',
  UNKNOWN_HOUSING: '未找到该置业方案',
  SCOPE_MISMATCH: '当前城镇不符合该置业条件',
  ALREADY_OWNED: '已置办过该项目，无需重复购入',
  UNKNOWN_CAR: '未找到该私家车型',
  CAR_LOCKED: '该车型尚未到上市年份',
  ROMANCE_OPTED_OUT: '你已婉拒感情线，本局专注跑货',
  ALREADY_MARRIED: '已经成家，无需重复办理',
  NOT_MARRIED: '需先成家后再开启育儿里程碑',
  ALREADY_ANIMATING: '正在赶路途中，请稍候或点击跳过',
  UNKNOWN_COMMAND: '未知指令',
};

export function formatErrorZh(code?: string): string {
  if (!code) return '操作未能完成';
  return ERROR_MESSAGES[code] ?? `操作未能完成（${code}）`;
}

export function getWeatherIconId(weatherId?: string): IconId {
  if (!weatherId) return 'weather_sun';
  const normalized = weatherId.toLowerCase();
  if (normalized.includes('storm') || normalized.includes('typhoon')) return 'weather_storm';
  if (normalized.includes('rain') || normalized.includes('drizzle')) return 'weather_rain';
  if (normalized.includes('snow') || normalized.includes('blizzard')) return 'weather_snow';
  if (normalized.includes('wind') || normalized.includes('sand') || normalized.includes('gale')) {
    return 'weather_wind';
  }
  return 'weather_sun';
}

export function mapPortraitToIconId(pathOrId?: string): IconId {
  if (!pathOrId) return 'icon_portrait_guest';
  if (pathOrId === 'icon_portrait_mentor' || pathOrId.includes('mentor')) {
    return 'icon_portrait_mentor';
  }
  if (pathOrId === 'icon_portrait_guest' || pathOrId.includes('guest')) {
    return 'icon_portrait_guest';
  }
  if (pathOrId === 'system_press') {
    return 'mail';
  }
  return 'icon_portrait_guest';
}
