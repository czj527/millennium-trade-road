import {
  CITIES,
  CITY_IDS,
  FACTORY_CITY,
  FACTORY_FINISHED_GOOD,
  FACTORY_RAW_GOOD,
  GOODS,
  GOOD_IDS,
  PHASE_A,
  PHASE_B,
  VEHICLES,
  getRoadLink,
  type CityId,
  type GoodId,
} from './balance';
import type {
  CargoKind,
  CityGoodsProfile,
  GameState,
  HeatExplain,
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

export const factoryRawCap = (state: GameState): number =>
  state.vehicle.tier === 'box-truck' ? PHASE_A.factoryRawCapBoxTruck : PHASE_A.factoryRawCap;

export const factoryFinishedCap = (state: GameState): number =>
  state.vehicle.tier === 'box-truck' ? PHASE_A.factoryFinishedCapBoxTruck : PHASE_A.factoryFinishedCap;

export const factorySelfBatchUnits = (state: GameState): number =>
  state.vehicle.tier === 'box-truck' ? PHASE_A.factorySelfUnitsBoxTruck : PHASE_A.factorySelfUnits;

/** Permanent subtle ground-fleet cruise speed multiplier unlocked by successful rocket recoveries. */
export const rocketSpeedMultiplier = (state: GameState): number => {
  const launches = Math.min(PHASE_B.rocketMaxSpeedBonusLaunches, Math.max(0, state.rocket?.launches ?? 0));
  return 1 - launches * PHASE_B.rocketSpeedBonusPerLaunch;
};

/** Liquid working capital (cash + in-transit cargo cost). Used for spend-reserve guards. */
export const liquidCapital = (state: GameState) => state.cash + state.vehicle.cargoCost;

/** Total working capital / equity including factory raw & finished inventory cost basis. */
export const availableCapital = (state: GameState) =>
  state.cash +
  state.vehicle.cargoCost +
  state.factory.rawCostBasis +
  state.factory.finishedCostBasis;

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
  const tipKey = state.marketTip
    ? `${state.marketTip.id}:${state.marketTip.accepted ? 1 : 0}`
    : '0';
  const facKey = state.factory.built
    ? `${state.factory.mode}:${state.factory.rawStock}:${state.factory.finishedStock}`
    : 'nf';
  return [
    marketEpoch(state.simTimeMs),
    state.vehicle.currentCity,
    state.vehicle.status,
    state.vehicle.tier,
    state.vehicle.pendingTier ?? '',
    Math.floor(state.cash),
    state.vehicle.cargoCost,
    tipKey,
    facKey,
    satEntries,
  ].join('|');
}

export function marketFactor(goodId: GoodId, simTimeMs: number): number {
  const quantizedMs = marketEpochTimeMs(simTimeMs);
  const phase = (2 * Math.PI * quantizedMs) / PHASE_A.marketWavePeriodMs + GOOD_IDS.indexOf(goodId) * 0.79;
  return 1 + Math.sin(phase) * PHASE_A.marketWaveAmplitude;
}

export function saturationFactor(heat: number): number {
  const quantized = Math.round(Math.max(0, Math.min(1, heat)) * 100) / 100;
  return 1 - quantized * (1 - PHASE_A.saturationFloor);
}

export function heatCooldownSec(heat: number): number {
  if (heat <= 0.005) return 0;
  return Math.ceil((Math.min(1, heat) / PHASE_A.saturationRecoveryPerMinute) * 60);
}

export function heatExplain(heat: number): HeatExplain {
  const clamped = Math.max(0, Math.min(1, heat));
  const heatPct = Math.round(clamped * 100);
  const retentionPct = Math.round(saturationFactor(clamped) * 100);
  const cooldownSec = heatCooldownSec(clamped);
  const level = clamped >= 0.65 ? 'hot' : clamped >= 0.3 ? 'warm' : 'fresh';
  const label =
    level === 'fresh'
      ? '低热顺畅'
      : level === 'warm'
        ? `中热·留${retentionPct}%价差`
        : `高热·留${retentionPct}%价差`;
  return { heat: clamped, heatPct, retentionPct, cooldownSec, level, label };
}

export function routeDurationMs(
  tierOrState: VehicleTier | GameState,
  from: CityId,
  to: CityId,
): number {
  const tier = typeof tierOrState === 'string' ? tierOrState : tierOrState.vehicle.tier;
  const spec = VEHICLES.find((v) => v.id === tier)!;
  const link = getRoadLink(from, to);
  const speedMult = typeof tierOrState === 'string' ? 1 : rocketSpeedMultiplier(tierOrState);
  return Math.round((spec.cycleMs * link.distanceFactor * speedMult) / 100) * 100;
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
    (source ? 25 : demand ? 11 : 8) *
      (demand ? 1.6 : 0.8) *
      CITIES[to].demandFactor *
      market *
      (1.02 + good.basePrice / 720) *
      distanceBonus,
  );
  const factor = saturationFactor(heat);
  const margin = Math.max(1, Math.ceil(spread * factor));
  return { buy, sell: buy + margin, margin, saturationFactor: factor, marketFactor: market };
}

export function commissionMatches(
  tip: GameState['marketTip'],
  from: CityId,
  to: CityId,
  goodId: GoodId,
  simTimeMs: number,
): boolean {
  return (
    !!tip &&
    tip.expiresAtMs > simTimeMs &&
    tip.from === from &&
    tip.to === to &&
    tip.goodId === goodId
  );
}

export function commissionBonusForOrder(
  tip: GameState['marketTip'],
  from: CityId,
  to: CityId,
  goodId: GoodId,
  simTimeMs: number,
  quantity: number,
  grossMargin: number,
): number {
  if (quantity <= 0 || !commissionMatches(tip, from, to, goodId, simTimeMs)) return 0;
  return afterFees(Math.round(grossMargin * tip!.bonusRate) + tip!.flatBonus);
}

/** Retail selling unit price for self-operated Battery Workshop finished portable-power. */
export function factoryFinishedUnitPrice(
  to: CityId,
  simTimeMs: number,
  heat = 0,
  offline = false,
): number {
  const good = GOODS[FACTORY_FINISHED_GOOD];
  const market = offline ? 1 : marketFactor(FACTORY_FINISHED_GOOD, simTimeMs);
  const base = good.basePrice * market;
  const demandBoost = good.destinations.includes(to) ? 1.04 : 0.88;
  const retailGross = Math.round(base * CITIES[to].demandFactor * demandBoost);
  const baseRounded = Math.round(base);
  const retailMarkup = Math.max(0, retailGross - baseRounded);
  const factor = saturationFactor(heat);
  return baseRounded + Math.ceil(retailMarkup * factor);
}

export function canSupplyFactoryRaw(state: GameState, to: CityId): boolean {
  return (
    state.factory.built &&
    state.factory.mode === 'self-operated' &&
    to === FACTORY_CITY &&
    state.factory.rawStock < factoryRawCap(state)
  );
}

export function canPickupFactoryFinished(state: GameState, from: CityId, to: CityId): boolean {
  return (
    state.factory.built &&
    from === FACTORY_CITY &&
    to !== FACTORY_CITY &&
    state.factory.finishedStock > 0
  );
}

export function quoteFactoryFinished(
  state: GameState,
  to: CityId,
  offline = false,
  includeCommission = !offline,
): TripGoodQuote | null {
  const f = state.factory;
  if (!f.built || f.finishedStock <= 0 || to === FACTORY_CITY) return null;

  const from = FACTORY_CITY;
  const goodId = FACTORY_FINISHED_GOOD;
  const heat = state.saturation[routeKey(from, to, goodId)] ?? 0;
  const unitSell = factoryFinishedUnitPrice(to, state.simTimeMs, heat, offline);
  const quantity = Math.min(vehicleSpec(state).capacity, f.finishedStock);
  const avgRawCost = Math.round(f.finishedCostBasis / Math.max(1, f.finishedStock));
  const costPortion =
    quantity >= f.finishedStock ? f.finishedCostBasis : Math.round((f.finishedCostBasis * quantity) / f.finishedStock);
  const assemblyFee = quantity * PHASE_A.factoryAssemblyFeePerUnit;
  const gross = Math.max(quantity, quantity * unitSell - costPortion - assemblyFee);
  const commissionBonus = includeCommission
    ? commissionBonusForOrder(state.marketTip, from, to, goodId, state.simTimeMs, quantity, gross)
    : 0;
  const net = afterFees(gross) + commissionBonus;
  const durationMs = routeDurationMs(state, from, to);
  const netPerMin = Math.round((net * 60_000) / durationMs);
  const unitMargin = Math.max(1, Math.round(gross / Math.max(1, quantity)));

  return {
    goodId,
    cargoKind: 'factory-finished',
    buy: avgRawCost + PHASE_A.factoryAssemblyFeePerUnit,
    sell: unitSell,
    margin: unitMargin,
    quantity,
    cost: 0, // Zero cash outlay at departure: already paid when sourcing raw cells
    gross,
    commissionBonus,
    net,
    netPerMin,
    heat,
    saturationFactor: saturationFactor(heat),
    marketFactor: offline ? 1 : marketFactor(goodId, state.simTimeMs),
    cooldownSec: heatCooldownSec(heat),
    isOrigin: true,
    isDemand: GOODS[goodId].destinations.includes(to),
    hasCommission: commissionBonus > 0,
  };
}

export function order(
  state: GameState,
  route: RoutePlan,
  offline = false,
  includeCommission = !offline,
  fundsOverride?: number,
) {
  const { from, to, goodId } = route;
  const heat = state.saturation[routeKey(from, to, goodId)] ?? 0;
  const quote = getRouteQuote(from, to, goodId, state.simTimeMs, heat, offline);
  const funds =
    fundsOverride !== undefined
      ? fundsOverride
      : state.vehicle.status === 'docked'
        ? state.cash
        : liquidCapital(state);
  const quantity = Math.min(vehicleSpec(state).capacity, Math.floor(Math.max(0, funds) / quote.buy));
  const gross = quantity * quote.margin;
  const commissionBonus = includeCommission
    ? commissionBonusForOrder(state.marketTip, from, to, goodId, state.simTimeMs, quantity, gross)
    : 0;
  const net = afterFees(gross) + commissionBonus;
  const durationMs = routeDurationMs(state, from, to);
  const netPerMin = Math.round((net * 60_000) / durationMs);
  return {
    ...quote,
    quantity,
    heat,
    gross,
    commissionBonus,
    net,
    cost: quantity * quote.buy,
    durationMs,
    netPerMin,
  };
}

export function bestGoodForRoute(state: GameState, route: RoutePlan, offline = false) {
  const options = GOOD_IDS.map((goodId) => ({ ...route, goodId }));
  return options.reduce((top, candidate) =>
    order(state, candidate, offline, false).net > order(state, top, offline, false).net
      ? candidate
      : top,
  );
}

export function routeBestSummary(
  state: GameState,
  from: CityId,
  to: CityId,
  offline = false,
  includeCommission = !offline,
  fundsOverride?: number,
): RouteBestSummary {
  const offers: Array<{ goodId: GoodId; cargoKind: CargoKind; offer: ReturnType<typeof order> }> =
    GOOD_IDS.map((goodId) => ({
      goodId,
      cargoKind: 'standard' as CargoKind,
      offer: order(
        state,
        { from, to, goodId, autoCruise: true },
        offline,
        includeCommission,
        fundsOverride,
      ),
    }));

  if (canPickupFactoryFinished(state, from, to)) {
    const fin = quoteFactoryFinished(state, to, offline, includeCommission);
    if (fin) {
      const idx = offers.findIndex((o) => o.goodId === FACTORY_FINISHED_GOOD);
      if (idx >= 0 && fin.net >= offers[idx].offer.net) {
        offers[idx] = {
          goodId: FACTORY_FINISHED_GOOD,
          cargoKind: 'factory-finished',
          offer: {
            buy: fin.buy,
            sell: fin.sell,
            margin: fin.margin,
            saturationFactor: fin.saturationFactor,
            marketFactor: fin.marketFactor,
            quantity: fin.quantity,
            heat: fin.heat,
            gross: fin.gross,
            commissionBonus: fin.commissionBonus,
            net: fin.net,
            cost: fin.cost,
            durationMs: routeDurationMs(state, from, to),
            netPerMin: fin.netPerMin,
          },
        };
      }
    }
  }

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
    cargoKind: best.cargoKind,
    quantity: best.offer.quantity,
    cost: best.offer.cost,
    net: best.offer.net,
    netPerMin: best.offer.netPerMin,
    durationMs: best.offer.durationMs,
    heat,
    commissionBonus: best.offer.commissionBonus,
  };
}

function bestReturnLegFrom(
  state: GameState,
  from: CityId,
  offline: boolean,
  includeCommission: boolean,
  fundsAfterFirstLeg: number,
): RouteBestSummary {
  const nextCities = CITY_IDS.filter((cid) => cid !== from);
  const candidates = nextCities.map((nextTo) =>
    routeBestSummary(state, from, nextTo, offline, includeCommission, fundsAfterFirstLeg),
  );
  return candidates.reduce((top, cand) => {
    if (cand.netPerMin !== top.netPerMin) return cand.netPerMin > top.netPerMin ? cand : top;
    return cand.net > top.net ? cand : top;
  });
}

export function quoteTrip(
  state: GameState,
  to: CityId,
  offline = false,
  fromOverride?: CityId,
  includeCommission = !offline,
): TripQuoteSummary {
  const from = fromOverride ?? state.vehicle.currentCity;
  const durationMs = routeDurationMs(state, from, to);
  const finQuote = canPickupFactoryFinished(state, from, to)
    ? quoteFactoryFinished(state, to, offline, includeCommission)
    : null;

  const goods: TripGoodQuote[] = GOOD_IDS.map((goodId) => {
    if (goodId === FACTORY_FINISHED_GOOD && finQuote) {
      const stdOffer = order(
        state,
        { from, to, goodId, autoCruise: state.vehicle.autopilot !== null },
        offline,
        includeCommission,
      );
      if (finQuote.net >= stdOffer.net) {
        return finQuote;
      }
    }
    const offer = order(
      state,
      { from, to, goodId, autoCruise: state.vehicle.autopilot !== null },
      offline,
      includeCommission,
    );
    const good = GOODS[goodId];
    return {
      goodId,
      cargoKind: 'standard' as CargoKind,
      buy: offer.buy,
      sell: offer.sell,
      margin: offer.margin,
      quantity: offer.quantity,
      cost: offer.cost,
      gross: offer.gross,
      commissionBonus: offer.commissionBonus,
      net: offer.net,
      netPerMin: offer.netPerMin,
      heat: offer.heat,
      saturationFactor: offer.saturationFactor,
      marketFactor: offer.marketFactor,
      cooldownSec: heatCooldownSec(offer.heat),
      isOrigin: good.origin === from,
      isDemand: good.destinations.includes(to),
      hasCommission: offer.commissionBonus > 0,
    };
  }).sort((a, b) => b.net - a.net || b.netPerMin - a.netPerMin);

  const best = goods[0];
  const heat = Math.max(0, ...goods.map((g) => g.heat));
  const baseFunds = state.vehicle.status === 'docked' ? state.cash : liquidCapital(state);
  const returnBest = bestReturnLegFrom(
    state,
    to,
    offline,
    includeCommission,
    baseFunds + best.net,
  );
  const twoLegNet = best.net + returnBest.net;
  const twoLegDurationMs = durationMs + returnBest.durationMs;
  const twoLegNetPerMin = Math.round((twoLegNet * 60_000) / twoLegDurationMs);

  return {
    from,
    to,
    durationMs,
    goods,
    best,
    heat,
    cooldownSec: heatCooldownSec(best.heat),
    returnBest,
    twoLegNet,
    twoLegDurationMs,
    twoLegNetPerMin,
    hasCommission: goods.some((g) => g.hasCommission),
    factorySupplyReady: canSupplyFactoryRaw(state, to) && from !== FACTORY_CITY,
    factoryPickupReady: finQuote !== null && finQuote.quantity > 0,
  };
}

export function recommendedDestinations(
  state: GameState,
  offline = false,
  fromOverride?: CityId,
  includeCommission = !offline,
): TripQuoteSummary[] {
  const current = fromOverride ?? state.vehicle.currentCity;
  return CITY_IDS.filter((cityId) => cityId !== current)
    .map((cityId) => quoteTrip(state, cityId, offline, current, includeCommission))
    .sort((a, b) => b.best.netPerMin - a.best.netPerMin || b.best.net - a.best.net);
}

/** Quote the cost & expected supply-chain value of hauling reclaimed-cells into the self-operated workshop. */
export function quoteFactoryRawSupply(state: GameState, fromOverride?: CityId) {
  const from = fromOverride ?? state.vehicle.currentCity;
  if (!canSupplyFactoryRaw(state, FACTORY_CITY) || from === FACTORY_CITY) return null;
  const heat = state.saturation[routeKey(from, FACTORY_CITY, FACTORY_RAW_GOOD)] ?? 0;
  const q = getRouteQuote(from, FACTORY_CITY, FACTORY_RAW_GOOD, state.simTimeMs, heat, false);
  const funds = state.vehicle.status === 'docked' ? state.cash : liquidCapital(state);
  const space = Math.max(0, factoryRawCap(state) - state.factory.rawStock);
  const quantity = Math.min(vehicleSpec(state).capacity, space, Math.floor(funds / q.buy));
  const cost = quantity * q.buy;
  const durationMs = routeDurationMs(state, from, FACTORY_CITY);
  const glassUnitSell = factoryFinishedUnitPrice('glass', state.simTimeMs, 0, false);
  const projectedUnitNet = afterFees(
    Math.max(1, glassUnitSell - q.buy - PHASE_A.factoryAssemblyFeePerUnit),
  );
  return {
    from,
    to: FACTORY_CITY,
    goodId: FACTORY_RAW_GOOD,
    buy: q.buy,
    quantity,
    space,
    cost,
    durationMs,
    projectedChainNet: quantity * projectedUnitNet,
    leavesLowCash: state.vehicle.status === 'docked' && state.cash - cost < PHASE_A.reserve,
  };
}

/** Forecast working-capital impact before purchasing the next vehicle tier. */
export function vehicleUpgradeForecast(state: GameState): VehicleUpgradeForecast | null {
  if (state.vehicle.pendingTier !== null) return null;
  const current = vehicleSpec(state);
  const next = nextVehicle(state);
  if (!next || next.id === 'trike') return null;

  const shortage = Math.max(0, next.price - state.cash, next.price + PHASE_A.reserve - liquidCapital(state));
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
  const factor = offline ? 1 : marketFactor(FACTORY_FINISHED_GOOD, time);
  const output = Math.round(GOODS[FACTORY_FINISHED_GOOD].basePrice * factor) * units;
  return { input, output, net: afterFees(output - input) };
}
