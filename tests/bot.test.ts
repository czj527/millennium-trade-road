import { describe, expect, it } from 'vitest';
import { seedMinimalPack } from '../src/content/scenarios/_seed-minimal';
import { runHeadlessBot } from '../src/engine';

const SEEDS = Array.from({ length: 20 }, (_, index) => index + 1);

describe('无头 Bot：20 个随机种子完整跑通第一幕', () => {
  it.each(SEEDS)(
    'seed %i：completed、单幕纪事、零人生支线触碰且净值超过起始现金',
    (seed) => {
      const summary = runHeadlessBot(seedMinimalPack, seed);
      expect(summary.seed).toBe(seed);
      expect(summary.scenarioId).toBe('_seed-minimal');
      expect(summary.completed).toBe(true);
      expect(summary.finalYear).toBe(2005);
      expect(summary.finalMonth).toBe(12);
      expect(summary.actSummariesCount).toBe(1);
      expect(summary.lifeTracksTouched).toBe(false);
      expect(summary.finalNetWorth).toBeGreaterThan(seedMinimalPack.economy.startingCash);
      expect(summary.finalCash).toBeGreaterThan(0);
      expect(summary.totalTrips).toBeGreaterThan(0);
      expect(['veh_pack', 'veh_van']).toContain(summary.finalVehicleId);
    },
    60_000
  );

  it('同 seed 的 Bot 结果完全确定', () => {
    const first = runHeadlessBot(seedMinimalPack, 7);
    const second = runHeadlessBot(seedMinimalPack, 7);
    expect(second).toEqual(first);
  }, 60_000);

  it('无老友借款的 seed 事件计数为 0', () => {
    const summary = runHeadlessBot(seedMinimalPack, 4);
    expect(summary.completed).toBe(true);
    expect(summary.friendLoansTriggered).toBe(0);
  }, 60_000);

  it('强制低现金空仓赶路时老友借款按事件计数且不清零', () => {
    const loanPack = structuredClone(seedMinimalPack);
    loanPack.economy.startingCash = 1;
    for (const vehicle of loanPack.vehicles) {
      vehicle.fixedDispatchCost = 0;
      vehicle.farePerKm = 0;
    }
    const summary = runHeadlessBot(loanPack, 1, { maxSteps: 40 });
    expect(summary.totalTrips).toBeGreaterThan(0);
    expect(summary.friendLoansTriggered).toBeGreaterThanOrEqual(1);
  }, 60_000);
});
