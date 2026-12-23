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
  type CityId,
  type GoodId,
} from './balance';
import {
  afterFees,
  batchQuote,
  canPickupFactoryFinished,
  canSupplyFactoryRaw,
  commissionBonusForOrder,
  factoryFinishedCap,
  factoryFinishedUnitPrice,
  factoryRawCap,
  factorySelfBatchUnits,
  getRouteQuote,
  marketFactor,
  order,
  quoteFactoryFinished,
  quoteTrip,
  routeDurationMs,
  routeKey,
  vehicleSpec,
} from './economy';
import { getMaxOfflineMs, rocketPhaseDurationMs, syncStocks, triggerStockNews } from './phaseB';
import type { CargoKind, CommandResult, FeedKind, GameState, OfflineReceipt } from './types';

export function log(state: GameState, kind: FeedKind, text: string, amount?: number) {
  state.feed.unshift({ id: state.nextId++, atMs: state.simTimeMs, kind, text, amount });
  state.feed.length = Math.min(state.feed.length, 24);
}

export function updateProgression(state: GameState) {
  if (
    !state.progression.shuttleUnlocked &&
    (state.deliveries >= PHASE_A.shuttleUnlockDeliveries ||
      state.lifetimeNet >= PHASE_A.shuttleUnlockNet)
  ) {
    state.progression.shuttleUnlocked = true;
    log(state, 'system', '达标解锁「L1 副驾往返巡航」，可在车队面板付费开通！');
  }
  if (
    !state.progression.loopUnlocked &&
    ((state.vehicle.tier !== 'trike' &&
      state.deliveries >= PHASE_A.loopUnlockDeliveriesWithVan) ||
      state.vehicle.tier === 'box-truck' ||
      state.lifetimeNet >= PHASE_A.loopUnlockNet)
  ) {
    state.progression.loopUnlocked = true;
    log(state, 'system', '达标解锁「L2 多城环线规划」，可在地图编排多城与工坊联运环线！');
  }
  if (
    !state.progression.smartUnlocked &&
    ((state.factory.built && state.lifetimeNet >= PHASE_A.smartUnlockNetWithFactory) ||
      state.vehicle.tier === 'box-truck' ||
      state.lifetimeNet >= PHASE_A.smartUnlockNet)
  ) {
    state.progression.smartUnlocked = true;
    log(state, 'system', '达标解锁「L3 智能调度中心」，可开启全网低热均衡巡航！');
  }
  if (state.factory.built && !state.rocket.unlocked) {
    state.rocket.unlocked = true;
    log(state, 'rocket', '工坊投产达标，解锁时代二「可回收火箭计划」！');
  }
}

export interface StartTripOptions {
  cargoKind?: CargoKind;
  allowCommission?: boolean;
}

export function startTrip(
  state: GameState,
  to: CityId,
  goodId: GoodId | null,
  quantity?: number,
  offline = false,
  options: StartTripOptions = {},
): CommandResult {
  const v = state.vehicle;
  const f = state.factory;
  if (v.status === 'traveling') {
    return { ok: false, message: '车队正在途中，无法发车' };
  }
  if (!CITY_IDS.includes(to) || to === v.currentCity) {
    return { ok: false, message: '请选择不同于当前停靠城的目的地' };
  }
  if (goodId !== null && !GOOD_IDS.includes(goodId)) {
    return { ok: false, message: '请选择有效的货品' };
  }
  if (quantity !== undefined && (!Number.isFinite(quantity) || quantity < 0)) {
    return { ok: false, message: '装货数量无效' };
  }

  const from = v.currentCity;
  const requestedQty = quantity === undefined ? undefined : Math.floor(quantity);
  const isEmpty = goodId === null || requestedQty === 0;
  const cargoKind: CargoKind = options.cargoKind ?? 'standard';
  const allowCommission = options.allowCommission ?? !offline;

  if (isEmpty) {
    if (v.status === 'arriving') {
      v.status = 'docked';
      v.arrivingMs = 0;
    }
    v.status = 'traveling';
    v.progressMs = 0;
    v.arrivingMs = 0;
    v.durationMs = routeDurationMs(state, from, to);
    v.cargoGoodId = null;
    v.cargoKind = 'standard';
    v.cargoQuantity = 0;
    v.cargoUnitPrice = 0;
    v.cargoCost = 0;
    v.cargoCommissionBonus = 0;
    v.lockedProfit = 0;
    v.route = { from, to, goodId: v.route.goodId, autoCruise: v.autopilot !== null };
    return { ok: true, message: `空车调拨前往${CITIES[to].name}` };
  }

  const capacity = vehicleSpec(state).capacity;

  // --- Branch 1: Self-Operated Workshop Finished Portable-Power Pickup (from FACTORY_CITY) ---
  if (cargoKind === 'factory-finished') {
    if (!canPickupFactoryFinished(state, from, to) || goodId !== FACTORY_FINISHED_GOOD) {
      return { ok: false, message: '当前无可提货的工坊自产便携电源' };
    }
    const maxPossible = Math.min(capacity, f.finishedStock);
    const actualQuantity =
      requestedQty === undefined ? maxPossible : Math.min(maxPossible, requestedQty);
    if (actualQuantity <= 0) {
      return { ok: false, message: '工坊成品仓暂无足够库存' };
    }

    if (v.status === 'arriving') {
      v.status = 'docked';
      v.arrivingMs = 0;
    }

    const costPortion =
      actualQuantity >= f.finishedStock
        ? f.finishedCostBasis
        : Math.round((f.finishedCostBasis * actualQuantity) / f.finishedStock);
    f.finishedStock -= actualQuantity;
    f.finishedCostBasis -= costPortion;

    const heat = state.saturation[routeKey(from, to, FACTORY_FINISHED_GOOD)] ?? 0;
    const unitSell = factoryFinishedUnitPrice(to, state.simTimeMs, heat, offline);
    const assemblyFee = actualQuantity * PHASE_A.factoryAssemblyFeePerUnit;
    const gross = Math.max(actualQuantity, actualQuantity * unitSell - costPortion - assemblyFee);
    const commissionBonus = allowCommission
      ? commissionBonusForOrder(
          state.marketTip,
          from,
          to,
          FACTORY_FINISHED_GOOD,
          state.simTimeMs,
          actualQuantity,
          gross,
        )
      : 0;
    const net = afterFees(gross) + commissionBonus;

    v.status = 'traveling';
    v.progressMs = 0;
    v.arrivingMs = 0;
    v.durationMs = routeDurationMs(state, from, to);
    v.cargoGoodId = FACTORY_FINISHED_GOOD;
    v.cargoKind = 'factory-finished';
    v.cargoQuantity = actualQuantity;
    v.cargoCost = costPortion;
    v.cargoUnitPrice = Math.round(costPortion / actualQuantity);
    v.cargoCommissionBonus = commissionBonus;
    v.lockedProfit = net;
    v.route = { from, to, goodId: FACTORY_FINISHED_GOOD, autoCruise: v.autopilot !== null };

    if (commissionBonus > 0) {
      state.marketTip = null;
    }

    return {
      ok: true,
      message: `工坊直发便携电源 × ${actualQuantity} 前往${CITIES[to].name}（预计净赚 +¥${net.toLocaleString('zh-CN')}）`,
    };
  }

  // --- Branch 2: Self-Operated Workshop Raw Cell Supply (to FACTORY_CITY) ---
  if (cargoKind === 'factory-raw') {
    if (!canSupplyFactoryRaw(state, to) || goodId !== FACTORY_RAW_GOOD) {
      return { ok: false, message: '工坊未处于自营供货状态或原料仓已满' };
    }
    const heat = state.saturation[routeKey(from, to, FACTORY_RAW_GOOD)] ?? 0;
    const quote = getRouteQuote(from, to, FACTORY_RAW_GOOD, state.simTimeMs, heat, offline);
    const space = Math.max(0, factoryRawCap(state) - f.rawStock);
    const maxAffordable = Math.floor(state.cash / quote.buy);
    const maxPossible = Math.min(capacity, space, maxAffordable);
    const actualQuantity =
      requestedQty === undefined ? maxPossible : Math.min(maxPossible, requestedQty);
    if (actualQuantity <= 0) {
      return { ok: false, message: '流动资金不足或原料仓无空位，无法采购工坊电芯' };
    }

    if (v.status === 'arriving') {
      v.status = 'docked';
      v.arrivingMs = 0;
    }

    const cost = actualQuantity * quote.buy;
    state.cash -= cost;
    v.status = 'traveling';
    v.progressMs = 0;
    v.arrivingMs = 0;
    v.durationMs = routeDurationMs(state, from, to);
    v.cargoGoodId = FACTORY_RAW_GOOD;
    v.cargoKind = 'factory-raw';
    v.cargoQuantity = actualQuantity;
    v.cargoUnitPrice = quote.buy;
    v.cargoCost = cost;
    v.cargoCommissionBonus = 0;
    v.lockedProfit = 0;
    v.route = { from, to, goodId: FACTORY_RAW_GOOD, autoCruise: v.autopilot !== null };

    return {
      ok: true,
      message: `装运工坊原料·回收电芯 × ${actualQuantity} 运往${CITIES[to].name}入库`,
    };
  }

  // --- Branch 3: Standard Commercial Freight (+ Optional Active Commission Bonus) ---
  const heat = state.saturation[routeKey(from, to, goodId)] ?? 0;
  const quote = getRouteQuote(from, to, goodId, state.simTimeMs, heat, offline);
  const maxAffordable = Math.floor(state.cash / quote.buy);
  const maxPossible = Math.min(capacity, maxAffordable);
  const actualQuantity =
    requestedQty === undefined ? maxPossible : Math.min(maxPossible, requestedQty);

  if (actualQuantity <= 0) {
    return { ok: false, message: '流动资金不足以采购该货品，可改选低价货或空车调拨' };
  }

  if (v.status === 'arriving') {
    v.status = 'docked';
    v.arrivingMs = 0;
  }

  const cost = actualQuantity * quote.buy;
  const gross = actualQuantity * quote.margin;
  const commissionBonus = allowCommission
    ? commissionBonusForOrder(
        state.marketTip,
        from,
        to,
        goodId,
        state.simTimeMs,
        actualQuantity,
        gross,
      )
    : 0;
  const net = afterFees(gross) + commissionBonus;

  state.cash -= cost;
  v.status = 'traveling';
  v.progressMs = 0;
  v.arrivingMs = 0;
  v.durationMs = routeDurationMs(state, from, to);
  v.cargoGoodId = goodId;
  v.cargoKind = 'standard';
  v.cargoQuantity = actualQuantity;
  v.cargoUnitPrice = quote.buy;
  v.cargoCost = cost;
  v.cargoCommissionBonus = commissionBonus;
  v.lockedProfit = net;
  v.route = { from, to, goodId, autoCruise: v.autopilot !== null };

  if (commissionBonus > 0) {
    state.marketTip = null;
  }

  return {
    ok: true,
    message:
      commissionBonus > 0
        ? `已接急单！装运${GOODS[goodId].name} × ${actualQuantity} 前往${CITIES[to].name}（含委托补贴 +¥${commissionBonus.toLocaleString('zh-CN')}）`
        : `装运${GOODS[goodId].name} × ${actualQuantity} 前往${CITIES[to].name}`,
  };
}

function bestStandardOfferForLeg(state: GameState, from: CityId, to: CityId, offline: boolean) {
  let bestGood: GoodId = GOOD_IDS[0];
  let bestOffer = order(state, { from, to, goodId: bestGood, autoCruise: true }, offline, false);
  for (let i = 1; i < GOOD_IDS.length; i++) {
    const gid = GOOD_IDS[i];
    const cand = order(state, { from, to, goodId: gid, autoCruise: true }, offline, false);
    if (cand.net > bestOffer.net || (cand.net === bestOffer.net && cand.netPerMin > bestOffer.netPerMin)) {
      bestGood = gid;
      bestOffer = cand;
    }
  }
  return { goodId: bestGood, offer: bestOffer };
}

export function autopilotDepart(state: GameState, offline = false): void {
  const v = state.vehicle;
  const f = state.factory;
  if (v.status !== 'docked' || v.autopilot === null) return;

  let to: CityId;
  const plan = v.autopilot;

  if (plan.mode === 'shuttle') {
    if (v.currentCity === plan.a) to = plan.b;
    else if (v.currentCity === plan.b) to = plan.a;
    else to = plan.a;
  } else if (plan.mode === 'loop') {
    if (plan.cities.length < 2) return;
    let nextIndex = plan.index % plan.cities.length;
    if (v.currentCity === plan.cities[nextIndex]) {
      nextIndex = (nextIndex + 1) % plan.cities.length;
    }
    plan.index = nextIndex;
    to = plan.cities[nextIndex];
  } else {
    // L3 Smart Dispatch: congestion-first whole-bay steady patrol + self-operated workshop synergy.
    const candidates = CITY_IDS.filter((cityId) => cityId !== v.currentCity);
    let bestTarget: CityId | null = null;
    if (!offline && f.built && f.mode === 'self-operated') {
      const selfUnits = factorySelfBatchUnits(state);
      const rawCap = factoryRawCap(state);
      const rawOrigin = GOODS[FACTORY_RAW_GOOD].origin;
      if (
        v.currentCity === FACTORY_CITY &&
        f.finishedStock >= Math.min(selfUnits, vehicleSpec(state).capacity)
      ) {
        let bestFinNet = -Infinity;
        for (const candidate of candidates) {
          const fin = quoteFactoryFinished(state, candidate, false, false);
          if (fin && fin.net > bestFinNet) {
            bestFinNet = fin.net;
            bestTarget = candidate;
          }
        }
      } else if (
        v.currentCity === rawOrigin &&
        f.rawStock <= rawCap - selfUnits &&
        state.cash - PHASE_A.reserve >=
          getRouteQuote(rawOrigin, FACTORY_CITY, FACTORY_RAW_GOOD, state.simTimeMs, 0, false).buy *
            4
      ) {
        bestTarget = FACTORY_CITY;
      }
    }

    if (!bestTarget) {
      let bestScore = -Infinity;
      const selfUnits = factorySelfBatchUnits(state);
      const rawOrigin = GOODS[FACTORY_RAW_GOOD].origin;
      const selfActive = !offline && f.built && f.mode === 'self-operated';
      const needsRaw =
        selfActive && f.rawStock < Math.max(selfUnits * 2, vehicleSpec(state).capacity);
      const readyPickup =
        selfActive && f.finishedStock >= Math.min(vehicleSpec(state).capacity, selfUnits);

      for (const candidate of candidates) {
        const catalog = bestStandardOfferForLeg(state, v.currentCity, candidate, true);
        // Strongly prefer low heat & non-backtracking; use gentle cube-root of catalog yield
        // so smart avoids terrible routes without collapsing into the single optimal 3-city triangle.
        const coolness = Math.max(0.1, 1.05 - catalog.offer.heat);
        const backtrackPenalty = candidate === v.previousCity ? 0.35 : 1;
        const yieldWeight = Math.cbrt(Math.max(1, catalog.offer.netPerMin));
        let chainBoost = 1;
        if (readyPickup && candidate === FACTORY_CITY) chainBoost = 2.6;
        else if (needsRaw && candidate === rawOrigin) chainBoost = 2.4;
        const score = coolness * backtrackPenalty * yieldWeight * chainBoost;
        if (score > bestScore) {
          bestScore = score;
          bestTarget = candidate;
        }
      }
    }
    to = bestTarget ?? candidates[0];
  }

  // L2 Custom Loop & L3 Smart Dispatch both support self-operated Battery Workshop logistics automation!
  if (!offline && (plan.mode === 'loop' || plan.mode === 'smart') && f.built && f.mode === 'self-operated') {
    const selfUnits = factorySelfBatchUnits(state);
    const rawCap = factoryRawCap(state);
    // 1. Outbound from workshop hub: pick up finished portable-power when ready
    if (
      canPickupFactoryFinished(state, v.currentCity, to) &&
      f.finishedStock >= Math.min(PHASE_A.factoryUnits, vehicleSpec(state).capacity)
    ) {
      const summary = quoteTrip(state, to, offline, v.currentCity, false);
      const fin = summary.goods.find((g) => g.cargoKind === 'factory-finished');
      if (fin && fin.net >= summary.best.net * 0.9) {
        const res = startTrip(state, to, FACTORY_FINISHED_GOOD, fin.quantity, offline, {
          cargoKind: 'factory-finished',
          allowCommission: false,
        });
        if (res.ok) return;
      }
    }

    // 2. Inbound from Tidal Port to workshop hub: resupply raw reclaimed-cells while keeping reserve cash
    if (
      v.currentCity === GOODS[FACTORY_RAW_GOOD].origin &&
      canSupplyFactoryRaw(state, to) &&
      f.rawStock <= rawCap - selfUnits
    ) {
      const q = getRouteQuote(v.currentCity, to, FACTORY_RAW_GOOD, state.simTimeMs, 0, offline);
      const spendable = Math.max(0, state.cash - PHASE_A.reserve);
      const affordable = Math.floor(spendable / q.buy);
      const space = rawCap - f.rawStock;
      const qty = Math.min(vehicleSpec(state).capacity, space, affordable);
      if (qty >= 4) {
        const res = startTrip(state, to, FACTORY_RAW_GOOD, qty, offline, {
          cargoKind: 'factory-raw',
          allowCommission: false,
        });
        if (res.ok) return;
      }
    }
  }

  // Standard commercial freight dispatch (autopilot does not claim manual brokerage commissions).
  // Smart dispatch selects cargo by steady catalog baseline rather than sniping live market waves.
  const std = bestStandardOfferForLeg(
    state,
    v.currentCity,
    to,
    offline || plan.mode === 'smart',
  );
  if (std.offer.quantity > 0) {
    startTrip(state, to, std.goodId, std.offer.quantity, offline, {
      cargoKind: 'standard',
      allowCommission: false,
    });
  } else {
    startTrip(state, to, null, 0, offline, { cargoKind: 'standard', allowCommission: false });
  }
}

const settle = (net: number, offline: boolean) =>
  offline ? Math.floor(net * PHASE_A.offlineEfficiency) : net;

function deliver(state: GameState, offline: boolean) {
  const v = state.vehicle;
  const f = state.factory;
  const { from, to } = v.route;
  const goodId = v.cargoGoodId;
  const cargoKind = v.cargoKind;

  if (v.cargoQuantity > 0 && goodId !== null) {
    if (cargoKind === 'factory-raw' && f.built && to === FACTORY_CITY) {
      const rawCap = factoryRawCap(state);
      const space = Math.max(0, rawCap - f.rawStock);
      const toStore = Math.min(v.cargoQuantity, space);
      const overflow = v.cargoQuantity - toStore;
      const storeCost =
        toStore === v.cargoQuantity
          ? v.cargoCost
          : Math.round((v.cargoCost * toStore) / v.cargoQuantity);
      const overflowCost = v.cargoCost - storeCost;

      f.rawStock += toStore;
      f.rawCostBasis += storeCost;

      let overflowNet = 0;
      if (overflow > 0) {
        const key = routeKey(from, to, goodId);
        const heat = state.saturation[key] ?? 0;
        const quote = getRouteQuote(from, to, goodId, state.simTimeMs, heat, offline);
        overflowNet = settle(afterFees(overflow * quote.margin), offline);
        state.cash += overflowCost + overflowNet;
        state.lifetimeNet += overflowNet;
        state.saturation[key] = Math.min(1, heat + PHASE_A.saturationDecayPerDelivery * 0.5);
      }

      state.deliveries++;
      v.deliveries++;
      v.lastDeliveryNet = overflowNet;
      v.lastDeliveryCity = to;
      v.lastDeliveryAtMs = state.simTimeMs;
      if (!offline) {
        log(
          state,
          'factory',
          overflow > 0
            ? `工坊入库回收电芯 × ${toStore}（余 ${overflow} 件市价售出）`
            : `工坊入库回收电芯 × ${toStore}（原料仓 ${f.rawStock}/${rawCap}）`,
          overflowNet > 0 ? overflowNet : undefined,
        );
      }
    } else if (cargoKind === 'factory-finished') {
      const key = routeKey(from, to, goodId);
      const net = settle(v.lockedProfit, offline);
      state.cash += v.cargoCost + net;
      state.lifetimeNet += net;
      f.lifetimeNet += net;
      state.deliveries++;
      v.deliveries++;
      state.saturation[key] = Math.min(
        1,
        (state.saturation[key] ?? 0) + PHASE_A.saturationDecayPerDelivery * 0.65,
      );
      v.lastDeliveryNet = net;
      v.lastDeliveryCity = to;
      v.lastDeliveryAtMs = state.simTimeMs;
      if (!offline) {
        const commText =
          v.cargoCommissionBonus > 0
            ? `（含委托 +¥${v.cargoCommissionBonus.toLocaleString('zh-CN')}）`
            : '';
        log(
          state,
          'factory',
          `工坊直供便携电源 × ${v.cargoQuantity} 售予${CITIES[to].name}${commText}`,
          net,
        );
      }
    } else {
      const key = routeKey(from, to, goodId);
      const net = settle(v.lockedProfit, offline);
      state.cash += v.cargoCost + net;
      state.lifetimeNet += net;
      state.deliveries++;
      v.deliveries++;
      state.saturation[key] = Math.min(
        1,
        (state.saturation[key] ?? 0) + PHASE_A.saturationDecayPerDelivery,
      );
      v.lastDeliveryNet = net;
      v.lastDeliveryCity = to;
      v.lastDeliveryAtMs = state.simTimeMs;
      if (!offline) {
        const commText =
          v.cargoCommissionBonus > 0
            ? `【急单补贴 +¥${v.cargoCommissionBonus.toLocaleString('zh-CN')}】`
            : '';
        log(
          state,
          v.cargoCommissionBonus > 0 ? 'event' : 'delivery',
          `${commText}${GOODS[goodId].name} × ${v.cargoQuantity} 已送达${CITIES[to].name}`,
          net,
        );
      }
    }
    if (!offline && state.deliveries % 10 === 0) {
      triggerStockNews(
        state,
        'bay-logistics',
        0.04,
        `累计完成 ${state.deliveries} 单货运，海湾快运订单走强`,
      );
    }
  } else {
    v.lastDeliveryNet = 0;
    v.lastDeliveryCity = to;
    v.lastDeliveryAtMs = state.simTimeMs;
    if (!offline) {
      log(state, 'system', `车队空车抵达${CITIES[to].name}`);
    }
  }

  v.previousCity = from;
  v.currentCity = to;
  v.cargoGoodId = null;
  v.cargoKind = 'standard';
  v.cargoQuantity = 0;
  v.cargoUnitPrice = 0;
  v.cargoCost = 0;
  v.cargoCommissionBonus = 0;
  v.lockedProfit = 0;
  v.progressMs = 0;

  if (v.pendingTier !== null) {
    v.tier = v.pendingTier;
    v.pendingTier = null;
    const spec = vehicleSpec(state);
    if (!offline) {
      log(
        state,
        'system',
        `新车交接：${spec.name}已在${CITIES[to].name}交付运营（载重 ${spec.capacity} 件）`,
      );
    }
  }

  updateProgression(state);

  if (offline) {
    v.status = 'docked';
    v.arrivingMs = 0;
  } else {
    v.status = 'arriving';
    v.arrivingMs = 0;
  }
}

function manufacture(state: GameState, offline: boolean) {
  const f = state.factory;

  // Offline always settles using steady managed industrial baseline (75%) without disturbing stock
  if (offline) {
    const batch = batchQuote(state.simTimeMs, true);
    if (state.cash < batch.input) return;
    const net = settle(batch.net, true);
    f.progressMs = 0;
    f.batches++;
    f.lifetimeNet += net;
    state.cash += net;
    state.lifetimeNet += net;
    return;
  }

  if (f.mode === 'self-operated') {
    const finCap = factoryFinishedCap(state);
    const selfUnits = factorySelfBatchUnits(state);
    if (f.rawStock > 0 && f.finishedStock < finCap) {
      const units = Math.min(selfUnits, f.rawStock, finCap - f.finishedStock);
      const movedCost =
        units >= f.rawStock ? f.rawCostBasis : Math.round((f.rawCostBasis * units) / f.rawStock);
      f.rawStock -= units;
      f.rawCostBasis -= movedCost;
      f.finishedStock += units;
      f.finishedCostBasis += movedCost;
      f.progressMs = 0;
      f.batches++;
      f.selfBatches++;
      log(
        state,
        'factory',
        `工坊自产便携电源 × ${units} 入成品仓（待提货 ${f.finishedStock}/${finCap}）`,
      );
      maybeNotifyFactoryBatchNews(state);
      return;
    }

    // Idle safety fallback: never freezes at ¥0/min when player gets busy in self-operated mode
    const batch = batchQuote(state.simTimeMs, false);
    if (state.cash < batch.input) return;
    const net = Math.floor(batch.net * PHASE_A.factorySelfFallbackRate);
    f.progressMs = 0;
    f.batches++;
    f.lifetimeNet += net;
    state.cash += net;
    state.lifetimeNet += net;
    log(
      state,
      'factory',
      f.rawStock === 0
        ? '工坊自供原料暂缺，已按托管保底出货'
        : '工坊成品仓已满，超额按托管保底出货',
      net,
    );
    maybeNotifyFactoryBatchNews(state);
    return;
  }

  // Managed mode: seamlessly liquidate any leftover self-supplied stock losslessly before normal batches
  if (f.finishedStock > 0) {
    const units = Math.min(PHASE_A.factoryUnits, f.finishedStock);
    const movedCost =
      units >= f.finishedStock
        ? f.finishedCostBasis
        : Math.round((f.finishedCostBasis * units) / f.finishedStock);
    const unitWholesale = Math.round(
      GOODS[FACTORY_FINISHED_GOOD].basePrice * marketFactor(FACTORY_FINISHED_GOOD, state.simTimeMs),
    );
    const gross = Math.max(
      units,
      units * unitWholesale - movedCost - units * PHASE_A.factoryAssemblyFeePerUnit,
    );
    const net = afterFees(gross);
    f.finishedStock -= units;
    f.finishedCostBasis -= movedCost;
    f.progressMs = 0;
    f.batches++;
    f.lifetimeNet += net;
    state.cash += movedCost + net;
    state.lifetimeNet += net;
    log(state, 'factory', `工坊托管代销成品电源 × ${units}`, net);
    maybeNotifyFactoryBatchNews(state);
    return;
  }

  if (f.rawStock > 0) {
    const units = Math.min(PHASE_A.factoryUnits, f.rawStock);
    const movedCost =
      units >= f.rawStock ? f.rawCostBasis : Math.round((f.rawCostBasis * units) / f.rawStock);
    const unitWholesale = Math.round(
      GOODS[FACTORY_FINISHED_GOOD].basePrice * marketFactor(FACTORY_FINISHED_GOOD, state.simTimeMs),
    );
    const gross = Math.max(
      units,
      units * unitWholesale - movedCost - units * PHASE_A.factoryAssemblyFeePerUnit,
    );
    const net = afterFees(gross);
    f.rawStock -= units;
    f.rawCostBasis -= movedCost;
    f.progressMs = 0;
    f.batches++;
    f.lifetimeNet += net;
    state.cash += movedCost + net;
    state.lifetimeNet += net;
    log(state, 'factory', `工坊托管消耗库存电芯出货 × ${units}`, net);
    maybeNotifyFactoryBatchNews(state);
    return;
  }

  const batch = batchQuote(state.simTimeMs, false);
  if (state.cash < batch.input) return;
  const net = batch.net;
  f.progressMs = 0;
  f.batches++;
  f.lifetimeNet += net;
  state.cash += net;
  state.lifetimeNet += net;
  log(state, 'factory', `工坊托管出货便携电源 × ${PHASE_A.factoryUnits}`, net);
  maybeNotifyFactoryBatchNews(state);
}

function maybeNotifyFactoryBatchNews(state: GameState) {
  if (state.factory.batches > 0 && state.factory.batches % 10 === 0) {
    triggerStockNews(
      state,
      'aero-dynamics',
      0.075,
      `工坊累计交付 ${state.factory.batches} 批电源，星穹动力产能受关注`,
    );
  }
}

function advanceRocketPhase(state: GameState, offline: boolean) {
  const r = state.rocket;
  if (r.phase === 'countdown') {
    r.phase = 'launching';
    r.phaseElapsedMs = 0;
    if (!offline) log(state, 'rocket', '可回收火箭点火升空！');
    return;
  }
  if (r.phase === 'launching') {
    r.phase = 'landing';
    r.phaseElapsedMs = 0;
    if (!offline) log(state, 'rocket', '一子级分离返航，开始垂直回收减速。');
    return;
  }
  if (r.phase === 'landing') {
    const isFirst = r.launches === 0;
    const reward = isFirst ? PHASE_B.rocketFirstLaunchReward : PHASE_B.rocketRelaunchReward;
    const launchCost = isFirst ? 0 : PHASE_B.rocketRelaunchCost;
    const rawNet = reward - launchCost;
    const netReward = settle(rawNet, offline);
    const payout = launchCost + netReward;
    r.phase = 'idle';
    r.phaseElapsedMs = 0;
    r.cooldownRemainingMs = PHASE_B.rocketCooldownMs;
    r.launches++;
    r.lifetimeRewards += payout;
    r.lastLaunchAtMs = state.simTimeMs;
    state.cash += payout;
    state.lifetimeNet += netReward;
    if (!offline) {
      log(
        state,
        'rocket',
        isFirst
          ? `首枚可回收火箭成功垂直回收！获商业航天里程碑赏金`
          : `第 ${r.launches} 次可回收火箭复用着陆成功！`,
        netReward,
      );
      triggerStockNews(
        state,
        'aero-dynamics',
        isFirst ? 0.12 : 0.085,
        isFirst ? '星穹动力首飞垂直回收成功！' : `第 ${r.launches} 次火箭复用任务圆满完成`,
      );
    }
  }
}

function newTip(state: GameState) {
  // Never overwrite an active commission the player has explicitly accepted
  if (state.marketTip && state.marketTip.accepted && state.marketTip.expiresAtMs > state.simTimeMs) {
    return;
  }
  const slot = Math.floor(state.simTimeMs / PHASE_A.eventIntervalMs);
  const goodId: GoodId = GOOD_IDS[slot % GOOD_IDS.length];
  const good = GOODS[goodId];
  const isRedist = slot >= 2 && slot % 3 === 0;
  const to = good.destinations[Math.floor(slot / GOOD_IDS.length) % good.destinations.length];
  const nonOriginCandidates = CITY_IDS.filter((cid) => cid !== good.origin && cid !== to);
  const from =
    isRedist && nonOriginCandidates.length > 0
      ? nonOriginCandidates[slot % nonOriginCandidates.length]
      : good.origin;
  const bonusRate = isRedist ? PHASE_A.commissionBonusRate + 0.76 : PHASE_A.commissionBonusRate;
  const flatBonus = Math.round(
    vehicleSpec(state).capacity * PHASE_A.commissionFlatPerCap * (isRedist ? 2.1 : 1),
  );
  const pctLabel = Math.round(bonusRate * 100);
  state.marketTip = {
    id: state.nextId++,
    goodId,
    from,
    to,
    bonusRate,
    flatBonus,
    title: `${isRedist ? '跨仓急调' : '急单'}：${CITIES[from].name}→${CITIES[to].name} ${good.name} (+${pctLabel}%+¥${flatBonus})`,
    detail: `${CITIES[to].name}${isRedist ? '临时断货跨仓调拨' : '加急委托'}：从${CITIES[from].name}运送${good.name}，享价差 +${pctLabel}% 且另补 ¥${flatBonus} 准点奖（忽略无惩罚）。`,
    expiresAtMs: state.simTimeMs + PHASE_A.eventLifetimeMs,
    accepted: false,
  };
  const current = state.stocks.news;
  if (!current || current.expiresAtMs <= state.simTimeMs || Math.abs(current.impact) < 0.05) {
    triggerStockNews(state, 'bay-logistics', 0.04, `${CITIES[to].name}急调${good.name}，运力走俏`);
  }
}

/** Advance to the next settlement boundary, not the next animation frame. */
export function advanceGame(state: GameState, elapsedMs: number, { offline = false } = {}) {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return;
  const v = state.vehicle;
  const factory = state.factory;
  const rocket = state.rocket;
  const end = state.simTimeMs + Math.floor(elapsedMs);

  while (state.simTimeMs < end) {
    if (v.status === 'docked' && v.autopilot !== null) {
      autopilotDepart(state, offline);
    }

    const untilEvent = PHASE_A.eventIntervalMs - (state.simTimeMs % PHASE_A.eventIntervalMs);
    const untilMarketTick = PHASE_A.marketTickMs - (state.simTimeMs % PHASE_A.marketTickMs);
    const vehicleWait =
      v.status === 'traveling'
        ? Math.max(0, v.durationMs - v.progressMs)
        : v.status === 'arriving'
          ? Math.max(0, PHASE_A.arrivingDurationMs - v.arrivingMs)
          : Infinity;
    const rocketPhaseWait =
      rocket.phase !== 'idle'
        ? Math.max(0, rocketPhaseDurationMs(rocket.phase) - rocket.phaseElapsedMs)
        : Infinity;
    const rocketCooldownWait =
      rocket.phase === 'idle' && rocket.cooldownRemainingMs > 0
        ? rocket.cooldownRemainingMs
        : Infinity;

    const step = Math.min(
      end - state.simTimeMs,
      vehicleWait,
      factory.built && factory.progressMs < PHASE_A.factoryCycleMs
        ? PHASE_A.factoryCycleMs - factory.progressMs
        : Infinity,
      rocketPhaseWait,
      rocketCooldownWait,
      offline ? Infinity : untilEvent,
      offline ? Infinity : untilMarketTick,
    );

    if (step > 0) {
      state.simTimeMs += step;
      if (v.status === 'traveling') v.progressMs += step;
      else if (v.status === 'arriving') v.arrivingMs += step;
      if (factory.built) {
        factory.progressMs = Math.min(PHASE_A.factoryCycleMs, factory.progressMs + step);
      }
      if (rocket.phase !== 'idle') {
        rocket.phaseElapsedMs += step;
      } else if (rocket.cooldownRemainingMs > 0) {
        rocket.cooldownRemainingMs = Math.max(0, rocket.cooldownRemainingMs - step);
      }
      for (const key in state.saturation) {
        const heat =
          (state.saturation[key] ?? 0) - (PHASE_A.saturationRecoveryPerMinute * step) / 60_000;
        if (heat <= 0) delete state.saturation[key];
        else state.saturation[key] = heat;
      }
    }

    if (v.status === 'traveling' && v.progressMs >= v.durationMs) {
      deliver(state, offline);
    } else if (v.status === 'arriving' && v.arrivingMs >= PHASE_A.arrivingDurationMs) {
      v.status = 'docked';
      v.arrivingMs = 0;
    }

    if (factory.built && factory.progressMs === PHASE_A.factoryCycleMs) {
      manufacture(state, offline);
    }

    if (rocket.phase !== 'idle' && rocket.phaseElapsedMs >= rocketPhaseDurationMs(rocket.phase)) {
      advanceRocketPhase(state, offline);
    }

    if (v.status === 'docked' && v.autopilot !== null) {
      autopilotDepart(state, offline);
    }

    if (state.marketTip && state.marketTip.expiresAtMs <= state.simTimeMs) state.marketTip = null;
    if (!offline && step === untilEvent) newTip(state);
    if (!offline && step === untilMarketTick) syncStocks(state, false);
  }

  syncStocks(state, offline);
}

export function applyOfflineCatchUp(state: GameState, now = Date.now()): OfflineReceipt {
  const elapsedMs = Math.max(0, now - state.lastTickAt);
  const appliedMs = Math.min(elapsedMs, getMaxOfflineMs(state));
  const before = state.lifetimeNet;
  if (appliedMs > 0) advanceGame(state, appliedMs, { offline: true });
  state.lastTickAt = Math.max(now, state.lastTickAt);
  const netEarned = state.lifetimeNet - before;
  if (netEarned) log(state, 'system', '离线实业结算', netEarned);
  return { elapsedMs, appliedMs, netEarned, capped: elapsedMs > appliedMs };
}

export const currentVehicleProgress = (state: GameState): number => {
  const v = state.vehicle;
  if (v.status === 'traveling') return v.durationMs > 0 ? v.progressMs / v.durationMs : 0;
  if (v.status === 'arriving') return 1;
  return 0;
};
