import type React from 'react';
import { useState } from 'react';
import { computeTrustTier } from '../../engine';
import {
  ERA_KEYFRAMES,
  ERA_MAX_YEAR,
  ERA_MIN_YEAR,
  TEXTURE_PRESETS,
  type TexturePresetId,
} from '../../styles/eraFilters';
import type { GameController } from '../contracts';
import { formatTrustTierZh } from '../contracts';
import {
  applyDateJump,
  buildPendingFromGameEvent,
  buildPendingFromNpcArc,
  ensureActSummaryPreview,
  importStateSnapshot,
  mutateStateSnapshot,
  pushPhoneTemplateForDev,
  type DirectorEraConfig,
} from '../directorOps';
import { GameIcon } from './Icons';

export interface DirectorDrawerProps {
  open: boolean;
  onClose: () => void;
  controller: GameController;
  eraConfig: DirectorEraConfig;
  onEraConfigChange: (next: DirectorEraConfig) => void;
}

const SEASON_MONTHS: ReadonlyArray<{ label: string; month: number }> = [
  { label: '春·4月', month: 4 },
  { label: '夏·7月', month: 7 },
  { label: '秋·10月', month: 10 },
  { label: '冬·1月', month: 1 },
];

export const DirectorDrawer: React.FC<DirectorDrawerProps> = ({
  open,
  onClose,
  controller,
  eraConfig,
  onEraConfigChange,
}) => {
  const { pack, state, replaceStateForDev, exportSnapshotForDev, setPhoneOpen, openChronicleModal } =
    controller;

  const [targetTownId, setTargetTownId] = useState<number>(() => state.currentTownId);
  const [cashInput, setCashInput] = useState<string>('5000');
  const [selectedEventKey, setSelectedEventKey] = useState<string>(() => {
    if (pack.events[0]) return `event:${pack.events[0].id}`;
    if (pack.lifeTracks.companionEncounters[0]) {
      return `companion:${pack.lifeTracks.companionEncounters[0].id}`;
    }
    const firstNpc = pack.npcs.find((n) => n.arcNodes.length > 0);
    return firstNpc ? `npc_arc:${firstNpc.id}:${firstNpc.arcNodes[0].id}` : '';
  });
  const [selectedPhoneId, setSelectedPhoneId] = useState<string>(() => pack.phoneFeed[0]?.id ?? '');
  const [selectedActId, setSelectedActId] = useState<string>(() => pack.eraTimeline.acts[0]?.id ?? '');
  const [snapshotText, setSnapshotText] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  if (!open) return null;

  const activePreviewYear = eraConfig.yearOverride ?? state.calendar.year;

  const flash = (text: string, isError = false) => setStatusMsg({ text, isError });

  const handleJumpDate = (year: number, month: number) => {
    const next = mutateStateSnapshot(pack, state, (draft) => {
      applyDateJump(draft, pack, year, month);
    });
    replaceStateForDev(next);
    flash(`已跳转至 ${next.calendar.year} 年 ${next.calendar.month} 月（${next.calendar.season}）。`);
  };

  const handleTeleport = () => {
    const town = pack.townsGeo.find((t) => t.id === targetTownId);
    if (!town) return;
    const next = mutateStateSnapshot(pack, state, (draft) => {
      draft.currentTownId = town.id;
      if (!draft.visitedTownIds.includes(town.id)) draft.visitedTownIds.push(town.id);
      if (!draft.revealedTownIds.includes(town.id)) draft.revealedTownIds.push(town.id);
    });
    replaceStateForDev(next);
    flash(`已瞬移至 ${town.nameZh}。`);
  };

  const handleRevealAll = () => {
    const next = mutateStateSnapshot(pack, state, (draft) => {
      const allIds = pack.townsGeo.map((t) => t.id);
      draft.revealedTownIds = [...allIds];
      draft.visitedTownIds = [...allIds];
    });
    replaceStateForDev(next);
    flash(`已点亮全部 ${pack.townsGeo.length} 座城镇报价。`);
  };

  const handleResetFog = () => {
    const next = mutateStateSnapshot(pack, state, (draft) => {
      const keep = [...new Set([draft.homeTownId, draft.currentTownId])];
      draft.visitedTownIds = [...keep];
      draft.revealedTownIds = [...keep];
    });
    replaceStateForDev(next);
    flash('已重置迷雾，仅保留老家与当前城镇。');
  };

  const handleCashDelta = (mode: 'add' | 'set', amount: number) => {
    const next = mutateStateSnapshot(pack, state, (draft) => {
      draft.cash = Math.max(0, mode === 'add' ? draft.cash + amount : amount);
    });
    replaceStateForDev(next);
    flash(`当前现金已设为 ${pack.economy.currencySymbol}${Math.round(next.cash)}。`);
  };

  const handleSetVehicle = (vehicleId: string) => {
    const veh = pack.vehicles.find((v) => v.id === vehicleId);
    if (!veh) return;
    const next = mutateStateSnapshot(pack, state, (draft) => {
      draft.vehicleId = veh.id;
    });
    replaceStateForDev(next);
    flash(`载具已切换为 ${veh.nameZh}。`);
  };

  const handleNpcTrust = (npcId: string, score: number, clearCooldown = false) => {
    const next = mutateStateSnapshot(pack, state, (draft) => {
      const curr = draft.npcContacts[npcId] ?? {
        npcId,
        met: true,
        trustScore: 0,
        favorCooldownDays: 0,
        triggeredArcNodeIds: [],
        friendLoanBalance: 0,
      };
      curr.met = true;
      curr.trustScore = Math.max(0, Math.min(100, Math.round(score)));
      if (clearCooldown) curr.favorCooldownDays = 0;
      draft.npcContacts[npcId] = curr;
    });
    replaceStateForDev(next);
    const tier = computeTrustTier(score, pack.economy.trustThresholds);
    flash(`已更新 ${npcId} 调试好感为 ${score}（${formatTrustTierZh(tier)}）${clearCooldown ? '并清冷却' : ''}。`);
  };

  const handleTriggerEvent = () => {
    if (!selectedEventKey) return;
    const [kind, a, b] = selectedEventKey.split(':');
    let okTitle = '';
    const next = mutateStateSnapshot(pack, state, (draft) => {
      if (kind === 'event') {
        const ev = pack.events.find((item) => item.id === a);
        if (ev) {
          draft.pendingEvent = buildPendingFromGameEvent(pack, draft, ev, 'event');
          okTitle = ev.titleZh;
        }
      } else if (kind === 'companion') {
        const ev = pack.lifeTracks.companionEncounters.find((item) => item.id === a);
        if (ev) {
          draft.pendingEvent = buildPendingFromGameEvent(pack, draft, ev, 'companion');
          okTitle = ev.titleZh;
        }
      } else if (kind === 'npc_arc') {
        const npc = pack.npcs.find((item) => item.id === a);
        if (npc && b) {
          const pending = buildPendingFromNpcArc(pack, draft, npc, b);
          if (pending) {
            draft.pendingEvent = pending;
            okTitle = `${npc.nameZh}/${b}`;
          }
        }
      }
    });
    if (!okTitle) {
      flash('未找到选中的事件定义。', true);
      return;
    }
    replaceStateForDev(next);
    flash(`已强行触发弹窗：${okTitle}`);
  };

  const handlePushPhone = () => {
    const tpl = pack.phoneFeed.find((item) => item.id === selectedPhoneId);
    if (!tpl) return;
    const next = mutateStateSnapshot(pack, state, (draft) => {
      pushPhoneTemplateForDev(draft, pack, tpl);
    });
    replaceStateForDev(next);
    setPhoneOpen(true);
    flash(`已向随身机推送模板 ${tpl.id}。`);
  };

  const handlePreviewChronicle = () => {
    let actTitle = '';
    const next = mutateStateSnapshot(pack, state, (draft) => {
      const summary = ensureActSummaryPreview(draft, pack, selectedActId);
      if (summary) actTitle = summary.titleZh;
    });
    if (!actTitle) return;
    replaceStateForDev(next);
    openChronicleModal(selectedActId);
    flash(`已生成并打开纪事预览：${actTitle}`);
  };

  const handleExportSnapshot = async () => {
    const json = exportSnapshotForDev();
    setSnapshotText(json);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(json);
        flash('已导出存档 JSON 并复制到剪贴板。');
        return;
      }
    } catch {
      // Fall back to visible textarea
    }
    flash('已导出到下方文本框，请全选复制。');
  };

  const handleImportSnapshot = () => {
    const result = importStateSnapshot(pack, snapshotText);
    if (!result.ok || !result.state) {
      flash(result.messageZh, true);
      return;
    }
    replaceStateForDev(result.state);
    flash(result.messageZh);
  };

  return (
    <aside className="mtr-director" aria-label="导演调试抽屉" data-testid="director-drawer">
      <div className="mtr-director__head">
        <div className="mtr-director__title-wrap">
          <h2 className="mtr-director__title">导演调试台</h2>
          <span className="mtr-director__sub">
            仅 ?dev=1 可见 · {pack.id} · 第 {state.calendar.year}-{state.calendar.month} 月
          </span>
        </div>
        <div className="mtr-director__head-actions">
          <a
            href="/studio.html"
            target="_blank"
            rel="noopener noreferrer"
            className="mtr-director__studio-link"
          >
            审阅台 ↗
          </a>
          <button
            type="button"
            className="mtr-director__close"
            onClick={onClose}
            aria-label="收起导演调试台"
          >
            <GameIcon id="close" size={14} />
          </button>
        </div>
      </div>

      <div className="mtr-director__body">
        {statusMsg && (
          <div
            className={`mtr-director__status ${statusMsg.isError ? 'mtr-director__status--err' : ''}`}
            role="status"
          >
            {statusMsg.text}
          </div>
        )}

        {/* 1. 时间与显影滤镜 */}
        <section className="mtr-director__section" aria-label="时间与显影滤镜">
          <div className="mtr-director__section-head">
            <span>时间与显影滤镜</span>
            <span className="mtr-tabular">
              {eraConfig.yearOverride ? `滤镜覆写 ${eraConfig.yearOverride}` : `跟随 ${state.calendar.year}`}
            </span>
          </div>
          <div className="mtr-director__row">
            {SEASON_MONTHS.map((s) => (
              <button
                key={s.month}
                type="button"
                className="mtr-director__btn"
                onClick={() => handleJumpDate(state.calendar.year, s.month)}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="mtr-director__row">
            <label className="mtr-director__field">
              <span>剧本年份（{pack.eraTimeline.startYear}–{pack.eraTimeline.endYear}）</span>
              <select
                className="mtr-director__select"
                value={state.calendar.year}
                onChange={(e) => handleJumpDate(Number(e.target.value), state.calendar.month)}
              >
                {Array.from(
                  { length: pack.eraTimeline.endYear - pack.eraTimeline.startYear + 1 },
                  (_, i) => pack.eraTimeline.startYear + i
                ).map((y) => (
                  <option key={y} value={y}>
                    {y} 年
                  </option>
                ))}
              </select>
            </label>
            <label className="mtr-director__field">
              <span>压纹质感预设</span>
              <select
                className="mtr-director__select"
                value={eraConfig.texturePreset}
                onChange={(e) =>
                  onEraConfigChange({
                    ...eraConfig,
                    enabled: e.target.value !== 'raw',
                    texturePreset: e.target.value as TexturePresetId,
                  })
                }
              >
                {TEXTURE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.labelZh}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="mtr-director__field">
            <span>实时滤镜年份预览：{activePreviewYear} 年（可跨出种子包年份试 2000–2020）</span>
            <input
              type="range"
              className="mtr-director__range"
              min={ERA_MIN_YEAR}
              max={ERA_MAX_YEAR}
              step={1}
              value={activePreviewYear}
              onChange={(e) =>
                onEraConfigChange({ ...eraConfig, enabled: true, yearOverride: Number(e.target.value) })
              }
            />
          </label>
          <div className="mtr-director__row">
            {ERA_KEYFRAMES.map((kf) => (
              <button
                key={kf.id}
                type="button"
                className="mtr-director__btn"
                onClick={() =>
                  onEraConfigChange({ ...eraConfig, enabled: true, yearOverride: kf.anchorYear, intensity: 0.9 })
                }
              >
                {kf.anchorYear}
              </button>
            ))}
            <button
              type="button"
              className="mtr-director__btn"
              onClick={() => onEraConfigChange({ ...eraConfig, yearOverride: null, intensity: 0.45 })}
            >
              还原跟随
            </button>
          </div>
          <label className="mtr-director__check">
            <input
              type="checkbox"
              checked={eraConfig.memoryWarmth}
              onChange={(e) => onEraConfigChange({ ...eraConfig, memoryWarmth: e.target.checked })}
            />
            <span>叠加「回忆回暖」（拉回一丝 2000 暖青胶片味）</span>
          </label>
        </section>

        {/* 2. 地图与迷雾 */}
        <section className="mtr-director__section" aria-label="地图与迷雾">
          <div className="mtr-director__section-head">
            <span>地图与迷雾</span>
            <span className="mtr-tabular">
              已访 {state.visitedTownIds.length} / {pack.townsGeo.length}
            </span>
          </div>
          <div className="mtr-director__row">
            <select
              className="mtr-director__select"
              aria-label="选择瞬移目标城镇"
              style={{ flex: 1 }}
              value={targetTownId}
              onChange={(e) => setTargetTownId(Number(e.target.value))}
            >
              {pack.townsGeo.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nameZh} ({t.belt})
                </option>
              ))}
            </select>
            <button type="button" className="mtr-director__btn mtr-director__btn--primary" onClick={handleTeleport}>
              瞬移
            </button>
          </div>
          <div className="mtr-director__grid-2">
            <button type="button" className="mtr-director__btn" onClick={handleRevealAll}>
              开全图迷雾
            </button>
            <button type="button" className="mtr-director__btn" onClick={handleResetFog}>
              还原迷雾
            </button>
          </div>
        </section>

        {/* 3. 资金与载具 */}
        <section className="mtr-director__section" aria-label="资金与载具">
          <div className="mtr-director__section-head">
            <span>资金与载具</span>
            <span className="mtr-tabular">
              {pack.economy.currencySymbol}
              {Math.round(state.cash)}
            </span>
          </div>
          <div className="mtr-director__row">
            <button type="button" className="mtr-director__btn" onClick={() => handleCashDelta('add', 1000)}>
              +1,000
            </button>
            <button type="button" className="mtr-director__btn" onClick={() => handleCashDelta('add', 10000)}>
              +10,000
            </button>
            <input
              type="number"
              className="mtr-director__input"
              style={{ width: 88, flex: 'none' }}
              aria-label="设定现金额度"
              value={cashInput}
              onChange={(e) => setCashInput(e.target.value)}
            />
            <button
              type="button"
              className="mtr-director__btn"
              onClick={() => handleCashDelta('set', Number(cashInput) || 0)}
            >
              设定
            </button>
          </div>
          <label className="mtr-director__field">
            <span>直接切换载具</span>
            <select
              className="mtr-director__select"
              value={state.vehicleId}
              onChange={(e) => handleSetVehicle(e.target.value)}
            >
              {pack.vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nameZh}（{v.capacityKg}kg / {v.maxRangeKm}km）
                </option>
              ))}
            </select>
          </label>
        </section>

        {/* 4. 隐性人脉调试 */}
        <section className="mtr-director__section" aria-label="隐性人脉调试">
          <div className="mtr-director__section-head">
            <span>人脉交情调试</span>
            <span className="mtr-director__privacy-tag">正式 UI 永不透出数值</span>
          </div>
          {pack.npcs.map((npc) => {
            const contact = state.npcContacts[npc.id];
            const score = contact?.trustScore ?? 0;
            const tier = computeTrustTier(score, pack.economy.trustThresholds);
            const cooldown = contact?.favorCooldownDays ?? 0;
            return (
              <div key={npc.id} className="mtr-director__npc-card">
                <div className="mtr-director__npc-top">
                  <strong>{npc.nameZh}</strong>
                  <span className="mtr-tabular">
                    {formatTrustTierZh(tier)}（内部 {score}）{cooldown > 0 ? ` · 冷却 ${cooldown}天` : ''}
                  </span>
                </div>
                <input
                  type="range"
                  className="mtr-director__range"
                  aria-label={`${npc.nameZh} 调试好感`}
                  min={0}
                  max={100}
                  step={5}
                  value={score}
                  onChange={(e) => handleNpcTrust(npc.id, Number(e.target.value))}
                />
                <div className="mtr-director__row">
                  <button
                    type="button"
                    className="mtr-director__btn"
                    onClick={() => handleNpcTrust(npc.id, pack.economy.trustThresholds.trusted, true)}
                  >
                    拉满人情并清冷却
                  </button>
                </div>
              </div>
            );
          })}
        </section>

        {/* 5. 强行触发事件 / 短信 / 纪事 */}
        <section className="mtr-director__section" aria-label="强行触发叙事内容">
          <div className="mtr-director__section-head">
            <span>强制触发事件 / 短信 / 纪事</span>
          </div>
          <div className="mtr-director__row">
            <select
              className="mtr-director__select"
              aria-label="选择要触发的事件"
              style={{ flex: 1 }}
              value={selectedEventKey}
              onChange={(e) => setSelectedEventKey(e.target.value)}
            >
              {pack.events.map((ev) => (
                <option key={`event:${ev.id}`} value={`event:${ev.id}`}>
                  [事件] {ev.titleZh} ({ev.id})
                </option>
              ))}
              {pack.lifeTracks.companionEncounters.map((ev) => (
                <option key={`companion:${ev.id}`} value={`companion:${ev.id}`}>
                  [同行] {ev.titleZh} ({ev.id})
                </option>
              ))}
              {pack.npcs.flatMap((npc) =>
                npc.arcNodes.map((arc) => (
                  <option key={`npc_arc:${npc.id}:${arc.id}`} value={`npc_arc:${npc.id}:${arc.id}`}>
                    [故人] {npc.nameZh} · {arc.id}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              className="mtr-director__btn mtr-director__btn--primary"
              onClick={handleTriggerEvent}
              data-testid="director-trigger-event"
            >
              弹出
            </button>
          </div>
          <div className="mtr-director__row">
            <select
              className="mtr-director__select"
              aria-label="选择要推送的手机消息"
              style={{ flex: 1 }}
              value={selectedPhoneId}
              onChange={(e) => setSelectedPhoneId(e.target.value)}
            >
              {pack.phoneFeed.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  [{tpl.channel}] {tpl.titleZh || tpl.id}
                </option>
              ))}
            </select>
            <button type="button" className="mtr-director__btn" onClick={handlePushPhone}>
              推送短信
            </button>
          </div>
          <div className="mtr-director__row">
            <select
              className="mtr-director__select"
              aria-label="选择要预览的五年纪事幕次"
              style={{ flex: 1 }}
              value={selectedActId}
              onChange={(e) => setSelectedActId(e.target.value)}
            >
              {pack.eraTimeline.acts.map((act) => (
                <option key={act.id} value={act.id}>
                  {act.startYear}–{act.endYear} · {act.titleZh}
                </option>
              ))}
            </select>
            <button type="button" className="mtr-director__btn" onClick={handlePreviewChronicle}>
              预演纪事
            </button>
          </div>
        </section>

        {/* 6. 存档快照 JSON 导入导出 */}
        <section className="mtr-director__section" aria-label="存档快照导入导出">
          <div className="mtr-director__section-head">
            <span>存档快照 JSON（复现问题）</span>
          </div>
          <div className="mtr-director__grid-2">
            <button type="button" className="mtr-director__btn" onClick={handleExportSnapshot}>
              导出并复制
            </button>
            <button type="button" className="mtr-director__btn" onClick={handleImportSnapshot}>
              从下方导入
            </button>
          </div>
          <textarea
            className="mtr-director__textarea"
            rows={5}
            placeholder="点「导出并复制」读取当前完整快照，或粘贴旧快照后点「从下方导入」…"
            aria-label="存档快照 JSON 文本框"
            value={snapshotText}
            onChange={(e) => setSnapshotText(e.target.value)}
          />
        </section>
      </div>
    </aside>
  );
};
