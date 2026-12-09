import type {
  CommodityArchetypeDef,
  CommodityLifecycleDef,
  ScenarioPack,
  TownGeoRecord,
  TownLoreRecord,
  VehicleDef,
} from '../types/scenario';
import type { CommodityQuote, EngineEvent, GameState } from '../types/state';
import { computeHousingPrice } from './life';
import { getTownWeather } from './weather';

export interface MutationResult {
  ok: boolean;
  error?: string;
  events: EngineEvent[];
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function getCommodity(pack: ScenarioPack, commodityId: string): CommodityArchetypeDef | undefined {
  return pack.commodities.find((commodity) => commodity.id === commodityId);
}

export function getTownGeo(pack: ScenarioPack, townId: number): TownGeoRecord | undefined {
  return pack.townsGeo.find((town) => town.id === townId);
}

export function getTownLore(pack: ScenarioPack, townId: number): TownLoreRecord | undefined {
  return pack.townsLore.find((lore) => lore.townId === townId);
}

export function getVehicle(pack: ScenarioPack, vehicleId: string): VehicleDef | undefined {
  return pack.vehicles.find((vehicle) => vehicle.id === vehicleId);
}

/** 是否已在当年上架 */
export function isCommodityOnShelf(commodity: CommodityArchetypeDef, year: number): boolean {
  return year >= commodity.lifecycle.introYear;
}

/** 时代生命周期倍率 */
export function getLifecycleMult(lifecycle: CommodityLifecycleDef, year: number): number {
  const { introYear, peakYears, sunsetYear, sunsetAnnualDecay, floorMult } = lifecycle;
  if (year < introYear) return 0;
  if (year < peakYears[0]) {
    const span = peakYears[0] - introYear;
    const ratio = span <= 0 ? 1 : (year - introYear) / span;
    return 0.9 + 0.22 * ratio;
  }
  if (year <= peakYears[1]) return 1.12;
  if (sunsetYear === undefined || year < sunsetYear) return 1.0;
  const floor = floorMult ?? 0.35;
  const decay = sunsetAnnualDecay ?? 0.15;
  return Math.max(floor, 1.0 - (year - sunsetYear + 1) * decay);
}

function hashString(value: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function mixInts(values: number[]): number {
  let h = 0x811c9dc5;
  for (const value of values) {
    h ^= value >>> 0;
    h = Math.imul(h, 0x01000193) >>> 0;
    h = (h ^ (h >>> 15)) >>> 0;
  }
  return h >>> 0;
}

/**
 * 确定性的城镇微观价差抖动，映射到 [0.95, 1.05]。
 * 纯整数哈希，不消耗 rngState，保证重复查询完全幂等。
 */
export function computeTownJitter(
  townId: number,
  commodityId: string,
  year: number,
  month: number
): number {
  const h = mixInts([townId, hashString(commodityId), year, month]);
  return 0.95 + ((h % 1001) / 1000) * 0.1;
}

export interface CommodityEconomics {
  buyPrice: number;
  sellPrice: number;
  weatherMult: number;
  eraMult: number;
  displayNameZh: string;
  tags: string[];
}

/** 双层定价核心：买价与卖价（数学保证同城卖价 < 买价） */
export function computeCommodityEconomics(
  pack: ScenarioPack,
  state: GameState,
  town: TownGeoRecord,
  lore: TownLoreRecord,
  commodity: CommodityArchetypeDef
): CommodityEconomics {
  const economy = pack.economy;
  const year = state.calendar.year;
  const season = state.calendar.season;

  let beltMult = 1.0;
  if (commodity.productionBelts.includes(town.belt)) {
    beltMult = economy.productionBeltMult;
  } else if (commodity.demandBelts.includes(town.belt)) {
    beltMult = economy.demandBeltMult;
  }

  const specMult = lore.specialtyCommodityId === commodity.id ? economy.specialtyPriceMult : 1.0;
  const seasonMult = 1 + (commodity.seasonalBias?.[season] ?? 0);
  const weather = getTownWeather(pack, state, lore.climateZone);
  const weatherMult = weather.surgeCommodityIds.includes(commodity.id) ? weather.surgePriceMult : 1.0;

  let shockMult = 1.0;
  for (const shock of state.activeShocks) {
    if (shock.commodityId !== commodity.id) continue;
    if (shock.belt && shock.belt !== town.belt) continue;
    shockMult *= shock.priceMult;
  }

  const townJitter = computeTownJitter(town.id, commodity.id, year, state.calendar.month);
  const eraMult = getLifecycleMult(commodity.lifecycle, year);

  const rawBuy =
    commodity.basePrice * beltMult * specMult * seasonMult * weatherMult * shockMult * townJitter * eraMult;
  const buyPrice = Math.max(
    2,
    Math.round(
      clamp(rawBuy, commodity.basePrice * economy.minPriceRatio, commodity.basePrice * economy.maxPriceRatio)
    )
  );

  const heatKey = `${town.id}:${commodity.id}`;
  const heat = state.routeHeat[heatKey] ?? 0;
  const involutionMult = Math.max(0.2, 1 - heat * commodity.involutionRate * economy.maxInvolutionPenalty);
  const rawSell = buyPrice * economy.sellSpreadRatio * involutionMult;
  const sellPrice = Math.max(1, Math.min(buyPrice - 1, Math.round(rawSell)));

  const displayNameZh =
    lore.specialtyCommodityId === commodity.id ? lore.localSpecialtyNameZh : commodity.nameZh;

  const tags: string[] = [];
  if ((commodity.seasonalBias?.[season] ?? 0) >= 0.1) tags.push('seasonal_hot');
  if ((commodity.seasonalBias?.[season] ?? 0) <= -0.1) tags.push('seasonal_low');
  if (weatherMult > 1) tags.push('weather_surge');
  if (commodity.trait === 'perishable' && season === economy.hotSeasonId) tags.push('high_spoilage');
  if (commodity.lifecycle.sunsetYear !== undefined && year >= commodity.lifecycle.sunsetYear) {
    tags.push('sunset');
  }
  if (lore.specialtyCommodityId === commodity.id) tags.push('local_specialty');

  return { buyPrice, sellPrice, weatherMult, eraMult, displayNameZh, tags };
}

/** 懒加载当月库存；同月同城反复查询幂等 */
export function ensureTownStock(
  pack: ScenarioPack,
  state: GameState,
  town: TownGeoRecord,
  lore: TownLoreRecord,
  commodity: CommodityArchetypeDef,
  eraMult: number
): number {
  const townStocks = state.townStocks;
  if (!townStocks[town.id]) townStocks[town.id] = {};
  const existing = townStocks[town.id][commodity.id];
  if (typeof existing === 'number' && Number.isFinite(existing)) return existing;
  const specialtyBonus = lore.specialtyCommodityId === commodity.id ? 1.5 : 1;
  const base = pack.economy.baseStockByTier[town.tier] ?? 10;
  const stock = Math.max(1, Math.round(base * specialtyBonus * Math.max(0, eraMult)));
  townStocks[town.id][commodity.id] = stock;
  return stock;
}

export function buildCommodityQuote(
  pack: ScenarioPack,
  state: GameState,
  town: TownGeoRecord,
  lore: TownLoreRecord,
  commodity: CommodityArchetypeDef
): CommodityQuote {
  const economics = computeCommodityEconomics(pack, state, town, lore, commodity);
  const stock = ensureTownStock(pack, state, town, lore, commodity, economics.eraMult);
  return {
    commodityId: commodity.id,
    displayNameZh: economics.displayNameZh,
    buyPrice: economics.buyPrice,
    sellPrice: economics.sellPrice,
    stock,
    weightKg: commodity.weightKg,
    trait: commodity.trait,
    tags: economics.tags,
  };
}

/** 当前城镇全部已上架商品的报价 */
export function getTownQuotes(
  pack: ScenarioPack,
  state: GameState,
  townId: number
): CommodityQuote[] {
  const town = getTownGeo(pack, townId);
  const lore = getTownLore(pack, townId);
  if (!town || !lore) return [];
  const year = state.calendar.year;
  const quotes: CommodityQuote[] = [];
  for (const commodity of pack.commodities) {
    if (!isCommodityOnShelf(commodity, year)) continue;
    quotes.push(buildCommodityQuote(pack, state, town, lore, commodity));
  }
  return quotes;
}

/**
 * 资产净值：现金 + 货仓变现估值（当前城有效卖价，缺失城镇时回退 basePrice）
 * + 房产当年插值估值 - 剩余房贷本金 + 私家车价值 - 老友借款余额。
 */
export function computeNetWorth(pack: ScenarioPack, state: GameState): number {
  const town = getTownGeo(pack, state.currentTownId);
  const lore = getTownLore(pack, state.currentTownId);
  let cargoValue = 0;
  for (const lot of state.cargo) {
    const commodity = getCommodity(pack, lot.commodityId);
    if (!commodity) continue;
    if (town && lore) {
      const economics = computeCommodityEconomics(pack, state, town, lore, commodity);
      let unitPrice = economics.sellPrice;
      if (commodity.trait === 'perishable') {
        unitPrice = Math.max(1, Math.round(economics.sellPrice * (0.35 + 0.65 * (lot.freshness / 100))));
      }
      cargoValue += Math.max(1, Math.min(unitPrice, economics.buyPrice - 1)) * lot.qty;
    } else {
      cargoValue += commodity.basePrice * lot.qty;
    }
  }

  let housingEquity = 0;
  for (const housing of state.life.ownedHousing) {
    const option = pack.lifeTracks.housingOptions.find((item) => item.id === housing.optionId);
    const marketValue = option
      ? computeHousingPrice(option, state.calendar.year)
      : housing.purchasePrice;
    housingEquity += marketValue - housing.remainingPrincipal;
  }

  let carValue = 0;
  for (const carId of state.life.ownedCarIds) {
    const car = pack.lifeTracks.personalCars.find((item) => item.id === carId);
    if (car) carValue += car.price;
  }

  let friendLoans = 0;
  for (const contact of Object.values(state.npcContacts)) {
    friendLoans += contact.friendLoanBalance;
  }

  return Math.round((state.cash + cargoValue + housingEquity + carValue - friendLoans) * 100) / 100;
}

export function getCargoWeightKg(pack: ScenarioPack, state: GameState): number {
  let weight = 0;
  for (const lot of state.cargo) {
    const commodity = getCommodity(pack, lot.commodityId);
    if (commodity) weight += commodity.weightKg * lot.qty;
  }
  return weight;
}

export function buyCargo(
  pack: ScenarioPack,
  state: GameState,
  commodityId: string,
  qty: number
): MutationResult {
  const events: EngineEvent[] = [];
  if (state.completed) return { ok: false, error: 'GAME_COMPLETED', events };
  if (state.pendingEvent) return { ok: false, error: 'PENDING_EVENT', events };
  if (!Number.isInteger(qty) || qty <= 0) return { ok: false, error: 'INVALID_QTY', events };

  const town = getTownGeo(pack, state.currentTownId);
  const lore = getTownLore(pack, state.currentTownId);
  const commodity = getCommodity(pack, commodityId);
  if (!town || !lore || !commodity) return { ok: false, error: 'UNKNOWN_COMMODITY', events };
  if (!isCommodityOnShelf(commodity, state.calendar.year)) {
    return { ok: false, error: 'NOT_AVAILABLE', events };
  }

  const vehicle = getVehicle(pack, state.vehicleId);
  if (!vehicle) return { ok: false, error: 'UNKNOWN_VEHICLE', events };
  if (commodity.tier > vehicle.maxCommodityTier) return { ok: false, error: 'TIER_LOCKED', events };

  const quote = buildCommodityQuote(pack, state, town, lore, commodity);
  if (quote.stock < qty) return { ok: false, error: 'OUT_OF_STOCK', events };

  const total = quote.buyPrice * qty;
  if (state.cash < total) return { ok: false, error: 'INSUFFICIENT_CASH', events };

  const addedWeight = commodity.weightKg * qty;
  if (getCargoWeightKg(pack, state) + addedWeight > vehicle.capacityKg) {
    return { ok: false, error: 'OVER_CAPACITY', events };
  }

  state.cash -= total;
  state.townStocks[town.id][commodity.id] = quote.stock - qty;

  const existing = state.cargo.find((lot) => lot.commodityId === commodityId);
  if (existing) {
    const totalQty = existing.qty + qty;
    existing.avgUnitCost =
      Math.round(((existing.avgUnitCost * existing.qty + quote.buyPrice * qty) / totalQty) * 100) / 100;
    existing.freshness = Math.round((existing.freshness * existing.qty + 100 * qty) / totalQty);
    existing.qty = totalQty;
  } else {
    state.cargo.push({
      commodityId,
      qty,
      avgUnitCost: quote.buyPrice,
      freshness: 100,
    });
  }

  events.push({
    type: 'TRADE_EXECUTED',
    side: 'buy',
    townId: town.id,
    commodityId,
    qty,
    unitPrice: quote.buyPrice,
    total,
  });
  return { ok: true, events };
}

export function sellCargo(
  pack: ScenarioPack,
  state: GameState,
  commodityId: string,
  qty: number
): MutationResult {
  const events: EngineEvent[] = [];
  if (state.completed) return { ok: false, error: 'GAME_COMPLETED', events };
  if (state.pendingEvent) return { ok: false, error: 'PENDING_EVENT', events };
  if (!Number.isInteger(qty) || qty <= 0) return { ok: false, error: 'INVALID_QTY', events };

  const town = getTownGeo(pack, state.currentTownId);
  const lore = getTownLore(pack, state.currentTownId);
  const commodity = getCommodity(pack, commodityId);
  if (!town || !lore || !commodity) return { ok: false, error: 'UNKNOWN_COMMODITY', events };

  const lot = state.cargo.find((item) => item.commodityId === commodityId);
  if (!lot) return { ok: false, error: 'NO_CARGO', events };
  if (lot.qty < qty) return { ok: false, error: 'INSUFFICIENT_CARGO', events };

  const economics = computeCommodityEconomics(pack, state, town, lore, commodity);
  let effectiveUnitPrice = economics.sellPrice;
  if (commodity.trait === 'perishable') {
    effectiveUnitPrice = Math.max(
      1,
      Math.round(economics.sellPrice * (0.35 + 0.65 * (lot.freshness / 100)))
    );
  }
  effectiveUnitPrice = Math.max(1, Math.min(effectiveUnitPrice, economics.buyPrice - 1));

  const total = effectiveUnitPrice * qty;
  const profit = Math.round((effectiveUnitPrice - lot.avgUnitCost) * qty * 100) / 100;

  lot.qty -= qty;
  if (lot.qty <= 0) {
    state.cargo = state.cargo.filter((item) => item !== lot);
  }

  state.cash += total;
  state.stats.totalRevenue = Math.round((state.stats.totalRevenue + total) * 100) / 100;
  state.stats.totalProfit = Math.round((state.stats.totalProfit + profit) * 100) / 100;
  if (profit > state.stats.bestTradeProfit) {
    state.stats.bestTradeProfit = profit;
    state.stats.bestTradeLabelZh = `${economics.displayNameZh} ×${qty}`;
  }

  const heatKey = `${town.id}:${commodity.id}`;
  const baseStock = pack.economy.baseStockByTier[town.tier] ?? 10;
  const heatGain = Math.min(0.4, (qty / Math.max(4, baseStock)) * 0.25);
  state.routeHeat[heatKey] = clamp((state.routeHeat[heatKey] ?? 0) + heatGain, 0, 1);

  events.push({
    type: 'TRADE_EXECUTED',
    side: 'sell',
    townId: town.id,
    commodityId,
    qty,
    unitPrice: effectiveUnitPrice,
    total,
    profit,
  });
  return { ok: true, events };
}
