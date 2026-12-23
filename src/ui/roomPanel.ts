import {
  ROOM_SLOTS,
  ROOM_SLOT_LABELS,
  formatMoney as money,
  type RoomItemDefinition,
  type RoomSlot,
} from '../core/balance';
import { shortfall } from '../core/commands';
import {
  getMaxOfflineMs,
  getRoomItem,
  getRoomItemLockReason,
  getRoomItemsBySlot,
  getRoomOfflineBonusHours,
  getRoomPaidItemCount,
  isRoomItemOwned,
} from '../core/phaseB';
import {
  ROOM_LOGICAL_H,
  ROOM_LOGICAL_W,
  RoomRenderer,
  type RoomEquipped,
} from '../render/roomRenderer';
import type { PanelCtx, PanelModule } from './panelTypes';

const ROOM_FPS_INTERVAL_MS = 1000 / 24;

function escapeAttr(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildCaptionPool(ctx: PanelCtx): string[] {
  const s = ctx.state;
  const lines = [`今天已送达 ${s.deliveries} 单。`];
  if (s.factory.built) {
    lines.push(`工坊已累计产出 ${s.factory.batches} 批电源。`);
  }
  if (s.rocket.launches > 0) {
    lines.push(`已成功回收 ${s.rocket.launches} 次发射任务。`);
  } else if (s.rocket.cooldownRemainingMs > 0) {
    const mins = Math.max(1, Math.ceil(s.rocket.cooldownRemainingMs / 60_000));
    lines.push(`塔架整备还剩约 ${mins} 分钟。`);
  } else if (s.rocket.unlocked) {
    lines.push('窗外就能看到玻璃湾东岸的发射坪。');
  }
  if (s.vehicle.tier === 'box-truck') {
    lines.push('厢式货车已经稳稳跑上干线啦。');
  } else if (s.vehicle.tier === 'microvan') {
    lines.push('换上微面之后，每一趟都宽裕多了。');
  }
  return lines;
}

export function createRoomPanel(): PanelModule {
  let hostEl: HTMLElement | null = null;
  let ctx: PanelCtx | null = null;
  let canvasEl: HTMLCanvasElement | null = null;
  let renderer: RoomRenderer | null = null;
  let rafId = 0;
  let lastDrawAt = 0;
  let activeSlot: RoomSlot = 'outfit';
  let previewItemId: string | null = null;
  let caption = '点击房间里的阿淘打个招呼。';
  let captionCursor = 0;
  let lastUiSig = '';
  let lastCompact = false;

  function effectiveEquipped(): RoomEquipped {
    const base = ctx!.state.room.equipped;
    if (!previewItemId) return base;
    const item = getRoomItem(previewItemId);
    if (!item) return base;
    return { ...base, [item.slot]: item.id };
  }

  function applyCanvasSize() {
    if (!canvasEl || !ctx) return;
    const scale = ctx.compact() ? 2 : 3;
    const cssW = ROOM_LOGICAL_W * scale;
    const cssH = ROOM_LOGICAL_H * scale;
    const dpr = typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1;
    canvasEl.width = Math.round(cssW * dpr);
    canvasEl.height = Math.round(cssH * dpr);
    canvasEl.style.width = `${cssW}px`;
    canvasEl.style.height = `${cssH}px`;
    lastCompact = ctx.compact();
  }

  function drawFrame(nowMs: number) {
    if (!renderer || !ctx) return;
    const s = ctx.state;
    renderer.render({
      simTimeMs: s.simTimeMs,
      ambience: ctx.ambience(),
      equipped: effectiveEquipped(),
      milestones: {
        vehicleTier: s.vehicle.tier,
        factoryBuilt: s.factory.built,
        rocketLaunches: s.rocket.launches,
        lifetimeNet: s.lifetimeNet,
      },
      reducedMotion: ctx.reducedMotion(),
    });
    lastDrawAt = nowMs;
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function startLoop() {
    stopLoop();
    if (!renderer || !ctx) return;
    if (ctx.reducedMotion()) {
      drawFrame(performance.now());
      return;
    }
    const step = (now: number) => {
      if (!renderer || !ctx) return;
      if (ctx.reducedMotion()) {
        drawFrame(now);
        rafId = 0;
        return;
      }
      if (now - lastDrawAt >= ROOM_FPS_INTERVAL_MS) {
        drawFrame(now);
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  }

  function renderControls() {
    if (!hostEl || !ctx) return;
    const s = ctx.state;

    const paidOwned = getRoomPaidItemCount(s);
    const offlineBonusH = getRoomOfflineBonusHours(s);
    const maxOfflineH = Math.round(getMaxOfflineMs(s) / 3_600_000);
    const trophies = [
      { label: '首辆微面', done: s.vehicle.tier !== 'trike' },
      { label: '工坊投产', done: s.factory.built },
      { label: '塔架落成', done: s.rocket.stages.pad },
      { label: '首飞回收', done: s.rocket.launches > 0 },
      {
        label: `陈列 ${paidOwned}/15 · 离线上限 ${maxOfflineH}h${offlineBonusH > 0 ? ` (+${offlineBonusH}h)` : ''}`,
        done: offlineBonusH > 0,
      },
    ];

    const trophyHtml = trophies
      .map(
        (t) =>
          `<span class="pb-trophy-chip${t.done ? ' is-done' : ''}">${t.label} ${t.done ? '✓' : '🔒'}</span>`,
      )
      .join('');

    const slotTabsHtml = ROOM_SLOTS.map(
      (slot) =>
        `<button type="button" role="tab" class="pb-slot-tab" data-rm-slot="${slot}" aria-selected="${String(slot === activeSlot)}">${ROOM_SLOT_LABELS[slot]}</button>`,
    ).join('');

    const items = getRoomItemsBySlot(activeSlot);
    const cardsHtml = items.map((item) => renderItemCard(item)).join('');

    const slotHost = hostEl.querySelector<HTMLElement>('[data-rm-controls]');
    if (!slotHost) return;
    slotHost.innerHTML = `
      <div class="pb-trophies" aria-label="成就陈列">${trophyHtml}</div>
      <div class="pb-slot-tabs" role="tablist" aria-label="小屋槽位">${slotTabsHtml}</div>
      <div class="pb-room-cards" role="tabpanel">${cardsHtml}</div>
    `;
  }

  function renderItemCard(item: RoomItemDefinition): string {
    const s = ctx!.state;
    const owned = isRoomItemOwned(s, item.id);
    const equipped = s.room.equipped[item.slot] === item.id;
    const lockReason = owned ? null : getRoomItemLockReason(s, item);
    const gap = owned ? 0 : shortfall(s, item.price);
    const isPreviewing = previewItemId === item.id;

    let actionBtn = '';
    if (equipped) {
      actionBtn = `<button type="button" class="btn-secondary pb-btn-sm" disabled>已装备 ✓</button>`;
    } else if (owned) {
      actionBtn = `<button type="button" class="btn-primary pb-btn-sm" data-rm-equip="${item.id}" data-rm-item-slot="${item.slot}">装备</button>`;
    } else if (lockReason) {
      actionBtn = `<button type="button" class="btn-secondary pb-btn-sm" disabled title="${escapeAttr(lockReason)}">🔒 ${lockReason}</button>`;
    } else {
      const canBuy = gap <= 0;
      actionBtn = `<button type="button" class="btn-primary pb-btn-sm" data-rm-buy="${item.id}" ${canBuy ? '' : `disabled title="资金还差 ${money(gap)}"`}>购买 ${money(item.price)}</button>`;
    }

    const cls = [
      'pb-room-card',
      equipped ? 'is-equipped' : '',
      isPreviewing && !equipped ? 'is-previewing' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return `
      <article class="${cls}" data-rm-card="${item.id}">
        <div class="pb-room-card-head">
          <strong class="pb-room-card-title">${item.name}</strong>
          <span class="pb-room-tier">T${item.tier + 1}</span>
        </div>
        <p class="pb-room-card-desc">${item.description}</p>
        <div class="pb-room-card-foot">
          <span class="pb-room-price">${item.price === 0 ? '默认拥有' : owned ? '已购置' : money(item.price)}</span>
          ${actionBtn}
        </div>
      </article>
    `;
  }

  function computeUiSig(): string {
    if (!ctx) return '';
    const s = ctx.state;
    const slotAffordSig = getRoomItemsBySlot(activeSlot)
      .map((item) => {
        if (isRoomItemOwned(s, item.id)) return 'O';
        if (getRoomItemLockReason(s, item)) return 'L';
        return shortfall(s, item.price) <= 0 ? 'B' : 'N';
      })
      .join('');
    return [
      activeSlot,
      previewItemId ?? '',
      s.room.owned.length,
      Object.values(s.room.equipped).join(','),
      slotAffordSig,
      s.vehicle.tier,
      s.factory.built ? 1 : 0,
      s.rocket.stages.pad ? 1 : 0,
      s.rocket.stages.fueling ? 1 : 0,
      s.rocket.launches,
      Math.floor(s.cash / 100),
    ].join('|');
  }

  function updateCaption(nextText: string) {
    caption = nextText;
    const el = hostEl?.querySelector<HTMLElement>('[data-rm-caption]');
    if (el) el.textContent = caption;
  }

  function onCanvasMove(e: PointerEvent) {
    if (!renderer || !canvasEl) return;
    const rect = canvasEl.getBoundingClientRect();
    const hit = renderer.handlePointerMove(e.clientX - rect.left, e.clientY - rect.top);
    canvasEl.style.cursor = hit.target ? 'pointer' : 'default';
  }

  function onCanvasLeave() {
    if (!renderer || !canvasEl) return;
    renderer.handlePointerLeave();
    canvasEl.style.cursor = 'default';
  }

  function onCanvasClick(e: MouseEvent) {
    if (!renderer || !canvasEl || !ctx) return;
    const rect = canvasEl.getBoundingClientRect();
    const hit = renderer.handleClick(e.clientX - rect.left, e.clientY - rect.top);
    if (hit.target === 'hero') {
      const pool = buildCaptionPool(ctx);
      const line = pool[captionCursor % pool.length];
      captionCursor++;
      updateCaption(line);
      drawFrame(performance.now());
    } else if (hit.target === 'desk' || hit.target === 'display' || hit.target === 'decor') {
      activeSlot = hit.target;
      previewItemId = null;
      lastUiSig = '';
      renderControls();
    } else if (hit.target === 'window') {
      activeSlot = 'wall';
      previewItemId = null;
      lastUiSig = '';
      renderControls();
    }
  }

  function onHostClick(e: Event) {
    if (!ctx) return;
    const target = e.target as HTMLElement;

    const slotBtn = target.closest<HTMLButtonElement>('[data-rm-slot]');
    if (slotBtn) {
      activeSlot = slotBtn.dataset.rmSlot as RoomSlot;
      previewItemId = null;
      lastUiSig = '';
      renderControls();
      drawFrame(performance.now());
      return;
    }

    const equipBtn = target.closest<HTMLButtonElement>('[data-rm-equip]');
    if (equipBtn && !equipBtn.disabled) {
      const itemId = equipBtn.dataset.rmEquip!;
      const slot = equipBtn.dataset.rmItemSlot as RoomSlot;
      if (ctx.act({ type: 'equip-room-item', slot, itemId })) {
        previewItemId = null;
        lastUiSig = '';
        renderControls();
        drawFrame(performance.now());
      }
      return;
    }

    const buyBtn = target.closest<HTMLButtonElement>('[data-rm-buy]');
    if (buyBtn && !buyBtn.disabled) {
      const itemId = buyBtn.dataset.rmBuy!;
      if (ctx.act({ type: 'buy-room-item', itemId })) {
        previewItemId = null;
        lastUiSig = '';
        renderControls();
        drawFrame(performance.now());
      }
    }
  }

  function onPointerOver(e: PointerEvent) {
    const card = (e.target as HTMLElement).closest<HTMLElement>('[data-rm-card]');
    if (!card) return;
    const itemId = card.dataset.rmCard ?? null;
    if (itemId !== previewItemId) {
      previewItemId = itemId;
      hostEl?.querySelectorAll<HTMLElement>('[data-rm-card]').forEach((el) => {
        el.classList.toggle('is-previewing', el.dataset.rmCard === previewItemId && !el.classList.contains('is-equipped'));
      });
      drawFrame(performance.now());
    }
  }

  function onPointerOut(e: PointerEvent) {
    const card = (e.target as HTMLElement).closest<HTMLElement>('[data-rm-card]');
    if (!card) return;
    const rel = e.relatedTarget as HTMLElement | null;
    if (rel && card.contains(rel)) return;
    if (previewItemId !== null) {
      previewItemId = null;
      hostEl?.querySelectorAll<HTMLElement>('.is-previewing').forEach((el) => {
        el.classList.remove('is-previewing');
      });
      drawFrame(performance.now());
    }
  }

  function update() {
    if (!hostEl || !ctx) return;
    if (ctx.compact() !== lastCompact) {
      applyCanvasSize();
      drawFrame(performance.now());
    }
    const sig = computeUiSig();
    if (sig !== lastUiSig) {
      lastUiSig = sig;
      renderControls();
    }
    if (ctx.reducedMotion()) {
      stopLoop();
      drawFrame(performance.now());
    } else if (!rafId) {
      startLoop();
    }
  }

  return {
    mount(host, nextCtx) {
      hostEl = host;
      ctx = nextCtx;
      previewItemId = null;
      lastUiSig = '';

      hostEl.innerHTML = `
        <div class="pb-room">
          <div class="pb-room-stage-wrap">
            <canvas class="pb-room-canvas" data-rm-canvas width="${ROOM_LOGICAL_W * 2}" height="${ROOM_LOGICAL_H * 2}" role="img" aria-label="2D 像素个人小屋横截面，可点击阿淘互动，悬停下方卡片实时试穿预览"></canvas>
            <div class="pb-room-caption" data-rm-caption>${caption}</div>
          </div>
          <div data-rm-controls class="pb-room"></div>
        </div>
      `;

      canvasEl = hostEl.querySelector<HTMLCanvasElement>('[data-rm-canvas]');
      if (canvasEl) {
        applyCanvasSize();
        renderer = new RoomRenderer(canvasEl);
        canvasEl.addEventListener('pointermove', onCanvasMove);
        canvasEl.addEventListener('pointerleave', onCanvasLeave);
        canvasEl.addEventListener('click', onCanvasClick);
      }

      hostEl.addEventListener('click', onHostClick);
      hostEl.addEventListener('pointerover', onPointerOver);
      hostEl.addEventListener('pointerout', onPointerOut);

      renderControls();
      lastUiSig = computeUiSig();
      startLoop();
    },
    update,
    unmount() {
      stopLoop();
      if (canvasEl) {
        canvasEl.removeEventListener('pointermove', onCanvasMove);
        canvasEl.removeEventListener('pointerleave', onCanvasLeave);
        canvasEl.removeEventListener('click', onCanvasClick);
      }
      if (hostEl) {
        hostEl.removeEventListener('click', onHostClick);
        hostEl.removeEventListener('pointerover', onPointerOver);
        hostEl.removeEventListener('pointerout', onPointerOut);
        hostEl.innerHTML = '';
      }
      renderer?.dispose();
      renderer = null;
      canvasEl = null;
      hostEl = null;
      ctx = null;
      previewItemId = null;
      lastUiSig = '';
    },
  };
}
