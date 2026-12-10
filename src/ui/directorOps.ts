/**
 * 导演调试辅助操作（仅供 `/?dev=1` 导演抽屉与 `/studio.html` 预演复用）。
 *
 * - 零修改 `src/engine/` 与 `src/types/`；所有状态修改都基于 `serializeState` 克隆并经
 *   `loadOrSanitizeState` 校验（`SAVE_VERSION = 4`）。
 * - 严禁在非 `dev=1` 正式玩家界面中调用本文件。
 */

import { buildActSummary } from '../engine/chronicle';
import { renderTemplate } from '../engine/npcContacts';
import { loadOrSanitizeState, serializeState } from '../engine/storage';
import type { SeasonId } from '../types/dsl';
import type { GameEventDef, MajorNpcDef, PhoneMessageTemplateDef, ScenarioPack } from '../types/scenario';
import type { ActSummaryRecord, GameState, PendingEventState } from '../types/state';
import type { TexturePresetId } from '../styles/eraFilters';

export interface DirectorEraConfig {
  enabled: boolean;
  /** null 表示跟随游戏内当前年份；2000..2020 表示强行预览该年份显影滤镜 */
  yearOverride: number | null;
  texturePreset: TexturePresetId;
  memoryWarmth: boolean;
  intensity: number;
}

export const DEFAULT_DIRECTOR_ERA_CONFIG: DirectorEraConfig = {
  enabled: true,
  yearOverride: null,
  texturePreset: 'atlas',
  memoryWarmth: false,
  intensity: 0.45,
};

export function seasonForMonth(month: number): SeasonId {
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  if (month >= 9 && month <= 11) return 'autumn';
  return 'winter';
}

export function buildPendingFromGameEvent(
  pack: ScenarioPack,
  state: GameState,
  event: GameEventDef,
  kind: 'event' | 'companion'
): PendingEventState {
  return {
    kind,
    eventId: event.id,
    titleZh: renderTemplate(pack, state, event.titleZh),
    bodyZh: renderTemplate(pack, state, event.bodyZh),
    ...(event.speakerId ? { speakerId: event.speakerId } : {}),
    choices: event.choices.map((choice, index) => ({
      index,
      labelZh: renderTemplate(pack, state, choice.labelZh),
      ...(choice.costHintZh ? { costHintZh: choice.costHintZh } : {}),
      hasRisk: choice.riskOutcome !== undefined,
    })),
  };
}

export function buildPendingFromNpcArc(
  pack: ScenarioPack,
  state: GameState,
  npc: MajorNpcDef,
  arcId: string
): PendingEventState | null {
  const arc = npc.arcNodes.find((item) => item.id === arcId);
  if (!arc) return null;
  return {
    kind: 'npc_arc',
    eventId: arc.id,
    npcId: npc.id,
    speakerId: npc.id,
    titleZh: `${npc.nameZh} · 故人照面`,
    bodyZh: renderTemplate(pack, state, arc.dialogueZh),
    choices: arc.choices.map((choice, index) => ({
      index,
      labelZh: renderTemplate(pack, state, choice.labelZh),
      hasRisk: false,
    })),
  };
}

export function mutateStateSnapshot(
  pack: ScenarioPack,
  current: Readonly<GameState>,
  mutator: (draft: GameState) => void
): GameState {
  const cloned = JSON.parse(serializeState(current)) as GameState;
  mutator(cloned);
  const loaded = loadOrSanitizeState(pack, JSON.stringify(cloned));
  return loaded.state;
}

export function applyDateJump(draft: GameState, pack: ScenarioPack, year: number, month: number): void {
  const safeYear = Math.min(pack.eraTimeline.endYear, Math.max(pack.eraTimeline.startYear, Math.round(year)));
  const safeMonth = Math.min(12, Math.max(1, Math.round(month)));
  const act =
    pack.eraTimeline.acts.find((item) => safeYear >= item.startYear && safeYear <= item.endYear) ??
    pack.eraTimeline.acts[0];
  draft.calendar.year = safeYear;
  draft.calendar.month = safeMonth;
  draft.calendar.day = 1;
  draft.calendar.season = seasonForMonth(safeMonth);
  if (act) {
    draft.calendar.currentActId = act.id;
    draft.calendar.phoneDevice = act.phoneDevice;
  }
  draft.completed = false;
  for (const npc of pack.npcs) {
    const existing = draft.npcContacts[npc.id];
    if (existing) {
      existing.met = npc.introYear <= safeYear;
    }
  }
}

export function pushPhoneTemplateForDev(
  draft: GameState,
  pack: ScenarioPack,
  template: PhoneMessageTemplateDef
): void {
  const uid = `dev_${template.id}_${Date.now().toString(36)}`;
  draft.phoneInbox.unshift({
    uid,
    templateId: template.id,
    channel: template.channel,
    senderId: template.senderId,
    sentAt: {
      year: draft.calendar.year,
      month: draft.calendar.month,
      day: draft.calendar.day,
    },
    ...(template.titleZh ? { titleZh: renderTemplate(pack, draft, template.titleZh) } : {}),
    bodyZh: renderTemplate(pack, draft, template.bodyZh),
    read: false,
  });
}

export function ensureActSummaryPreview(
  draft: GameState,
  pack: ScenarioPack,
  actId: string
): ActSummaryRecord | null {
  const act = pack.eraTimeline.acts.find((item) => item.id === actId) ?? pack.eraTimeline.acts[0];
  if (!act) return null;
  const preview = buildActSummary(pack, draft, act);
  const idx = draft.actSummaries.findIndex((item) => item.actId === act.id);
  if (idx >= 0) draft.actSummaries[idx] = preview;
  else draft.actSummaries.push(preview);
  return preview;
}

export function exportPrettySnapshot(state: Readonly<GameState>): string {
  return JSON.stringify(JSON.parse(serializeState(state)), null, 2);
}

export function importStateSnapshot(
  pack: ScenarioPack,
  rawJson: string
): { ok: boolean; state?: GameState; messageZh: string } {
  const trimmed = rawJson.trim();
  if (!trimmed) {
    return { ok: false, messageZh: '请先粘贴存档 JSON 快照。' };
  }
  try {
    JSON.parse(trimmed);
  } catch (err) {
    return { ok: false, messageZh: `JSON 解析失败：${(err as Error).message}` };
  }
  const result = loadOrSanitizeState(pack, trimmed);
  if (result.status !== 'ok') {
    return {
      ok: false,
      messageZh: result.messageZh ?? `存档校验未通过（status=${result.status}）。`,
    };
  }
  return { ok: true, state: result.state, messageZh: '快照已导入并重建引擎状态。' };
}
