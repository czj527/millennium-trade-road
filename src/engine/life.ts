import type { HousingOptionDef, PersonalCarDef, ScenarioPack } from '../types/scenario';
import type { EngineEvent, GameState } from '../types/state';
import { getTownGeo } from './market';

export interface LifeResult {
  ok: boolean;
  error?: string;
  events: EngineEvent[];
}

/** 房价按年份线性插值，边界外取端点倍率；禁止在函数内写死具体年份 */
export function computeHousingPrice(option: HousingOptionDef, year: number): number {
  const years = Object.keys(option.priceIndexByYear)
    .map(Number)
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);
  if (years.length === 0) return Math.max(1, Math.round(option.basePrice2000));
  const first = years[0];
  const last = years[years.length - 1];
  let mult: number;
  if (year <= first) {
    mult = option.priceIndexByYear[first];
  } else if (year >= last) {
    mult = option.priceIndexByYear[last];
  } else {
    let lower = first;
    let upper = last;
    for (let i = 0; i < years.length - 1; i += 1) {
      if (years[i] <= year && year <= years[i + 1]) {
        lower = years[i];
        upper = years[i + 1];
        break;
      }
    }
    const lowMult = option.priceIndexByYear[lower];
    const highMult = option.priceIndexByYear[upper];
    const ratio = upper === lower ? 0 : (year - lower) / (upper - lower);
    mult = lowMult + (highMult - lowMult) * ratio;
  }
  return Math.max(1, Math.round(option.basePrice2000 * mult));
}

/** 等额本息月供；零利率时按本金均摊 */
export function computeMonthlyMortgage(
  principal: number,
  annualRate: number,
  months: number
): number {
  if (months <= 0) return Math.max(0, Math.ceil(principal));
  const r = annualRate / 12;
  if (r === 0) return Math.max(0, Math.ceil(principal / months));
  const power = (1 + r) ** months;
  return Math.max(0, Math.ceil((principal * (r * power)) / (power - 1)));
}

function activateTrack(state: GameState, track: 'housing' | 'car' | 'partner' | 'child'): void {
  if (!state.life.activeTracks.includes(track)) state.life.activeTracks.push(track);
}

export function buyHousing(
  pack: ScenarioPack,
  state: GameState,
  optionId: string,
  townId: number,
  useMortgage: boolean
): LifeResult {
  const events: EngineEvent[] = [];
  if (state.completed) return { ok: false, error: 'GAME_COMPLETED', events };
  const option = pack.lifeTracks.housingOptions.find((item) => item.id === optionId);
  const town = getTownGeo(pack, townId);
  if (!option || !town) return { ok: false, error: 'UNKNOWN_HOUSING', events };

  if (option.scope === 'hometown' && town.id !== state.homeTownId) {
    return { ok: false, error: 'SCOPE_MISMATCH', events };
  }
  if (option.scope === 'tier2' && town.tier !== 2) return { ok: false, error: 'SCOPE_MISMATCH', events };
  if (option.scope === 'tier1' && town.tier !== 1) return { ok: false, error: 'SCOPE_MISMATCH', events };
  if (state.life.ownedHousing.some((item) => item.optionId === optionId && item.townId === townId)) {
    return { ok: false, error: 'ALREADY_OWNED', events };
  }

  const price = computeHousingPrice(option, state.calendar.year);
  if (!useMortgage) {
    if (state.cash < price) return { ok: false, error: 'INSUFFICIENT_CASH', events };
    state.cash -= price;
    state.life.ownedHousing.push({
      optionId,
      townId,
      purchasedYear: state.calendar.year,
      purchasePrice: price,
      remainingPrincipal: 0,
      monthlyPayment: 0,
      remainingMonths: 0,
    });
  } else {
    const down = Math.round(price * option.downPaymentRatio);
    if (state.cash < down) return { ok: false, error: 'INSUFFICIENT_CASH', events };
    state.cash -= down;
    const principal = Math.max(0, price - down);
    const months = Math.max(0, Math.trunc(option.mortgageMonths));
    state.life.ownedHousing.push({
      optionId,
      townId,
      purchasedYear: state.calendar.year,
      purchasePrice: price,
      remainingPrincipal: principal,
      monthlyPayment: computeMonthlyMortgage(principal, option.mortgageAnnualRate, months),
      remainingMonths: months,
    });
  }

  activateTrack(state, 'housing');
  events.push({
    type: 'LIFE_UPDATED',
    track: 'housing',
    detailZh: `在${town.nameZh}安下了${option.nameZh}`,
  });
  return { ok: true, events };
}

export function buyPersonalCar(pack: ScenarioPack, state: GameState, carId: string): LifeResult {
  const events: EngineEvent[] = [];
  if (state.completed) return { ok: false, error: 'GAME_COMPLETED', events };
  const car: PersonalCarDef | undefined = pack.lifeTracks.personalCars.find((item) => item.id === carId);
  if (!car) return { ok: false, error: 'UNKNOWN_CAR', events };
  if (state.calendar.year < car.unlockYear) return { ok: false, error: 'CAR_LOCKED', events };
  if (state.life.ownedCarIds.includes(carId)) return { ok: false, error: 'ALREADY_OWNED', events };
  if (state.cash < car.price) return { ok: false, error: 'INSUFFICIENT_CASH', events };
  state.cash -= car.price;
  state.life.ownedCarIds.push(carId);
  activateTrack(state, 'car');
  events.push({ type: 'LIFE_UPDATED', track: 'car', detailZh: `开上了${car.nameZh}` });
  return { ok: true, events };
}

export function optOutRomance(pack: ScenarioPack, state: GameState): LifeResult {
  const events: EngineEvent[] = [];
  state.life.romanceOptedOut = true;
  state.life.partnerStatus = 'declined';
  state.storyFlags[pack.lifeTracks.romanceDeclinedFlag] = true;
  events.push({
    type: 'LIFE_UPDATED',
    track: 'partner',
    detailZh: '婉拒了感情线，此后专心跑生意',
  });
  return { ok: true, events };
}

export function advanceFamilyMilestone(
  pack: ScenarioPack,
  state: GameState,
  action: 'marry' | 'welcome_child'
): LifeResult {
  const events: EngineEvent[] = [];
  if (state.completed) return { ok: false, error: 'GAME_COMPLETED', events };
  if (action === 'marry') {
    if (state.life.romanceOptedOut) return { ok: false, error: 'ROMANCE_OPTED_OUT', events };
    if (state.life.partnerStatus === 'married') return { ok: false, error: 'ALREADY_MARRIED', events };
    state.life.partnerStatus = 'married';
    activateTrack(state, 'partner');
    state.life.familyLog.push({
      year: state.calendar.year,
      month: state.calendar.month,
      textZh: '与伴侣成家',
    });
    events.push({ type: 'LIFE_UPDATED', track: 'partner', detailZh: '与伴侣成家' });
    return { ok: true, events };
  }

  if (state.life.partnerStatus !== 'married') {
    return { ok: false, error: 'NOT_MARRIED', events };
  }
  state.life.childCount += 1;
  activateTrack(state, 'child');
  state.life.familyLog.push({
    year: state.calendar.year,
    month: state.calendar.month,
    textZh: `家中添了第${state.life.childCount}个孩子`,
  });
  events.push({
    type: 'LIFE_UPDATED',
    track: 'child',
    detailZh: `家中添了第${state.life.childCount}个孩子`,
  });
  return { ok: true, events };
}
