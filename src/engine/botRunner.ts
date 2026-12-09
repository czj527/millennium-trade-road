import type { CommodityArchetypeDef, ScenarioPack } from '../types/scenario';
import type { BotRunSummary, GameState } from '../types/state';
import { GameEngine } from './index';
import {
  buildCommodityQuote,
  computeCommodityEconomics,
  getCommodity,
  getTownGeo,
  getTownLore,
  getVehicle,
  isCommodityOnShelf,
} from './market';
import { haversineKm } from './travel';

export interface BotOptions {
  maxSteps?: number;
  homeTownId?: number;
}

const BOT_STRATEGY = 'highway' as const;
const WAIT_DAYS = 15;

interface TownOpportunity {
  targetTownId: number;
  commodity: CommodityArchetypeDef;
  qty: number;
  profit: number;
  days: number;
  fare: number;
}

function economicsAt(
  pack: ScenarioPack,
  state: GameState,
  townId: number,
  commodity: CommodityArchetypeDef
) {
  const town = getTownGeo(pack, townId);
  const lore = getTownLore(pack, townId);
  if (!town || !lore) return null;
  return computeCommodityEconomics(pack, state, town, lore, commodity);
}

function resolvePending(engine: GameEngine, pack: ScenarioPack): boolean {
  const pending = engine.getState().pendingEvent;
  if (!pending) return false;
  let choiceIndex = 0;
  if (pending.kind === 'companion') {
    const encounter = pack.lifeTracks.companionEncounters.find((item) => item.id === pending.eventId);
    const declineIndex =
      encounter?.choices.findIndex((choice) =>
        (choice.safeEffects ?? []).some(
          (effect) =>
            effect.type === 'setFlag' &&
            effect.flag === pack.lifeTracks.romanceDeclinedFlag &&
            effect.value !== false
        )
      ) ?? -1;
    choiceIndex = declineIndex >= 0 ? declineIndex : 0;
  } else {
    let safeIndex = -1;
    if (pending.kind === 'npc_arc') {
      // NPC 命运节点选项没有 riskOutcome，按索引 0 安全推进
      safeIndex = 0;
    } else {
      const event = pack.events.find((item) => item.id === pending.eventId);
      safeIndex = event?.choices.findIndex((choice) => choice.riskOutcome === undefined) ?? -1;
    }
    choiceIndex = safeIndex >= 0 ? safeIndex : 0;
  }
  engine.dispatch({ type: 'RESOLVE_EVENT', choiceIndex });
  return true;
}

function sellProfitableAtCurrent(engine: GameEngine, pack: ScenarioPack): boolean {
  const state = engine.getState();
  const townId = state.currentTownId;
  const town = getTownGeo(pack, townId);
  const lore = getTownLore(pack, townId);
  if (!town || !lore) return false;
  let sold = false;
  for (const lot of [...state.cargo]) {
    const commodity = getCommodity(pack, lot.commodityId);
    if (!commodity) continue;
    const economics = computeCommodityEconomics(pack, state, town, lore, commodity);
    if (economics.sellPrice > lot.avgUnitCost) {
      const result = engine.dispatch({
        type: 'SELL_CARGO',
        commodityId: lot.commodityId,
        qty: lot.qty,
      });
      if (result.ok) sold = true;
    }
  }
  return sold;
}

function tryUpgradeVehicle(engine: GameEngine, pack: ScenarioPack): boolean {
  const state = engine.getState();
  const current = getVehicle(pack, state.vehicleId);
  if (!current) return false;
  const candidates = pack.vehicles
    .filter(
      (vehicle) =>
        vehicle.rank > current.rank &&
        vehicle.unlockYear <= state.calendar.year &&
        vehicle.cost > 0
    )
    .sort((a, b) => b.rank - a.rank);
  for (const vehicle of candidates) {
    if (state.cash < vehicle.cost + 120) continue;
    const result = engine.dispatch({ type: 'UPGRADE_VEHICLE', vehicleId: vehicle.id });
    if (result.ok) return true;
  }
  return false;
}

/** 在当前城买货并赶往最有利可图的航程内城镇 */
function buyAndTravel(engine: GameEngine, pack: ScenarioPack): boolean {
  const state = engine.getState();
  const origin = getTownGeo(pack, state.currentTownId);
  const originLore = getTownLore(pack, state.currentTownId);
  const vehicle = getVehicle(pack, state.vehicleId);
  if (!origin || !originLore || !vehicle) return false;

  let best: TownOpportunity | null = null;
  for (const commodity of pack.commodities) {
    if (!isCommodityOnShelf(commodity, state.calendar.year)) continue;
    if (commodity.tier > vehicle.maxCommodityTier) continue;
    // 懒加载当月库存，避免初次到城时 townStocks 为空导致 Bot 永远不进货
    const originQuote = buildCommodityQuote(pack, state, origin, originLore, commodity);
    for (const targetTown of pack.townsGeo) {
      if (targetTown.id === origin.id) continue;
      const preview = engine.getTravelPreview(targetTown.id, BOT_STRATEGY);
      if (!preview || !preview.inRange) continue;
      const targetEconomics = economicsAt(pack, state, targetTown.id, commodity);
      if (!targetEconomics) continue;
      const unitProfit = targetEconomics.sellPrice - originQuote.buyPrice;
      if (unitProfit <= 0) continue;
      const capacityQty = Math.floor(vehicle.capacityKg / Math.max(0.01, commodity.weightKg));
      const cashForGoods = state.cash - preview.fareCost;
      const cashQty = Math.floor(cashForGoods / originQuote.buyPrice);
      const qty = Math.min(originQuote.stock, capacityQty, cashQty);
      if (qty <= 0) continue;
      const profit = qty * unitProfit - preview.fareCost;
      if (profit <= 0) continue;
      const score = profit / Math.max(1, preview.estimatedDays);
      if (
        !best ||
        score > best.profit / Math.max(1, best.days) ||
        (score === best.profit / Math.max(1, best.days) && profit > best.profit)
      ) {
        best = {
          targetTownId: targetTown.id,
          commodity,
          qty,
          profit,
          days: preview.estimatedDays,
          fare: preview.fareCost,
        };
      }
    }
  }

  if (!best) return false;
  const buy = engine.dispatch({
    type: 'BUY_CARGO',
    commodityId: best.commodity.id,
    qty: best.qty,
  });
  if (!buy.ok) return false;
  const travel = engine.dispatch({
    type: 'TRAVEL_TO',
    targetTownId: best.targetTownId,
    strategy: BOT_STRATEGY,
  });
  return travel.ok || buy.ok;
}

/** 空仓时若本地无利可图，先空驶到最可能产出生意的城镇 */
function repositionEmpty(engine: GameEngine, pack: ScenarioPack): boolean {
  const state = engine.getState();
  const origin = getTownGeo(pack, state.currentTownId);
  const vehicle = getVehicle(pack, state.vehicleId);
  if (!origin || !vehicle) return false;

  let best: { townId: number; score: number; fare: number } | null = null;
  for (const candidate of pack.townsGeo) {
    if (candidate.id === origin.id) continue;
    const preview = engine.getTravelPreview(candidate.id, BOT_STRATEGY);
    if (!preview || !preview.inRange || !preview.canAfford) continue;

    let localBest = 0;
    for (const commodity of pack.commodities) {
      if (!isCommodityOnShelf(commodity, state.calendar.year)) continue;
      if (commodity.tier > vehicle.maxCommodityTier) continue;
      const buyEconomics = economicsAt(pack, state, candidate.id, commodity);
      if (!buyEconomics) continue;
      for (const demandTown of pack.townsGeo) {
        if (demandTown.id === candidate.id) continue;
        if (
          haversineKm(candidate.lon, candidate.lat, demandTown.lon, demandTown.lat) >
          vehicle.maxRangeKm
        ) {
          continue;
        }
        const sellEconomics = economicsAt(pack, state, demandTown.id, commodity);
        if (!sellEconomics) continue;
        const unitProfit = sellEconomics.sellPrice - buyEconomics.buyPrice;
        if (unitProfit > localBest) localBest = unitProfit;
      }
    }
    const net = localBest * 10 - preview.fareCost;
    if (net <= 0) continue;
    const score = net / Math.max(1, preview.estimatedDays);
    if (!best || score > best.score) {
      best = { townId: candidate.id, score, fare: preview.fareCost };
    }
  }

  if (!best) return false;
  const result = engine.dispatch({
    type: 'TRAVEL_TO',
    targetTownId: best.townId,
    strategy: BOT_STRATEGY,
  });
  return result.ok;
}

/** 已将货物运到当前城但仍无利可图：赶往出价最高的航程内城镇 */
function travelToSell(engine: GameEngine, pack: ScenarioPack): boolean {
  const state = engine.getState();
  const vehicle = getVehicle(pack, state.vehicleId);
  if (!vehicle) return false;
  let best: { townId: number; net: number } | null = null;
  for (const targetTown of pack.townsGeo) {
    if (targetTown.id === state.currentTownId) continue;
    const preview = engine.getTravelPreview(targetTown.id, BOT_STRATEGY);
    if (!preview || !preview.inRange || !preview.canAfford) continue;
    let net = -preview.fareCost;
    for (const lot of state.cargo) {
      const commodity = getCommodity(pack, lot.commodityId);
      if (!commodity) continue;
      const economics = economicsAt(pack, state, targetTown.id, commodity);
      if (!economics) continue;
      net += Math.max(0, economics.sellPrice - lot.avgUnitCost) * lot.qty;
    }
    if (net > 0 && (!best || net > best.net)) best = { townId: targetTown.id, net };
  }
  if (!best) return false;
  const result = engine.dispatch({
    type: 'TRAVEL_TO',
    targetTownId: best.townId,
    strategy: BOT_STRATEGY,
  });
  return result.ok;
}

function dumpCargoAtCurrent(engine: GameEngine, pack: ScenarioPack): boolean {
  const state = engine.getState();
  let sold = false;
  for (const lot of [...state.cargo]) {
    const commodity = getCommodity(pack, lot.commodityId);
    if (!commodity) continue;
    const result = engine.dispatch({
      type: 'SELL_CARGO',
      commodityId: lot.commodityId,
      qty: lot.qty,
    });
    if (result.ok || result.error === 'PENDING_EVENT' || result.error === 'GAME_COMPLETED') {
      sold = sold || result.ok;
    }
  }
  return sold;
}

function lifeTracksTouched(state: GameState): boolean {
  return (
    state.life.activeTracks.length > 0 ||
    state.life.ownedHousing.length > 0 ||
    state.life.ownedCarIds.length > 0 ||
    state.life.childCount > 0 ||
    state.life.partnerStatus === 'married' ||
    state.life.partnerStatus === 'dating'
  );
}

/**
 * 无头启发式 Bot：绝不调用人生支线激活命令，
 * 只做「卖货 → 升级载具 → 买货赶路 → 等待」的贪心循环。
 */
export function runHeadlessBot(pack: ScenarioPack, seed: number, options: BotOptions = {}): BotRunSummary {
  const maxSteps = Math.max(1, options.maxSteps ?? 600);
  const engine = new GameEngine(pack, {
    seed,
    ...(options.homeTownId !== undefined ? { homeTownId: options.homeTownId } : {}),
  });

  let friendLoansTriggered = 0;
  let steps = 0;
  const unsubscribe = engine.subscribe((event) => {
    if (event.type === 'FRIEND_LOAN_GRANTED') friendLoansTriggered += 1;
  });

  try {
    while (steps < maxSteps && !engine.getState().completed) {
      steps += 1;

      // 事件结算不额外占用压测步数：处理完待决事件后继续本轮贪心动作
      if (engine.getState().pendingEvent) {
        resolvePending(engine, pack);
      }
      if (engine.getState().completed) break;

      sellProfitableAtCurrent(engine, pack);
      if (engine.getState().completed) break;

      if (engine.getState().cargo.length === 0) {
        tryUpgradeVehicle(engine, pack);
        if (buyAndTravel(engine, pack)) continue;
        if (repositionEmpty(engine, pack)) continue;
        engine.dispatch({ type: 'WAIT_DAYS', days: WAIT_DAYS });
        continue;
      }

      if (travelToSell(engine, pack)) continue;
      if (dumpCargoAtCurrent(engine, pack)) continue;
      engine.dispatch({ type: 'WAIT_DAYS', days: WAIT_DAYS });
    }
  } finally {
    unsubscribe();
  }

  const state = engine.getState();

  return {
    seed,
    scenarioId: pack.id,
    completed: state.completed,
    finalYear: state.calendar.year,
    finalMonth: state.calendar.month,
    finalCash: state.cash,
    finalNetWorth: engine.getNetWorth(),
    finalVehicleId: state.vehicleId,
    totalTrips: state.stats.totalTrips,
    actSummariesCount: state.actSummaries.length,
    friendLoansTriggered,
    lifeTracksTouched: lifeTracksTouched(state),
  };
}
