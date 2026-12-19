import {
  CITIES,
  CITY_IDS,
  GOOD_IDS,
  GOODS,
  PHASE_A,
  PHASE_B,
  ROCKET_STAGES,
  ROCKET_STAGE_SPECS,
  ROOM_SLOTS,
  STOCKS,
  STOCK_IDS,
  formatMoney,
} from './balance';
import { availableCapital, nextVehicle, quoteTrip } from './economy';
import {
  allRocketStagesBuilt,
  canAffordStockBuy,
  getRoomItem,
  getRoomItemLockReason,
  nextRocketStage,
  stockTradeFee,
  syncStocks,
  triggerStockNews,
} from './phaseB';
import { autopilotDepart, log, startTrip, updateProgression } from './simulation';
import type { AutopilotPlan, Command, CommandResult, GameState, RoutePlan } from './types';

const fail = (message: string): CommandResult => ({ ok: false, message });
const ok = (message: string): CommandResult => ({ ok: true, message });

export function validRoute(route: RoutePlan): boolean {
  return (
    !!route &&
    CITY_IDS.includes(route.from) &&
    CITY_IDS.includes(route.to) &&
    route.from !== route.to &&
    GOOD_IDS.includes(route.goodId) &&
    typeof route.autoCruise === 'boolean'
  );
}

export function validAutopilot(autopilot: AutopilotPlan): boolean {
  if (autopilot === null) return true;
  if (typeof autopilot !== 'object') return false;
  if (autopilot.mode === 'shuttle') {
    return CITY_IDS.includes(autopilot.a) && CITY_IDS.includes(autopilot.b) && autopilot.a !== autopilot.b;
  }
  if (autopilot.mode === 'loop') {
    return (
      Array.isArray(autopilot.cities) &&
      autopilot.cities.length >= 2 &&
      autopilot.cities.length <= CITY_IDS.length &&
      autopilot.cities.every(
        (city, idx) =>
          CITY_IDS.includes(city) && city !== autopilot.cities[(idx + 1) % autopilot.cities.length],
      ) &&
      Number.isSafeInteger(autopilot.index) &&
      autopilot.index >= 0 &&
      autopilot.index < autopilot.cities.length
    );
  }
  if (autopilot.mode === 'smart') {
    return true;
  }
  return false;
}

export function shortfall(state: GameState, cost: number) {
  return Math.max(0, cost - state.cash, cost + PHASE_A.reserve - availableCapital(state));
}

export function dispatchCommand(state: GameState, command: Command): CommandResult {
  switch (command.type) {
    case 'dispatch': {
      const result = startTrip(state, command.to, command.goodId, command.quantity, false);
      if (result.ok) {
        state.vehicle.autopilot = null;
        state.vehicle.route.autoCruise = false;
      }
      return result;
    }
    case 'purchase-automation': {
      if (command.tier === 'shuttle') {
        if (!state.progression.shuttleUnlocked) {
          return fail('尚未满足副驾往返巡航解锁条件');
        }
        if (state.progression.shuttlePurchased) {
          return fail('已开通副驾往返巡航');
        }
        const shortage = shortfall(state, PHASE_A.shuttleCost);
        if (shortage) return fail(`开通还差 ${formatMoney(shortage)}`);
        state.cash -= PHASE_A.shuttleCost;
        state.progression.shuttlePurchased = true;
        log(state, 'system', '开通 L1 副驾往返巡航', -PHASE_A.shuttleCost);

        if (command.autoStart && command.autoStart.mode === 'shuttle' && validAutopilot(command.autoStart)) {
          const v = state.vehicle;
          v.autopilot = { mode: 'shuttle', a: command.autoStart.a, b: command.autoStart.b };
          v.route.autoCruise = true;
          if (v.status === 'arriving') {
            v.status = 'docked';
            v.arrivingMs = 0;
          }
          if (v.status === 'docked') {
            autopilotDepart(state, false);
          }
          return ok(
            `已雇佣副驾并开启往返：${CITIES[command.autoStart.a].name} ⇄ ${CITIES[command.autoStart.b].name}`,
          );
        }
        return ok('已开通 L1 副驾往返巡航');
      }
      if (!state.progression.loopUnlocked) {
        return fail('尚未满足多城环线与智能巡航解锁条件');
      }
      if (state.progression.loopPurchased) {
        return fail('已开通多城环线与智能巡航');
      }
      const shortage = shortfall(state, PHASE_A.loopCost);
      if (shortage) return fail(`开通还差 ${formatMoney(shortage)}`);
      state.cash -= PHASE_A.loopCost;
      state.progression.loopPurchased = true;
      log(state, 'system', '开通 L2 多城环线与智能巡航', -PHASE_A.loopCost);
      return ok('已开通 L2 多城环线与智能巡航');
    }
    case 'set-autopilot': {
      if (!validAutopilot(command.autopilot)) {
        return fail('巡航路线参数无效');
      }
      const plan = command.autopilot;
      if (plan === null) {
        state.vehicle.autopilot = null;
        state.vehicle.route.autoCruise = false;
        return ok('已切换为手动调度');
      }
      if (plan.mode === 'shuttle' && !state.progression.shuttlePurchased) {
        return fail('请先开通 L1 副驾往返巡航');
      }
      if ((plan.mode === 'loop' || plan.mode === 'smart') && !state.progression.loopPurchased) {
        return fail('请先开通 L2 多城环线与智能巡航');
      }

      const v = state.vehicle;
      v.autopilot =
        plan.mode === 'shuttle'
          ? { mode: 'shuttle', a: plan.a, b: plan.b }
          : plan.mode === 'loop'
            ? { mode: 'loop', cities: [...plan.cities], index: plan.index }
            : { mode: 'smart' };
      v.route.autoCruise = true;

      if (v.status === 'arriving') {
        v.status = 'docked';
        v.arrivingMs = 0;
      }
      if (v.status === 'docked') {
        autopilotDepart(state, false);
      }

      return ok(
        plan.mode === 'shuttle'
          ? `已启用往返巡航：${CITIES[plan.a].name} ⇄ ${CITIES[plan.b].name}`
          : plan.mode === 'loop'
            ? `已启用 ${plan.cities.length} 城环线巡航`
            : '已启用智能利润巡航',
      );
    }
    case 'take-over': {
      state.vehicle.autopilot = null;
      state.vehicle.route.autoCruise = false;
      return ok('已接管车队，改为手动调度');
    }
    case 'buy-vehicle': {
      if (state.vehicle.pendingTier !== null) {
        return fail('已预订新车，本趟到站后完成交车');
      }
      const next = nextVehicle(state);
      if (!next || next.id !== command.tier) return fail('车辆需要逐级升级');
      const shortage = shortfall(state, next.price);
      if (shortage) return fail(`升级还差 ${formatMoney(shortage)}`);
      state.cash -= next.price;
      if (state.vehicle.status === 'traveling') {
        state.vehicle.pendingTier = next.id;
        log(state, 'system', `已付款预订${next.name}，本趟抵达后交车`, -next.price);
        updateProgression(state);
        return ok(`已预订${next.name}，本趟抵达${CITIES[state.vehicle.route.to].name}后完成交车换装`);
      }
      state.vehicle.tier = next.id;
      state.vehicle.pendingTier = null;
      log(state, 'system', `换购${next.name}并完成交车`, -next.price);
      updateProgression(state);
      return ok(`已换购${next.name}，即刻按 ${next.capacity} 件运力装车`);
    }
    case 'build-factory': {
      if (state.factory.built) return fail('工坊已建成');
      const shortage = shortfall(state, PHASE_A.factoryCost);
      if (shortage) return fail(`建造还差 ${formatMoney(shortage)}`);
      state.cash -= PHASE_A.factoryCost;
      state.factory.built = true;
      state.rocket.unlocked = true;
      log(state, 'system', '便携电源工坊建成，已解锁时代二火箭计划', -PHASE_A.factoryCost);
      triggerStockNews(state, 'aero-dynamics', 0.08, '便携电源工坊正式投产，星穹动力估值上修');
      syncStocks(state, false);
      return ok('工坊已建成，开始自动生产并解锁火箭研发');
    }
    case 'dismiss-event':
      state.marketTip = null;
      return ok('已略过货讯');
    case 'follow-event': {
      if (!state.marketTip) return fail('货讯已过期');
      if (state.vehicle.status === 'traveling') {
        return fail('车队正在途中，到站后再按货讯接单');
      }
      const good = GOODS[state.marketTip.goodId];
      if (state.vehicle.currentCity === good.origin) {
        const to = good.destinations[0];
        const res = startTrip(state, to, good.id, undefined, false);
        if (!res.ok) return res;
        state.marketTip = null;
        return ok(`已按货讯装运${good.name}前往${CITIES[to].name}`);
      }
      const to = good.origin;
      const summary = quoteTrip(state, to, false);
      const res =
        summary.best.quantity > 0
          ? startTrip(state, to, summary.best.goodId, summary.best.quantity, false)
          : startTrip(state, to, null, 0, false);
      if (!res.ok) return res;
      state.marketTip = null;
      return ok(
        summary.best.quantity > 0
          ? `已装最优货前往${CITIES[to].name}提取${good.name}`
          : `已空车前往${CITIES[to].name}提取${good.name}`,
      );
    }
    case 'buy-stock': {
      if (!STOCK_IDS.includes(command.stockId)) return fail('无效的实业标的');
      if (!Number.isSafeInteger(command.shares) || command.shares <= 0) {
        return fail('买入股数须为正整数');
      }
      syncStocks(state, false);
      const price = state.stocks.prices[command.stockId];
      const cost = command.shares * price;
      const fee = stockTradeFee(cost);
      const check = canAffordStockBuy(state, cost, fee);
      if (!check.ok) return fail(check.reason ?? '无法买入');

      state.cash -= cost + fee;
      const pos = state.stocks.positions[command.stockId];
      pos.shares += command.shares;
      pos.costBasis += cost;
      pos.avgCost = Math.round(pos.costBasis / pos.shares);
      state.stocks.totalBuys += cost;
      state.stocks.lifetimeFees += fee;
      const spec = STOCKS[command.stockId];
      log(
        state,
        'stock',
        `买入 ${spec.name}(${spec.ticker}) × ${command.shares}（含手续费 ${formatMoney(fee)}）`,
        -(cost + fee),
      );
      return ok(`已买入 ${spec.name} × ${command.shares} 股（均价 ${formatMoney(pos.avgCost)}）`);
    }
    case 'sell-stock': {
      if (!STOCK_IDS.includes(command.stockId)) return fail('无效的实业标的');
      if (!Number.isSafeInteger(command.shares) || command.shares <= 0) {
        return fail('卖出股数须为正整数');
      }
      const pos = state.stocks.positions[command.stockId];
      if (command.shares > pos.shares) {
        return fail('持仓股数不足');
      }
      syncStocks(state, false);
      const price = state.stocks.prices[command.stockId];
      const soldBasis =
        command.shares === pos.shares
          ? pos.costBasis
          : Math.round((pos.costBasis * command.shares) / pos.shares);
      const gross = command.shares * price;
      const fee = stockTradeFee(gross);
      const proceeds = Math.max(0, gross - fee);
      const pnl = proceeds - soldBasis;

      state.cash += proceeds;
      pos.shares -= command.shares;
      pos.costBasis -= soldBasis;
      pos.avgCost = pos.shares > 0 ? Math.round(pos.costBasis / pos.shares) : 0;
      state.stocks.realizedPnl += pnl;
      state.stocks.totalSells += gross;
      state.stocks.lifetimeFees += fee;
      const spec = STOCKS[command.stockId];
      log(
        state,
        'stock',
        `卖出 ${spec.name}(${spec.ticker}) × ${command.shares}（已实现 ${pnl >= 0 ? '+' : '-'}${formatMoney(Math.abs(pnl))}）`,
        proceeds,
      );
      return ok(
        `已卖出 ${spec.name} × ${command.shares} 股，到账 ${formatMoney(proceeds)}`,
      );
    }
    case 'buy-room-item': {
      const item = getRoomItem(command.itemId);
      if (!item) return fail('未知的空间装扮物品');
      if (state.room.owned.includes(item.id)) return fail('已拥有该物品');
      const lockReason = getRoomItemLockReason(state, item);
      if (lockReason) return fail(lockReason);
      const shortage = shortfall(state, item.price);
      if (shortage) return fail(`购买还差 ${formatMoney(shortage)}`);
      state.cash -= item.price;
      state.room.owned.push(item.id);
      state.room.equipped[item.slot] = item.id;
      state.room.lifetimeSpent += item.price;
      log(state, 'room', `购置并启用「${item.name}」`, -item.price);
      return ok(`已购置并换上「${item.name}」`);
    }
    case 'equip-room-item': {
      if (!ROOM_SLOTS.includes(command.slot)) return fail('无效的装修槽位');
      const item = getRoomItem(command.itemId);
      if (!item || item.slot !== command.slot) return fail('物品与槽位不匹配');
      if (!state.room.owned.includes(item.id)) return fail('尚未拥有该物品');
      state.room.equipped[command.slot] = item.id;
      return ok(`已切换为「${item.name}」`);
    }
    case 'advance-rocket-stage': {
      if (!state.rocket.unlocked) return fail('请先建造便携电源工坊以解锁火箭计划');
      const stage = command.stage ?? nextRocketStage(state);
      if (!stage || !ROCKET_STAGES.includes(stage)) return fail('火箭全部建造阶段已完成');
      if (state.rocket.stages[stage]) return fail('该阶段已建造完成');
      const spec = ROCKET_STAGE_SPECS[stage];
      if (spec.prereq && !state.rocket.stages[spec.prereq]) {
        return fail(`需先完成「${ROCKET_STAGE_SPECS[spec.prereq].name}」`);
      }
      if (state.deliveries < spec.minDeliveries) {
        return fail(`需累计完成 ${spec.minDeliveries} 单货运里程碑`);
      }
      if (state.factory.batches < spec.minFactoryBatches) {
        return fail(`需工坊累计生产 ${spec.minFactoryBatches} 批便携电源`);
      }
      const shortage = shortfall(state, spec.cost);
      if (shortage) return fail(`建造还差 ${formatMoney(shortage)}`);
      state.cash -= spec.cost;
      state.rocket.stages[stage] = true;
      state.rocket.lifetimeSpent += spec.cost;
      log(state, 'rocket', `火箭工程进度：「${spec.name}」已落成`, -spec.cost);
      triggerStockNews(state, 'aero-dynamics', 0.07, `火箭「${spec.name}」验收通过，星穹动力利好`);
      syncStocks(state, false);
      return ok(`已完成火箭阶段「${spec.name}」`);
    }
    case 'launch-rocket': {
      const r = state.rocket;
      if (!r.unlocked) return fail('请先建造便携电源工坊以解锁火箭计划');
      if (!allRocketStagesBuilt(state)) return fail('需先完成全部 3 个建造阶段');
      if (r.phase !== 'idle') return fail('火箭发射任务正在执行中');
      if (r.cooldownRemainingMs > 0) {
        return fail(`塔架整备冷却中（剩余 ${Math.ceil(r.cooldownRemainingMs / 1000)}s）`);
      }
      const fee = r.launches > 0 ? PHASE_B.rocketRelaunchCost : 0;
      if (fee > 0) {
        const shortage = shortfall(state, fee);
        if (shortage) return fail(`加注与复检还差 ${formatMoney(shortage)}`);
        state.cash -= fee;
        r.lifetimeSpent += fee;
        log(state, 'rocket', '火箭复用燃料加注与复检完成', -fee);
      }
      r.phase = 'countdown';
      r.phaseElapsedMs = 0;
      log(state, 'rocket', '进入 T-3 秒发射倒计时！');
      return ok(r.launches === 0 ? '首枚可回收火箭进入倒计时！' : '复用发射任务进入倒计时！');
    }
  }
}
