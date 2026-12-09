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

/** 当前日期是否已越过给定幕的终年（刚离开 act.endYear 即视为跨幕） */
export function isPastActEnd(calendar: CalendarState, act: EraActDef, daysPerMonth: number): boolean {
  if (calendar.year > act.endYear) return true;
  if (calendar.year < act.endYear) return false;
  return calendar.month === 12 && calendar.day > daysPerMonth;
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
    if (housing.remainingMonths <= 0) continue;
    const paid = payFromCash(state, housing.monthlyPayment);
    mortgagePaid += paid;
    housing.remainingMonths = Math.max(0, housing.remainingMonths - 1);
    housing.remainingPrincipal = Math.max(0, housing.remainingPrincipal - paid);
    if (housing.remainingMonths === 0) housing.remainingPrincipal = 0;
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
    remaining -= 1;

    const calendar = state.calendar;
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

    // 幕次与手机形态随年份演进
    const calendarAct = findActForYear(timeline, calendar.year);
    calendar.season = getSeasonForMonth(calendar.month);
    calendar.currentActId = calendarAct.id;
    calendar.phoneDevice = calendarAct.phoneDevice;

    // 跨幕：为刚刚结束的幕生成《五年纪事》，且同一 actId 不重复
    const endedAct = timeline.acts.find((act) => act.id === prevActId);
    if (endedAct && isPastActEnd(calendar, endedAct, daysPerMonth)) {
      const already = state.actSummaries.some((summary) => summary.actId === endedAct.id);
      if (!already) {
        const summary = buildActSummary(pack, state, endedAct);
        state.actSummaries.push(summary);
        state.actStartCash = state.cash;
        events.push({ type: 'ACT_COMPLETED', summary });
      }
    }

    // 抵达剧本终点：钳制日历并结束游戏
    const pastTimelineEnd =
      calendar.year > timeline.endYear ||
      (calendar.year === timeline.endYear &&
        (calendar.month > timeline.endMonth ||
          (calendar.month === timeline.endMonth && calendar.day > daysPerMonth)));
    if (pastTimelineEnd) {
      calendar.year = timeline.endYear;
      calendar.month = timeline.endMonth;
      calendar.day = daysPerMonth;
      calendar.season = getSeasonForMonth(calendar.month);
      calendar.currentActId = findActForYear(timeline, calendar.year).id;
      calendar.totalDaysElapsed = Math.max(0, calendar.totalDaysElapsed - 1);
      state.completed = true;
      events.push({ type: 'GAME_COMPLETED', finalNetWorth: computeNetWorth(pack, state) });
      break;
    }

    events.push({ type: 'DAYS_ADVANCED', days: 1, calendar: { ...calendar } });
  }

  return events;
}
