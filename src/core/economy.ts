import {
  CITIES,
  CITY_IDS,
  GOODS,
  GOOD_IDS,
  PHASE_A,
  VEHICLES,
  getRoadLink,
  type CityId,
  type GoodId,
} from './balance';
import type {
  CityGoodsProfile,
  GameState,
  RouteBestSummary,
  RoutePlan,
  RouteQuote,
  TripGoodQuote,
  TripQuoteSummary,
  VehicleTier,
} from './types';

export const routeKey = (from: CityId, to: CityId, id: GoodId) => `${from}:${to}:${id}`;
export const vehicleSpec = (state: GameState) => VEHICLES.find((v) => v.id === state.vehicle.tier)!;
export const nextVehicle = (state: GameState) => VEHICLES[VEHICLES.indexOf(vehicleSpec(state)) + 1];
export const availableCapital = (state: GameState) => state.cash + state.vehicle.cargoCost;
export const afterFees = (gross: number) => gross - Math.floor(gross * PHASE_A.operatingCostRate);

export function marketFactor(goodId: GoodId, simTimeMs: number): number {
  const phase = (2 * Math.PI * simTimeMs) / PHASE_A.marketWavePeriodMs + GOOD_IDS.indexOf(goodId) * 0.73;
  return 1 + Math.sin(phase) * PHASE_A.marketWaveAmplitude;
}

export function saturationFactor(heat: number): number {
  return 1 - Math.max(0, Math.min(1, heat)) * (1 - PHASE_A.saturationFloor);
}

export function routeDurationMs(
  tierOrState: VehicleTier | GameState,
  from: CityId,
  to: CityId,
): number {
  const tier = typeof tierOrState === 'string' ? tierOrState : tierOrState.vehicle.tier;
  const spec = VEHICLES.find((v) => v.id === tier)!;
  const link = getRoadLink(from, to);
  return Math.round((spec.cycleMs * link.distanceFactor) / 100) * 100;
}

export function getRouteQuote(
  from: CityId,
  to: CityId,
  goodId: GoodId,
  simTimeMs: number,
  heat = 0,
  offline = false,
): RouteQuote {
  const good = GOODS[goodId];
  const market = offline ? 1 : marketFactor(goodId, simTimeMs);
  const source = from === good.origin;
  const demand = good.destinations.includes(to);
  const link = getRoadLink(from, to);
  const distanceBonus = 0.84 + 0.34 * link.distanceFactor;
  const base = good.basePrice * market;
  const buy = Math.round(base * CITIES[from].supplyFactor * (source ? 0.78 : 1.02));
  // Saturation reduces only the spread, never the principal. Round up to keep the floor intact.
  const spread = Math.round(
    (source ? 25 : 7) *
      (demand ? 1.6 : 0.8) *
      CITIES[to].demandFactor *
      market *
      (0.9 + good.basePrice / 450) *
      distanceBonus,
  );
  const factor = saturationFactor(heat);
  const margin = Math.max(1, Math.ceil(spread * factor));
  return { buy, sell: buy + margin, margin, saturationFactor: factor, marketFactor: market };
}

export function order(state: GameState, route: RoutePlan, offline = false) {
  const { from, to, goodId } = route;
  const heat = state.saturation[routeKey(from, to, goodId)] ?? 0;
  const quote = getRouteQuote(from, to, goodId, state.simTimeMs, heat, offline);
  const funds = state.vehicle.status === 'docked' ? state.cash : availableCapital(state);
  const quantity = Math.min(vehicleSpec(state).capacity, Math.floor(funds / quote.buy));
  const gross = quantity * quote.margin;
  const net = afterFees(gross);
  const durationMs = routeDurationMs(state, from, to);
  const netPerMin = Math.round((net * 60_000) / durationMs);
  return {
    ...quote,
    quantity,
    heat,
    gross,
    net,
    cost: quantity * quote.buy,
    durationMs,
    netPerMin,
  };
}

export function bestGoodForRoute(state: GameState, route: RoutePlan, offline = false) {
  const options = GOOD_IDS.map((goodId) => ({ ...route, goodId }));
  return options.reduce((top, candidate) =>
    order(state, candidate, offline).net > order(state, top, offline).net ? candidate : top,
  );
}

export function routeBestSummary(
  state: GameState,
  from: CityId,
  to: CityId,
  offline = false,
): RouteBestSummary {
  const offers = GOOD_IDS.map((goodId) => ({
    goodId,
    offer: order(state, { from, to, goodId, autoCruise: true }, offline),
  }));
  const best = offers.reduce((top, candidate) => {
    if (candidate.offer.netPerMin !== top.offer.netPerMin) {
      return candidate.offer.netPerMin > top.offer.netPerMin ? candidate : top;
    }
    return candidate.offer.net > top.offer.net ? candidate : top;
  });
  const heat = Math.max(0, ...offers.map((item) => item.offer.heat));
  return {
    from,
    to,
    goodId: best.goodId,
    quantity: best.offer.quantity,
    cost: best.offer.cost,
    net: best.offer.net,
    netPerMin: best.offer.netPerMin,
    durationMs: best.offer.durationMs,
    heat,
  };
}

export function quoteTrip(
  state: GameState,
  to: CityId,
  offline = false,
  fromOverride?: CityId,
): TripQuoteSummary {
  const from = fromOverride ?? state.vehicle.currentCity;
  const durationMs = routeDurationMs(state, from, to);
  const goods: TripGoodQuote[] = GOOD_IDS.map((goodId) => {
    const offer = order(
      state,
      { from, to, goodId, autoCruise: state.vehicle.autopilot !== null },
      offline,
    );
    const good = GOODS[goodId];
    return {
      goodId,
      buy: offer.buy,
      sell: offer.sell,
      margin: offer.margin,
      quantity: offer.quantity,
      cost: offer.cost,
      gross: offer.gross,
      net: offer.net,
      netPerMin: offer.netPerMin,
      heat: offer.heat,
      saturationFactor: offer.saturationFactor,
      marketFactor: offer.marketFactor,
      isOrigin: good.origin === from,
      isDemand: good.destinations.includes(to),
    };
  }).sort((a, b) => b.net - a.net || b.netPerMin - a.netPerMin);

  const best = goods[0];
  const heat = Math.max(0, ...goods.map((g) => g.heat));
  return {
    from,
    to,
    durationMs,
    goods,
    best,
    heat,
  };
}

export function recommendedDestinations(state: GameState, offline = false): TripQuoteSummary[] {
  const current = state.vehicle.currentCity;
  return CITY_IDS.filter((cityId) => cityId !== current)
    .map((cityId) => quoteTrip(state, cityId, offline))
    .sort((a, b) => b.best.netPerMin - a.best.netPerMin || b.best.net - a.best.net);
}

export function cityGoodsProfile(cityId: CityId): CityGoodsProfile {
  return {
    origins: GOOD_IDS.filter((id) => GOODS[id].origin === cityId),
    demands: GOOD_IDS.filter((id) => GOODS[id].destinations.includes(cityId)),
  };
}

export function batchQuote(time: number, offline = false) {
  const units = PHASE_A.factoryUnits;
  const input = PHASE_A.factoryInputCost * units;
  const factor = offline ? 1 : marketFactor('portable-power', time);
  const output = Math.round(GOODS['portable-power'].basePrice * factor) * units;
  return { input, output, net: afterFees(output - input) };
}
