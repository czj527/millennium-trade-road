import { seedMinimalPack } from './content/scenarios/_seed-minimal';
import { GameEngine } from './engine';

const engine = new GameEngine(seedMinimalPack, { seed: 1 });
const state = engine.getState();

console.log(
  `[Phase 0A] ${seedMinimalPack.titleZh} | ${state.calendar.year} 年 ${state.calendar.month} 月 | 现金 ${state.cash} | 载具 ${state.vehicleId}`
);
