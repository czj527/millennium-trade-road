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
  VehicleUpgradeForecast,
} from './types';

export const routeKey = (from: CityId, to: CityId, id: GoodId) => `${from}:${to}:${id}`;
export const vehicleSpec = (state: GameState) => VEHICLES.find((v) => v.id === state.vehicle.tier)!;
export const effectiveVehicleSpec = (state: GameState) =>
  VEHICLES.find((v) => v.id === (state.vehicle.pendingTier ?? state.vehicle.tier))!;
export const nextVehicle = (state: GameState) =>
  VEHICLES[VEHICLES.indexOf(effectiveVehicleSpec(state)) + 1];
export const availableCapital = (state: GameState) => state.cash + state.vehicle.cargoCost;
export const afterFees = (gross: number) => gross - Math.floor(gross * PHASE_A.operatingCostRate);

/** Discrete market quote epoch so every UI surface and actual dispatch read the exact same price snapshot. */
export const marketEpoch = (simTimeMs: number): number =>
  Math.floor(Math.max(0, simTimeMs) / PHASE_A.marketTickMs);

export const marketEpochTimeMs = (simTimeMs: number): number =>
  marketEpoch(simTimeMs) * PHASE_A.marketTickMs;

export const msUntilNextMarketTick = (simTimeMs: number): number => {
  const rem = Math.max(0, simTimeMs) % PHASE_A.marketTickMs;
  return rem === 0 ? PHASE_A.marketTickMs : PHASE_A.marketTickMs - rem;
};

/** Compact deterministic key capturing every input that can alter live route quotes. */
export function quoteSnapshotKey(state: GameState): string {
  const satEntries = Object.entries(state.saturation)
    .filter(([, v]) => (v ?? 0) >= 0.005)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${Math.round((v ?? 0) * 100)}`)
    .join(',');
  return [
    marketEpoch(state.simTimeMs),
    state.vehicle.currentCity,
    state.vehicle.status,
    state.vehicle.tier,
    state.vehicle.pendingTier ?? '',
    Math.floor(state.cash),
    state.vehicle.cargoCost,
    satEntries,
  ].join('|');
}

export function marketFactor(goodId: GoodId, simTimeMs: number): number {
  const quantizedMs = marketEpochTimeMs(simTimeMs);
  const phase = (2 * Math.PI * quantizedMs) / PHASE_A.marketWavePeriodMs + GOOD_IDS.indexOf(goodId) * 0.73;
  return 1 + Math.sin(phase) * PHASE_A.marketWaveAmplitude;
}

export function saturationFactor(heat: number): number {
  const quantized = Math.round(Math.max(0, Math.min(1, heat)) * 100) / 100;
  return 1 - quantized * (1 - PHASE_A.saturationFloor);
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

export function recommendedDestinations(
  state: GameState,
  offline = false,
  fromOverride?: CityId,
): TripQuoteSummary[] {
  const current = fromOverride ?? state.vehicle.currentCity;
  return CITY_IDS.filter((cityId) => cityId !== current)
    .map((cityId) => quoteTrip(state, cityId, offline, current))
    .sort((a, b) => b.best.netPerMin - a.best.netPerMin || b.best.net - a.best.net);
}

/** Forecast working-capital impact before purchasing the next vehicle tier. */
export function vehicleUpgradeForecast(state: GameState): VehicleUpgradeForecast | null {
  if (state.vehicle.pendingTier !== null) return null;
  const current = vehicleSpec(state);
  const next = nextVehicle(state);
  if (!next || next.id === 'trike') return null;

  const shortage = Math.max(0, next.price - state.cash, next.price + PHASE_A.reserve - availableCapital(state));
  const cashAfter = state.cash - next.price;
  const inTransitCost = state.vehicle.cargoCost;
  const inTransitProfit = state.vehicle.lockedProfit;
  const nextTripFunds = Math.max(0, cashAfter + inTransitCost + inTransitProfit);
  const nextDepartureCity =
    state.vehicle.status === 'traveling' ? state.vehicle.route.to : state.vehicle.currentCity;

  // Evaluate the highest-yield full-load order from the next departure city under the upgraded capacity
  let bestTarget: CityId = CITY_IDS.find((c) => c !== nextDepartureCity)!;
  let bestGood: GoodId = GOOD_IDS[0];
  let bestBuy = 1;
  let bestNetPerMin = -1;

  for (const to of CITY_IDS) {
    if (to === nextDepartureCity) continue;
    const dur = routeDurationMs(next.id, nextDepartureCity, to);
    for (const goodId of GOOD_IDS) {
      const heat = state.saturation[routeKey(nextDepartureCity, to, goodId)] ?? 0;
      const q = getRouteQuote(nextDepartureCity, to, goodId, state.simTimeMs, heat, false);
      const net = afterFees(next.capacity * q.margin);
      const npm = Math.round((net * 60_000) / dur);
      if (npm > bestNetPerMin) {
        bestNetPerMin = npm;
        bestTarget = to;
        bestGood = goodId;
        bestBuy = q.buy;
      }
    }
  }

  const expectedLoadQty = Math.min(next.capacity, Math.floor(nextTripFunds / Math.max(1, bestBuy)));
  const recommendedWorkingCapital = bestBuy * next.capacity;

  return {
    currentTier: current.id,
    currentName: current.name,
    currentCapacity: current.capacity,
    currentCycleMs: current.cycleMs,
    nextTier: next.id,
    nextName: next.name,
    nextCapacity: next.capacity,
    nextCycleMs: next.cycleMs,
    price: next.price,
    shortage,
    cashAfter,
    inTransitCost,
    inTransitProfit,
    nextDepartureCity,
    nextTargetCity: bestTarget,
    sampleGoodId: bestGood,
    sampleBuyPrice: bestBuy,
    expectedLoadQty,
    recommendedWorkingCapital,
    deliversOnArrival: state.vehicle.status === 'traveling',
  };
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
