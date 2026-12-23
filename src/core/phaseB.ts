import {
  PHASE_A,
  PHASE_B,
  ROCKET_STAGES,
  ROCKET_STAGE_SPECS,
  ROOM_DEFAULT_EQUIPPED,
  ROOM_ITEMS,
  ROOM_SLOTS,
  STOCKS,
  STOCK_IDS,
  type RocketStage,
  type RoomItemDefinition,
  type RoomSlot,
  type StockId,
} from './balance';
import { effectiveVehicleSpec, liquidCapital, marketEpoch, marketEpochTimeMs } from './economy';
import type {
  GameState,
  IndustrialValuationBreakdown,
  RocketPhase,
  RocketStageRequirement,
  RocketState,
  RocketStatusSummary,
  RoomState,
  StockNews,
  StockQuote,
  StockSignalTerm,
  StockState,
} from './types';

export function createInitialStocksState(): StockState {
  return {
    positions: {
      'bay-logistics': { stockId: 'bay-logistics', shares: 0, avgCost: 0, costBasis: 0 },
      'aero-dynamics': { stockId: 'aero-dynamics', shares: 0, avgCost: 0, costBasis: 0 },
    },
    prices: {
      'bay-logistics': STOCKS['bay-logistics'].basePrice,
      'aero-dynamics': STOCKS['aero-dynamics'].basePrice,
    },
    priceHistory: {
      'bay-logistics': [STOCKS['bay-logistics'].basePrice],
      'aero-dynamics': [STOCKS['aero-dynamics'].basePrice],
    },
    realizedPnl: 0,
    totalBuys: 0,
    totalSells: 0,
    lifetimeFees: 0,
    lastUpdateEpoch: 0,
    news: null,
  };
}

export function createInitialRoomState(): RoomState {
  return {
    owned: ROOM_SLOTS.map((slot) => ROOM_DEFAULT_EQUIPPED[slot]),
    equipped: { ...ROOM_DEFAULT_EQUIPPED },
    lifetimeSpent: 0,
  };
}

export function createInitialRocketState(): RocketState {
  return {
    unlocked: false,
    stages: { pad: false, vehicle: false, fueling: false },
    phase: 'idle',
    phaseElapsedMs: 0,
    cooldownRemainingMs: 0,
    launches: 0,
    lifetimeRewards: 0,
    lifetimeSpent: 0,
    lastLaunchAtMs: null,
  };
}

/* ==================== Room Helpers ==================== */

const ROOM_ITEM_MAP = new Map<string, RoomItemDefinition>(
  ROOM_ITEMS.map((item) => [item.id, item]),
);

export function getRoomCatalog(): readonly RoomItemDefinition[] {
  return ROOM_ITEMS;
}

export function getRoomItem(itemId: string): RoomItemDefinition | undefined {
  return ROOM_ITEM_MAP.get(itemId);
}

export function isRoomItemOwned(state: GameState, itemId: string): boolean {
  return state.room.owned.includes(itemId);
}

export function getRoomItemsBySlot(slot: RoomSlot): RoomItemDefinition[] {
  return ROOM_ITEMS.filter((item) => item.slot === slot);
}

export function getRoomPaidItemCount(state: GameState): number {
  return Math.max(0, state.room.owned.length - ROOM_SLOTS.length);
}

export function getRoomOfflineBonusHours(state: GameState): number {
  return Math.floor(getRoomPaidItemCount(state) / 5) * PHASE_B.roomOfflineBonusHoursPer5Items;
}

export function getMaxOfflineMs(state: GameState): number {
  return PHASE_A.maxOfflineMs + getRoomOfflineBonusHours(state) * 60 * 60 * 1_000;
}

/** Returns null if the room item's milestone unlock is satisfied, otherwise a short Chinese lock reason. */
export function getRoomItemLockReason(state: GameState, item: RoomItemDefinition): string | null {
  const unlock = item.unlock;
  if (!unlock) return null;
  if (unlock.kind === 'factory') {
    return state.factory.built ? null : '建造便携电源工坊后解锁';
  }
  if (unlock.kind === 'rocket-stage') {
    return state.rocket.stages[unlock.stage]
      ? null
      : `完成「${ROCKET_STAGE_SPECS[unlock.stage].name}」后解锁`;
  }
  return state.rocket.launches > 0 ? null : '首飞回收后解锁';
}

export function isStocksUnlocked(state: GameState): boolean {
  return state.factory.built;
}

/* ==================== Industrial Valuation & Stock Helpers ==================== */

export function rocketStageAssetValue(state: GameState): number {
  let total = 0;
  for (const stage of ROCKET_STAGES) {
    if (state.rocket.stages[stage]) {
      total += ROCKET_STAGE_SPECS[stage].cost;
    }
  }
  return total;
}

export function totalStockInvested(state: GameState): number {
  return STOCK_IDS.reduce((sum, id) => sum + state.stocks.positions[id].costBasis, 0);
}

function computeCapBase(productive: number, cash: number): number {
  return productive + Math.min(Math.max(0, cash), Math.floor(0.5 * productive));
}

export function getIndustrialValuation(state: GameState): IndustrialValuationBreakdown {
  const cash = state.cash;
  const cargo = state.vehicle.cargoCost;
  const vehicle = effectiveVehicleSpec(state).price;
  const factory = state.factory.built ? PHASE_A.factoryCost : 0;
  const rocket = rocketStageAssetValue(state);
  const room = state.room.lifetimeSpent;
  const productive = cargo + vehicle + factory + rocket;
  const capBase = computeCapBase(productive, cash);
  const total = cash + productive + room;
  const stockCap = Math.floor(capBase * PHASE_B.stockCapRatio);
  const stockInvested = totalStockInvested(state);
  const stockRemainingCap = Math.max(0, stockCap - stockInvested);
  return {
    cash,
    cargo,
    vehicle,
    factory,
    rocket,
    room,
    productive,
    capBase,
    total,
    stockCap,
    stockInvested,
    stockRemainingCap,
    capRatio: PHASE_B.stockCapRatio,
  };
}

export function stockTradeFee(grossAmount: number): number {
  if (grossAmount <= 0) return 0;
  return Math.max(1, Math.floor(grossAmount * PHASE_B.stockFeeRate));
}

function averageActiveSaturation(state: GameState): number {
  const vals = Object.values(state.saturation).filter(
    (v): v is number => typeof v === 'number' && v > 0,
  );
  if (vals.length === 0) return 0;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

export function newsRampProgress(state: GameState, stockId: StockId): number {
  const n = state.stocks.news;
  if (!n || n.stockId !== stockId || n.expiresAtMs <= state.simTimeMs) return 0;
  const t = marketEpochTimeMs(state.simTimeMs);
  return Math.min(1, Math.max(0, (t - n.atMs) / PHASE_B.stockNewsRampMs));
}

function newsTerm(state: GameState, stockId: StockId): number {
  const n = state.stocks.news;
  if (!n || n.stockId !== stockId || n.expiresAtMs <= state.simTimeMs) return 0;
  return n.impact * newsRampProgress(state, stockId);
}

/** Exact itemized factors composing computeStockSignalScore, exposed for the UI intel strip. */
export function getStockSignalBreakdown(state: GameState, stockId: StockId): StockSignalTerm[] {
  const terms: StockSignalTerm[] = [];
  if (stockId === 'bay-logistics') {
    const tierBonus =
      state.vehicle.tier === 'box-truck'
        ? 0.06
        : state.vehicle.tier === 'microvan'
          ? 0.03
          : 0;
    if (tierBonus !== 0) terms.push({ label: '车型', value: tierBonus });
    const deliveryBonus = Math.min(0.05, state.deliveries * 0.0008);
    if (deliveryBonus !== 0) terms.push({ label: '送达', value: deliveryBonus });
    const satDrag = -averageActiveSaturation(state) * 0.04;
    if (Math.abs(satDrag) >= 0.0005) terms.push({ label: '线路热度', value: satDrag });
    if (state.marketTip) terms.push({ label: '货讯', value: 0.025 });
    const news = newsTerm(state, stockId);
    if (Math.abs(news) >= 0.0005) terms.push({ label: '情报', value: news });
    return terms.map((t) => ({ label: t.label, value: Number(t.value.toFixed(4)) }));
  }

  // aero-dynamics
  const factoryBase = state.factory.built ? 0.04 : -0.02;
  terms.push({ label: '工坊', value: factoryBase });
  const batchBonus = Math.min(0.08, state.factory.batches * 0.0008);
  if (batchBonus !== 0) terms.push({ label: '批次', value: batchBonus });
  const stageCount = ROCKET_STAGES.filter((s) => state.rocket.stages[s]).length;
  if (stageCount > 0) terms.push({ label: '火箭阶段', value: stageCount * 0.04 });
  const launchBonus = Math.min(0.08, state.rocket.launches * 0.025);
  if (launchBonus !== 0) terms.push({ label: '发射记录', value: launchBonus });
  const news = newsTerm(state, stockId);
  if (Math.abs(news) >= 0.0005) terms.push({ label: '情报', value: news });
  return terms.map((t) => ({ label: t.label, value: Number(t.value.toFixed(4)) }));
}

/** Deterministic fundamental signal factor derived strictly from real gameplay state. */
export function computeStockSignalScore(state: GameState, stockId: StockId): number {
  const sum = getStockSignalBreakdown(state, stockId).reduce((acc, term) => acc + term.value, 0);
  return Number(sum.toFixed(4));
}

export function computeStockPrice(
  state: GameState,
  stockId: StockId,
  simTimeMs = state.simTimeMs,
): number {
  const spec = STOCKS[stockId];
  const quantizedMs = marketEpochTimeMs(simTimeMs);
  const baseAngle = (2 * Math.PI * quantizedMs) / spec.wavePeriodMs;
  const wave =
    spec.waveAmplitude *
    (0.62 * Math.sin(baseAngle + spec.wavePhase) +
      0.38 * Math.sin(baseAngle / 0.381 + 2.3 * spec.wavePhase));
  const signal = computeStockSignalScore(state, stockId);
  const raw = Math.round(spec.basePrice * (1 + wave + signal));
  return Math.max(spec.minPrice, Math.min(spec.maxPrice, raw));
}

export function triggerStockNews(
  state: GameState,
  stockId: StockId,
  impact: number,
  title: string,
  durationMs: number = PHASE_B.stockNewsDurationMs,
): StockNews {
  const entry: StockNews = {
    id: state.nextId++,
    stockId,
    atMs: state.simTimeMs,
    expiresAtMs: state.simTimeMs + durationMs,
    impact: Math.max(-0.15, Math.min(0.2, impact)),
    title,
  };
  state.stocks.news = entry;
  return entry;
}

/**
 * Synchronize stock prices with the current discrete market epoch.
 * Never trades, never liquidates, and during offline catch-up never generates news.
 */
export function syncStocks(state: GameState, offline = false): void {
  const epoch = marketEpoch(state.simTimeMs);
  if (state.stocks.news && state.stocks.news.expiresAtMs <= state.simTimeMs) {
    state.stocks.news = null;
  }

  const epochAdvanced = epoch > state.stocks.lastUpdateEpoch;
  for (const id of STOCK_IDS) {
    const price = computeStockPrice(state, id);
    state.stocks.prices[id] = price;
    if (!offline && epochAdvanced) {
      const history = state.stocks.priceHistory[id];
      history.push(price);
      if (history.length > PHASE_B.stockMaxHistoryLength) {
        history.splice(0, history.length - PHASE_B.stockMaxHistoryLength);
      }
    }
  }
  if (epochAdvanced) {
    state.stocks.lastUpdateEpoch = epoch;
  }
}

function fitsPostTradeStockCap(
  val: IndustrialValuationBreakdown,
  cost: number,
  fee: number,
): boolean {
  const postCash = Math.max(0, val.cash - cost - fee);
  const postCapBase = computeCapBase(val.productive, postCash);
  const postCap = Math.floor(postCapBase * PHASE_B.stockCapRatio);
  return val.stockInvested + cost <= postCap;
}

export function canAffordStockBuy(state: GameState, cost: number, fee: number): {
  ok: boolean;
  reason?: string;
} {
  if (!isStocksUnlocked(state)) {
    return { ok: false, reason: '建造便携电源工坊后解锁实业盘口' };
  }
  const totalOutlay = cost + fee;
  const cashShort = Math.max(
    0,
    totalOutlay - state.cash,
    totalOutlay + PHASE_A.reserve - liquidCapital(state),
  );
  if (cashShort > 0) {
    return { ok: false, reason: '可用资金不足（需保留周转金）' };
  }
  const val = getIndustrialValuation(state);
  if (!fitsPostTradeStockCap(val, cost, fee)) {
    return { ok: false, reason: '超出实业估值 20% 持仓上限' };
  }
  return { ok: true };
}

export function computeMaxBuyableShares(state: GameState, stockId: StockId): {
  byCap: number;
  byCash: number;
  max: number;
} {
  if (!isStocksUnlocked(state)) {
    return { byCap: 0, byCash: 0, max: 0 };
  }
  const price = computeStockPrice(state, stockId);
  const val = getIndustrialValuation(state);
  const reserveGap = Math.max(0, liquidCapital(state) - PHASE_A.reserve);
  const cashLimit = Math.min(state.cash, reserveGap);

  // Monotone binary search for byCash
  let loCash = 0;
  let hiCash = Math.floor(cashLimit / price) + 1;
  while (loCash < hiCash) {
    const mid = (loCash + hiCash + 1) >> 1;
    const cost = mid * price;
    if (cost + stockTradeFee(cost) <= cashLimit) loCash = mid;
    else hiCash = mid - 1;
  }
  const byCash = loCash;

  // Monotone binary search for byCap using the exact post-trade cap predicate
  let loCap = 0;
  let hiCap = Math.max(0, Math.floor((val.stockCap - val.stockInvested) / price) + 1);
  while (loCap < hiCap) {
    const mid = (loCap + hiCap + 1) >> 1;
    const cost = mid * price;
    if (fitsPostTradeStockCap(val, cost, stockTradeFee(cost))) loCap = mid;
    else hiCap = mid - 1;
  }
  const byCap = loCap;

  return {
    byCap,
    byCash,
    max: Math.min(byCap, byCash),
  };
}

export function getStockQuote(state: GameState, stockId: StockId): StockQuote {
  const spec = STOCKS[stockId];
  const price = computeStockPrice(state, stockId);
  const pos = state.stocks.positions[stockId];
  const marketValue = pos.shares * price;
  const unrealizedPnl = marketValue - pos.costBasis;
  const limits = computeMaxBuyableShares(state, stockId);
  const activeNews =
    state.stocks.news &&
    state.stocks.news.stockId === stockId &&
    state.stocks.news.expiresAtMs > state.simTimeMs
      ? state.stocks.news
      : null;
  const rampProgress = activeNews ? newsRampProgress(state, stockId) : 0;
  const totalSteps = Math.max(1, Math.round(PHASE_B.stockNewsRampMs / PHASE_A.marketTickMs));
  const rampSteps = activeNews ? Math.round(rampProgress * totalSteps) : 0;
  const newsRemainingMs = activeNews ? Math.max(0, activeNews.expiresAtMs - state.simTimeMs) : 0;
  const signalBreakdown = getStockSignalBreakdown(state, stockId);

  return {
    unlocked: isStocksUnlocked(state),
    stockId,
    ticker: spec.ticker,
    name: spec.name,
    sector: spec.sector,
    summary: spec.summary,
    price,
    basePrice: spec.basePrice,
    deltaPct: Number((((price - spec.basePrice) / spec.basePrice) * 100).toFixed(1)),
    signalScore: Number(signalBreakdown.reduce((acc, t) => acc + t.value, 0).toFixed(4)),
    signalBreakdown,
    sharesOwned: pos.shares,
    avgCost: pos.avgCost,
    costBasis: pos.costBasis,
    marketValue,
    unrealizedPnl,
    maxBuyableShares: limits.max,
    maxBuyableByCap: limits.byCap,
    maxBuyableByCash: limits.byCash,
    feeRate: PHASE_B.stockFeeRate,
    activeNews,
    newsRampProgress: rampProgress,
    newsRampSteps: rampSteps,
    newsRampTotalSteps: totalSteps,
    newsRemainingMs,
    history: [...state.stocks.priceHistory[stockId]],
  };
}

export function getStockQuotes(state: GameState): StockQuote[] {
  return STOCK_IDS.map((id) => getStockQuote(state, id));
}

/* ==================== Rocket Helpers ==================== */

export function rocketPhaseDurationMs(phase: RocketPhase): number {
  if (phase === 'countdown') return PHASE_B.rocketCountdownMs;
  if (phase === 'launching') return PHASE_B.rocketLaunchingMs;
  if (phase === 'landing') return PHASE_B.rocketLandingMs;
  return 0;
}

export function allRocketStagesBuilt(state: GameState): boolean {
  return ROCKET_STAGES.every((stage) => state.rocket.stages[stage]);
}

export function nextRocketStage(state: GameState): RocketStage | null {
  for (const stage of ROCKET_STAGES) {
    if (!state.rocket.stages[stage]) return stage;
  }
  return null;
}

export function getRocketStatus(state: GameState): RocketStatusSummary {
  const r = state.rocket;
  const allBuilt = allRocketStagesBuilt(state);
  const nextStage = nextRocketStage(state);
  const phaseDurationMs = rocketPhaseDurationMs(r.phase);
  const phaseProgress =
    phaseDurationMs > 0 ? Math.min(1, r.phaseElapsedMs / phaseDurationMs) : 0;
  const relaunchCost = r.launches > 0 ? PHASE_B.rocketRelaunchCost : 0;
  const nextLaunchReward =
    r.launches === 0 ? PHASE_B.rocketFirstLaunchReward : PHASE_B.rocketRelaunchReward;

  const cashShort = (cost: number) =>
    Math.max(0, cost - state.cash, cost + PHASE_A.reserve - liquidCapital(state));

  const stages: RocketStageRequirement[] = ROCKET_STAGES.map((stage) => {
    const spec = ROCKET_STAGE_SPECS[stage];
    const built = r.stages[stage];
    const prereqOk = spec.prereq === null || r.stages[spec.prereq];
    const milestonesOk =
      state.deliveries >= spec.minDeliveries && state.factory.batches >= spec.minFactoryBatches;
    const short = cashShort(spec.cost);
    return {
      stage,
      name: spec.name,
      description: spec.description,
      cost: spec.cost,
      minDeliveries: spec.minDeliveries,
      minFactoryBatches: spec.minFactoryBatches,
      built,
      prerequisitesMet: prereqOk && milestonesOk,
      affordable: short === 0,
      shortfall: short,
    };
  });

  let launchBlockedReason: string | null = null;
  if (!r.unlocked) {
    launchBlockedReason = '建造便携电源工坊后解锁火箭计划';
  } else if (!allBuilt) {
    launchBlockedReason = '需先完成全部 3 阶段建造';
  } else if (r.phase !== 'idle') {
    launchBlockedReason = '发射任务执行中';
  } else if (r.cooldownRemainingMs > 0) {
    launchBlockedReason = `塔架整备冷却中（剩余 ${Math.ceil(r.cooldownRemainingMs / 1000)}s）`;
  } else if (relaunchCost > 0 && cashShort(relaunchCost) > 0) {
    launchBlockedReason = '燃料加注与复检资金不足（需保留周转金）';
  }

  return {
    unlocked: r.unlocked,
    allStagesBuilt: allBuilt,
    nextStage,
    phase: r.phase,
    phaseElapsedMs: r.phaseElapsedMs,
    phaseDurationMs,
    phaseProgress,
    cooldownRemainingMs: r.cooldownRemainingMs,
    relaunchCost,
    nextLaunchReward,
    canLaunch: launchBlockedReason === null,
    launchBlockedReason,
    launches: r.launches,
    lifetimeRewards: r.lifetimeRewards,
    lifetimeSpent: r.lifetimeSpent,
    stages,
  };
}
