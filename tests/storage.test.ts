import { describe, expect, it } from 'vitest';
import { seedMinimalPack } from '../src/content/scenarios/_seed-minimal';
import {
  createInitialState,
  loadOrSanitizeState,
  serializeState,
} from '../src/engine';

const pack = seedMinimalPack;

function freshState(seed = 1) {
  return createInitialState(pack, { seed });
}

describe('存档序列化与降级兜底', () => {
  it('serialize -> loadOrSanitize 完整往返', () => {
    const state = freshState(77);
    state.cash = 1234.5;
    state.storyFlags.flag_a = true;
    state.routeHeat['1001:seed_fruit'] = 0.4;
    state.cargo.push({ commodityId: 'seed_fruit', qty: 2, avgUnitCost: 18, freshness: 88 });
    state.stats.totalTrips = 3;
    state.stats.totalDistanceKm = 42.5;
    state.chronicle.push({
      year: 2000,
      month: 1,
      actId: 'act_1',
      tag: 'note',
      textZh: '开张第一天',
    });
    state.life.familyLog.push({ year: 2000, month: 1, textZh: '一封家书' });
    state.visitedTownIds.push(1002);

    const loaded = loadOrSanitizeState(pack, serializeState(state));
    expect(loaded.status).toBe('ok');
    expect(loaded.state).toEqual(state);
    expect(loaded.state.saveVersion).toBe(4);
    expect(loaded.state.scenarioId).toBe(pack.id);
  });

  it('损坏 JSON 字符串 -> corrupt_reset', () => {
    const result = loadOrSanitizeState(pack, '{"saveVersion":4,"scenarioId":');
    expect(result.status).toBe('corrupt_reset');
    expect(result.messageZh).toBeTruthy();
    expect(result.state.cash).toBe(pack.economy.startingCash);
    expect(result.state.completed).toBe(false);
  });

  it('非对象输入 -> corrupt_reset', () => {
    for (const raw of [null, 42, '[]', 'true', [] as unknown]) {
      const result = loadOrSanitizeState(pack, raw);
      expect(result.status, `raw=${String(raw)}`).toBe('corrupt_reset');
    }
  });

  it('缺少核心字段 -> corrupt_reset', () => {
    const missingCash = loadOrSanitizeState(pack, {
      saveVersion: 4,
      scenarioId: pack.id,
      currentTownId: 1001,
      calendar: { year: 2000, month: 1, day: 1 },
    });
    expect(missingCash.status).toBe('corrupt_reset');

    const missingCalendar = loadOrSanitizeState(pack, {
      saveVersion: 4,
      scenarioId: pack.id,
      cash: 100,
      currentTownId: 1001,
    });
    expect(missingCalendar.status).toBe('corrupt_reset');

    const missingScenario = loadOrSanitizeState(pack, {
      saveVersion: 4,
      cash: 100,
      currentTownId: 1001,
      calendar: { year: 2000, month: 1, day: 1 },
    });
    expect(missingScenario.status).toBe('corrupt_reset');
  });

  it('旧 saveVersion -> migrated_reset 并重建初始状态', () => {
    const parsed = JSON.parse(serializeState(freshState(9))) as Record<string, unknown>;
    parsed.saveVersion = 3;
    parsed.cash = 99999;
    const result = loadOrSanitizeState(pack, parsed);
    expect(result.status).toBe('migrated_reset');
    expect(result.messageZh).toBeTruthy();
    expect(result.state.cash).toBe(pack.economy.startingCash);
    expect(result.state.saveVersion).toBe(4);
    expect(result.state.calendar.year).toBe(2000);
    expect(result.state.calendar.month).toBe(1);
  });

  it('scenarioId 不符 -> corrupt_reset', () => {
    const parsed = JSON.parse(serializeState(freshState(1))) as Record<string, unknown>;
    parsed.scenarioId = '_some-other-pack';
    const result = loadOrSanitizeState(pack, parsed);
    expect(result.status).toBe('corrupt_reset');
    expect(result.state.scenarioId).toBe(pack.id);
  });

  it('sanitize 修正 NaN/非法城镇/车辆并保证 visited 为 revealed 子集', () => {
    const raw = {
      saveVersion: 4,
      scenarioId: pack.id,
      seed: 3,
      rngState: 1,
      playerName: '  修复测试  ',
      homeTownId: 1001,
      currentTownId: 9999,
      cash: Number.NaN,
      vehicleId: 'ghost_vehicle',
      calendar: { year: 2001, month: 99, day: -3, totalDaysElapsed: -5 },
      visitedTownIds: [1002, 9999],
      revealedTownIds: [],
      cargo: [
        { commodityId: 'seed_fruit', qty: Number.NaN, avgUnitCost: 18, freshness: 100 },
        { commodityId: 'ghost_commodity', qty: 5, avgUnitCost: 1, freshness: 100 },
        { commodityId: 'seed_craft', qty: 2, avgUnitCost: Number.NaN, freshness: 999 },
      ],
      activeWeatherByZone: { jiangnan: 'ghost_weather' },
      routeHeat: { '1001:seed_fruit': Number.NaN },
      npcContacts: {
        npc_mentor: { met: true, trustScore: Number.POSITIVE_INFINITY, favorCooldownDays: -3 },
      },
      storyFlags: { flag_a: true, flag_b: 'not-a-boolean' },
      life: {
        activeTracks: ['housing', 'bogus-track'],
        partnerStatus: 'bogus-status',
        childCount: -2,
        romanceOptedOut: 'yes',
      },
      stats: {
        totalTrips: Number.NaN,
        totalDistanceKm: Number.POSITIVE_INFINITY,
        totalRevenue: -10,
        totalProfit: Number.NEGATIVE_INFINITY,
        bestTradeProfit: Number.NEGATIVE_INFINITY,
      },
      completed: 'yes',
    };

    const result = loadOrSanitizeState(pack, raw);
    expect(result.status).toBe('ok');
    const state = result.state;

    expect(state.cash).toBe(pack.economy.startingCash);
    expect(state.currentTownId).toBe(1001);
    expect(state.homeTownId).toBe(1001);
    expect(state.vehicleId).toBe(pack.economy.startingVehicleId);
    expect(state.playerName).toBe('修复测试');

    expect(state.calendar.year).toBe(2001);
    expect(state.calendar.month).toBe(12);
    expect(state.calendar.day).toBe(1);
    expect(state.calendar.season).toBe('winter');
    expect(state.calendar.totalDaysElapsed).toBe(0);
    expect(state.calendar.currentActId).toBe('act_1');
    expect(state.calendar.phoneDevice).toBe('pager_bw');

    const townIds = new Set(pack.townsGeo.map((town) => town.id));
    expect(state.visitedTownIds.every((id) => townIds.has(id))).toBe(true);
    expect(state.revealedTownIds.every((id) => townIds.has(id))).toBe(true);
    expect(state.visitedTownIds).toContain(1002);
    expect(state.visitedTownIds).toContain(1001);
    for (const id of state.visitedTownIds) {
      expect(state.revealedTownIds).toContain(id);
    }

    expect(state.cargo).toHaveLength(1);
    expect(state.cargo[0]).toEqual({
      commodityId: 'seed_craft',
      qty: 2,
      avgUnitCost: 0,
      freshness: 100,
    });

    const weatherIds = pack.weather.weathers.map((weather) => weather.id);
    for (const weatherId of Object.values(state.activeWeatherByZone)) {
      expect(weatherIds).toContain(weatherId);
    }
    expect(state.routeHeat).toEqual({});
    expect(state.npcContacts.npc_mentor.trustScore).toBe(0);
    expect(state.npcContacts.npc_mentor.favorCooldownDays).toBe(0);
    expect(state.npcContacts.npc_mentor.met).toBe(true);
    expect(state.storyFlags).toEqual({ flag_a: true });
    expect(state.life.activeTracks).toEqual(['housing']);
    expect(state.life.partnerStatus).toBe('none');
    expect(state.life.childCount).toBe(0);
    expect(state.life.ownedHousing).toEqual([]);
    expect(state.life.ownedCarIds).toEqual([]);
    expect(state.life.familyLog).toEqual([]);
    expect(state.life.romanceOptedOut).toBe(false);
    expect(state.stats.totalTrips).toBe(0);
    expect(state.stats.totalDistanceKm).toBe(0);
    expect(state.stats.totalRevenue).toBe(0);
    expect(state.stats.totalProfit).toBe(0);
    expect(state.stats.bestTradeProfit).toBe(0);
    expect(state.completed).toBe(false);
  });

  it('缺失的可选集合字段全部补齐且核心字段保留', () => {
    const result = loadOrSanitizeState(pack, {
      saveVersion: 4,
      scenarioId: pack.id,
      cash: 100,
      currentTownId: 1001,
      calendar: { year: 2000, month: 1, day: 1 },
    });
    expect(result.status).toBe('ok');
    const state = result.state;
    expect(state.cash).toBe(100);
    expect(state.cargo).toEqual([]);
    expect(state.activeShocks).toEqual([]);
    expect(state.routeHeat).toEqual({});
    expect(state.phoneInbox).toEqual([]);
    expect(state.triggeredEventIds).toEqual([]);
    expect(state.triggeredPhoneTemplateIds).toEqual([]);
    expect(state.pendingEvent).toBeNull();
    expect(state.previewedNewsTemplateId).toBeNull();
    expect(state.saveVersion).toBe(4);
    expect(Object.keys(state.npcContacts)).toEqual(pack.npcs.map((npc) => npc.id));
    expect(state.visitedTownIds).toContain(1001);
    expect(state.revealedTownIds).toContain(1001);
  });

  it('已访城镇自动补入 revealed，重复/非法 ID 被剔除', () => {
    const result = loadOrSanitizeState(pack, {
      saveVersion: 4,
      scenarioId: pack.id,
      cash: 100,
      currentTownId: 1003,
      calendar: { year: 2000, month: 1, day: 1 },
      visitedTownIds: [1003, 1003, 77777],
      revealedTownIds: [1002, 77777],
    });
    expect(result.status).toBe('ok');
    const state = result.state;
    expect(state.visitedTownIds).not.toContain(77777);
    expect(state.revealedTownIds).not.toContain(77777);
    expect(state.visitedTownIds).toContain(1003);
    expect(state.revealedTownIds).toContain(1002);
    expect(state.revealedTownIds).toContain(1003);
    for (const id of state.visitedTownIds) {
      expect(state.revealedTownIds).toContain(id);
    }
  });
});
