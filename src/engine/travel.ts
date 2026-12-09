import type { RouteStrategyId } from '../types/dsl';
import type { GameEventDef, ScenarioPack, TownGeoRecord, TownLoreRecord, VehicleDef, WeatherDef } from '../types/scenario';
import type { EngineEvent, GameState, PendingEventState, TravelPreview } from '../types/state';
import { advanceDays } from './calendar';
import { evaluateCondition } from './dslRunner';
import {
  clamp,
  getCommodity,
  getTownGeo,
  getTownLore,
  getVehicle,
} from './market';
import { deliverArrivalMessage } from './npcContacts';
import { nextFloat, pickWeighted } from './rng';
import { getBeltClimateZone, getTownWeather } from './weather';

export interface TravelResult {
  ok: boolean;
  error?: string;
  events: EngineEvent[];
}

const EARTH_RADIUS_KM = 6371;

/** 球面距离，保留 1 位小数 */
export function haversineKm(aLon: number, aLat: number, bLon: number, bLat: number): number {
  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  const value = 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
  return Math.round(value * 10) / 10;
}

export function getRouteStrategy(pack: ScenarioPack, strategy: RouteStrategyId) {
  return pack.routeStrategies.find((item) => item.id === strategy);
}

export function getTownClimateZone(pack: ScenarioPack, town: TownGeoRecord): TownLoreRecord['climateZone'] {
  const lore = getTownLore(pack, town.id);
  return lore?.climateZone ?? getBeltClimateZone(pack, town.belt);
}

/** 已建成基建里程碑的累计耗时/运费倍率 */
export function computeInfraMults(
  pack: ScenarioPack,
  state: GameState,
  fromBelt: string,
  toBelt: string
): { timeMult: number; fareMult: number } {
  let timeMult = 1;
  let fareMult = 1;
  for (const milestone of pack.eraTimeline.infraMilestones) {
    if (milestone.year > state.calendar.year) continue;
    const belts = milestone.affectedBelts ?? [];
    if (belts.length > 0 && !belts.includes(fromBelt) && !belts.includes(toBelt)) continue;
    timeMult *= milestone.travelTimeMult;
    fareMult *= milestone.fareMult;
  }
  return { timeMult, fareMult };
}

function resolveTravelWeather(
  pack: ScenarioPack,
  state: GameState,
  origin: TownGeoRecord
): { weather: WeatherDef; timeMult: number; roadRisk: number; spoilageMult: number } {
  const zone = getTownClimateZone(pack, origin);
  const weather = getTownWeather(pack, state, zone);
  if (state.activeTripBuffs.bypassWeather) {
    return { weather, timeMult: 1, roadRisk: 0, spoilageMult: 1 };
  }
  return {
    weather,
    timeMult: weather.travelTimeMult,
    roadRisk: weather.provincialRoadRisk,
    spoilageMult: weather.spoilageMult,
  };
}

interface TravelComputation {
  preview: TravelPreview;
  vehicle: VehicleDef;
  weather: WeatherDef;
  roadRisk: number;
  spoilageMult: number;
}

function computeTravel(
  pack: ScenarioPack,
  state: GameState,
  targetTownId: number,
  strategyId: RouteStrategyId
): TravelComputation | null {
  const origin = getTownGeo(pack, state.currentTownId);
  const target = getTownGeo(pack, targetTownId);
  const vehicle = getVehicle(pack, state.vehicleId);
  const strategy = getRouteStrategy(pack, strategyId);
  if (!origin || !target || !vehicle || !strategy) return null;
  if (target.id === origin.id) return null;

  const economy = pack.economy;
  const distanceKm = haversineKm(origin.lon, origin.lat, target.lon, target.lat);
  const { timeMult: infraTimeMult, fareMult: infraFareMult } = computeInfraMults(
    pack,
    state,
    origin.belt,
    target.belt
  );
  const weatherInfo = resolveTravelWeather(pack, state, origin);

  const housingDiscount = state.life.ownedHousing.some(
    (item) => item.townId === origin.id || item.townId === target.id
  )
    ? economy.ownedHousingFareMult
    : 1;

  const rawDays = (distanceKm / Math.max(1, vehicle.speedKmh * economy.travelHoursPerDay)) * strategy.timeMult;
  const estimatedDays = Math.round(
    clamp(rawDays * infraTimeMult * weatherInfo.timeMult, economy.minTripDays, economy.maxTripDays)
  );
  const fareCost = Math.max(
    0,
    Math.round(
      (vehicle.fixedDispatchCost + distanceKm * vehicle.farePerKm) *
        strategy.fareMult *
        infraFareMult *
        housingDiscount
    )
  );

  const inRange = distanceKm <= vehicle.maxRangeKm;
  const canAfford = state.cash >= fareCost;
  let blockedReason: string | undefined;
  if (!inRange) blockedReason = 'OUT_OF_RANGE';
  else if (!canAfford) blockedReason = 'INSUFFICIENT_CASH';

  return {
    preview: {
      fromTownId: origin.id,
      toTownId: target.id,
      strategy: strategy.id,
      distanceKm,
      estimatedDays,
      fareCost,
      weatherId: weatherInfo.weather.id,
      canAfford,
      inRange,
      ...(blockedReason ? { blockedReason } : {}),
    },
    vehicle,
    weather: weatherInfo.weather,
    roadRisk: weatherInfo.roadRisk,
    spoilageMult: weatherInfo.spoilageMult,
  };
}

/** 安全预览；非法目标/策略/同城返回 null */
export function getTravelPreview(
  pack: ScenarioPack,
  state: GameState,
  targetTownId: number,
  strategy: RouteStrategyId
): TravelPreview | null {
  const computed = computeTravel(pack, state, targetTownId, strategy);
  return computed ? computed.preview : null;
}

function processCargoOnTrip(
  pack: ScenarioPack,
  state: GameState,
  days: number,
  strategyId: RouteStrategyId,
  weatherRisk: number,
  weatherSpoilageMult: number
): { spoiledQty: number; brokenQty: number } {
  const strategy = getRouteStrategy(pack, strategyId);
  const economy = pack.economy;
  const protect = clamp(state.activeTripBuffs.cargoProtectionPct, 0, 1);
  const hotSeasonMult =
    state.calendar.season === economy.hotSeasonId ? economy.hotSeasonPerishableMult : 1;
  let spoiledQty = 0;
  let brokenQty = 0;

  const remaining: typeof state.cargo = [];
  for (const lot of state.cargo) {
    const commodity = getCommodity(pack, lot.commodityId);
    if (!commodity) {
      remaining.push(lot);
      continue;
    }

    if (commodity.trait === 'perishable') {
      const drop =
        (commodity.spoilagePer10Days ?? 0) *
        100 *
        (days / 10) *
        (strategy?.spoilageMult ?? 1) *
        weatherSpoilageMult *
        hotSeasonMult *
        (1 - protect);
      lot.freshness = clamp(Math.round(lot.freshness - drop), 0, 100);
      if (lot.freshness === 0) {
        spoiledQty += lot.qty;
        continue;
      }
    } else if (commodity.trait === 'fragile') {
      const risk = clamp(
        (commodity.fragileBreakRisk ?? 0) *
          (strategy?.fragileRiskMult ?? 1) *
          (1 + weatherRisk * (strategy?.weatherRiskMult ?? 1)) *
          (1 - protect),
        0,
        0.9
      );
      if (nextFloat(state) < risk) {
        const broken = Math.max(1, Math.ceil(lot.qty * 0.25));
        const actual = Math.min(broken, lot.qty);
        lot.qty -= actual;
        brokenQty += actual;
        if (lot.qty <= 0) continue;
      }
    }
    remaining.push(lot);
  }
  state.cargo = remaining;
  return { spoiledQty, brokenQty };
}

function makeChoiceViews(choices: GameEventDef['choices']): PendingEventState['choices'] {
  return choices.map((choice, index) => ({
    index,
    labelZh: choice.labelZh,
    ...(choice.costHintZh ? { costHintZh: choice.costHintZh } : {}),
    hasRisk: choice.riskOutcome !== undefined,
  }));
}

/** 尝试弹出待处理事件：优先 NPC 命运节点，其次随机事件池 */
function maybeTriggerPendingEvent(
  pack: ScenarioPack,
  state: GameState,
  strategyId: RouteStrategyId
): EngineEvent[] {
  if (state.pendingEvent !== null) return [];
  const events: EngineEvent[] = [];

  for (const npc of pack.npcs) {
    if (npc.introYear > state.calendar.year) continue;
    const contact = state.npcContacts[npc.id];
    if (!contact || !contact.met) continue;
    for (const arc of npc.arcNodes) {
      if (contact.triggeredArcNodeIds.includes(arc.id)) continue;
      if (!evaluateCondition(pack, state, arc.condition)) continue;
      const pending: PendingEventState = {
        kind: 'npc_arc',
        eventId: arc.id,
        npcId: npc.id,
        titleZh: npc.nameZh,
        bodyZh: arc.dialogueZh,
        speakerId: npc.id,
        choices: makeChoiceViews(arc.choices),
      };
      contact.triggeredArcNodeIds.push(arc.id);
      state.pendingEvent = pending;
      events.push({ type: 'EVENT_TRIGGERED', event: pending });
      return events;
    }
  }

  const strategy = getRouteStrategy(pack, strategyId);
  if (!strategy) return events;
  if (nextFloat(state) >= strategy.eventChance) return events;

  const candidates: Array<{ item: { event: GameEventDef; kind: 'event' | 'companion' }; weight: number }> = [];
  for (const event of pack.events) {
    if (!event.repeatable && state.triggeredEventIds.includes(event.id)) continue;
    if (!evaluateCondition(pack, state, event.condition)) continue;
    candidates.push({ item: { event, kind: 'event' }, weight: Math.max(0, event.weight) });
  }

  const romanceAvailable =
    !state.life.romanceOptedOut &&
    state.life.partnerStatus === 'none' &&
    state.storyFlags[pack.lifeTracks.romanceDeclinedFlag] !== true;
  if (romanceAvailable) {
    for (const event of pack.lifeTracks.companionEncounters) {
      if (!event.repeatable && state.triggeredEventIds.includes(event.id)) continue;
      if (!evaluateCondition(pack, state, event.condition)) continue;
      // 感情偶遇权重刻意压低，绝不打断纯商贸玩家节奏
      candidates.push({ item: { event, kind: 'companion' }, weight: Math.max(0, event.weight) * 0.15 });
    }
  }

  if (candidates.length === 0) return events;
  const picked = pickWeighted(state, candidates);
  const pending: PendingEventState = {
    kind: picked.kind,
    eventId: picked.event.id,
    titleZh: picked.event.titleZh,
    bodyZh: picked.event.bodyZh,
    ...(picked.event.speakerId ? { speakerId: picked.event.speakerId } : {}),
    choices: makeChoiceViews(picked.event.choices),
  };
  if (!picked.event.repeatable) state.triggeredEventIds.push(picked.event.id);
  state.pendingEvent = pending;
  events.push({ type: 'EVENT_TRIGGERED', event: pending });
  return events;
}

function maybeGrantFriendLoan(pack: ScenarioPack, state: GameState): EngineEvent[] {
  const economy = pack.economy;
  if (state.cash >= economy.friendLoanTriggerCash || state.cargo.length > 0) return [];
  let best: { npcId: string; trust: number } | null = null;
  for (const npc of pack.npcs) {
    const contact = state.npcContacts[npc.id];
    if (!contact || !contact.met) continue;
    if (!best || contact.trustScore > best.trust) {
      best = { npcId: npc.id, trust: contact.trustScore };
    }
  }
  if (!best) return [];
  const contact = state.npcContacts[best.npcId];
  const amount = Math.max(0, economy.friendLoanAmount);
  state.cash += amount;
  contact.friendLoanBalance += amount;
  return [{ type: 'FRIEND_LOAN_GRANTED', npcId: best.npcId, amount }];
}

function runArrivalHooks(pack: ScenarioPack, state: GameState, strategyId: RouteStrategyId): EngineEvent[] {
  const events: EngineEvent[] = [];
  events.push(...maybeGrantFriendLoan(pack, state));
  events.push(...deliverArrivalMessage(pack, state));
  events.push(...maybeTriggerPendingEvent(pack, state, strategyId));
  return events;
}

/** 执行赶路：扣运费、货物损耗、推进历法并触发到站钩子 */
export function travelTo(
  pack: ScenarioPack,
  state: GameState,
  targetTownId: number,
  strategyId: RouteStrategyId
): TravelResult {
  const events: EngineEvent[] = [];
  if (state.completed) return { ok: false, error: 'GAME_COMPLETED', events };
  if (state.pendingEvent) return { ok: false, error: 'PENDING_EVENT', events };
  if (targetTownId === state.currentTownId) return { ok: false, error: 'SAME_TOWN', events };

  const computed = computeTravel(pack, state, targetTownId, strategyId);
  if (!computed) return { ok: false, error: 'UNKNOWN_TARGET', events };
  if (!computed.preview.inRange) return { ok: false, error: 'OUT_OF_RANGE', events };
  if (!computed.preview.canAfford) return { ok: false, error: 'INSUFFICIENT_CASH', events };

  const fromTownId = state.currentTownId;
  state.cash -= computed.preview.fareCost;
  state.currentTownId = targetTownId;
  if (!state.visitedTownIds.includes(targetTownId)) state.visitedTownIds.push(targetTownId);
  if (!state.revealedTownIds.includes(targetTownId)) state.revealedTownIds.push(targetTownId);

  const { spoiledQty, brokenQty } = processCargoOnTrip(
    pack,
    state,
    computed.preview.estimatedDays,
    strategyId,
    computed.roadRisk,
    computed.spoilageMult
  );

  state.activeTripBuffs = { bypassWeather: false, cargoProtectionPct: 0 };

  state.stats.totalTrips += 1;
  state.stats.totalDistanceKm =
    Math.round((state.stats.totalDistanceKm + computed.preview.distanceKm) * 10) / 10;

  events.push({
    type: 'TRIP_COMPLETED',
    fromTownId,
    toTownId: targetTownId,
    strategy: strategyId,
    distanceKm: computed.preview.distanceKm,
    daysSpent: computed.preview.estimatedDays,
    fareCost: computed.preview.fareCost,
    weatherId: computed.weather.id,
    spoiledQty,
    brokenQty,
  });

  events.push(...advanceDays(pack, state, computed.preview.estimatedDays));

  if (!state.completed) {
    events.push(...runArrivalHooks(pack, state, strategyId));
  }

  return { ok: true, events };
}
