import { PHASE_B, formatMoney as money } from '../core/balance';
import { getRocketStatus } from '../core/phaseB';
import type { RocketStageRequirement, RocketStatusSummary } from '../core/types';
import type { PanelCtx, PanelModule } from './panelTypes';

function fmtClock(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function fmtSec(ms: number): string {
  return `${Math.max(0, Math.ceil(ms / 1000))}s`;
}

function escapeAttr(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Cosmetic altitude / velocity curve derived from live launch/landing phaseProgress. */
function computeTelemetry(status: RocketStatusSummary): {
  altitudeKm: number;
  speedKms: number;
  stageNote: string;
} {
  const p = Math.max(0, Math.min(1, status.phaseProgress));
  if (status.phase === 'countdown') {
    const left = Math.max(1, Math.ceil((status.phaseDurationMs - status.phaseElapsedMs) / 1000));
    return { altitudeKm: 0, speedKms: 0, stageNote: `T-${left} 推进剂增压确认` };
  }
  if (status.phase === 'launching') {
    const alt = Math.round(92 * p * p + 8 * p);
    const spd = Number((2.4 * Math.sin(p * Math.PI * 0.55) + 0.15 * p).toFixed(2));
    const note = p < 0.35 ? '主引擎全推力爬升' : p < 0.78 ? '最大动压穿越 · 轨迹稳定' : '一二级分离 · 助推段返航';
    return { altitudeKm: alt, speedKms: spd, stageNote: note };
  }
  if (status.phase === 'landing') {
    const inv = 1 - p;
    const alt = Math.round(84 * inv * inv);
    const spd = Number((2.1 * inv).toFixed(2));
    const note = p < 0.45 ? '栅格舵再入调姿' : p < 0.8 ? '减速点火 · 垂直下降' : '回收 着陆腿展开';
    return { altitudeKm: alt, speedKms: spd, stageNote: note };
  }
  if (status.cooldownRemainingMs > 0) {
    return { altitudeKm: 0, speedKms: 0, stageNote: `塔架整备 · 剩 ${fmtClock(status.cooldownRemainingMs)}` };
  }
  return { altitudeKm: 0, speedKms: 0, stageNote: status.canLaunch ? '塔架待命 · 随时点火' : '等待建造验收' };
}

export function createRocketPanel(): PanelModule {
  let hostEl: HTMLElement | null = null;
  let ctx: PanelCtx | null = null;
  let lastSig = '';
  let watchingLive = false;

  function renderTelemetry(status: RocketStatusSummary): string {
    const cdTotal = PHASE_B.rocketCooldownMs;
    const cdFill =
      status.cooldownRemainingMs > 0
        ? Math.max(0, Math.min(100, ((cdTotal - status.cooldownRemainingMs) / cdTotal) * 100))
        : status.phase === 'idle'
          ? 0
          : 0;

    const pPct = Math.round(status.phaseProgress * 100);
    const segFill = {
      countdown: status.phase === 'countdown' ? pPct : status.phase === 'launching' || status.phase === 'landing' ? 100 : 0,
      launching: status.phase === 'launching' ? pPct : status.phase === 'landing' ? 100 : 0,
      landing: status.phase === 'landing' ? pPct : 0,
      cooldown: status.phase === 'idle' && status.cooldownRemainingMs > 0 ? Math.round(cdFill) : 0,
    };

    const tele = computeTelemetry(status);
    const cdLabel =
      status.cooldownRemainingMs > 0
        ? `整备 ${fmtClock(status.cooldownRemainingMs)}`
        : `整备 ${Math.round(cdTotal / 60_000)}:00`;

    return `
      <div class="pb-telemetry" aria-label="发射与回收遥测">
        <div class="pb-tele-bar">
          <div class="pb-tele-seg ${status.phase === 'countdown' ? 'is-active' : ''}">
            <div class="pb-tele-track"><span class="pb-tele-fill" data-rk-fill="countdown" style="width:${segFill.countdown}%"></span></div>
            <span class="pb-tele-seg-lbl">T-${Math.round(PHASE_B.rocketCountdownMs / 1000)}</span>
          </div>
          <div class="pb-tele-seg ${status.phase === 'launching' ? 'is-active' : ''}">
            <div class="pb-tele-track"><span class="pb-tele-fill" data-rk-fill="launching" style="width:${segFill.launching}%"></span></div>
            <span class="pb-tele-seg-lbl">上升 ${Math.round(PHASE_B.rocketLaunchingMs / 1000)}s</span>
          </div>
          <div class="pb-tele-seg ${status.phase === 'landing' ? 'is-active' : ''}">
            <div class="pb-tele-track"><span class="pb-tele-fill" data-rk-fill="landing" style="width:${segFill.landing}%"></span></div>
            <span class="pb-tele-seg-lbl">回收 ${Math.round(PHASE_B.rocketLandingMs / 1000)}s</span>
          </div>
          <div class="pb-tele-seg ${status.phase === 'idle' && status.cooldownRemainingMs > 0 ? 'is-active' : ''}">
            <div class="pb-tele-track"><span class="pb-tele-fill" data-rk-fill="cooldown" style="width:${segFill.cooldown}%"></span></div>
            <span class="pb-tele-seg-lbl" data-rk-cd-lbl>${cdLabel}</span>
          </div>
        </div>
        <div class="pb-tele-readout">
          <span data-rk-alt>高度 ${tele.altitudeKm} km · 速度 ${tele.speedKms.toFixed(2)} km/s</span>
          <span data-rk-note>${tele.stageNote}</span>
        </div>
      </div>
    `;
  }

  function renderStageRow(req: RocketStageRequirement, isCurrent: boolean, deliveries: number, batches: number): string {
    const delivOk = deliveries >= req.minDeliveries;
    const batchOk = batches >= req.minFactoryBatches;
    const nodeSymbol = req.built ? '✓' : isCurrent ? '●' : '○';
    const cls = req.built ? 'pb-step is-done' : isCurrent ? 'pb-step is-current' : 'pb-step';
    const canBuild = isCurrent && req.prerequisitesMet && req.affordable;

    let fundsText = '';
    if (!req.built) {
      fundsText = req.affordable
        ? `<span class="pb-step-check is-ok">资金 就绪 ✓</span>`
        : `<span class="pb-step-check">资金 还差 ${money(req.shortfall)}</span>`;
    }

    const actionHtml = req.built
      ? `<span class="pb-muted">已完成建造</span>`
      : isCurrent
        ? `<button type="button" class="btn-primary pb-btn-sm" data-rk-build="${req.stage}" ${canBuild ? '' : `disabled title="${escapeAttr(!req.prerequisitesMet ? '前置条件未达标' : `还差 ${money(req.shortfall)}`)}"`}>建造 · ${money(req.cost)}</button>`
        : `<span class="pb-muted">完成上一阶段后可建造</span>`;

    return `
      <div class="${cls}">
        <span class="pb-step-node" aria-hidden="true">${nodeSymbol}</span>
        <div class="pb-step-head">
          <span class="pb-step-title">${req.name}</span>
          <span class="pb-step-cost">${money(req.cost)}</span>
        </div>
        <p class="pb-step-desc">${req.description}</p>
        <div class="pb-step-checks">
          <span class="pb-step-check ${delivOk ? 'is-ok' : ''}">送达 ${deliveries}/${req.minDeliveries}${delivOk ? ' ✓' : ''}</span>
          <span class="pb-step-check ${batchOk ? 'is-ok' : ''}">工坊批次 ${batches}/${req.minFactoryBatches}${batchOk ? ' ✓' : ''}</span>
          ${fundsText}
        </div>
        <div class="pb-step-actions">${actionHtml}</div>
      </div>
    `;
  }

  function renderFull() {
    if (!hostEl || !ctx) return;
    const status = getRocketStatus(ctx.state);
    const deliveries = ctx.state.deliveries;
    const batches = ctx.state.factory.batches;

    const bannerHtml = `
      <div class="pb-banner">
        跨时代承接：旧时代车队、工坊与小屋资产永不重置，火箭建成后地面商路照常全自动创收。
      </div>
    `;

    if (!status.unlocked) {
      hostEl.innerHTML = `
        <div class="pb-rocket">
          ${bannerHtml}
          <div class="pb-empty-lock">
            <h3>火箭计划待立项</h3>
            <p>先在「工坊」建成便携电源组装线，即可解锁玻璃湾东岸发射坪与三阶段可回收火箭研发。</p>
            <span class="pb-muted pb-mono">当前工坊状态：未建造</span>
          </div>
        </div>
      `;
      return;
    }

    const stepperHtml = status.stages
      .map((req) => renderStageRow(req, status.nextStage === req.stage, deliveries, batches))
      .join('');

    let launchBlockHtml = '';
    if (status.allStagesBuilt) {
      const isFirst = status.launches === 0;
      const netProfit = status.nextLaunchReward - status.relaunchCost;
      const speedBonusPct =
        Math.min(PHASE_B.rocketMaxSpeedBonusLaunches, status.launches) *
        Math.round(PHASE_B.rocketSpeedBonusPerLaunch * 100);
      const speedNote =
        speedBonusPct > 0
          ? ` · 航天导航已为车队永久提速 +${speedBonusPct}%（上限 +10%）`
          : ` · 每次成功回收永久提速地面车队 +2%（上限 +10%）`;
      const econLine = isFirst
        ? `首飞里程碑赏金 <strong class="pb-mono">${money(status.nextLaunchReward)}</strong>（免费点火）· 成功将显著提振星穹动力（ARD）${speedNote}`
        : `复用整备 <strong class="pb-mono">${money(status.relaunchCost)}</strong> → 任务赏金 <strong class="pb-mono">${money(status.nextLaunchReward)}</strong>（净 <strong class="pb-mono">+${money(netProfit)}</strong>）· 触发星穹动力利好${speedNote}`;

      const inFlight = status.phase !== 'idle';
      const btnLabel = inFlight
        ? '任务执行中…'
        : status.cooldownRemainingMs > 0
          ? `整备中 ${fmtClock(status.cooldownRemainingMs)}`
          : isFirst
            ? '首飞点火发射'
            : `点火发射 · ${money(status.relaunchCost)}`;

      const camChipHtml = inFlight && watchingLive
        ? `<button type="button" class="pb-cam-chip" data-rk-keep-cam>▶ 底栏走廊视角直播中 · 点此保持</button>`
        : `<button type="button" class="pb-cam-chip" data-rk-watch-cam>切到走廊视角观看发射塔</button>`;

      launchBlockHtml = `
        <section class="pb-launch-block" aria-label="火箭发射与回收控制">
          <div class="pb-launch-head">
            <div class="pb-launch-cta">
              <button type="button" class="btn-primary pb-btn-sm" data-rk-launch ${status.canLaunch ? '' : `disabled title="${escapeAttr(status.launchBlockedReason ?? '暂不可发射')}"`}>${btnLabel}</button>
              ${camChipHtml}
            </div>
            <span class="pb-launch-stats">累计发射 ${status.launches} 次 · 赏金 ${money(status.lifetimeRewards)}</span>
          </div>
          <p class="pb-launch-econ">${econLine}</p>
          ${renderTelemetry(status)}
        </section>
      `;
    }

    hostEl.innerHTML = `
      <div class="pb-rocket">
        ${bannerHtml}
        <div class="pb-stepper" aria-label="三阶段建造进度">
          ${stepperHtml}
        </div>
        ${launchBlockHtml}
      </div>
    `;
  }

  function updateTelemetryInPlace(status: RocketStatusSummary) {
    if (!hostEl) return;
    const pPct = Math.round(status.phaseProgress * 100);
    const cdTotal = PHASE_B.rocketCooldownMs;
    const cdPct =
      status.phase === 'idle' && status.cooldownRemainingMs > 0
        ? Math.max(0, Math.min(100, Math.round(((cdTotal - status.cooldownRemainingMs) / cdTotal) * 100)))
        : 0;

    const map: Record<string, number> = {
      countdown: status.phase === 'countdown' ? pPct : status.phase === 'launching' || status.phase === 'landing' ? 100 : 0,
      launching: status.phase === 'launching' ? pPct : status.phase === 'landing' ? 100 : 0,
      landing: status.phase === 'landing' ? pPct : 0,
      cooldown: cdPct,
    };
    for (const [k, v] of Object.entries(map)) {
      const fill = hostEl.querySelector<HTMLElement>(`[data-rk-fill="${k}"]`);
      if (fill) fill.style.width = `${v}%`;
    }
    const cdLbl = hostEl.querySelector<HTMLElement>('[data-rk-cd-lbl]');
    if (cdLbl) {
      cdLbl.textContent =
        status.cooldownRemainingMs > 0
          ? `整备 ${fmtClock(status.cooldownRemainingMs)}`
          : `整备 ${Math.round(cdTotal / 60_000)}:00`;
    }
    const tele = computeTelemetry(status);
    const altEl = hostEl.querySelector<HTMLElement>('[data-rk-alt]');
    if (altEl) altEl.textContent = `高度 ${tele.altitudeKm} km · 速度 ${tele.speedKms.toFixed(2)} km/s`;
    const noteEl = hostEl.querySelector<HTMLElement>('[data-rk-note]');
    if (noteEl) noteEl.textContent = tele.stageNote;
  }

  function update() {
    if (!hostEl || !ctx) return;
    const status = getRocketStatus(ctx.state);
    if (status.phase === 'idle') {
      watchingLive = false;
    }

    const sig = [
      status.unlocked ? 1 : 0,
      status.stages.map((s) => `${s.built ? 1 : 0}${s.prerequisitesMet ? 1 : 0}${s.affordable ? 1 : 0}`).join(','),
      status.phase,
      status.launches,
      status.canLaunch ? 1 : 0,
      Math.ceil(status.cooldownRemainingMs / 1000),
      watchingLive ? 1 : 0,
      ctx.state.deliveries,
      ctx.state.factory.batches,
      Math.floor(ctx.state.cash / 100),
    ].join('|');

    if (sig !== lastSig) {
      const phaseOnly =
        lastSig !== '' &&
        status.phase !== 'idle' &&
        sig.split('|').slice(0, 5).join('|') === lastSig.split('|').slice(0, 5).join('|');
      lastSig = sig;
      if (phaseOnly && hostEl.querySelector('[data-rk-alt]')) {
        updateTelemetryInPlace(status);
      } else {
        renderFull();
      }
    } else if (status.phase !== 'idle' || status.cooldownRemainingMs > 0) {
      updateTelemetryInPlace(status);
    }
  }

  function onClick(e: Event) {
    if (!ctx) return;
    const buildBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-rk-build]');
    if (buildBtn && !buildBtn.disabled) {
      const stage = buildBtn.dataset.rkBuild as 'pad' | 'vehicle' | 'fueling';
      if (ctx.act({ type: 'advance-rocket-stage', stage })) {
        lastSig = '';
        update();
      }
      return;
    }

    const launchBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-rk-launch]');
    if (launchBtn && !launchBtn.disabled) {
      if (ctx.act({ type: 'launch-rocket' })) {
        watchingLive = true;
        ctx.setCamera('corridor', true);
        lastSig = '';
        update();
      }
      return;
    }

    const watchBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-rk-watch-cam]');
    if (watchBtn) {
      ctx.setCamera('corridor', false);
      ctx.notify('已切换底栏走廊视角');
      return;
    }

    const keepBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-rk-keep-cam]');
    if (keepBtn) {
      watchingLive = false;
      ctx.setCamera('corridor', false);
      ctx.notify('已固定保持走廊视角');
      lastSig = '';
      update();
    }
  }

  return {
    mount(host, nextCtx) {
      hostEl = host;
      ctx = nextCtx;
      lastSig = '';
      watchingLive = false;
      hostEl.addEventListener('click', onClick);
      renderFull();
      update();
    },
    update,
    unmount() {
      if (hostEl) {
        hostEl.removeEventListener('click', onClick);
        hostEl.innerHTML = '';
      }
      hostEl = null;
      ctx = null;
      lastSig = '';
      watchingLive = false;
    },
  };
}

export { fmtClock, fmtSec };
