import type { LifeTrackId } from '../types/dsl';
import type { ScenarioPack } from '../types/scenario';
import { SAVE_VERSION } from '../types/state';
import type {
  ActSummaryRecord,
  CalendarState,
  ChronicleEntry,
  CargoLot,
  GameState,
  LoadSaveResult,
  NewGameOptions,
  NpcActRetrospective,
  NpcContactState,
  PendingEventState,
  PhoneMessageRecord,
  TownStockSnapshot,
  TradeStatsState,
} from '../types/state';
import { findActForYear, getSeasonForMonth } from './calendar';
import { deriveRngState } from './rng';
import { haversineKm } from './travel';
import { CLIMATE_ZONE_IDS, rollAllZoneWeather } from './weather';

/** 建档：确定性初始化，初始天气按起始季节重掷一次 */
export function createInitialState(pack: ScenarioPack, options: NewGameOptions = {}): GameState {
  const timeline = pack.eraTimeline;
  const economy = pack.economy;
  const seed = Math.trunc(options.seed ?? 1);
  const homeTown =
    options.homeTownId !== undefined && pack.townsGeo.some((town) => town.id === options.homeTownId)
      ? options.homeTownId
      : economy.defaultStartTownId;
  const home = pack.townsGeo.find((town) => town.id === homeTown);
  if (!home) {
    throw new Error(`createInitialState: 起始城镇 ${homeTown} 不在 townsGeo 中`);
  }
  const act = findActForYear(timeline, timeline.startYear);
  const calendar: CalendarState = {
    year: timeline.startYear,
    month: timeline.startMonth,
    day: 1,
    season: getSeasonForMonth(timeline.startMonth),
    totalDaysElapsed: 0,
    currentActId: act.id,
    phoneDevice: act.phoneDevice,
  };

  const revealed = new Set<number>([home.id]);
  const byDistance = pack.townsGeo
    .map((town) => ({ town, distance: haversineKm(home.lon, home.lat, town.lon, town.lat) }))
    .sort((a, b) => a.distance - b.distance);
  for (const item of byDistance) {
    if (item.distance <= economy.initialRevealRadiusKm) revealed.add(item.town.id);
  }
  // 仅当半径内城镇数不足最小揭示数时才向最近城镇补齐，避免开局全图可见
  for (const item of byDistance) {
    if (revealed.size >= economy.initialMinRevealedCount) break;
    revealed.add(item.town.id);
  }

  const npcContacts: Record<string, NpcContactState> = {};
  for (const npc of pack.npcs) {
    npcContacts[npc.id] = {
      npcId: npc.id,
      met: npc.introYear <= timeline.startYear,
      trustScore: 0,
      favorCooldownDays: 0,
      triggeredArcNodeIds: [],
      friendLoanBalance: 0,
    };
  }

  const state: GameState = {
    saveVersion: SAVE_VERSION,
    scenarioId: pack.id,
    seed,
    rngState: deriveRngState(seed),
    playerName: options.playerName?.trim() || '旅商',
    homeTownId: home.id,
    currentTownId: home.id,
    cash: economy.startingCash,
    vehicleId: economy.startingVehicleId,
    calendar,
    visitedTownIds: [home.id],
    revealedTownIds: [...revealed],
    cargo: [],
    activeWeatherByZone: {
      south_coast: pack.weather.defaultWeatherId,
      jiangnan: pack.weather.defaultWeatherId,
      north_plain: pack.weather.defaultWeatherId,
      northeast: pack.weather.defaultWeatherId,
      southwest: pack.weather.defaultWeatherId,
      northwest: pack.weather.defaultWeatherId,
    },
    routeHeat: {},
    activeShocks: [],
    activeTripBuffs: { bypassWeather: false, cargoProtectionPct: 0 },
    townStocks: {},
    npcContacts,
    storyFlags: {},
    triggeredEventIds: [],
    triggeredPhoneTemplateIds: [],
    lastNewYearGreetingYear: 0,
    phoneInbox: [],
    previewedNewsTemplateId: null,
    pendingEvent: null,
    life: {
      activeTracks: [],
      ownedHousing: [],
      ownedCarIds: [],
      partnerStatus: 'none',
      romanceOptedOut: false,
      childCount: 0,
      familyLog: [],
    },
    chronicle: [],
    actSummaries: [],
    stats: {
      totalTrips: 0,
      totalDistanceKm: 0,
      totalRevenue: 0,
      totalProfit: 0,
      bestTradeProfit: 0,
      bestTradeLabelZh: '',
    },
    actStartCash: economy.startingCash,
    completed: false,
  };

  rollAllZoneWeather(pack, calendar.season, state);
  return state;
}

export function serializeState(state: GameState): string {
  return JSON.stringify(state);
}

type Loose = Record<string, unknown>;

function isPlainObject(value: unknown): value is Loose {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function numberArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is number => typeof item === 'number' && Number.isFinite(item));
}

const PHONE_CHANNELS = ['news', 'new_year', 'friend_dm', 'social_feed', 'urgent_contract'] as const;

function isPhoneChannel(value: unknown): value is PhoneMessageRecord['channel'] {
  return typeof value === 'string' && (PHONE_CHANNELS as readonly string[]).includes(value);
}

function sanitizeChronicleEntries(
  value: unknown,
  fallbackYear: number,
  fallbackMonth: number,
  fallbackActId: string
): ChronicleEntry[] {
  if (!Array.isArray(value)) return [];
  const out: ChronicleEntry[] = [];
  for (const item of value) {
    if (!isPlainObject(item)) continue;
    if (typeof item.tag !== 'string' || typeof item.textZh !== 'string') continue;
    out.push({
      year: Math.trunc(finiteNumber(item.year, fallbackYear)),
      month: Math.trunc(finiteNumber(item.month, fallbackMonth)),
      actId: typeof item.actId === 'string' ? item.actId : fallbackActId,
      tag: item.tag,
      textZh: item.textZh,
      ...(typeof item.textEn === 'string' ? { textEn: item.textEn } : {}),
    });
  }
  return out;
}

function sanitizePhoneInbox(
  value: unknown,
  fallbackYear: number,
  fallbackMonth: number,
  fallbackDay: number
): PhoneMessageRecord[] {
  if (!Array.isArray(value)) return [];
  const out: PhoneMessageRecord[] = [];
  for (const item of value) {
    if (!isPlainObject(item)) continue;
    if (typeof item.uid !== 'string' || typeof item.templateId !== 'string') continue;
    if (!isPhoneChannel(item.channel)) continue;
    if (typeof item.bodyZh !== 'string') continue;
    const sentAt = isPlainObject(item.sentAt) ? item.sentAt : {};
    out.push({
      uid: item.uid,
      templateId: item.templateId,
      channel: item.channel,
      senderId: typeof item.senderId === 'string' ? item.senderId : '',
      sentAt: {
        year: Math.trunc(finiteNumber(sentAt.year, fallbackYear)),
        month: Math.min(12, Math.max(1, Math.trunc(finiteNumber(sentAt.month, fallbackMonth)))),
        day: Math.max(1, Math.trunc(finiteNumber(sentAt.day, fallbackDay))),
      },
      ...(typeof item.titleZh === 'string' ? { titleZh: item.titleZh } : {}),
      bodyZh: item.bodyZh,
      read: item.read === true,
    });
  }
  return out;
}

function sanitizeActSummaries(
  value: unknown,
  fallbackYear: number,
  fallbackMonth: number
): ActSummaryRecord[] {
  if (!Array.isArray(value)) return [];
  const out: ActSummaryRecord[] = [];
  for (const item of value) {
    if (!isPlainObject(item)) continue;
    if (typeof item.actId !== 'string') continue;
    const startYear = Math.trunc(finiteNumber(item.startYear, fallbackYear));
    const endYear = Math.trunc(finiteNumber(item.endYear, startYear));
    const npcRetrospectives: NpcActRetrospective[] = [];
    if (Array.isArray(item.npcRetrospectives)) {
      for (const raw of item.npcRetrospectives) {
        if (!isPlainObject(raw)) continue;
        if (typeof raw.npcId !== 'string' || typeof raw.summaryZh !== 'string') continue;
        npcRetrospectives.push({
          npcId: raw.npcId,
          nameZh: typeof raw.nameZh === 'string' ? raw.nameZh : '',
          archetypeLabelZh:
            typeof raw.archetypeLabelZh === 'string' ? raw.archetypeLabelZh : '',
          summaryZh: raw.summaryZh,
        });
      }
    }
    out.push({
      actId: item.actId,
      titleZh: typeof item.titleZh === 'string' ? item.titleZh : '',
      startYear,
      endYear,
      startCash: finiteNumber(item.startCash, 0),
      endCash: finiteNumber(item.endCash, 0),
      endNetWorth: finiteNumber(item.endNetWorth, 0),
      totalTrips: Math.max(0, Math.trunc(finiteNumber(item.totalTrips, 0))),
      totalDistanceKm: Math.max(0, finiteNumber(item.totalDistanceKm, 0)),
      bestTradeProfit: finiteNumber(item.bestTradeProfit, 0),
      bestTradeLabelZh: typeof item.bestTradeLabelZh === 'string' ? item.bestTradeLabelZh : '',
      currentVehicleId: typeof item.currentVehicleId === 'string' ? item.currentVehicleId : '',
      macroHeadlinesZh: stringArray(item.macroHeadlinesZh),
      reviewPromptZh: typeof item.reviewPromptZh === 'string' ? item.reviewPromptZh : '',
      highlights: sanitizeChronicleEntries(item.highlights, endYear, fallbackMonth, item.actId),
      npcRetrospectives,
      lifeSnapshotsZh: stringArray(item.lifeSnapshotsZh),
    });
  }
  return out;
}

function resolvePendingChoiceCount(
  pack: ScenarioPack,
  kind: PendingEventState['kind'],
  eventId: string,
  npcId: unknown
): number | null {
  if (kind === 'npc_arc') {
    if (typeof npcId !== 'string') return null;
    const npc = pack.npcs.find((item) => item.id === npcId);
    const arc = npc?.arcNodes.find((item) => item.id === eventId);
    return arc ? arc.choices.length : null;
  }
  const pool = kind === 'companion' ? pack.lifeTracks.companionEncounters : pack.events;
  const event = pool.find((item) => item.id === eventId);
  return event ? event.choices.length : null;
}

function sanitizePendingEvent(pack: ScenarioPack, value: unknown): PendingEventState | null {
  if (!isPlainObject(value)) return null;
  const kind = value.kind;
  if (kind !== 'event' && kind !== 'npc_arc' && kind !== 'companion') return null;
  if (
    typeof value.eventId !== 'string' ||
    typeof value.titleZh !== 'string' ||
    typeof value.bodyZh !== 'string'
  ) {
    return null;
  }
  const definedChoiceCount = resolvePendingChoiceCount(pack, kind, value.eventId, value.npcId);
  if (definedChoiceCount === null || definedChoiceCount <= 0) return null;
  if (!Array.isArray(value.choices) || value.choices.length === 0) return null;
  const choices: PendingEventState['choices'] = [];
  for (const raw of value.choices) {
    if (!isPlainObject(raw)) return null;
    if (typeof raw.labelZh !== 'string' || typeof raw.hasRisk !== 'boolean') return null;
    const index = Math.trunc(finiteNumber(raw.index, choices.length));
    if (index < 0 || index >= definedChoiceCount) return null;
    choices.push({
      index,
      labelZh: raw.labelZh,
      ...(typeof raw.costHintZh === 'string' ? { costHintZh: raw.costHintZh } : {}),
      hasRisk: raw.hasRisk,
    });
  }
  return {
    kind,
    eventId: value.eventId,
    ...(typeof value.npcId === 'string' ? { npcId: value.npcId } : {}),
    titleZh: value.titleZh,
    bodyZh: value.bodyZh,
    ...(typeof value.speakerId === 'string' ? { speakerId: value.speakerId } : {}),
    choices,
  };
}

function sanitizeTownStocks(
  pack: ScenarioPack,
  value: unknown,
  townIds: Set<number>
): TownStockSnapshot {
  if (!isPlainObject(value)) return {};
  const commodityIds = new Set(pack.commodities.map((commodity) => commodity.id));
  const stocksByTown: TownStockSnapshot = {};
  for (const [townKey, rawStocks] of Object.entries(value)) {
    const townId = Number(townKey);
    if (!Number.isInteger(townId) || !townIds.has(townId)) continue;
    if (!isPlainObject(rawStocks)) continue;
    const stocks: Record<string, number> = {};
    for (const [commodityId, rawQty] of Object.entries(rawStocks)) {
      if (!commodityIds.has(commodityId)) continue;
      if (typeof rawQty !== 'number' || !Number.isFinite(rawQty) || rawQty < 0) continue;
      stocks[commodityId] = Math.trunc(rawQty);
    }
    if (Object.keys(stocks).length > 0) stocksByTown[townId] = stocks;
  }
  return stocksByTown;
}

function corrupt(pack: ScenarioPack, messageZh: string): LoadSaveResult {
  return { status: 'corrupt_reset', messageZh, state: createInitialState(pack) };
}

function migrated(pack: ScenarioPack, messageZh: string): LoadSaveResult {
  return { status: 'migrated_reset', messageZh, state: createInitialState(pack) };
}

/**
 * 反序列化与降级兜底：
 * - 版本检查前置：数字且不等于 SAVE_VERSION 的旧档优先 migrated_reset
 * - 缺失/非数字版本：疑似旧档 migrated_reset，纯垃圾对象 corrupt_reset
 * - 当前版本：核心字段缺失 / 剧本不一致 => corrupt_reset
 * - 结构合法 => 补齐可选字段、修正非有限数字与非法引用
 */
export function loadOrSanitizeState(pack: ScenarioPack, raw: unknown): LoadSaveResult {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return corrupt(pack, '存档解析失败，已重新建档');
    }
  }
  if (!isPlainObject(parsed)) {
    return corrupt(pack, '存档结构异常，已重新建档');
  }

  const source = parsed;
  const saveVersion = source.saveVersion;
  const hasNumericVersion = typeof saveVersion === 'number' && Number.isFinite(saveVersion);
  const looksLikeSave =
    typeof source.scenarioId === 'string' ||
    typeof source.cash === 'number' ||
    typeof source.currentTownId === 'number' ||
    isPlainObject(source.calendar) ||
    Array.isArray(source.visitedTownIds) ||
    typeof source.playerName === 'string';

  if (hasNumericVersion && saveVersion !== SAVE_VERSION) {
    return migrated(pack, '旧版本存档不兼容，已按当前剧本重新建档');
  }
  if (!hasNumericVersion) {
    return looksLikeSave
      ? migrated(pack, '旧版本存档不兼容，已按当前剧本重新建档')
      : corrupt(pack, '存档结构异常，已重新建档');
  }

  if (
    typeof source.scenarioId !== 'string' ||
    typeof source.cash !== 'number' ||
    typeof source.currentTownId !== 'number' ||
    !isPlainObject(source.calendar)
  ) {
    return corrupt(pack, '存档缺少核心字段，已重新建档');
  }
  if (source.scenarioId !== pack.id) {
    return corrupt(pack, '存档所属剧本不匹配，已重新建档');
  }

  const initial = createInitialState(pack);
  const state = sanitizeState(pack, source, initial);
  return { status: 'ok', state };
}

function sanitizeState(pack: ScenarioPack, source: Loose, initial: GameState): GameState {
  const timeline = pack.eraTimeline;
  const townIds = new Set(pack.townsGeo.map((town) => town.id));
  const vehicleIds = new Set(pack.vehicles.map((vehicle) => vehicle.id));
  const homeTownId = townIds.has(finiteNumber(source.homeTownId, initial.homeTownId))
    ? finiteNumber(source.homeTownId, initial.homeTownId)
    : initial.homeTownId;
  const currentTownId = townIds.has(finiteNumber(source.currentTownId, homeTownId))
    ? finiteNumber(source.currentTownId, homeTownId)
    : homeTownId;

  const calendarSource = isPlainObject(source.calendar) ? source.calendar : {};
  const year = Math.trunc(finiteNumber(calendarSource.year, timeline.startYear));
  const month = Math.min(12, Math.max(1, Math.trunc(finiteNumber(calendarSource.month, timeline.startMonth))));
  const day = Math.min(
    timeline.daysPerMonth,
    Math.max(1, Math.trunc(finiteNumber(calendarSource.day, 1)))
  );
  const act = findActForYear(timeline, year);
  const calendar: CalendarState = {
    year,
    month,
    day,
    season: getSeasonForMonth(month),
    totalDaysElapsed: Math.max(0, Math.trunc(finiteNumber(calendarSource.totalDaysElapsed, 0))),
    currentActId: act.id,
    phoneDevice: act.phoneDevice,
  };

  const visited: number[] = [];
  const visitedSeen = new Set<number>();
  for (const id of numberArray(source.visitedTownIds)) {
    if (!townIds.has(id) || visitedSeen.has(id)) continue;
    visitedSeen.add(id);
    visited.push(id);
  }
  // 玩家当前所在城必须可查报价：无论来源是否缺项都补入 visited
  if (!visitedSeen.has(currentTownId)) {
    visitedSeen.add(currentTownId);
    visited.push(currentTownId);
  }
  const revealed = new Set(numberArray(source.revealedTownIds).filter((id) => townIds.has(id)));
  for (const id of visited) revealed.add(id);
  if (!revealed.has(homeTownId)) revealed.add(homeTownId);

  const cargo: CargoLot[] = [];
  if (Array.isArray(source.cargo)) {
    for (const item of source.cargo) {
      if (!isPlainObject(item)) continue;
      if (typeof item.commodityId !== 'string') continue;
      if (!pack.commodities.some((commodity) => commodity.id === item.commodityId)) continue;
      const qty = Math.max(0, Math.trunc(finiteNumber(item.qty, 0)));
      if (qty <= 0) continue;
      cargo.push({
        commodityId: item.commodityId,
        qty,
        avgUnitCost: Math.max(0, finiteNumber(item.avgUnitCost, 0)),
        freshness: Math.min(100, Math.max(0, Math.trunc(finiteNumber(item.freshness, 100)))),
      });
    }
  }

  const activeWeatherByZone = { ...initial.activeWeatherByZone };
  if (isPlainObject(source.activeWeatherByZone)) {
    for (const zone of CLIMATE_ZONE_IDS) {
      const value = source.activeWeatherByZone[zone];
      if (typeof value === 'string' && pack.weather.weathers.some((weather) => weather.id === value)) {
        activeWeatherByZone[zone] = value;
      }
    }
  }

  const routeHeat: Record<string, number> = {};
  if (isPlainObject(source.routeHeat)) {
    for (const [key, value] of Object.entries(source.routeHeat)) {
      if (typeof value !== 'number' || !Number.isFinite(value)) continue;
      routeHeat[key] = Math.min(1, Math.max(0, value));
    }
  }

  const activeShocks = Array.isArray(source.activeShocks)
    ? source.activeShocks
        .filter(isPlainObject)
        .filter((item) => typeof item.commodityId === 'string')
        .map((item) => ({
          id: typeof item.id === 'string' ? item.id : 'shock',
          sourceTemplateId: typeof item.sourceTemplateId === 'string' ? item.sourceTemplateId : '',
          commodityId: item.commodityId as string,
          ...(typeof item.belt === 'string' ? { belt: item.belt } : {}),
          priceMult: finiteNumber(item.priceMult, 1),
          remainingDays: Math.max(0, Math.trunc(finiteNumber(item.remainingDays, 0))),
        }))
        .filter((item) => item.remainingDays > 0)
    : [];

  const buffsSource = isPlainObject(source.activeTripBuffs) ? source.activeTripBuffs : {};
  const activeTripBuffs = {
    bypassWeather: buffsSource.bypassWeather === true,
    cargoProtectionPct: Math.min(1, Math.max(0, finiteNumber(buffsSource.cargoProtectionPct, 0))),
  };

  const npcContacts: Record<string, NpcContactState> = {};
  for (const npc of pack.npcs) {
    const rawContact = isPlainObject(source.npcContacts) ? source.npcContacts[npc.id] : undefined;
    const contact = isPlainObject(rawContact) ? rawContact : {};
    npcContacts[npc.id] = {
      npcId: npc.id,
      // 旧档 met=false 但已到登场年份时，按年份统一校正为 true
      met: contact.met === true || npc.introYear <= year,
      trustScore: finiteNumber(contact.trustScore, 0),
      favorCooldownDays: Math.max(0, Math.trunc(finiteNumber(contact.favorCooldownDays, 0))),
      triggeredArcNodeIds: stringArray(contact.triggeredArcNodeIds),
      friendLoanBalance: Math.max(0, finiteNumber(contact.friendLoanBalance, 0)),
    };
  }

  const storyFlags: Record<string, boolean> = {};
  if (isPlainObject(source.storyFlags)) {
    for (const [key, value] of Object.entries(source.storyFlags)) {
      if (value === true || value === false) storyFlags[key] = value;
    }
  }

  const lifeSource = isPlainObject(source.life) ? source.life : {};
  const trackOrder: LifeTrackId[] = ['housing', 'car', 'partner', 'child'];
  const activeTracks = stringArray(lifeSource.activeTracks).filter((track): track is LifeTrackId =>
    trackOrder.includes(track as LifeTrackId)
  );
  const partnerStatusRaw = lifeSource.partnerStatus;
  const partnerStatus: GameState['life']['partnerStatus'] =
    partnerStatusRaw === 'dating' ||
    partnerStatusRaw === 'married' ||
    partnerStatusRaw === 'declined' ||
    partnerStatusRaw === 'none'
      ? partnerStatusRaw
      : 'none';
  const ownedHousing = Array.isArray(lifeSource.ownedHousing)
    ? lifeSource.ownedHousing.filter(isPlainObject).map((item) => ({
        optionId: typeof item.optionId === 'string' ? item.optionId : '',
        townId: finiteNumber(item.townId, homeTownId),
        purchasedYear: Math.trunc(finiteNumber(item.purchasedYear, year)),
        purchasePrice: Math.max(0, finiteNumber(item.purchasePrice, 0)),
        remainingPrincipal: Math.max(0, finiteNumber(item.remainingPrincipal, 0)),
        monthlyPayment: Math.max(0, finiteNumber(item.monthlyPayment, 0)),
        remainingMonths: Math.max(0, Math.trunc(finiteNumber(item.remainingMonths, 0))),
      }))
    : [];

  const chronicle = sanitizeChronicleEntries(source.chronicle, year, month, act.id);

  const statsSource = isPlainObject(source.stats) ? source.stats : {};
  const stats: TradeStatsState = {
    totalTrips: Math.max(0, Math.trunc(finiteNumber(statsSource.totalTrips, 0))),
    totalDistanceKm: Math.max(0, finiteNumber(statsSource.totalDistanceKm, 0)),
    totalRevenue: Math.max(0, finiteNumber(statsSource.totalRevenue, 0)),
    totalProfit: finiteNumber(statsSource.totalProfit, 0),
    bestTradeProfit: finiteNumber(statsSource.bestTradeProfit, 0),
    bestTradeLabelZh:
      typeof statsSource.bestTradeLabelZh === 'string' ? statsSource.bestTradeLabelZh : '',
  };

  const phoneInbox = sanitizePhoneInbox(source.phoneInbox, year, month, day);

  return {
    saveVersion: SAVE_VERSION,
    scenarioId: pack.id,
    seed: Math.trunc(finiteNumber(source.seed, initial.seed)),
    rngState: finiteNumber(source.rngState, initial.rngState) >>> 0,
    playerName:
      typeof source.playerName === 'string' && source.playerName.trim()
        ? source.playerName.trim()
        : initial.playerName,
    homeTownId,
    currentTownId,
    cash: Math.max(0, finiteNumber(source.cash, initial.cash)),
    vehicleId:
      typeof source.vehicleId === 'string' && vehicleIds.has(source.vehicleId)
        ? source.vehicleId
        : initial.vehicleId,
    calendar,
    visitedTownIds: visited,
    revealedTownIds: [...revealed],
    cargo,
    activeWeatherByZone,
    routeHeat,
    activeShocks,
    activeTripBuffs,
    townStocks: sanitizeTownStocks(pack, source.townStocks, townIds),
    npcContacts,
    storyFlags,
    triggeredEventIds: stringArray(source.triggeredEventIds),
    triggeredPhoneTemplateIds: stringArray(source.triggeredPhoneTemplateIds),
    lastNewYearGreetingYear: Math.trunc(finiteNumber(source.lastNewYearGreetingYear, 0)),
    phoneInbox,
    previewedNewsTemplateId:
      typeof source.previewedNewsTemplateId === 'string' ? source.previewedNewsTemplateId : null,
    pendingEvent: sanitizePendingEvent(pack, source.pendingEvent),
    life: {
      activeTracks,
      ownedHousing,
      ownedCarIds: stringArray(lifeSource.ownedCarIds),
      partnerStatus,
      romanceOptedOut: lifeSource.romanceOptedOut === true,
      childCount: Math.max(0, Math.trunc(finiteNumber(lifeSource.childCount, 0))),
      familyLog: Array.isArray(lifeSource.familyLog)
        ? lifeSource.familyLog.filter(isPlainObject).map((item) => ({
            year: Math.trunc(finiteNumber(item.year, year)),
            month: Math.trunc(finiteNumber(item.month, month)),
            textZh: typeof item.textZh === 'string' ? item.textZh : '',
          }))
        : [],
    },
    chronicle,
    actSummaries: sanitizeActSummaries(source.actSummaries, year, month),
    stats,
    actStartCash: finiteNumber(source.actStartCash, initial.actStartCash),
    completed: source.completed === true,
  };
}
