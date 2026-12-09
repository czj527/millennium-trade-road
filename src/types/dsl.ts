/**
 * 冻结契约：统一条件与效果 DSL（依据 ARCH-001 第三节）
 * Phase 0A 阶段由架构侧冻结，实现单严禁擅自改名或删除既有字段。
 */

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export type ClimateZoneId =
  | 'south_coast'
  | 'jiangnan'
  | 'north_plain'
  | 'northeast'
  | 'southwest'
  | 'northwest';

export type CargoTrait = 'perishable' | 'fragile' | 'durable';

/** 隐藏交情四档：UI 层严禁直接暴露底层 numeric trustScore 进度条 */
export type TrustTier = 'stranger' | 'acquaintance' | 'trusted' | 'sworn';

export const TRUST_TIER_ORDER: readonly TrustTier[] = [
  'stranger',
  'acquaintance',
  'trusted',
  'sworn',
] as const;

export interface TrustThresholds {
  acquaintance: number;
  trusted: number;
  sworn: number;
}

export type TownTier = 1 | 2 | 3;

/** 三种路线策略：省道慢行 / 干线直达 / 连夜抢跑 */
export type RouteStrategyId = 'provincial' | 'highway' | 'overnight';

/** 完全可选人生支线维度（未激活时对核心商贸主循环零干扰） */
export type LifeTrackId = 'housing' | 'car' | 'partner' | 'child';

export interface ConditionSpec {
  yearMin?: number;
  yearMax?: number;
  /** 1..12 */
  months?: number[];
  seasons?: SeasonId[];
  townTiers?: TownTier[];
  belts?: string[];
  /** 命中当前城镇 TownLoreRecord.eraTags 之一即满足 */
  eraTags?: string[];
  weatherIds?: string[];
  minVehicleRank?: number;
  minNetWorth?: number;
  hasCargoTrait?: CargoTrait;
  /** 所有标记必须为 true（跨十年伏笔回收） */
  requiredFlags?: string[];
  /** 任一标记为 true 则不满足 */
  excludedFlags?: string[];
  /** 对应 NPC 隐性交情档位须 >= 指定档位 */
  minNpcTrust?: Record<string, TrustTier>;
  /** 须全部处于激活态的人生支线 */
  lifeTrackActive?: LifeTrackId[];
}

export type EffectSpec =
  | { type: 'cash'; delta: number }
  | { type: 'cargo'; commodityId: string; qtyDelta: number }
  /** 生鲜损耗（负值）或保鲜修复（正值），夹取在 0..100 */
  | { type: 'freshness'; delta: number }
  /** 天气/路阻耽搁工期（须 >= 0） */
  | { type: 'delayDays'; days: number }
  /** 写入隐性命运/彩蛋标记，value 省略时默认 true */
  | { type: 'setFlag'; flag: string; value?: boolean }
  /** 后台隐性增减交情分 */
  | { type: 'npcTrust'; npcId: string; delta: number }
  /** 增减热度（指定 commodityId 作用于当前城该货，省略作用于当前城全部货） */
  | { type: 'heat'; commodityId?: string; delta: number }
  /** 将若干 fog 城镇升级为 rumored（仍不泄露精确报价） */
  | { type: 'revealTowns'; count: number; scope?: 'nearby' | 'belt' | 'hub' }
  /** 按模板 ID 往随身手机投递一条消息 */
  | { type: 'pushPhoneMsg'; templateId: string }
  /** 写入《五年纪事》条目 */
  | { type: 'recordChronicle'; tag: string; textZh: string; textEn?: string }
  /** 老友无息江湖救急借款 */
  | { type: 'grantFriendLoan'; npcId: string; amount: number };
