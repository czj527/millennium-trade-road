import type { RouteStrategyId } from '../types/dsl';
import type { ScenarioPack } from '../types/scenario';
import type {
  CommandResult,
  EngineEvent,
  EngineEventListener,
  GameCommand,
  GameState,
  NewGameOptions,
  PendingEventState,
  PublicNpcContactView,
  TownCoarseIntel,
  TownMarketView,
  TownVisibility,
  TravelPreview,
} from '../types/state';
import { advanceDays } from './calendar';
import { applyEffects } from './dslRunner';
import {
  advanceFamilyMilestone,
  buyHousing,
  buyPersonalCar,
  optOutRomance,
  type LifeResult,
} from './life';
import {
  buyCargo,
  computeCommodityEconomics,
  computeNetWorth,
  getCargoWeightKg,
  getCommodity,
  getTownGeo,
  getTownLore,
  getTownQuotes,
  getVehicle,
  sellCargo,
  type MutationResult,
} from './market';
import {
  computeTrustTier,
  getPublicNpcContacts,
  repayFriendLoan,
  useNpcFavor,
} from './npcContacts';
import { nextFloat } from './rng';
import {
  createInitialState,
  loadOrSanitizeState,
  serializeState,
} from './storage';
import { getTravelPreview, travelTo } from './travel';
import { getTownWeather } from './weather';
import { runHeadlessBot } from './botRunner';

export { createInitialState, loadOrSanitizeState, serializeState };
export { runHeadlessBot };
export { computeTrustTier };

function isGameState(value: unknown): value is GameState {
  return (
    typeof value === 'object' &&
    value !== null &&
    'saveVersion' in value &&
    'calendar' in value &&
    'scenarioId' in value
  );
}

function commandGuard(state: GameState): string | null {
  return state.completed ? 'GAME_COMPLETED' : null;
}

export class GameEngine {
  private readonly pack: ScenarioPack;
  private state: GameState;
  private readonly listeners = new Set<EngineEventListener>();

  constructor(pack: ScenarioPack, initialStateOrOptions?: GameState | NewGameOptions) {
    this.pack = pack;
    this.state = isGameState(initialStateOrOptions)
      ? initialStateOrOptions
      : createInitialState(pack, initialStateOrOptions ?? {});
  }

  getPack(): ScenarioPack {
    return this.pack;
  }

  getState(): Readonly<GameState> {
    return this.state;
  }

  subscribe(listener: EngineEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(events: EngineEvent[]): void {
    for (const event of events) {
      for (const listener of [...this.listeners]) {
        listener(event, this.state);
      }
    }
  }

  private finish(ok: boolean, events: EngineEvent[], error?: string): CommandResult {
    if (ok) this.emit(events);
    return {
      ok,
      ...(error ? { error } : {}),
      events,
      state: this.state,
    };
  }

  dispatch(command: GameCommand): CommandResult {
    switch (command.type) {
      case 'BUY_CARGO': {
        const guarded = commandGuard(this.state);
        if (guarded) return this.finish(false, [], guarded);
        return this.applyMutation(buyCargo(this.pack, this.state, command.commodityId, command.qty));
      }
      case 'SELL_CARGO': {
        const guarded = commandGuard(this.state);
        if (guarded) return this.finish(false, [], guarded);
        return this.applyMutation(sellCargo(this.pack, this.state, command.commodityId, command.qty));
      }
      case 'TRAVEL_TO': {
        const guarded = commandGuard(this.state);
        if (guarded) return this.finish(false, [], guarded);
        return this.applyMutation(travelTo(this.pack, this.state, command.targetTownId, command.strategy));
      }
      case 'WAIT_DAYS': {
        const guarded = commandGuard(this.state);
        if (guarded) return this.finish(false, [], guarded);
        if (this.state.pendingEvent) return this.finish(false, [], 'PENDING_EVENT');
        if (!Number.isFinite(command.days) || command.days <= 0) {
          return this.finish(false, [], 'INVALID_DAYS');
        }
        return this.finish(true, advanceDays(this.pack, this.state, Math.floor(command.days)));
      }
      case 'UPGRADE_VEHICLE': {
        const guarded = commandGuard(this.state);
        if (guarded) return this.finish(false, [], guarded);
        const target = getVehicle(this.pack, command.vehicleId);
        const current = getVehicle(this.pack, this.state.vehicleId);
        if (!target || !current) return this.finish(false, [], 'UNKNOWN_VEHICLE');
        if (target.rank <= current.rank) return this.finish(false, [], 'NOT_AN_UPGRADE');
        if (this.state.calendar.year < target.unlockYear) return this.finish(false, [], 'VEHICLE_LOCKED');
        if (this.state.cash < target.cost) return this.finish(false, [], 'INSUFFICIENT_CASH');
        const fromVehicleId = this.state.vehicleId;
        this.state.cash -= target.cost;
        this.state.vehicleId = target.id;
        return this.finish(true, [
          { type: 'VEHICLE_UPGRADED', fromVehicleId, toVehicleId: target.id, cost: target.cost },
        ]);
      }
      case 'USE_NPC_FAVOR':
        return this.applyMutation(useNpcFavor(this.pack, this.state, command.npcId));
      case 'REPAY_FRIEND_LOAN':
        return this.applyMutation(
          repayFriendLoan(this.pack, this.state, command.npcId, command.amount)
        );
      case 'RESOLVE_EVENT':
        return this.resolveEvent(command.choiceIndex);
      case 'MARK_PHONE_MSG_READ': {
        const message = this.state.phoneInbox.find((item) => item.uid === command.uid);
        if (!message) return this.finish(false, [], 'UNKNOWN_MESSAGE');
        message.read = true;
        return this.finish(true, []);
      }
      case 'BUY_HOUSING':
        return this.applyMutation(
          buyHousing(
            this.pack,
            this.state,
            command.optionId,
            command.townId,
            command.useMortgage
          )
        );
      case 'BUY_PERSONAL_CAR':
        return this.applyMutation(buyPersonalCar(this.pack, this.state, command.carId));
      case 'OPT_OUT_ROMANCE':
        return this.applyLife(optOutRomance(this.pack, this.state));
      case 'ADVANCE_FAMILY_MILESTONE':
        return this.applyMutation(advanceFamilyMilestone(this.pack, this.state, command.action));
      default:
        return this.finish(false, [], 'UNKNOWN_COMMAND');
    }
  }

  private applyMutation(result: MutationResult): CommandResult {
    if (!result.ok) return this.finish(false, result.events, result.error);
    return this.finish(true, result.events);
  }

  private applyLife(result: LifeResult): CommandResult {
    if (!result.ok) return this.finish(false, result.events, result.error);
    return this.finish(true, result.events);
  }

  private resolveEvent(choiceIndex: number): CommandResult {
    const pending: PendingEventState | null = this.state.pendingEvent;
    if (!pending) return this.finish(false, [], 'NO_PENDING_EVENT');
    if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= pending.choices.length) {
      return this.finish(false, [], 'INVALID_CHOICE');
    }

    let outcomeTextZh = '';
    let won: boolean | undefined;
    let effects: Parameters<typeof applyEffects>[2] = [];

    if (pending.kind === 'npc_arc') {
      const npc = this.pack.npcs.find((item) => item.id === pending.npcId);
      const arc = npc?.arcNodes.find((item) => item.id === pending.eventId);
      if (!arc) return this.finish(false, [], 'UNKNOWN_ARC_NODE');
      const choice = arc.choices[choiceIndex];
      if (!choice) return this.finish(false, [], 'INVALID_CHOICE');
      effects = choice.effects;
      outcomeTextZh = choice.replyZh;
    } else {
      const pool =
        pending.kind === 'companion' ? this.pack.lifeTracks.companionEncounters : this.pack.events;
      const event = pool.find((item) => item.id === pending.eventId);
      if (!event) return this.finish(false, [], 'UNKNOWN_EVENT');
      const choice = event.choices[choiceIndex];
      if (!choice) return this.finish(false, [], 'INVALID_CHOICE');
      if (choice.riskOutcome) {
        won = nextFloat(this.state) < choice.riskOutcome.winChance;
        effects = won ? choice.riskOutcome.winEffects : choice.riskOutcome.loseEffects;
        outcomeTextZh = won ? choice.riskOutcome.winTextZh : choice.riskOutcome.loseTextZh;
      } else {
        effects = choice.safeEffects ?? [];
        outcomeTextZh = choice.safeTextZh ?? '';
      }
    }

    const events: EngineEvent[] = applyEffects(this.pack, this.state, effects);
    this.state.pendingEvent = null;
    events.push({
      type: 'EVENT_RESOLVED',
      eventId: pending.eventId,
      choiceIndex,
      outcomeTextZh,
      ...(won === undefined ? {} : { won }),
    });
    return this.finish(true, events);
  }

  getTownVisibility(townId: number): TownVisibility {
    if (this.state.visitedTownIds.includes(townId)) return 'visited';
    if (this.state.revealedTownIds.includes(townId)) return 'rumored';
    return 'fog';
  }

  getTownCoarseIntel(townId: number): TownCoarseIntel | null {
    const town = getTownGeo(this.pack, townId);
    const lore = getTownLore(this.pack, townId);
    if (!town || !lore) return null;
    const visibility = this.getTownVisibility(townId);
    if (visibility === 'visited') return null;

    const intel: TownCoarseIntel = {
      townId: town.id,
      nameZh: town.nameZh,
      tier: town.tier,
      belt: town.belt,
      visibility,
      localSpecialtyNameZh: lore.localSpecialtyNameZh,
      loreBlurbZh: lore.loreBlurbZh,
      climateZone: lore.climateZone,
    };

    if (visibility === 'rumored') {
      intel.weatherId = getTownWeather(this.pack, this.state, lore.climateZone).id;
      const commodity = getCommodity(this.pack, lore.specialtyCommodityId);
      if (commodity) {
        const economics = computeCommodityEconomics(this.pack, this.state, town, lore, commodity);
        const ratio = economics.buyPrice / commodity.basePrice;
        intel.specialtyHintBand = ratio <= 0.9 ? 'low' : ratio >= 1.12 ? 'high' : 'normal';
      }
    }
    return intel;
  }

  getTownMarketQuote(townId: number): TownMarketView | null {
    if (!this.state.visitedTownIds.includes(townId)) return null;
    const town = getTownGeo(this.pack, townId);
    const lore = getTownLore(this.pack, townId);
    if (!town || !lore) return null;
    return {
      townId: town.id,
      nameZh: town.nameZh,
      tier: town.tier,
      belt: town.belt,
      visibility: 'visited',
      localSpecialtyNameZh: lore.localSpecialtyNameZh,
      loreBlurbZh: lore.loreBlurbZh,
      climateZone: lore.climateZone,
      weatherId: getTownWeather(this.pack, this.state, lore.climateZone).id,
      quotes: getTownQuotes(this.pack, this.state, townId),
    };
  }

  getPublicNpcContacts(): PublicNpcContactView[] {
    return getPublicNpcContacts(this.pack, this.state);
  }

  getTravelPreview(targetTownId: number, strategy: RouteStrategyId): TravelPreview | null {
    return getTravelPreview(this.pack, this.state, targetTownId, strategy);
  }

  getCurrentCargoWeightKg(): number {
    return getCargoWeightKg(this.pack, this.state);
  }

  getNetWorth(): number {
    return computeNetWorth(this.pack, this.state);
  }
}
