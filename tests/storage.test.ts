import { describe, expect, it } from 'vitest';
import { seedMinimalPack } from '../src/content/scenarios/_seed-minimal';
import {
  GameEngine,
  createInitialState,
  loadOrSanitizeState,
  serializeState,
} from '../src/engine';
import { advanceDays } from '../src/engine/calendar';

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
    expect(state.visitedTownIds).toHaveLength(1);
    expect(state.visitedTownIds).toContain(1003);
    expect(state.revealedTownIds).toContain(1002);
    expect(state.revealedTownIds).toContain(1003);
    for (const id of state.visitedTownIds) {
      expect(state.revealedTownIds).toContain(id);
    }
  });

  it('version 前置：旧 v3 缺字段 migrated，纯垃圾对象 corrupt', () => {
    expect(loadOrSanitizeState(pack, { saveVersion: 3 }).status).toBe('migrated_reset');
    expect(
      loadOrSanitizeState(pack, { saveVersion: 2, scenarioId: 'other-pack' }).status
    ).toBe('migrated_reset');
    expect(
      loadOrSanitizeState(pack, {
        saveVersion: '3',
        scenarioId: pack.id,
        cash: 100,
        currentTownId: 1001,
        calendar: {},
      }).status
    ).toBe('migrated_reset');
    expect(loadOrSanitizeState(pack, {}).status).toBe('corrupt_reset');
    expect(loadOrSanitizeState(pack, { foo: 'bar' }).status).toBe('corrupt_reset');
    expect(loadOrSanitizeState(pack, { saveVersion: '3' }).status).toBe('corrupt_reset');
    expect(loadOrSanitizeState(pack, { saveVersion: Number.NaN }).status).toBe('corrupt_reset');
  });

  it('currentTownId 缺失于 visited 时补入，读档后可直接查报价', () => {
    const result = loadOrSanitizeState(pack, {
      saveVersion: 4,
      scenarioId: pack.id,
      seed: 2,
      cash: 200,
      currentTownId: 1003,
      calendar: { year: 2000, month: 1, day: 1 },
      visitedTownIds: [],
      revealedTownIds: [],
    });
    expect(result.status).toBe('ok');
    expect(result.state.visitedTownIds).toContain(1003);
    const engine = new GameEngine(pack, result.state);
    expect(engine.getTownMarketQuote(1003)).not.toBeNull();
    expect(engine.getTownVisibility(1003)).toBe('visited');
  });

  it('缺失/锁死的后期 NPC 条目按读档年份校正 met', () => {
    const latePack = structuredClone(pack);
    const lateNpc = structuredClone(latePack.npcs[0]);
    lateNpc.id = 'npc_late';
    lateNpc.introYear = 2002;
    latePack.npcs.push(lateNpc);

    const missing = loadOrSanitizeState(latePack, {
      saveVersion: 4,
      scenarioId: latePack.id,
      cash: 100,
      currentTownId: 1001,
      calendar: { year: 2003, month: 1, day: 1 },
    });
    expect(missing.status).toBe('ok');
    expect(missing.state.npcContacts.npc_late.met).toBe(true);
    expect(missing.state.npcContacts.npc_mentor.met).toBe(true);

    const locked = loadOrSanitizeState(latePack, {
      saveVersion: 4,
      scenarioId: latePack.id,
      cash: 100,
      currentTownId: 1001,
      calendar: { year: 2003, month: 1, day: 1 },
      npcContacts: {
        npc_late: { met: false, trustScore: 0 },
        npc_mentor: { met: false, trustScore: 0 },
      },
    });
    expect(locked.status).toBe('ok');
    expect(locked.state.npcContacts.npc_late.met).toBe(true);
    expect(locked.state.npcContacts.npc_mentor.met).toBe(true);
  });

  it('合法 phoneInbox/actSummaries/pendingEvent/townStocks 原样保留', () => {
    const state = freshState(3);
    advanceDays(pack, state, 2159);
    advanceDays(pack, state, 1);
    expect(state.completed).toBe(true);
    expect(state.actSummaries).toHaveLength(1);

    const message = {
      uid: 'msg_restore_test',
      templateId: 'msg_new_year_hello',
      channel: 'new_year' as const,
      senderId: 'system_press',
      sentAt: { year: 2005, month: 2, day: 1 },
      titleZh: '新春问候',
      bodyZh: '测试正文',
      read: false,
    };
    state.phoneInbox.push(message);
    state.pendingEvent = {
      kind: 'event',
      eventId: 'evt_market_gossip',
      titleZh: '茶摊上听来的行情',
      bodyZh: '测试事件正文',
      speakerId: 'cameo_guest',
      choices: [{ index: 0, labelZh: '仔细打听清楚', hasRisk: false }],
    };
    state.townStocks = {
      1001: { seed_fruit: 5 },
      1002: { ghost_commodity: 3 },
      9999: { seed_fruit: 9 },
    };

    const loaded = loadOrSanitizeState(pack, serializeState(state));
    expect(loaded.status).toBe('ok');
    expect(loaded.state.phoneInbox).toEqual(state.phoneInbox);
    expect(loaded.state.phoneInbox.some((item) => item.uid === 'msg_restore_test')).toBe(true);
    expect(loaded.state.actSummaries).toEqual(state.actSummaries);
    expect(loaded.state.pendingEvent).toEqual(state.pendingEvent);
    expect(loaded.state.townStocks).toEqual({ 1001: { seed_fruit: 5 } });
  });

  it('非法 phoneInbox/actSummaries/pendingEvent 被逐字段剔除或兜底', () => {
    const loaded = loadOrSanitizeState(pack, {
      saveVersion: 4,
      scenarioId: pack.id,
      cash: 100,
      currentTownId: 1001,
      calendar: { year: 2000, month: 1, day: 1 },
      phoneInbox: [
        { uid: 1 },
        { uid: 'bad_channel', templateId: 't', channel: 'bogus', bodyZh: 'b' },
        {
          uid: 'ok_msg',
          templateId: 't',
          channel: 'friend_dm',
          bodyZh: '正文',
          read: true,
        },
      ],
      actSummaries: [null, { actId: 5 }, { actId: 'act_1' }],
      pendingEvent: { kind: 'event', eventId: 1 },
    });
    expect(loaded.status).toBe('ok');
    expect(loaded.state.phoneInbox).toHaveLength(1);
    expect(loaded.state.phoneInbox[0]).toMatchObject({
      uid: 'ok_msg',
      channel: 'friend_dm',
      senderId: '',
      bodyZh: '正文',
      read: true,
      sentAt: { year: 2000, month: 1, day: 1 },
    });
    expect(loaded.state.actSummaries).toHaveLength(1);
    expect(loaded.state.actSummaries[0]).toMatchObject({
      actId: 'act_1',
      titleZh: '',
      startYear: 2000,
      endYear: 2000,
    });
    expect(loaded.state.pendingEvent).toBeNull();
  });

  it('pendingEvent 引用已从剧本移除的 eventId 或越界选项时会被清空防卡死', () => {
    const missingEvent = loadOrSanitizeState(pack, {
      saveVersion: 4,
      scenarioId: pack.id,
      cash: 100,
      currentTownId: 1001,
      calendar: { year: 2000, month: 1, day: 1 },
      pendingEvent: {
        kind: 'event',
        eventId: 'evt_removed_from_pack',
        titleZh: '已删除事件',
        bodyZh: '正文',
        choices: [{ index: 0, labelZh: '确定', hasRisk: false }],
      },
    });
    expect(missingEvent.status).toBe('ok');
    expect(missingEvent.state.pendingEvent).toBeNull();

    const outOfRangeChoice = loadOrSanitizeState(pack, {
      saveVersion: 4,
      scenarioId: pack.id,
      cash: 100,
      currentTownId: 1001,
      calendar: { year: 2000, month: 1, day: 1 },
      pendingEvent: {
        kind: 'event',
        eventId: 'evt_market_gossip',
        titleZh: '选项越界事件',
        bodyZh: '正文',
        choices: [{ index: 99, labelZh: '不存在的选项', hasRisk: false }],
      },
    });
    expect(outOfRangeChoice.status).toBe('ok');
    expect(outOfRangeChoice.state.pendingEvent).toBeNull();
  });
});
