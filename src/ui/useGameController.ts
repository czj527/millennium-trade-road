import { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';
import {
  createInitialState,
  GameEngine,
  loadOrSanitizeState,
  serializeState,
} from '../engine';
import type { RouteStrategyId } from '../types/dsl';
import type { ScenarioPack } from '../types/scenario';
import {
  SAVE_STORAGE_KEY,
  type CommandResult,
  type EngineEvent,
  type GameCommand,
  type GameState,
  type NewGameOptions,
  type PublicNpcContactView,
  type TownCoarseIntel,
  type TownMarketView,
  type TownVisibility,
  type TravelPreview,
} from '../types/state';
import {
  formatCurrency,
  formatErrorZh,
  type EventOutcomeBanner,
  type GameController,
  type HudTab,
  type NoticeToast,
  type PhoneTab,
  type TravelAnimState,
} from './contracts';

const TOAST_MAX = 3;
const TOAST_TTL_MS = 3600;

interface InitBundle {
  packId: string;
  engine: GameEngine;
  needsStartModal: boolean;
  loadNoticeZh: string | null;
}

interface PendingFlight {
  targetTownId: number;
  strategy: RouteStrategyId;
  settled: boolean;
}

function createInitBundle(pack: ScenarioPack): InitBundle {
  let raw: string | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    }
  } catch {
    raw = null;
  }

  if (!raw) {
    const initial = createInitialState(pack);
    return {
      packId: pack.id,
      engine: new GameEngine(pack, initial),
      needsStartModal: true,
      loadNoticeZh: null,
    };
  }

  const result = loadOrSanitizeState(pack, raw);
  return {
    packId: pack.id,
    engine: new GameEngine(pack, result.state),
    needsStartModal: false,
    loadNoticeZh: result.status !== 'ok' ? (result.messageZh ?? '旧档已安全重置') : null,
  };
}

function defaultRouteStrategy(pack: ScenarioPack): RouteStrategyId {
  const highway = pack.routeStrategies.find((item) => item.id === 'highway');
  return highway?.id ?? pack.routeStrategies[0]?.id ?? 'highway';
}

function resolveSenderName(pack: ScenarioPack, senderId: string): string {
  if (senderId === 'system_press') return '商情简报';
  const npc = pack.npcs.find((item) => item.id === senderId);
  if (npc) return npc.nameZh;
  const cameo = pack.cameos.find((item) => item.id === senderId);
  if (cameo) return cameo.nameZh;
  return '行商来信';
}

function persistEngineState(engine: GameEngine): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SAVE_STORAGE_KEY, serializeState(engine.getState()));
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function useGameController(pack: ScenarioPack): GameController {
  const bundleRef = useRef<InitBundle | null>(null);
  if (!bundleRef.current || bundleRef.current.packId !== pack.id) {
    bundleRef.current = createInitBundle(pack);
  }

  const engineRef = useRef<GameEngine>(bundleRef.current.engine);
  if (engineRef.current.getPack().id !== pack.id) {
    engineRef.current = bundleRef.current.engine;
  }

  const [revision, setRevision] = useState(0);
  const [needsStartModal, setNeedsStartModal] = useState<boolean>(
    () => bundleRef.current!.needsStartModal
  );
  const [loadNoticeZh, setLoadNoticeZh] = useState<string | null>(
    () => bundleRef.current!.loadNoticeZh
  );
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [selectedTownId, setSelectedTownIdState] = useState<number>(
    () => bundleRef.current!.engine.getState().currentTownId
  );
  const [selectedStrategy, setSelectedStrategyState] = useState<RouteStrategyId>(() =>
    defaultRouteStrategy(pack)
  );
  const [activeTab, setActiveTabState] = useState<HudTab>('market');
  const [phoneOpen, setPhoneOpenState] = useState<boolean>(false);
  const [phoneTab, setPhoneTabState] = useState<PhoneTab>('inbox');
  const [chronicleModalActId, setChronicleModalActIdState] = useState<string | null>(null);
  const [travelAnim, setTravelAnim] = useState<TravelAnimState | null>(null);
  const [toasts, setToasts] = useState<NoticeToast[]>([]);
  const [outcomeBanner, setOutcomeBanner] = useState<EventOutcomeBanner | null>(null);

  const nextToastIdRef = useRef(1);
  const toastTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const travelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingFlightRef = useRef<PendingFlight | null>(null);
  const travelFinishRef = useRef<(() => void) | null>(null);

  const isDevMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('dev') === '1';

  const clearAllToastTimers = useCallback(() => {
    for (const timer of toastTimersRef.current.values()) {
      clearTimeout(timer);
    }
    toastTimersRef.current.clear();
  }, []);

  const cancelTravelAnim = useCallback(() => {
    if (pendingFlightRef.current) {
      pendingFlightRef.current.settled = true;
      pendingFlightRef.current = null;
    }
    if (travelTimerRef.current !== null) {
      clearTimeout(travelTimerRef.current);
      travelTimerRef.current = null;
    }
    travelFinishRef.current = null;
    setTravelAnim(null);
  }, []);

  useEffect(() => {
    return () => {
      cancelTravelAnim();
      clearAllToastTimers();
    };
  }, [cancelTravelAnim, clearAllToastTimers]);

  const dismissToast = useCallback((id: number) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
    setRevision((r) => r + 1);
  }, []);

  const pushToast = useCallback((tone: NoticeToast['tone'], textZh: string) => {
    const id = nextToastIdRef.current++;
    setToasts((prev) => {
      const next = [...prev, { id, tone, textZh }];
      if (next.length > TOAST_MAX) {
        const dropped = next.slice(0, next.length - TOAST_MAX);
        for (const item of dropped) {
          const timer = toastTimersRef.current.get(item.id);
          if (timer !== undefined) {
            clearTimeout(timer);
            toastTimersRef.current.delete(item.id);
          }
        }
        return next.slice(next.length - TOAST_MAX);
      }
      return next;
    });
    const timer = setTimeout(() => {
      toastTimersRef.current.delete(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, TOAST_TTL_MS);
    toastTimersRef.current.set(id, timer);
  }, []);

  const handleEngineEvents = useCallback(
    (events: EngineEvent[], options?: { skipArrivalSound?: boolean }) => {
      let openedChronicleAct: string | null = null;
      const symbol = pack.economy.currencySymbol;

      for (const event of events) {
        switch (event.type) {
          case 'TRADE_EXECUTED': {
            soundEngine.play(event.side === 'buy' ? 'buy' : 'sell');
            break;
          }
          case 'TRIP_COMPLETED': {
            if (!options?.skipArrivalSound) {
              soundEngine.play('travel_arrive');
            }
            if (event.spoiledQty > 0 || event.brokenQty > 0) {
              const parts: string[] = [];
              if (event.spoiledQty > 0) parts.push(`变质 ${event.spoiledQty} 件`);
              if (event.brokenQty > 0) parts.push(`破损 ${event.brokenQty} 件`);
              pushToast('warn', `途中货损：${parts.join('，')}`);
            }
            break;
          }
          case 'VEHICLE_UPGRADED': {
            soundEngine.play('upgrade');
            const vehicle = pack.vehicles.find((v) => v.id === event.toVehicleId);
            pushToast('success', `已换装「${vehicle?.nameZh ?? event.toVehicleId}」`);
            break;
          }
          case 'NPC_FAVOR_USED': {
            soundEngine.play('paper');
            const npc = pack.npcs.find((item) => item.id === event.npcId);
            const skillName = npc?.favorSkill.nameZh ?? '人情相助';
            pushToast('info', `${npc?.nameZh ?? '老友'}出手相助：${skillName}`);
            break;
          }
          case 'FRIEND_LOAN_GRANTED': {
            soundEngine.play('sms');
            const npc = pack.npcs.find((item) => item.id === event.npcId);
            pushToast(
              'warn',
              `${npc?.nameZh ?? '老友'}救急借出无息周转金 ${formatCurrency(event.amount, symbol)}`
            );
            break;
          }
          case 'FRIEND_LOAN_REPAID': {
            soundEngine.play('sell');
            const npc = pack.npcs.find((item) => item.id === event.npcId);
            const tail =
              event.remaining > 0
                ? `（尚余 ${formatCurrency(event.remaining, symbol)}）`
                : '（已结清）';
            pushToast(
              'success',
              `已向${npc?.nameZh ?? '老友'}归还 ${formatCurrency(event.amount, symbol)}${tail}`
            );
            break;
          }
          case 'EVENT_TRIGGERED': {
            soundEngine.play('event');
            break;
          }
          case 'EVENT_RESOLVED': {
            soundEngine.play(event.won === false ? 'error' : 'paper');
            setOutcomeBanner({
              eventId: event.eventId,
              outcomeTextZh: event.outcomeTextZh,
              ...(event.won === undefined ? {} : { won: event.won }),
            });
            break;
          }
          case 'PHONE_MSG_RECEIVED': {
            const isNewYear = event.message.channel === 'new_year';
            soundEngine.play(isNewYear ? 'new_year' : 'sms');
            const senderName = resolveSenderName(pack, event.message.senderId);
            if (isNewYear) {
              pushToast('success', `收到${senderName}的新春拜年信`);
            } else if (event.message.channel === 'news') {
              pushToast('info', `商讯：${event.message.titleZh ?? '市场新动向'}`);
            } else {
              pushToast('info', `随身手机新消息：${senderName}`);
            }
            break;
          }
          case 'ACT_COMPLETED': {
            soundEngine.play('chronicle');
            openedChronicleAct = event.summary.actId;
            setChronicleModalActIdState(event.summary.actId);
            break;
          }
          case 'GAME_COMPLETED': {
            if (!openedChronicleAct) {
              const summaries = engineRef.current.getState().actSummaries;
              const lastAct = summaries[summaries.length - 1];
              if (lastAct) {
                setChronicleModalActIdState(lastAct.actId);
              }
            }
            break;
          }
          case 'LIFE_UPDATED': {
            soundEngine.play('paper');
            pushToast('success', event.detailZh);
            break;
          }
          default:
            break;
        }
      }
    },
    [pack, pushToast]
  );

  const dispatch = useCallback(
    (command: GameCommand): CommandResult => {
      soundEngine.unlock();
      const engine = engineRef.current;
      const result = engine.dispatch(command);
      if (!result.ok) {
        soundEngine.play('error');
        pushToast('error', formatErrorZh(result.error));
        return result;
      }

      persistEngineState(engine);
      if (command.type === 'TRAVEL_TO') {
        setSelectedTownIdState(engine.getState().currentTownId);
      }
      handleEngineEvents(result.events);
      setRevision((r) => r + 1);
      return result;
    },
    [handleEngineEvents, pushToast]
  );

  const startTravel = useCallback(
    (targetTownId: number, strategyOverride?: RouteStrategyId): CommandResult => {
      soundEngine.unlock();
      const engine = engineRef.current;
      const state = engine.getState();
      const strategy = strategyOverride ?? selectedStrategy;

      const fail = (error: string): CommandResult => {
        soundEngine.play('error');
        pushToast('error', formatErrorZh(error));
        return { ok: false, error, events: [], state };
      };

      if (state.completed) return fail('GAME_COMPLETED');
      if (state.pendingEvent) return fail('PENDING_EVENT');
      if (pendingFlightRef.current !== null || travelTimerRef.current !== null) {
        return fail('ALREADY_ANIMATING');
      }
      if (targetTownId === state.currentTownId) return fail('SAME_TOWN');

      const preview = engine.getTravelPreview(targetTownId, strategy);
      if (!preview) return fail('UNKNOWN_TARGET');
      if (preview.blockedReason) return fail(preview.blockedReason);
      if (!preview.inRange) return fail('OUT_OF_RANGE');
      if (!preview.canAfford) return fail('INSUFFICIENT_CASH');

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const durationMs = prefersReducedMotion
        ? 150
        : Math.round(Math.min(2800, Math.max(1200, preview.estimatedDays * 180)));

      const startedAtMs = typeof performance !== 'undefined' ? performance.now() : 0;
      const anim: TravelAnimState = {
        active: true,
        fromTownId: preview.fromTownId,
        toTownId: preview.toTownId,
        strategy,
        durationMs,
        startedAtMs,
        daysSpent: preview.estimatedDays,
      };

      const flight: PendingFlight = { targetTownId, strategy, settled: false };
      pendingFlightRef.current = flight;
      soundEngine.play('travel_start');
      setTravelAnim(anim);
      setRevision((r) => r + 1);

      const completeFlight = () => {
        if (flight.settled || pendingFlightRef.current !== flight) return;
        flight.settled = true;
        pendingFlightRef.current = null;
        travelFinishRef.current = null;
        if (travelTimerRef.current !== null) {
          clearTimeout(travelTimerRef.current);
          travelTimerRef.current = null;
        }
        setTravelAnim(null);

        const activeEngine = engineRef.current;
        const res = activeEngine.dispatch({
          type: 'TRAVEL_TO',
          targetTownId: flight.targetTownId,
          strategy: flight.strategy,
        });

        if (res.ok) {
          persistEngineState(activeEngine);
          setSelectedTownIdState(activeEngine.getState().currentTownId);
          soundEngine.play('travel_arrive');
          handleEngineEvents(res.events, { skipArrivalSound: true });
        } else {
          soundEngine.play('error');
          pushToast('error', formatErrorZh(res.error));
        }
        setRevision((r) => r + 1);
      };

      travelFinishRef.current = completeFlight;
      travelTimerRef.current = setTimeout(completeFlight, durationMs);

      return { ok: true, events: [], state };
    },
    [handleEngineEvents, pushToast, selectedStrategy]
  );

  const skipTravel = useCallback(() => {
    const finish = travelFinishRef.current;
    if (!finish) return;
    finish();
  }, []);

  const startNewGame = useCallback(
    (options?: NewGameOptions) => {
      cancelTravelAnim();
      clearAllToastTimers();
      setToasts([]);
      soundEngine.unlock();
      soundEngine.play('paper');

      const nextEngine = new GameEngine(pack, options);
      engineRef.current = nextEngine;
      persistEngineState(nextEngine);

      setNeedsStartModal(false);
      setSelectedTownIdState(nextEngine.getState().currentTownId);
      setChronicleModalActIdState(null);
      setOutcomeBanner(null);
      setLoadNoticeZh(null);
      setRevision((r) => r + 1);
    },
    [cancelTravelAnim, clearAllToastTimers, pack]
  );

  const resetSave = useCallback(() => {
    cancelTravelAnim();
    clearAllToastTimers();
    setToasts([]);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(SAVE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage removal errors
    }

    const freshEngine = new GameEngine(pack);
    engineRef.current = freshEngine;

    setNeedsStartModal(true);
    setSelectedTownIdState(freshEngine.getState().currentTownId);
    setPhoneOpenState(false);
    setChronicleModalActIdState(null);
    setOutcomeBanner(null);
    setLoadNoticeZh(null);
    setRevision((r) => r + 1);
  }, [cancelTravelAnim, clearAllToastTimers, pack]);

  const toggleMute = useCallback(() => {
    const nextMuted = soundEngine.toggleMute();
    setMuted(nextMuted);
    if (!nextMuted) {
      soundEngine.unlock();
      soundEngine.play('click');
    }
    setRevision((r) => r + 1);
  }, []);

  const setSelectedTownId = useCallback((townId: number) => {
    setSelectedTownIdState(townId);
    setRevision((r) => r + 1);
  }, []);

  const setSelectedStrategy = useCallback((strategy: RouteStrategyId) => {
    setSelectedStrategyState(strategy);
    setRevision((r) => r + 1);
  }, []);

  const setActiveTab = useCallback((tab: HudTab) => {
    setActiveTabState(tab);
    setRevision((r) => r + 1);
  }, []);

  const setPhoneOpen = useCallback((open: boolean) => {
    setPhoneOpenState(open);
    setRevision((r) => r + 1);
  }, []);

  const setPhoneTab = useCallback((tab: PhoneTab) => {
    setPhoneTabState(tab);
    setRevision((r) => r + 1);
  }, []);

  const openChronicleModal = useCallback((actId: string | null) => {
    setChronicleModalActIdState(actId);
    setRevision((r) => r + 1);
  }, []);

  const dismissOutcomeBanner = useCallback(() => {
    setOutcomeBanner(null);
    setRevision((r) => r + 1);
  }, []);

  const dismissLoadNotice = useCallback(() => {
    setLoadNoticeZh(null);
    setRevision((r) => r + 1);
  }, []);

  const getTownVisibility = useCallback((townId: number): TownVisibility => {
    return engineRef.current.getTownVisibility(townId);
  }, []);

  const getTownMarketQuote = useCallback((townId: number): TownMarketView | null => {
    return engineRef.current.getTownMarketQuote(townId);
  }, []);

  const getTownCoarseIntel = useCallback((townId: number): TownCoarseIntel | null => {
    return engineRef.current.getTownCoarseIntel(townId);
  }, []);

  const getPublicNpcContacts = useCallback((): PublicNpcContactView[] => {
    return engineRef.current.getPublicNpcContacts();
  }, []);

  const getTravelPreview = useCallback(
    (targetTownId: number, strategy?: RouteStrategyId): TravelPreview | null => {
      return engineRef.current.getTravelPreview(targetTownId, strategy ?? selectedStrategy);
    },
    [selectedStrategy]
  );

  const replaceStateForDev = useCallback(
    (nextState: GameState) => {
      cancelTravelAnim();
      const nextEngine = new GameEngine(pack, nextState);
      engineRef.current = nextEngine;
      persistEngineState(nextEngine);
      setNeedsStartModal(false);
      setSelectedTownIdState(nextEngine.getState().currentTownId);
      setRevision((r) => r + 1);
    },
    [cancelTravelAnim, pack]
  );

  const exportSnapshotForDev = useCallback((): string => {
    return JSON.stringify(JSON.parse(serializeState(engineRef.current.getState())), null, 2);
  }, []);

  const state = engineRef.current.getState();
  const netWorth = engineRef.current.getNetWorth();
  const cargoWeightKg = engineRef.current.getCurrentCargoWeightKg();
  const cargoCapacityKg =
    pack.vehicles.find((item) => item.id === state.vehicleId)?.capacityKg ?? 0;
  const unreadPhoneCount = state.phoneInbox.reduce(
    (count, msg) => (msg.read ? count : count + 1),
    0
  );

  return {
    pack,
    state,
    revision,
    needsStartModal,
    isDevMode,
    muted,
    selectedTownId,
    setSelectedTownId,
    selectedStrategy,
    setSelectedStrategy,
    activeTab,
    setActiveTab,
    phoneOpen,
    setPhoneOpen,
    phoneTab,
    setPhoneTab,
    chronicleModalActId,
    openChronicleModal,
    travelAnim,
    skipTravel,
    startTravel,
    dispatch,
    startNewGame,
    resetSave,
    toggleMute,
    toasts,
    dismissToast,
    outcomeBanner,
    dismissOutcomeBanner,
    loadNoticeZh,
    dismissLoadNotice,
    netWorth,
    cargoWeightKg,
    cargoCapacityKg,
    unreadPhoneCount,
    getTownVisibility,
    getTownMarketQuote,
    getTownCoarseIntel,
    getPublicNpcContacts,
    getTravelPreview,
    replaceStateForDev,
    exportSnapshotForDev,
  };
}
