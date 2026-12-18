import { CITIES, CITY_IDS, GOOD_IDS, GOODS, PHASE_A, formatMoney } from './balance';
import { availableCapital, nextVehicle, quoteTrip } from './economy';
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
      log(state, 'system', '便携电源工坊建成', -PHASE_A.factoryCost);
      return ok('工坊已建成，开始自动生产');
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
  }
}
