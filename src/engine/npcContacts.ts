import type { ConditionSpec, TrustTier, TrustThresholds } from '../types/dsl';
import { TRUST_TIER_ORDER } from '../types/dsl';
import type { MajorNpcDef, PhoneMessageTemplateDef, ScenarioPack } from '../types/scenario';
import type {
  EngineEvent,
  GameState,
  NpcContactState,
  PhoneMessageRecord,
  PublicNpcContactView,
} from '../types/state';
import { evaluateCondition } from './dslRunner';
import { getTownGeo } from './market';
import { clamp } from './market';
import { haversineKm } from './travel';

/** 隐性交情档位：UI 层只可见档位，绝不可见数值 */
export function computeTrustTier(score: number, thresholds: TrustThresholds): TrustTier {
  if (score >= thresholds.sworn) return 'sworn';
  if (score >= thresholds.trusted) return 'trusted';
  if (score >= thresholds.acquaintance) return 'acquaintance';
  return 'stranger';
}

export function trustTierRank(tier: TrustTier): number {
  return TRUST_TIER_ORDER.indexOf(tier);
}

export function getNpcDef(pack: ScenarioPack, npcId: string): MajorNpcDef | undefined {
  return pack.npcs.find((npc) => npc.id === npcId);
}

export function getContact(state: GameState, npcId: string): NpcContactState | undefined {
  return state.npcContacts[npcId];
}

/** 手机模板变量白名单（仅这 7 个） */
export function renderTemplate(pack: ScenarioPack, state: GameState, text: string): string {
  if (!text) return text;
  const home = getTownGeo(pack, state.homeTownId);
  const current = getTownGeo(pack, state.currentTownId);
  const vehicle = pack.vehicles.find((item) => item.id === state.vehicleId);
  const values: Record<string, string> = {
    playerName: state.playerName,
    homeTown: home?.nameZh ?? '',
    currentTown: current?.nameZh ?? '',
    year: String(state.calendar.year),
    month: String(state.calendar.month),
    'vehicle.nameZh': vehicle?.nameZh ?? '',
    'vehicle.capacityKg': vehicle ? String(vehicle.capacityKg) : '',
  };
  return text.replace(/\{([^{}]+)\}/g, (match, key: string) => {
    const value = values[key];
    return value === undefined ? match : value;
  });
}

function nextUid(state: GameState): string {
  return `msg_${state.calendar.year}_${state.calendar.month}_${state.calendar.day}_${state.phoneInbox.length}`;
}

function applyMarketShock(state: GameState, template: PhoneMessageTemplateDef, uid: string): void {
  const shock = template.marketShock;
  if (template.channel !== 'news' || !shock) return;
  state.activeShocks.push({
    id: `shock_${uid}`,
    sourceTemplateId: template.id,
    commodityId: shock.commodityId,
    belt: shock.belt,
    priceMult: shock.priceMult,
    remainingDays: shock.durationDays,
  });
}

/** 入队一条手机消息（渲染模板变量、新闻可附带市场冲击） */
export function enqueuePhoneMessage(
  pack: ScenarioPack,
  state: GameState,
  template: PhoneMessageTemplateDef
): { record: PhoneMessageRecord; events: EngineEvent[] } {
  const uid = nextUid(state);
  const record: PhoneMessageRecord = {
    uid,
    templateId: template.id,
    channel: template.channel,
    senderId: template.senderId,
    sentAt: { year: state.calendar.year, month: state.calendar.month, day: state.calendar.day },
    bodyZh: renderTemplate(pack, state, template.bodyZh),
    read: false,
  };
  if (template.titleZh) record.titleZh = renderTemplate(pack, state, template.titleZh);
  state.phoneInbox.push(record);
  if (!state.triggeredPhoneTemplateIds.includes(template.id)) {
    state.triggeredPhoneTemplateIds.push(template.id);
  }
  applyMarketShock(state, template, uid);
  return { record, events: [{ type: 'PHONE_MSG_RECEIVED', message: record }] };
}

/** 到达城镇后最多投递 1 条符合条件的普通消息（新闻/老友/朋友圈） */
export function deliverArrivalMessage(pack: ScenarioPack, state: GameState): EngineEvent[] {
  const channels = new Set(['news', 'friend_dm', 'social_feed']);
  const template = pack.phoneFeed.find(
    (item) =>
      channels.has(item.channel) &&
      !state.triggeredPhoneTemplateIds.includes(item.id) &&
      evaluateCondition(pack, state, item.condition)
  );
  if (!template) return [];
  return enqueuePhoneMessage(pack, state, template).events;
}

function countConditionSpecificity(cond: ConditionSpec): number {
  let score = 0;
  if (cond.yearMin !== undefined) score += 1;
  if (cond.yearMax !== undefined) score += 1;
  if (cond.months && cond.months.length > 0) score += 1;
  if (cond.seasons && cond.seasons.length > 0) score += 1;
  if (cond.townTiers && cond.townTiers.length > 0) score += 1;
  if (cond.belts && cond.belts.length > 0) score += 1;
  if (cond.eraTags && cond.eraTags.length > 0) score += 1;
  if (cond.weatherIds && cond.weatherIds.length > 0) score += 1;
  if (cond.minVehicleRank !== undefined) score += 1;
  if (cond.minNetWorth !== undefined) score += 1;
  if (cond.hasCargoTrait !== undefined) score += 1;
  score += cond.requiredFlags?.length ?? 0;
  score += cond.excludedFlags?.length ?? 0;
  score += cond.minNpcTrust ? Object.keys(cond.minNpcTrust).length : 0;
  score += cond.lifeTrackActive?.length ?? 0;
  return score;
}

/**
 * 每年拜年档：按 senderId 分组，每位发件人每年仅投递最贴合当年处境的 1 条模板。
 * 优先级：尚未投递过的新模板 > 条件更具体（匹配字段更多）> 剧本声明顺序。
 */
export function deliverNewYearMessages(pack: ScenarioPack, state: GameState): EngineEvent[] {
  const grouped = new Map<
    string,
    Array<{ template: PhoneMessageTemplateDef; unseen: boolean; specificity: number; order: number }>
  >();

  pack.phoneFeed.forEach((template, order) => {
    if (template.channel !== 'new_year') return;
    if (!evaluateCondition(pack, state, template.condition)) return;
    const list = grouped.get(template.senderId) ?? [];
    list.push({
      template,
      unseen: !state.triggeredPhoneTemplateIds.includes(template.id),
      specificity: countConditionSpecificity(template.condition),
      order,
    });
    grouped.set(template.senderId, list);
  });

  const events: EngineEvent[] = [];
  for (const candidates of grouped.values()) {
    candidates.sort((a, b) => {
      if (a.unseen !== b.unseen) return a.unseen ? -1 : 1;
      if (a.specificity !== b.specificity) return b.specificity - a.specificity;
      return a.order - b.order;
    });
    events.push(...enqueuePhoneMessage(pack, state, candidates[0].template).events);
  }
  return events;
}

/** 对外通讯录：显式组装字段，绝不包含 trustScore 与对象展开 */
export function getPublicNpcContacts(pack: ScenarioPack, state: GameState): PublicNpcContactView[] {
  const year = state.calendar.year;
  const views: PublicNpcContactView[] = [];
  for (const npc of pack.npcs) {
    if (npc.introYear > year) continue;
    const contact = state.npcContacts[npc.id];
    const trustScore = contact?.trustScore ?? 0;
    const tier = computeTrustTier(trustScore, pack.economy.trustThresholds);
    const cooldown = contact?.favorCooldownDays ?? 0;
    const met = contact?.met ?? false;
    const unlocked = trustTierRank(tier) >= trustTierRank(npc.favorSkill.minTrustTier);
    const portraitPath =
      npc.portraitByEra[state.calendar.currentActId] ?? Object.values(npc.portraitByEra)[0] ?? '';
    views.push({
      npcId: npc.id,
      nameZh: npc.nameZh,
      archetypeLabelZh: npc.archetypeLabelZh,
      met,
      trustTier: tier,
      portraitPath,
      favorSkill: {
        id: npc.favorSkill.id,
        nameZh: npc.favorSkill.nameZh,
        descZh: npc.favorSkill.descZh,
        unlocked,
        cooldownDays: cooldown,
        canUse: met && unlocked && cooldown === 0,
      },
      friendLoanBalance: contact?.friendLoanBalance ?? 0,
    });
  }
  return views;
}

export interface FavorResult {
  ok: boolean;
  error?: string;
  events: EngineEvent[];
}

/** 使用人情牌：校验登场、档位、冷却，执行 5 种技能之一 */
export function useNpcFavor(pack: ScenarioPack, state: GameState, npcId: string): FavorResult {
  const events: EngineEvent[] = [];
  if (state.completed) return { ok: false, error: 'GAME_COMPLETED', events };
  const npc = getNpcDef(pack, npcId);
  const contact = state.npcContacts[npcId];
  if (!npc || !contact || !contact.met) return { ok: false, error: 'NPC_NOT_MET', events };
  const tier = computeTrustTier(contact.trustScore, pack.economy.trustThresholds);
  if (trustTierRank(tier) < trustTierRank(npc.favorSkill.minTrustTier)) {
    return { ok: false, error: 'TRUST_TOO_LOW', events };
  }
  if (contact.favorCooldownDays > 0) return { ok: false, error: 'FAVOR_COOLDOWN', events };

  const effect = npc.favorSkill.effect;
  switch (effect.kind) {
    case 'reveal_nearby': {
      const current = getTownGeo(pack, state.currentTownId);
      const fog = pack.townsGeo
        .filter((town) => !state.revealedTownIds.includes(town.id))
        .map((town) => ({
          town,
          distance: current
            ? haversineKm(current.lon, current.lat, town.lon, town.lat)
            : Number.POSITIVE_INFINITY,
        }))
        .sort((a, b) => a.distance - b.distance);
      let revealed = 0;
      for (const item of fog) {
        if (revealed >= effect.count) break;
        state.revealedTownIds.push(item.town.id);
        revealed += 1;
      }
      break;
    }
    case 'bypass_weather_trip':
      state.activeTripBuffs.bypassWeather = true;
      break;
    case 'protect_cargo_trip':
      state.activeTripBuffs.cargoProtectionPct = Math.max(
        state.activeTripBuffs.cargoProtectionPct,
        effect.reductionPct
      );
      break;
    case 'preview_next_news': {
      const news = pack.phoneFeed.find(
        (item) => item.channel === 'news' && !state.triggeredPhoneTemplateIds.includes(item.id)
      );
      state.previewedNewsTemplateId = news?.id ?? null;
      break;
    }
    case 'cool_heat': {
      const prefix = `${state.currentTownId}:`;
      for (const key of Object.keys(state.routeHeat)) {
        if (!key.startsWith(prefix)) continue;
        state.routeHeat[key] = clamp(state.routeHeat[key] - effect.amount, 0, 1);
      }
      break;
    }
    default:
      return { ok: false, error: 'UNKNOWN_FAVOR', events };
  }

  contact.favorCooldownDays = npc.favorSkill.cooldownDays;
  events.push({ type: 'NPC_FAVOR_USED', npcId: npc.id, skillId: npc.favorSkill.id });
  return { ok: true, events };
}

/** 老友救急借款的偿还 */
export function repayFriendLoan(
  pack: ScenarioPack,
  state: GameState,
  npcId: string,
  amount: number
): FavorResult {
  const events: EngineEvent[] = [];
  if (!Number.isInteger(amount) || amount <= 0) return { ok: false, error: 'INVALID_AMOUNT', events };
  const contact = state.npcContacts[npcId];
  if (!contact || contact.friendLoanBalance <= 0) {
    return { ok: false, error: 'NO_FRIEND_LOAN', events };
  }
  if (state.cash <= 0) return { ok: false, error: 'INSUFFICIENT_CASH', events };
  const paid = Math.min(amount, contact.friendLoanBalance, state.cash);
  state.cash -= paid;
  contact.friendLoanBalance -= paid;
  events.push({
    type: 'FRIEND_LOAN_REPAID',
    npcId,
    amount: paid,
    remaining: contact.friendLoanBalance,
  });
  return { ok: true, events };
}
