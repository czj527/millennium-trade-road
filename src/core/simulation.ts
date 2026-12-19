import {
  CITIES,
  CITY_IDS,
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
  getRouteQuote,
  quoteTrip,
  routeDurationMs,
  routeKey,
  vehicleSpec,
} from './economy';
import { rocketPhaseDurationMs, syncStocks, triggerStockNews } from './phaseB';
import type { CommandResult, FeedKind, GameState, OfflineReceipt } from './types';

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
    log(state, 'system', '达标解锁「副驾往返巡航」，可在车队面板付费开通！');
  }
  if (
    !state.progression.loopUnlocked &&
    (state.vehicle.tier !== 'trike' ||
      state.vehicle.pendingTier !== null ||
      state.lifetimeNet >= PHASE_A.loopUnlockNet)
  ) {
    state.progression.loopUnlocked = true;
    log(state, 'system', '达标解锁「多城环线与智能巡航」，可付费开通高阶调度！');
  }
  if (state.factory.built && !state.rocket.unlocked) {
    state.rocket.unlocked = true;
    log(state, 'rocket', '工坊投产达标，解锁时代二「可回收火箭计划」！');
  }
}

export function startTrip(
  state: GameState,
  to: CityId,
  goodId: GoodId | null,
  quantity?: number,
  offline = false,
): CommandResult {
  const v = state.vehicle;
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
    v.cargoQuantity = 0;
    v.cargoUnitPrice = 0;
    v.cargoCost = 0;
    v.lockedProfit = 0;
    v.route = { from, to, goodId: v.route.goodId, autoCruise: v.autopilot !== null };
    return { ok: true, message: `空车调拨前往${CITIES[to].name}` };
  }

  const heat = state.saturation[routeKey(from, to, goodId)] ?? 0;
  const quote = getRouteQuote(from, to, goodId, state.simTimeMs, heat, offline);
  const capacity = vehicleSpec(state).capacity;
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
  const net = afterFees(gross);

  state.cash -= cost;
  v.status = 'traveling';
  v.progressMs = 0;
  v.arrivingMs = 0;
  v.durationMs = routeDurationMs(state, from, to);
  v.cargoGoodId = goodId;
  v.cargoQuantity = actualQuantity;
  v.cargoUnitPrice = quote.buy;
  v.cargoCost = cost;
  v.lockedProfit = net;
  v.route = { from, to, goodId, autoCruise: v.autopilot !== null };

  return {
    ok: true,
    message: `装运${GOODS[goodId].name} × ${actualQuantity} 前往${CITIES[to].name}`,
  };
}

export function autopilotDepart(state: GameState, offline = false): void {
  const v = state.vehicle;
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
    const candidates = CITY_IDS.filter((cityId) => cityId !== v.currentCity);
    let bestTarget = candidates[0];
    let bestScore = -Infinity;
    for (const candidate of candidates) {
      const summary = quoteTrip(state, candidate, offline);
      const score =
        summary.best.netPerMin *
        (summary.best.heat > 0.75 ? 0.6 : 1) *
        (candidate === v.previousCity ? 0.92 : 1);
      if (score > bestScore) {
        bestScore = score;
        bestTarget = candidate;
      }
    }
    to = bestTarget;
  }

  const summary = quoteTrip(state, to, offline);
  if (summary.best.quantity > 0) {
    startTrip(state, to, summary.best.goodId, summary.best.quantity, offline);
  } else {
    startTrip(state, to, null, 0, offline);
  }
}

const settle = (net: number, offline: boolean) =>
  offline ? Math.floor(net * PHASE_A.offlineEfficiency) : net;

function deliver(state: GameState, offline: boolean) {
  const v = state.vehicle;
  const { from, to } = v.route;
  const goodId = v.cargoGoodId;

  if (v.cargoQuantity > 0 && goodId !== null) {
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
      log(state, 'delivery', `${GOODS[goodId].name} × ${v.cargoQuantity} 已送达${CITIES[to].name}`, net);
      if (state.deliveries % 10 === 0) {
        triggerStockNews(state, 'bay-logistics', 0.04, `累计完成 ${state.deliveries} 单货运，海湾快运订单走强`);
      }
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
  v.cargoQuantity = 0;
  v.cargoUnitPrice = 0;
  v.cargoCost = 0;
  v.lockedProfit = 0;
  v.progressMs = 0;

  if (v.pendingTier !== null) {
    v.tier = v.pendingTier;
    v.pendingTier = null;
    const spec = vehicleSpec(state);
    if (!offline) {
      log(state, 'system', `新车交接：${spec.name}已在${CITIES[to].name}交付运营（载重 ${spec.capacity} 件）`);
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
  const batch = batchQuote(state.simTimeMs, offline);
  if (state.cash < batch.input) return;
  const net = settle(batch.net, offline);
  state.factory.progressMs = 0;
  state.factory.batches++;
  state.factory.lifetimeNet += net;
  state.cash += net;
  state.lifetimeNet += net;
  if (!offline) {
    log(state, 'factory', `工坊售出便携电源 × ${PHASE_A.factoryUnits}`, net);
    if (state.factory.batches % 10 === 0) {
      triggerStockNews(
        state,
        'aero-dynamics',
        0.05,
        `工坊累计交付 ${state.factory.batches} 批电源，星穹动力产能受关注`,
      );
    }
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
    const netReward = reward - launchCost;
    r.phase = 'idle';
    r.phaseElapsedMs = 0;
    r.cooldownRemainingMs = PHASE_B.rocketCooldownMs;
    r.launches++;
    r.lifetimeRewards += reward;
    r.lastLaunchAtMs = state.simTimeMs;
    state.cash += reward;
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
        isFirst ? 0.12 : 0.06,
        isFirst ? '星穹动力首飞垂直回收成功！' : `第 ${r.launches} 次火箭复用任务圆满完成`,
      );
    }
  }
}

function newTip(state: GameState) {
  const slot = Math.floor(state.simTimeMs / PHASE_A.eventIntervalMs);
  const goodId: GoodId = GOOD_IDS[slot % GOOD_IDS.length];
  const good = GOODS[goodId];
  state.marketTip = {
    id: state.nextId++,
    goodId,
    title: `${CITIES[good.destinations[0]].name}求购${good.name}`,
    detail: `货郎捎了张订单：${CITIES[good.origin].name}现货可提。`,
    expiresAtMs: state.simTimeMs + PHASE_A.eventLifetimeMs,
  };
  const current = state.stocks.news;
  if (!current || current.expiresAtMs <= state.simTimeMs || Math.abs(current.impact) < 0.05) {
    triggerStockNews(state, 'bay-logistics', 0.02, `${CITIES[good.destinations[0]].name}急调${good.name}，运力走俏`);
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
  const appliedMs = Math.min(elapsedMs, PHASE_A.maxOfflineMs);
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
