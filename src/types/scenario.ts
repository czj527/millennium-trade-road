/**
 * 冻结契约：ScenarioPack 总接口与 8 大内容槽位 Schema（依据 ARCH-001 第四节）
 * 引擎层所有规则与数值必须由此注入，严禁在 src/engine/ 中硬编码具体剧本/年份/人物。
 */

import type {
  CargoTrait,
  ClimateZoneId,
  ConditionSpec,
  EffectSpec,
  RouteStrategyId,
  SeasonId,
  TownTier,
  TrustThresholds,
  TrustTier,
} from './dsl';

/** public/data/towns-*.json 原始 12 字段紧凑元组格式 */
export type CompactTownTuple = [
  id: number,
  en: string,
  zh: string,
  cc: string,
  adm: string,
  lon: number,
  lat: number,
  pop: number,
  tier: TownTier,
  arch: number,
  belt: string,
  spec: string | null,
];

export interface CompactGeoFile {
  version: number;
  country: string;
  fields: string[];
  towns: CompactTownTuple[];
}

/** 槽位 2a：归一化后的城镇地理索引 */
export interface TownGeoRecord {
  id: number;
  nameEn: string;
  nameZh: string;
  countryCode: string;
  adminRegion: string;
  lon: number;
  lat: number;
  population: number;
  tier: TownTier;
  arch: number;
  belt: string;
  legacySpecId: string | null;
}

export interface BeltDef {
  id: string;
  nameZh: string;
  nameEn?: string;
  defaultClimateZone: ClimateZoneId;
}

/** 槽位 1：随身手机时代形态 */
export type PhoneDeviceEra =
  | 'pager_bw'
  | 'color_sms_qq'
  | 'smartphone_wechat'
  | 'fullscreen_radar';

export interface EraActDef {
  id: string;
  startYear: number;
  endYear: number;
  titleZh: string;
  uiThemeToken: string;
  phoneDevice: PhoneDeviceEra;
  macroHeadlineZh: string[];
  summaryReviewPromptZh: string;
}

export interface InfraMilestoneDef {
  year: number;
  id: string;
  labelZh: string;
  /** 省略或空数组表示全剧本生效 */
  affectedBelts?: string[];
  travelTimeMult: number;
  fareMult: number;
  mapVisualLayer: 'national_road' | 'expressway' | 'highspeed_rail' | 'air_hub';
}

export interface EraTimelinePack {
  startYear: number;
  /** 1..12 */
  startMonth: number;
  endYear: number;
  /** 1..12 */
  endMonth: number;
  /** 压缩历法每月固定天数（例如 30） */
  daysPerMonth: number;
  acts: EraActDef[];
  infraMilestones: InfraMilestoneDef[];
}

/** 槽位 2b：单城风物考据条目 */
export interface TownLoreRecord {
  townId: number;
  climateZone: ClimateZoneId;
  specialtyCommodityId: string;
  localSpecialtyNameZh: string;
  localSpecialtyNameEn?: string;
  loreBlurbZh: string;
  eraTags?: string[];
  confidence: 'verified' | 'belt_fallback';
}

/** 槽位 3：核心经济商品大类与时代生命周期 */
export interface CommodityLifecycleDef {
  introYear: number;
  peakYears: [number, number];
  sunsetYear?: number;
  sunsetAnnualDecay?: number;
  floorMult?: number;
}

export interface CommodityArchetypeDef {
  id: string;
  tier: 1 | 2 | 3 | 4;
  basePrice: number;
  weightKg: number;
  trait: CargoTrait;
  /** trait === 'perishable' 时必填，每 10 游戏天基础鲜度扣减（0..1 比例，转为 *100 点数） */
  spoilagePer10Days?: number;
  /** trait === 'fragile' 时必填，基础单趟破损概率（0..1） */
  fragileBreakRisk?: number;
  productionBelts: string[];
  demandBelts: string[];
  seasonalBias?: Partial<Record<SeasonId, number>>;
  /** 0..1 易内卷程度 */
  involutionRate: number;
  lifecycle: CommodityLifecycleDef;
  /** 必须命中 ScenarioPack.validIconSvgIds，严禁系统原生 Emoji */
  iconSvgId: string;
  nameZh: string;
  nameEn: string;
  tipZh: string;
}

/** 槽位 4：载具与三层物流升维 */
export interface VehicleDef {
  rank: number;
  id: string;
  unlockYear: number;
  cost: number;
  capacityKg: number;
  maxRangeKm: number;
  speedKmh: number;
  fixedDispatchCost: number;
  farePerKm: number;
  monthlyUpkeep: number;
  maxCommodityTier: 1 | 2 | 3 | 4;
  bulkAccessLevel: 1 | 2 | 3;
  /** 必须命中 ScenarioPack.validIconSvgIds，严禁系统原生 Emoji */
  iconSvgId: string;
  nameZh: string;
  descZh: string;
}

export interface RouteStrategyDef {
  id: RouteStrategyId;
  nameZh: string;
  timeMult: number;
  fareMult: number;
  spoilageMult: number;
  fragileRiskMult: number;
  eventChance: number;
  weatherRiskMult: number;
}

/** 槽位 5：气候带四季天气规则 */
export interface WeatherDef {
  id: string;
  nameZh: string;
  mapOverlayStyle: 'clear' | 'rain' | 'snow' | 'storm' | 'sand' | 'heat';
  travelTimeMult: number;
  provincialRoadRisk: number;
  spoilageMult: number;
  surgeCommodityIds: string[];
  surgePriceMult: number;
}

export interface ClimateSeasonMatrix {
  climateZone: ClimateZoneId;
  season: SeasonId;
  /** weatherId -> 正权重 */
  weights: Record<string, number>;
}

export interface WeatherPack {
  defaultWeatherId: string;
  weathers: WeatherDef[];
  climateSeasonMatrix: ClimateSeasonMatrix[];
}

/** 槽位 6：主要 NPC 隐性命运图谱与人情牌 */
export type NpcFavorSkillEffect =
  | { kind: 'reveal_nearby'; count: number }
  | { kind: 'bypass_weather_trip' }
  | { kind: 'protect_cargo_trip'; reductionPct: number }
  | { kind: 'preview_next_news' }
  | { kind: 'cool_heat'; amount: number };

export interface NpcFavorSkillDef {
  id: string;
  nameZh: string;
  descZh: string;
  minTrustTier: TrustTier;
  cooldownDays: number;
  effect: NpcFavorSkillEffect;
}

export interface NpcArcChoiceDef {
  labelZh: string;
  replyZh: string;
  effects: EffectSpec[];
}

export interface NpcArcNodeDef {
  id: string;
  condition: ConditionSpec;
  dialogueZh: string;
  choices: NpcArcChoiceDef[];
}

export interface NpcChronicleEntryDef {
  actId: string;
  requiredFlag?: string;
  byTrustTier: Record<TrustTier, string>;
}

export interface MajorNpcDef {
  id: string;
  nameZh: string;
  introYear: number;
  homeBelt: string;
  archetypeLabelZh: string;
  /** eraActId -> 头像资源路径或 icon ID */
  portraitByEra: Record<string, string>;
  favorSkill: NpcFavorSkillDef;
  arcNodes: NpcArcNodeDef[];
  chronicleByAct: NpcChronicleEntryDef[];
}

/** 槽位 7a：次要时代群像 */
export interface CameoCharacterDef {
  id: string;
  nameZh: string;
  activeYears: [number, number];
  avatarSvgOrPath: string;
  catchphrasesZh: string[];
}

/** 槽位 7b：统一事件槽 */
export interface EventRiskOutcomeDef {
  winChance: number;
  winTextZh: string;
  winEffects: EffectSpec[];
  loseTextZh: string;
  loseEffects: EffectSpec[];
}

export interface EventChoiceDef {
  labelZh: string;
  costHintZh?: string;
  riskOutcome?: EventRiskOutcomeDef;
  safeTextZh?: string;
  safeEffects?: EffectSpec[];
}

export interface GameEventDef {
  id: string;
  category: 'road' | 'market' | 'weather' | 'cameo' | 'spring_festival';
  speakerId?: string;
  repeatable?: boolean;
  weight: number;
  condition: ConditionSpec;
  titleZh: string;
  bodyZh: string;
  choices: EventChoiceDef[];
}

/** 槽位 7c：随身手机收件箱消息模板 */
export type PhoneMessageChannel =
  | 'news'
  | 'new_year'
  | 'friend_dm'
  | 'social_feed'
  | 'urgent_contract';

export interface MarketShockDef {
  commodityId: string;
  belt?: string;
  priceMult: number;
  durationDays: number;
}

export interface PhoneMessageTemplateDef {
  id: string;
  channel: PhoneMessageChannel;
  /** 'system_press' | majorNpc.id | cameo.id */
  senderId: string;
  condition: ConditionSpec;
  titleZh?: string;
  /** 允许模板变量：{playerName} {homeTown} {currentTown} {year} {month} {vehicle.nameZh} {vehicle.capacityKg} */
  bodyZh: string;
  /** 仅 channel === 'news' 允许配置 */
  marketShock?: MarketShockDef;
}

/** 槽位 8：完全可选的人生支线 */
export interface HousingOptionDef {
  id: string;
  scope: 'hometown' | 'tier2' | 'tier1';
  basePrice2000: number;
  /** 年份 -> 相对倍率（按年份线性插值） */
  priceIndexByYear: Record<number, number>;
  downPaymentRatio: number;
  mortgageAnnualRate: number;
  mortgageMonths: number;
  nameZh: string;
  blurbZh: string;
}

export interface PersonalCarDef {
  id: string;
  unlockYear: number;
  price: number;
  nameZh: string;
  blurbZh: string;
}

export interface LifeTracksPack {
  /** 玩家永久婉拒感情线时写入 storyFlags 的标记名 */
  romanceDeclinedFlag: string;
  childMonthlyUpkeep: number;
  housingOptions: HousingOptionDef[];
  personalCars: PersonalCarDef[];
  /** 每个偶遇事件必须包含写入 romanceDeclinedFlag 的永久婉拒选项 */
  companionEncounters: GameEventDef[];
  familyMilestoneLetters: PhoneMessageTemplateDef[];
}

/** 剧本级经济与运行参数（杜绝引擎魔法数字） */
export interface ScenarioEconomyConfig {
  currencySymbol: string;
  startingCash: number;
  startingVehicleId: string;
  defaultStartTownId: number;
  initialRevealRadiusKm: number;
  initialMinRevealedCount: number;
  /** 同城卖出价相对买入价系数，必须严格满足 0 < sellSpreadRatio < 1（保证 0 同城套利） */
  sellSpreadRatio: number;
  productionBeltMult: number;
  demandBeltMult: number;
  specialtyPriceMult: number;
  baseStockByTier: Record<TownTier, number>;
  /** 满热度（1.0）时最大售价压低比例（0..0.8） */
  maxInvolutionPenalty: number;
  /** 每次跨月热度自然衰减量 */
  heatDecayPerMonth: number;
  /** 单品售价/买价相对 basePrice 的最小下限倍率 */
  minPriceRatio: number;
  /** 单品买价相对 basePrice 的最大上限倍率 */
  maxPriceRatio: number;
  /** 单趟可用现金低于该阈值且空仓时触发老友救急借资 */
  friendLoanTriggerCash: number;
  friendLoanAmount: number;
  /** 每日等效行驶小时数（用于将 km / speedKmh 换算为游戏天数） */
  travelHoursPerDay: number;
  minTripDays: number;
  maxTripDays: number;
  /** 生鲜在指定高温季节的额外损耗倍率 */
  hotSeasonId: SeasonId;
  hotSeasonPerishableMult: number;
  /** 每年派发拜年短信的月份列表（1..12） */
  newYearMonths: number[];
  /** 隐性交情档位阈值 */
  trustThresholds: TrustThresholds;
  /** 在已购房城镇出发/到达的运费优惠倍率 */
  ownedHousingFareMult: number;
}

export interface ScenarioPack {
  id: string;
  version: string;
  titleZh: string;
  titleEn: string;
  belts: BeltDef[];
  /** 封闭矢量图标白名单，用于 Content Linter 校验 */
  validIconSvgIds: string[];
  economy: ScenarioEconomyConfig;
  eraTimeline: EraTimelinePack;
  townsGeo: TownGeoRecord[];
  townsLore: TownLoreRecord[];
  commodities: CommodityArchetypeDef[];
  vehicles: VehicleDef[];
  routeStrategies: RouteStrategyDef[];
  weather: WeatherPack;
  npcs: MajorNpcDef[];
  cameos: CameoCharacterDef[];
  events: GameEventDef[];
  phoneFeed: PhoneMessageTemplateDef[];
  lifeTracks: LifeTracksPack;
}
