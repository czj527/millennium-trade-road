import { PHASE_A } from './balance';
import { routeDurationMs } from './economy';
import {
  createInitialRocketState,
  createInitialRoomState,
  createInitialStocksState,
} from './phaseB';
import type { GameState } from './types';

export function createInitialState(now = Date.now()): GameState {
  return {
    schemaVersion: 3,
    cash: PHASE_A.initialCash,
    lifetimeNet: 0,
    simTimeMs: 0,
    lastTickAt: now,
    deliveries: 0,
    progression: {
      shuttleUnlocked: false,
      shuttlePurchased: false,
      loopUnlocked: false,
      loopPurchased: false,
    },
    factory: {
      built: false,
      progressMs: 0,
      batches: 0,
      lifetimeNet: 0,
    },
    vehicle: {
      id: 'night-runner-01',
      tier: 'trike',
      pendingTier: null,
      status: 'docked',
      currentCity: 'alley',
      previousCity: null,
      route: { from: 'alley', to: 'tidal', goodId: 'tea-base', autoCruise: false },
      autopilot: null,
      progressMs: 0,
      durationMs: routeDurationMs('trike', 'alley', 'tidal'),
      arrivingMs: 0,
      cargoGoodId: null,
      cargoQuantity: 0,
      cargoCost: 0,
      cargoUnitPrice: 0,
      lockedProfit: 0,
      lastDeliveryNet: 0,
      lastDeliveryCity: null,
      lastDeliveryAtMs: 0,
      deliveries: 0,
    },
    saturation: {},
    marketTip: null,
    stocks: createInitialStocksState(),
    room: createInitialRoomState(),
    rocket: createInitialRocketState(),
    feed: [{ id: 1, atMs: 0, kind: 'system', text: '车队停靠巷口批发城，点击地图选择目的地装货发车。' }],
    nextId: 2,
  };
}
