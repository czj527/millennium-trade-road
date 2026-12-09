import type {
  CargoTrait,
  ConditionSpec,
  EffectSpec,
  SeasonId,
  TownTier,
  TrustTier,
} from '../types/dsl';
import type {
  CommodityArchetypeDef,
  ScenarioPack,
  TownGeoRecord,
  TownLoreRecord,
} from '../types/scenario';
import type { EngineEvent, GameState, NpcContactState } from '../types/state';
import { advanceDays } from './calendar';
import {
  clamp,
  computeNetWorth,
  getCommodity,
  getTownGeo,
  getTownLore,
  getVehicle,
} from './market';
import {
  computeTrustTier,
  enqueuePhoneMessage,
  renderTemplate,
  trustTierRank,
} from './npcContacts';
import { getBeltClimateZone, getTownWeather } from './weather';
import { haversineKm } from './travel';

function currentTownContext(
  pack: ScenarioPack,
  state: GameState
): { town: TownGeoRecord; lore: TownLoreRecord } | null {
  const town = getTownGeo(pack, state.currentTownId);
  if (!town) return null;
  const lore = getTownLore(pack, state.currentTownId);
  if (lore) return { town, lore };
  return {
    town,
    lore: {
      townId: town.id,
      climateZone: getBeltClimateZone(pack, town.belt),
      specialtyCommodityId: '',
      localSpecialtyNameZh: town.nameZh,
      loreBlurbZh: '',
      confidence: 'belt_fallback',
    },
  };
}

function ensureContact(state: GameState, npcId: string): NpcContactState {
  if (!state.npcContacts[npcId]) {
    state.npcContacts[npcId] = {
      npcId,
      met: true,
      trustScore: 0,
      favorCooldownDays: 0,
      triggeredArcNodeIds: [],
      friendLoanBalance: 0,
    };
  }
  return state.npcContacts[npcId];
}

function hasCargoTrait(pack: ScenarioPack, state: GameState, trait: CargoTrait): boolean {
  for (const lot of state.cargo) {
    const commodity = getCommodity(pack, lot.commodityId);
    if (commodity && commodity.trait === trait) return true;
  }
  return false;
}

/** 统一条件评估：所有可选字段取逻辑与（AND） */
export function evaluateCondition(pack: ScenarioPack, state: GameState, cond: ConditionSpec): boolean {
  const calendar = state.calendar;
  if (cond.yearMin !== undefined && calendar.year < cond.yearMin) return false;
  if (cond.yearMax !== undefined && calendar.year > cond.yearMax) return false;
  if (cond.months && cond.months.length > 0 && !cond.months.includes(calendar.month)) return false;
  if (cond.seasons && cond.seasons.length > 0 && !cond.seasons.includes(calendar.season)) return false;

  const context = currentTownContext(pack, state);
  if (cond.townTiers && cond.townTiers.length > 0) {
    if (!context || !cond.townTiers.includes(context.town.tier)) return false;
  }
  if (cond.belts && cond.belts.length > 0) {
    if (!context || !cond.belts.includes(context.town.belt)) return false;
  }
  if (cond.eraTags && cond.eraTags.length > 0) {
    const tags = context?.lore.eraTags ?? [];
    if (!cond.eraTags.some((tag) => tags.includes(tag))) return false;
  }
  if (cond.weatherIds && cond.weatherIds.length > 0) {
    if (!context) return false;
    const weather = getTownWeather(pack, state, context.lore.climateZone);
    if (!cond.weatherIds.includes(weather.id)) return false;
  }

  if (cond.minVehicleRank !== undefined) {
    const vehicle = getVehicle(pack, state.vehicleId);
    if (!vehicle || vehicle.rank < cond.minVehicleRank) return false;
  }
  if (cond.minNetWorth !== undefined && computeNetWorth(pack, state) < cond.minNetWorth) return false;
  if (cond.hasCargoTrait && !hasCargoTrait(pack, state, cond.hasCargoTrait)) return false;

  if (cond.requiredFlags && cond.requiredFlags.length > 0) {
    for (const flag of cond.requiredFlags) {
      if (state.storyFlags[flag] !== true) return false;
    }
  }
  if (cond.excludedFlags && cond.excludedFlags.length > 0) {
    for (const flag of cond.excludedFlags) {
      if (state.storyFlags[flag] === true) return false;
    }
  }
  if (cond.minNpcTrust) {
    for (const [npcId, required] of Object.entries(cond.minNpcTrust) as Array<[string, TrustTier]>) {
      const contact = state.npcContacts[npcId];
      const tier = computeTrustTier(contact?.trustScore ?? 0, pack.economy.trustThresholds);
      if (trustTierRank(tier) < trustTierRank(required)) return false;
    }
  }
  if (cond.lifeTrackActive && cond.lifeTrackActive.length > 0) {
    for (const track of cond.lifeTrackActive) {
      if (!state.life.activeTracks.includes(track)) return false;
    }
  }
  return true;
}

function revealTownsBy(
  pack: ScenarioPack,
  state: GameState,
  count: number,
  scope: 'nearby' | 'belt' | 'hub' | undefined
): void {
  if (count <= 0) return;
  const current = getTownGeo(pack, state.currentTownId);
  const fog = pack.townsGeo.filter((town) => !state.revealedTownIds.includes(town.id));
  let candidates = fog;
  if (scope === 'belt' && current) {
    candidates = fog.filter((town) => town.belt === current.belt);
  } else if (scope === 'hub') {
    candidates = fog.filter((town) => town.tier === 1);
  }
  if (scope === 'nearby' && current) {
    candidates = [...fog].sort(
      (a, b) =>
        haversineKm(current.lon, current.lat, a.lon, a.lat) -
        haversineKm(current.lon, current.lat, b.lon, b.lat)
    );
  }
  // 范围过窄时退回到最近的 fog 城镇，避免人情牌落空
  if (candidates.length < Math.min(count, fog.length) && current) {
    const chosen = new Set(candidates.map((town) => town.id));
    const rest = fog
      .filter((town) => !chosen.has(town.id))
      .sort(
        (a, b) =>
          haversineKm(current.lon, current.lat, a.lon, a.lat) -
          haversineKm(current.lon, current.lat, b.lon, b.lat)
      );
    candidates = [...candidates, ...rest];
  }
  let revealed = 0;
  for (const town of candidates) {
    if (revealed >= count) break;
    if (state.revealedTownIds.includes(town.id)) continue;
    state.revealedTownIds.push(town.id);
    revealed += 1;
  }
}

/** 完整实现 11 种 EffectSpec，返回其引发的细粒度事件 */
export function applyEffects(
  pack: ScenarioPack,
  state: GameState,
  effects: EffectSpec[]
): EngineEvent[] {
  const events: EngineEvent[] = [];
  for (const effect of effects) {
    switch (effect.type) {
      case 'cash':
        state.cash = Math.max(0, state.cash + effect.delta);
        break;
      case 'cargo': {
        const commodity: CommodityArchetypeDef | undefined = getCommodity(pack, effect.commodityId);
        if (!commodity) break;
        const qtyDelta = Math.trunc(effect.qtyDelta);
        if (qtyDelta === 0) break;
        const lot = state.cargo.find((item) => item.commodityId === effect.commodityId);
        if (qtyDelta > 0) {
          if (lot) {
            const totalQty = lot.qty + qtyDelta;
            lot.avgUnitCost =
              Math.round(
                ((lot.avgUnitCost * lot.qty + commodity.basePrice * qtyDelta) / totalQty) * 100
              ) / 100;
            lot.freshness = Math.round((lot.freshness * lot.qty + 100 * qtyDelta) / totalQty);
            lot.qty = totalQty;
          } else {
            state.cargo.push({
              commodityId: effect.commodityId,
              qty: qtyDelta,
              avgUnitCost: commodity.basePrice,
              freshness: 100,
            });
          }
        } else if (lot) {
          lot.qty += qtyDelta;
          if (lot.qty <= 0) {
            state.cargo = state.cargo.filter((item) => item !== lot);
          }
        }
        break;
      }
      case 'freshness': {
        const remaining: typeof state.cargo = [];
        for (const lot of state.cargo) {
          const commodity = getCommodity(pack, lot.commodityId);
          if (commodity?.trait !== 'perishable') {
            remaining.push(lot);
            continue;
          }
          lot.freshness = clamp(Math.round(lot.freshness + effect.delta), 0, 100);
          if (lot.freshness > 0) remaining.push(lot);
        }
        state.cargo = remaining;
        break;
      }
      case 'delayDays': {
        if (effect.days > 0) {
          events.push(...advanceDays(pack, state, Math.floor(effect.days)));
        }
        break;
      }
      case 'setFlag':
        state.storyFlags[effect.flag] = effect.value ?? true;
        break;
      case 'npcTrust': {
        const contact = ensureContact(state, effect.npcId);
        contact.trustScore += effect.delta;
        contact.met = true;
        break;
      }
      case 'heat': {
        if (effect.commodityId) {
          const key = `${state.currentTownId}:${effect.commodityId}`;
          state.routeHeat[key] = clamp((state.routeHeat[key] ?? 0) + effect.delta, 0, 1);
        } else {
          const prefix = `${state.currentTownId}:`;
          for (const key of Object.keys(state.routeHeat)) {
            if (!key.startsWith(prefix)) continue;
            state.routeHeat[key] = clamp(state.routeHeat[key] + effect.delta, 0, 1);
          }
        }
        break;
      }
      case 'revealTowns':
        revealTownsBy(pack, state, Math.trunc(effect.count), effect.scope);
        break;
      case 'pushPhoneMsg': {
        const template = pack.phoneFeed.find((item) => item.id === effect.templateId);
        if (!template) break;
        events.push(...enqueuePhoneMessage(pack, state, template).events);
        break;
      }
      case 'recordChronicle':
        state.chronicle.push({
          year: state.calendar.year,
          month: state.calendar.month,
          actId: state.calendar.currentActId,
          tag: effect.tag,
          textZh: renderTemplate(pack, state, effect.textZh),
          textEn: effect.textEn,
        });
        break;
      case 'grantFriendLoan': {
        const contact = ensureContact(state, effect.npcId);
        const amount = Math.max(0, effect.amount);
        state.cash += amount;
        contact.friendLoanBalance += amount;
        contact.met = true;
        events.push({ type: 'FRIEND_LOAN_GRANTED', npcId: effect.npcId, amount });
        break;
      }
      default:
        break;
    }
  }
  return events;
}

/** 供内容门禁复用：ConditionSpec 合法性检查辅助（类型级别只读） */
export function isSeasonId(value: string): value is SeasonId {
  return value === 'spring' || value === 'summer' || value === 'autumn' || value === 'winter';
}

export function isTownTier(value: number): value is TownTier {
  return value === 1 || value === 2 || value === 3;
}
