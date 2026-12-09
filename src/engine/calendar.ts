import type { EraActDef, EraTimelinePack, ScenarioPack } from '../types/scenario';
import type { CalendarState, EngineEvent, GameState } from '../types/state';
import type { SeasonId } from '../types/dsl';
import { computeNetWorth } from './market';
import { buildActSummary } from './chronicle';
import { deliverNewYearMessages } from './npcContacts';
import { rollAllZoneWeather } from './weather';

/** 固定历法季节映射：3-5 春、6-8 夏、9-11 秋、12-2 冬 */
export function getSeasonForMonth(month: number): SeasonId {
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  if (month >= 9 && month <= 11) return 'autumn';
  return 'winter';
}

/** 按年份匹配幕；越过终年返回最后一幕 */
export function findActForYear(timeline: EraTimelinePack, year: number): EraActDef {
  const acts = timeline.acts;
  if (acts.length === 0) {
    throw new Error('findActForYear: 剧本缺少 acts');
  }
  let fallback = acts[0];
  for (const act of acts) {
    if (act.startYear <= year && year <= act.endYear) return act;
    if (act.startYear <= year) fallback = act;
  }
  return fallback;
}

/** 当前日期是否已越过给定幕的终年（非末幕按 12 月，末幕可传 timeline.endMonth） */
export function isPastActEnd(
  calendar: CalendarState,
  act: EraActDef,
  daysPerMonth: number,
  endMonth = 12
): boolean {
  if (calendar.year > act.endYear) return true;
  if (calendar.year < act.endYear) return false;
  if (calendar.month > endMonth) return true;
  if (calendar.month < endMonth) return false;
  return calendar.day > daysPerMonth;
}

/** 当前日期是否已达或越过剧本终点（末月最后一天即视为已达） */
function isAtTimelineEnd(calendar: CalendarState, timeline: EraTimelinePack): boolean {
  if (calendar.year > timeline.endYear) return true;
  if (calendar.year < timeline.endYear) return false;
  if (calendar.month > timeline.endMonth) return true;
  if (calendar.month < timeline.endMonth) return false;
  return calendar.day >= timeline.daysPerMonth;
}

/** 日期推进后同步登场：introYear <= 当前年份的 NPC 必须可被结识（幂等） */
function syncNpcIntroductions(pack: ScenarioPack, state: GameState): void {
  const year = state.calendar.year;
  for (const npc of pack.npcs) {
    const contact = state.npcContacts[npc.id];
    if (contact && npc.introYear <= year) {
      contact.met = true;
    }
  }
}

/**
 * 终点收口：不再推进日期、不滚月、不扣月费、不换季、不投拜年。
 * 只补齐末幕纪事（一次）、钳制日历、置 completed 并发出 GAME_COMPLETED。
 */
function finalizeTimeline(pack: ScenarioPack, state: GameState, events: EngineEvent[]): void {
  const timeline = pack.eraTimeline;
  const calendar = state.calendar;
  const finalAct = timeline.acts[timeline.acts.length - 1];

  calendar.year = timeline.endYear;
  calendar.month = timeline.endMonth;
  calendar.day = timeline.daysPerMonth;
  calendar.season = getSeasonForMonth(calendar.month);
  if (finalAct) {
    calendar.currentActId = finalAct.id;
    calendar.phoneDevice = finalAct.phoneDevice;
  } else {
    const act = findActForYear(timeline, calendar.year);
    calendar.currentActId = act.id;
    calendar.phoneDevice = act.phoneDevice;
  }
  syncNpcIntroductions(pack, state);

  if (finalAct && !state.actSummaries.some((summary) => summary.actId === finalAct.id)) {
    const summary = buildActSummary(pack, state, finalAct);
    state.actSummaries.push(summary);
    state.actStartCash = state.cash;
    events.push({ type: 'ACT_COMPLETED', summary });
  }

  state.completed = true;
  events.push({ type: 'GAME_COMPLETED', finalNetWorth: computeNetWorth(pack, state) });
}

function tickDayCounters(state: GameState): void {
  const shocks: typeof state.activeShocks = [];
  for (const shock of state.activeShocks) {
    const remaining = shock.remainingDays - 1;
    if (remaining > 0) {
      shocks.push({ ...shock, remainingDays: remaining });
    }
  }
  state.activeShocks = shocks;
  for (const contact of Object.values(state.npcContacts)) {
    contact.favorCooldownDays = Math.max(0, contact.favorCooldownDays - 1);
  }
}

function payFromCash(state: GameState, amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const paid = Math.max(0, Math.min(amount, state.cash));
  state.cash = Math.max(0, state.cash - paid);
  return paid;
}

function settleMonth(pack: ScenarioPack, state: GameState): EngineEvent[] {
  const events: EngineEvent[] = [];
  const economy = pack.economy;

  // 1. 热度自然衰减
  const decay = economy.heatDecayPerMonth;
  const nextHeat: Record<string, number> = {};
  for (const [key, value] of Object.entries(state.routeHeat)) {
    const cooled = value - decay;
    if (cooled > 0) nextHeat[key] = cooled;
  }
  state.routeHeat = nextHeat;

  // 2. 清空库存缓存，下次到访懒加载补货
  state.townStocks = {};

  // 3. 月度固定开销
  const vehicle = pack.vehicles.find((v) => v.id === state.vehicleId);
  const upkeepPaid = vehicle ? payFromCash(state, vehicle.monthlyUpkeep) : 0;

  let mortgagePaid = 0;
  for (const housing of state.life.ownedHousing) {
    if (housing.remainingMonths <= 0 || housing.remainingPrincipal <= 0) continue;
    const option = pack.lifeTracks.housingOptions.find((item) => item.id === housing.optionId);
    const monthlyRate = Math.max(0, (option?.mortgageAnnualRate ?? 0) / 12);
    const interestDue = Math.round(housing.remainingPrincipal * monthlyRate);
    const payoffDue = housing.remainingPrincipal + interestDue;
    const totalDue = housing.remainingMonths === 1 ? payoffDue : Math.min(housing.monthlyPayment, payoffDue);
    const paid = payFromCash(state, totalDue);
    mortgagePaid += paid;
    const principalPaid = Math.max(0, paid - interestDue);
    housing.remainingPrincipal = Math.max(0, housing.remainingPrincipal - principalPaid);
    if (housing.remainingPrincipal === 0) {
      housing.remainingMonths = 0;
    } else if (paid >= totalDue) {
      housing.remainingMonths = Math.max(0, housing.remainingMonths - 1);
    }
    // 现金不足未能足额扣供时顺延剩余期数，不罚息也不免债
  }

  const familyUpkeepPaid = payFromCash(state, state.life.childCount * pack.lifeTracks.childMonthlyUpkeep);

  events.push({
    type: 'MONTH_ROLLED',
    year: state.calendar.year,
    month: state.calendar.month,
    upkeepPaid,
    mortgagePaid,
    familyUpkeepPaid,
  });

  return events;
}

/**
 * 推进压缩历法。返回本次推进产生的全部细粒度事件。
 * 所有随机性只经由 state.rngState（天气重掷）。
 */
export function advanceDays(pack: ScenarioPack, state: GameState, days: number): EngineEvent[] {
  const events: EngineEvent[] = [];
  if (!Number.isFinite(days) || days <= 0) return events;
  const timeline = pack.eraTimeline;
  const daysPerMonth = timeline.daysPerMonth;
  let remaining = Math.floor(days);

  while (remaining > 0 && !state.completed) {
    const calendar = state.calendar;

    // 已达/越过剧本终点：先收口，绝不再滚月、扣费、清库存、换季或投拜年
    if (isAtTimelineEnd(calendar, timeline)) {
      finalizeTimeline(pack, state, events);
      break;
    }

    remaining -= 1;

    const prevActId = calendar.currentActId;
    const prevSeason = calendar.season;

    calendar.day += 1;
    calendar.totalDaysElapsed += 1;
    tickDayCounters(state);

    if (calendar.day > daysPerMonth) {
      calendar.day = 1;
      calendar.month += 1;
      if (calendar.month > 12) {
        calendar.month = 1;
        calendar.year += 1;
      }

      events.push(...settleMonth(pack, state));

      const newSeason = getSeasonForMonth(calendar.month);
      if (newSeason !== prevSeason) {
        calendar.season = newSeason;
        events.push({ type: 'SEASON_CHANGED', season: newSeason, year: calendar.year, month: calendar.month });
        rollAllZoneWeather(pack, newSeason, state);
        events.push({ type: 'WEATHER_UPDATED', activeWeatherByZone: { ...state.activeWeatherByZone } });
      }

      if (
        pack.economy.newYearMonths.includes(calendar.month) &&
        state.lastNewYearGreetingYear !== calendar.year
      ) {
        state.lastNewYearGreetingYear = calendar.year;
        events.push(...deliverNewYearMessages(pack, state));
      }
    }

    // 跨年/跨月后补齐新登场 NPC，避免后期人物永久锁死为未结识
    syncNpcIntroductions(pack, state);

    // 幕次与手机形态随年份演进
    const calendarAct = findActForYear(timeline, calendar.year);
    calendar.season = getSeasonForMonth(calendar.month);
    calendar.currentActId = calendarAct.id;
    calendar.phoneDevice = calendarAct.phoneDevice;

    // 跨幕：为刚刚结束的幕生成《五年纪事》，且同一 actId 不重复
    const endedAct = timeline.acts.find((act) => act.id === prevActId);
    if (endedAct) {
      const isFinalAct = endedAct.id === timeline.acts[timeline.acts.length - 1].id;
      const actEndMonth = isFinalAct ? timeline.endMonth : 12;
      if (isPastActEnd(calendar, endedAct, daysPerMonth, actEndMonth)) {
        const already = state.actSummaries.some((summary) => summary.actId === endedAct.id);
        if (!already) {
          const summary = buildActSummary(pack, state, endedAct);
          state.actSummaries.push(summary);
          state.actStartCash = state.cash;
          events.push({ type: 'ACT_COMPLETED', summary });
        }
      }
    }

    events.push({ type: 'DAYS_ADVANCED', days: 1, calendar: { ...calendar } });
  }

  return events;
}
