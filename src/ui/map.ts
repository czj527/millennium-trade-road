import {
  CITIES,
  CITY_IDS,
  GOODS,
  PHASE_A,
  formatMoney as money,
  getRoadLink,
  type CityId,
  type GoodId,
} from '../core/balance';
import { shortfall } from '../core/commands';
import {
  cityGoodsProfile,
  nextVehicle,
  quoteTrip,
  recommendedDestinations,
  routeBestSummary,
  routeDurationMs,
  vehicleSpec,
} from '../core/economy';
import { currentVehicleProgress } from '../core/simulation';
import type { Command, GameState } from '../core/types';
import type { AssetPackRegistry } from '../render/assetPack';
import { paintGoodIcons } from '../render/emblems';
import {
  CITY_LP,
  bayMapRenderer,
  hitTestMap,
  routeCurvePoint,
  type MapHit,
} from '../render/mapCanvas';
import type { AmbienceId } from '../render/lighting';

export interface MapControllerApi {
  drawFrame: (timeMs: number, ambience: AmbienceId, reducedMotion: boolean) => void;
  syncUi: (force?: boolean) => void;
  fitViewport: () => void;
  getSelectedDest: () => CityId;
  setSelectedDest: (cityId: CityId) => void;
  getSelectedGood: () => GoodId | null;
  setSelectedGood: (goodId: GoodId) => void;
  selectCityByRank: (rankIndex: number) => void;
  launchSelected: () => boolean;
  cancelLoopEdit: () => void;
  isEditingLoop: () => boolean;
}

const fmtSec = (ms: number) => `${Math.max(1, Math.round(ms / 1000))}s`;

function satClass(heat: number): 'ok' | 'warn' | 'high' {
  if (heat >= 0.65) return 'high';
  if (heat >= 0.3) return 'warn';
  return 'ok';
}

export function createMapController(
  state: GameState,
  act: (cmd: Command) => boolean,
  onManualDispatch: () => void,
  onOpenFactory: () => void,
  notify: (msg: string) => void,
  assetPack?: AssetPackRegistry,
): MapControllerApi {
  const mapFrame = document.getElementById('mapFrame') as HTMLElement;
  const mapViewport = document.getElementById('mapViewport') as HTMLElement;
  const canvas = document.getElementById('bayMap') as HTMLCanvasElement;

  function fitViewport() {
    const cs = getComputedStyle(mapFrame);
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const fw = Math.max(0, mapFrame.clientWidth - padX);
    const fh = Math.max(0, mapFrame.clientHeight - padY);
    if (!fw || !fh) return;
    const ratio = 16 / 9;
    let vw = fw;
    let vh = fw / ratio;
    if (vh > fh) {
      vh = fh;
      vw = fh * ratio;
    }
    mapViewport.style.width = `${Math.floor(vw)}px`;
    mapViewport.style.height = `${Math.floor(vh)}px`;
  }

  fitViewport();
  new ResizeObserver(fitViewport).observe(mapFrame);
  const overlay = document.getElementById('mapOverlay') as HTMLElement;
  const fleetBubble = document.getElementById('fleetBubble') as HTMLElement;
  const hovercard = document.getElementById('mapHovercard') as HTMLElement;
  const dispatchCard = document.getElementById('dispatchCard') as HTMLElement;
  const mapBanner = document.getElementById('mapBanner') as HTMLElement;
  const mapBannerText = document.getElementById('mapBannerText') as HTMLElement;
  const cancelLoopBtn = document.getElementById('cancelLoopBtn') as HTMLButtonElement;
  const confirmLoopBtn = document.getElementById('confirmLoopBtn') as HTMLButtonElement;
  const zoomInBtn = document.getElementById('zoomInBtn') as HTMLButtonElement;
  const zoomOutBtn = document.getElementById('zoomOutBtn') as HTMLButtonElement;
  const zoomResetBtn = document.getElementById('zoomResetBtn') as HTMLButtonElement;

  const renderer = bayMapRenderer(canvas, assetPack);

  let selectedDest: CityId = recommendedDestinations(state)[0].to;
  let selectedGood: GoodId | null = null;
  let hovered: MapHit = null;
  let loopDraft: CityId[] | null = null;
  let lastCityAnchor: CityId = state.vehicle.currentCity;
  let lastCardSig = '';
  let lastPinsSig = '';

  // Pointer pan state
  let dragging = false;
  let didDrag = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;

  function syncZoomLabel() {
    const z = renderer.getView().zoom;
    zoomResetBtn.textContent = z <= 1.01 ? '1×' : `${z.toFixed(1)}×`;
    zoomOutBtn.setAttribute('aria-disabled', String(z <= 1.01));
    zoomInBtn.setAttribute('aria-disabled', String(z >= 2.19));
  }

  function repositionProjectedPins() {
    const pins = overlay.querySelectorAll<HTMLButtonElement>('[data-map-city]');
    pins.forEach((pin) => {
      const cid = pin.dataset.mapCity as CityId;
      const pos = renderer.logicalToPercent(CITY_LP[cid]);
      const out = pos.leftPct < -4 || pos.leftPct > 104 || pos.topPct < -6 || pos.topPct > 106;
      pin.hidden = out;
      if (!out) {
        pin.style.left = `${pos.leftPct.toFixed(2)}%`;
        pin.style.top = `${pos.topPct.toFixed(2)}%`;
      }
    });
    updateFleetBubble();
    if (hovered) renderHovercard();
  }

  function ensureValidSelection() {
    const cur = state.vehicle.currentCity;
    if (cur !== lastCityAnchor || selectedDest === cur) {
      lastCityAnchor = cur;
      const recs = recommendedDestinations(state);
      selectedDest = recs[0].to;
      selectedGood = recs[0].best.goodId;
      return;
    }
    const trip = quoteTrip(state, selectedDest);
    if (!selectedGood || !trip.goods.some((g) => g.goodId === selectedGood)) {
      selectedGood = trip.best.goodId;
    }
  }

  function pickDestination(cityId: CityId) {
    if (loopDraft !== null) {
      const last = loopDraft[loopDraft.length - 1];
      if (last === cityId) {
        notify('不能连续选择同一座城市');
        return;
      }
      if (loopDraft.length >= 2 && loopDraft[0] === cityId) {
        finishLoopEdit();
        return;
      }
      if (loopDraft.includes(cityId)) {
        loopDraft = loopDraft.filter((c) => c !== cityId);
      } else {
        loopDraft = [...loopDraft, cityId];
      }
      syncUi(true);
      return;
    }

    if (cityId === state.vehicle.currentCity) {
      notify(`车队当前正停靠在${CITIES[cityId].name}，请点选另一座目标城`);
      return;
    }

    selectedDest = cityId;
    selectedGood = quoteTrip(state, cityId).best.goodId;
    syncUi(true);
  }

  function finishLoopEdit() {
    if (!loopDraft || loopDraft.length < 2) {
      notify('环线至少需要选择 2 座不同城市');
      return;
    }
    const cities = [...loopDraft];
    loopDraft = null;
    act({ type: 'set-autopilot', autopilot: { mode: 'loop', cities, index: 0 } });
    syncUi(true);
  }

  function launchSelected(): boolean {
    ensureValidSelection();
    if (state.vehicle.status === 'traveling') {
      notify('车队正在途中，抵达后即可再次发车');
      return false;
    }
    const trip = quoteTrip(state, selectedDest);
    const chosen = trip.goods.find((g) => g.goodId === selectedGood) ?? trip.best;
    const ok = act({
      type: 'dispatch',
      to: selectedDest,
      goodId: chosen.quantity > 0 ? chosen.goodId : null,
    });
    if (ok) {
      onManualDispatch();
      syncUi(true);
    }
    return ok;
  }

  // --- Hovercard Preview (Supplemental only, never moves focus) ---
  function renderHovercard() {
    if (!hovered || dragging) {
      hovercard.hidden = true;
      return;
    }

    let anchorPct: { leftPct: number; topPct: number };

    if (hovered.kind === 'city') {
      const cid = hovered.cityId;
      const city = CITIES[cid];
      const profile = cityGoodsProfile(cid);
      const isHere = cid === state.vehicle.currentCity;
      anchorPct = renderer.logicalToPercent(CITY_LP[cid]);

      let tripHtml = '';
      if (!isHere) {
        const q = quoteTrip(state, cid);
        const link = getRoadLink(state.vehicle.currentCity, cid);
        tripHtml = `
          <div class="hc-row">
            <span>经由 ${link.label}</span>
            <b>${fmtSec(q.durationMs)}</b>
          </div>
          <div class="hc-row">
            <span>最优推荐 · ${GOODS[q.best.goodId].name}</span>
            <b class="hc-profit">+${money(q.best.net)} (${money(q.best.netPerMin)}/分)</b>
          </div>
          <div class="hc-row">
            <span>市场热度</span>
            <b><i class="sat-dot ${satClass(q.best.heat)}"></i>${Math.round(q.best.heat * 100)}%</b>
          </div>
        `;
      } else {
        tripHtml = `<div class="hc-row"><span>车队当前停靠于此</span><b>点其他城市发车</b></div>`;
      }

      hovercard.innerHTML = `
        <div class="hc-head">
          <strong>${city.name}</strong>
          <span>${city.district} · ${city.tag}</span>
        </div>
        <div class="hc-goods">
          ${profile.origins.map((g) => `<span class="hc-pill">特产 ${GOODS[g].name}</span>`).join('')}
          ${profile.demands.slice(0, 2).map((g) => `<span class="hc-pill">热销 ${GOODS[g].name}</span>`).join('')}
        </div>
        ${tripHtml}
      `;
    } else {
      const rl = hovered.link;
      const mid = routeCurvePoint(rl.from, rl.to, 0.5);
      anchorPct = renderer.logicalToPercent(mid);
      const ab = routeBestSummary(state, rl.from, rl.to);
      const ba = routeBestSummary(state, rl.to, rl.from);
      const dur = routeDurationMs(state, rl.from, rl.to);
      const kindLabel = rl.kind === 'bridge' ? '跨海桥梁' : rl.kind === 'coastal' ? '滨海景观道' : '城际快速路';

      hovercard.innerHTML = `
        <div class="hc-head">
          <strong>${rl.label}</strong>
          <span>${kindLabel} · ${fmtSec(dur)}</span>
        </div>
        <div class="hc-row">
          <span>${CITIES[rl.from].name} → ${CITIES[rl.to].name}</span>
          <b class="hc-profit">${GOODS[ab.goodId].name} +${money(ab.net)}</b>
        </div>
        <div class="hc-row">
          <span>${CITIES[rl.to].name} → ${CITIES[rl.from].name}</span>
          <b class="hc-profit">${GOODS[ba.goodId].name} +${money(ba.net)}</b>
        </div>
      `;
    }

    const leftPct = anchorPct.leftPct > 60 ? Math.max(3, anchorPct.leftPct - 38) : Math.min(56, anchorPct.leftPct + 5);
    const topPct = anchorPct.topPct > 56 ? Math.max(6, anchorPct.topPct - 38) : Math.min(56, anchorPct.topPct + 7);
    hovercard.style.left = `${leftPct.toFixed(1)}%`;
    hovercard.style.top = `${topPct.toFixed(1)}%`;
    hovercard.hidden = false;
  }

  // --- Projected Keyboard-Accessible City Nameplates ---
  function renderCityPins(force = false) {
    const v = state.vehicle;
    const view = renderer.getView();
    const sig = `${v.currentCity}:${v.status}:${selectedDest}:${loopDraft?.join(',') ?? ''}:${Math.floor(state.cash / 50)}:${state.deliveries}:${view.zoom.toFixed(2)}:${Math.round(view.panX)}:${Math.round(view.panY)}`;
    if (!force && sig === lastPinsSig) return;
    lastPinsSig = sig;

    const recs = recommendedDestinations(state);
    const recMap = new Map(recs.map((r) => [r.to, r]));

    overlay.innerHTML = CITY_IDS.map((cid) => {
      const city = CITIES[cid];
      const pos = renderer.logicalToPercent(CITY_LP[cid]);
      const out = pos.leftPct < -4 || pos.leftPct > 104 || pos.topPct < -6 || pos.topPct > 106;
      const isHere = cid === v.currentCity && v.status !== 'traveling';
      const isDest = cid === selectedDest && cid !== v.currentCity;
      const loopIdx = loopDraft ? loopDraft.indexOf(cid) : -1;
      const rec = recMap.get(cid);

      return `
        <button
          type="button"
          class="map-city-pin ${isHere ? 'is-here' : ''} ${isDest ? 'is-dest' : ''}"
          data-map-city="${cid}"
          style="left:${pos.leftPct.toFixed(2)}%;top:${pos.topPct.toFixed(2)}%"
          aria-pressed="${isDest}"
          ${out ? 'hidden' : ''}
        >
          ${loopIdx >= 0 ? `<span class="pin-loop-idx">${loopIdx + 1}</span>` : ''}
          ${isHere ? `<span class="pin-badge">停靠</span>` : `<span class="pin-arrow">▸</span>`}
          <span>${city.name}</span>
          ${!isHere && rec ? `<span class="pin-yield">+${money(rec.best.net)}</span>` : ''}
        </button>
      `;
    }).join('');
  }

  // --- Right Dispatch & Progression Rail ---
  function renderDispatchCard(force = false) {
    ensureValidSelection();
    const v = state.vehicle;
    const p = state.progression;
    const car = vehicleSpec(state);
    const nextCar = nextVehicle(state);
    const nextCarGap = nextCar ? shortfall(state, nextCar.price) : 0;
    const recs = recommendedDestinations(state);
    const trip = quoteTrip(state, selectedDest);
    const chosen = trip.goods.find((g) => g.goodId === selectedGood) ?? trip.best;
    const link = getRoadLink(v.currentCity, selectedDest);
    const pct = Math.round(currentVehicleProgress(state) * 100);

    const cardSig = [
      v.status,
      v.tier,
      v.currentCity,
      v.route.from,
      v.route.to,
      v.cargoGoodId ?? '-',
      v.cargoQuantity,
      v.autopilot?.mode ?? 'manual',
      selectedDest,
      chosen.goodId,
      Math.floor(state.cash),
      state.deliveries,
      p.shuttleUnlocked,
      p.shuttlePurchased,
      p.loopUnlocked,
      p.loopPurchased,
      state.factory.built,
      Math.floor(state.factory.progressMs / 3000),
      Math.floor(state.simTimeMs / 4000),
      loopDraft?.join(',') ?? '',
    ].join('|');

    if (!force && cardSig === lastCardSig) {
      const bar = dispatchCard.querySelector<HTMLElement>('.transit-bar span');
      const etaEl = dispatchCard.querySelector<HTMLElement>('#cardTransitEta');
      if (bar) bar.style.width = `${pct}%`;
      if (etaEl) etaEl.textContent = v.status === 'traveling' ? fmtSec(v.durationMs - v.progressMs) : '进站结算中';
      return;
    }
    lastCardSig = cardSig;

    // Loop Banner ONLY shows when actively drawing an L2 loop (keeps map unobstructed otherwise!)
    mapBanner.hidden = loopDraft === null;
    if (loopDraft !== null) {
      mapBannerText.textContent =
        loopDraft.length < 2
          ? `依次点击地图城市规划环线（已选 ${loopDraft.length} 城）`
          : `环线：${loopDraft.map((c) => CITIES[c].name).join(' → ')} → ${CITIES[loopDraft[0]].name}`;
      confirmLoopBtn.disabled = loopDraft.length < 2;
    }

    const statusBadgeClass =
      v.status === 'traveling' ? 'is-traveling' : v.status === 'arriving' ? 'is-arriving' : 'is-docked';
    const statusText =
      v.status === 'traveling'
        ? '在途运输'
        : v.status === 'arriving'
          ? '进站卸货'
          : `停靠 · ${CITIES[v.currentCity].name}`;

    // Automation Progression HTML (L0 -> L1 -> L2)
    let autoHtml = '';
    if (!p.shuttlePurchased) {
      if (!p.shuttleUnlocked) {
        const dPct = Math.min(100, Math.round((state.deliveries / PHASE_A.shuttleUnlockDeliveries) * 100));
        const nPct = Math.min(100, Math.round((state.lifetimeNet / PHASE_A.shuttleUnlockNet) * 100));
        const progPct = Math.max(dPct, nPct);
        autoHtml = `
          <div class="auto-box">
            <div class="sec-head">
              <strong>L0 手动跑商期</strong>
              <span>${state.deliveries}/${PHASE_A.shuttleUnlockDeliveries} 单</span>
            </div>
            <div class="auto-progress"><span style="width:${progPct}%"></span></div>
            <span class="auto-hint">送达 5 单或累计净利 ${money(PHASE_A.shuttleUnlockNet)} 解锁「副驾往返巡航」</span>
          </div>
        `;
      } else {
        const gap = shortfall(state, PHASE_A.shuttleCost);
        autoHtml = `
          <div class="auto-box is-ready">
            <div class="sec-head">
              <strong>L1 副驾往返巡航就绪</strong>
              <span>${money(PHASE_A.shuttleCost)}</span>
            </div>
            <span class="auto-hint">雇佣副驾即可开启两城 A ⇄ B 自动选货挂机</span>
            <button type="button" class="btn-secondary" data-act="buy-shuttle" ${gap ? 'disabled' : ''}>
              ${gap ? `还差 ${money(gap)}（含周转金）` : `雇佣副驾 · 解锁往返 (${money(PHASE_A.shuttleCost)})`}
            </button>
          </div>
        `;
      }
    } else {
      const isAuto = v.autopilot !== null;
      const loopBuyGap = shortfall(state, PHASE_A.loopCost);
      const shuttleLabel = `${CITIES[v.currentCity].name} ⇄ ${CITIES[selectedDest].name}`;
      autoHtml = `
        <div class="auto-box ${isAuto ? 'is-active' : ''}">
          <div class="sec-head">
            <strong>${isAuto ? '自动巡航运行中' : '自动调度'}</strong>
            <span>${p.loopPurchased ? 'L2 智能环线' : 'L1 副驾往返'}</span>
          </div>
          ${
            isAuto
              ? `<button type="button" class="btn-secondary" data-act="take-over">接管手操（到站停靠）</button>`
              : `<div class="btn-row">
                   <button type="button" class="btn-secondary" data-act="start-shuttle">往返 ${shuttleLabel}</button>
                   ${p.loopPurchased ? `<button type="button" class="btn-secondary" data-act="start-smart">智能全城</button>` : ''}
                 </div>
                 ${p.loopPurchased ? `<button type="button" class="btn-secondary" data-act="edit-loop">在地图绘制环线</button>` : ''}`
          }
          ${
            !p.loopPurchased
              ? p.loopUnlocked
                ? `<button type="button" class="btn-secondary" data-act="buy-loop" ${loopBuyGap ? 'disabled' : ''}>
                     ${loopBuyGap ? `L2 环线还差 ${money(loopBuyGap)}` : `解锁 L2 多城智能 (${money(PHASE_A.loopCost)})`}
                   </button>`
                : `<span class="auto-hint">买微面或累计净利 ${money(PHASE_A.loopUnlockNet)} 解锁 L2 多城智能</span>`
              : ''
          }
        </div>
      `;
    }

    const actionBodyHtml =
      v.status === 'traveling'
        ? `
          <div class="transit-box">
            <div class="sec-head">
              <strong>${CITIES[v.route.from].name} → ${CITIES[v.route.to].name}</strong>
              <span id="cardTransitEta">${fmtSec(v.durationMs - v.progressMs)}</span>
            </div>
            <div class="transit-bar"><span style="width:${pct}%"></span></div>
            <div class="fleet-sub">
              <span>${v.cargoGoodId ? `${GOODS[v.cargoGoodId].name} × ${v.cargoQuantity}` : '空车调拨'}</span>
              <strong style="color:var(--profit)">${v.lockedProfit > 0 ? `预计 +${money(v.lockedProfit)}` : '无货款'}</strong>
            </div>
            <span class="auto-hint">抵达${CITIES[v.route.to].name}自动结算${v.autopilot ? '并按巡航发车' : '并停靠待命'}</span>
          </div>
        `
        : `
          <div class="card-section">
            <div class="sec-head">
              <strong>1. 目的地</strong>
              <span>快捷键 1–3 / 点击地图</span>
            </div>
            <div class="dest-chips">
              ${recs
                .map(
                  (r, idx) => `
                  <button type="button" class="dest-chip ${r.to === selectedDest ? 'is-picked' : ''}" data-pick-dest="${r.to}">
                    <b>${idx + 1}. ${CITIES[r.to].name}</b>
                    <small>+${money(r.best.net)}</small>
                    <em>${fmtSec(r.durationMs)} · ${money(r.best.netPerMin)}/分</em>
                  </button>
                `,
                )
                .join('')}
            </div>
          </div>

          <div class="card-section">
            <div class="sec-head">
              <strong>2. 装货 · ${CITIES[v.currentCity].name} → ${CITIES[selectedDest].name}</strong>
              <span>${link.label}</span>
            </div>
            <div class="cargo-list" role="listbox" aria-label="本趟可装载货品">
              ${trip.goods
                .slice(0, 6)
                .map((g) => {
                  const picked = g.goodId === chosen.goodId;
                  return `
                    <button type="button" class="cargo-row ${picked ? 'is-picked' : ''}" data-pick-good="${g.goodId}" role="option" aria-selected="${picked}">
                      <canvas data-good="${g.goodId}" width="16" height="16" aria-hidden="true"></canvas>
                      <div class="cargo-info">
                        <div class="cargo-name-line">
                          <span>${GOODS[g.goodId].name}</span>
                          ${g.isOrigin ? '<span class="mini-tag origin">产地</span>' : ''}
                          ${g.isDemand ? '<span class="mini-tag demand">热销</span>' : ''}
                        </div>
                        <div class="cargo-price-line">
                          ${money(g.buy)}→${money(g.sell)} · ${g.quantity}件 · <i class="sat-dot ${satClass(g.heat)}"></i>${Math.round(g.heat * 100)}%
                        </div>
                      </div>
                      <div class="cargo-yield">
                        <strong>+${money(g.net)}</strong>
                        <small>${money(g.netPerMin)}/分</small>
                      </div>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>

          <div class="launch-group">
            <button type="button" class="btn-primary pixel-cut" data-act="launch">
              <span>${
                chosen.quantity > 0
                  ? `装满发车 · ${GOODS[chosen.goodId].name} ×${chosen.quantity}`
                  : `空车前往 ${CITIES[selectedDest].name}`
              }</span>
              <small>${
                chosen.quantity > 0
                  ? `进货 ${money(chosen.cost)} → 净赚 +${money(chosen.net)} · ${fmtSec(trip.durationMs)}`
                  : `免费调车至目标城 · ${fmtSec(trip.durationMs)}`
              }</small>
            </button>
            ${
              chosen.quantity > 0
                ? `<button type="button" class="btn-secondary" data-act="launch-empty">空车前往${CITIES[selectedDest].name}（${fmtSec(trip.durationMs)}）</button>`
                : ''
            }
          </div>
        `;

    dispatchCard.innerHTML = `
      <div class="card-section">
        <div class="fleet-head">
          <div class="fleet-title">
            <strong>${car.name}</strong>
            <span class="status-chip ${statusBadgeClass}">${statusText}</span>
          </div>
          ${
            nextCar
              ? `<button type="button" class="mini-btn" data-act="upgrade-car" ${nextCarGap ? 'disabled' : ''} title="升级运力至 ${nextCar.capacity} 件">
                   换${nextCar.name} ${money(nextCar.price)}
                 </button>`
              : `<span class="mini-tag origin">顶配</span>`
          }
        </div>
        <div class="fleet-sub">
          <span>载重 ${car.capacity} 件 · 累计 ${state.deliveries} 单</span>
          <span>工坊：${state.factory.built ? `${Math.round((state.factory.progressMs / PHASE_A.factoryCycleMs) * 100)}%` : '未建'}</span>
        </div>
      </div>

      ${actionBodyHtml}

      <div class="card-section">
        ${autoHtml}
      </div>

      ${
        !state.factory.built
          ? `<div class="card-section">
               <button type="button" class="btn-secondary" data-act="open-factory">
                 便携电源工坊（${money(PHASE_A.factoryCost)} · 自动产线）
               </button>
             </div>`
          : ''
      }
    `;

    paintGoodIcons(dispatchCard);
  }

  // --- Wire Smooth Cross-Browser Wheel Zoom, Drag Pan & Click Interactions ---
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const delta = e.deltaY < 0 ? 0.25 : -0.25;
      renderer.zoomAt(delta, nx, ny);
      syncZoomLabel();
      repositionProjectedPins();
    },
    { passive: false },
  );

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    didDrag = false;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (dragging) {
      const totalMoved = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);
      if (totalMoved > 4 && renderer.getView().zoom > 1.01) {
        didDrag = true;
        canvas.classList.add('is-panning');
        renderer.panBy(e.clientX - lastPointerX, e.clientY - lastPointerY);
        repositionProjectedPins();
      }
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      return;
    }

    const pt = renderer.clientToLogical(e.clientX, e.clientY);
    hovered = pt ? hitTestMap(pt.x, pt.y) : null;
    canvas.classList.toggle('is-target', hovered !== null);
    renderHovercard();
  });

  const endDrag = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    canvas.classList.remove('is-panning');
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if capture already released
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('pointerleave', () => {
    if (!dragging) {
      hovered = null;
      canvas.classList.remove('is-target');
      renderHovercard();
    }
  });

  canvas.addEventListener('dblclick', () => {
    renderer.resetView();
    syncZoomLabel();
    repositionProjectedPins();
  });

  canvas.addEventListener('click', (e) => {
    if (didDrag) {
      didDrag = false;
      return;
    }
    const pt = renderer.clientToLogical(e.clientX, e.clientY);
    if (!pt) return;
    const hit = hitTestMap(pt.x, pt.y);
    if (!hit) return;
    if (hit.kind === 'city') {
      pickDestination(hit.cityId);
    } else {
      const target =
        hit.link.from === state.vehicle.currentCity
          ? hit.link.to
          : hit.link.to === state.vehicle.currentCity
            ? hit.link.from
            : hit.link.to;
      pickDestination(target);
    }
  });

  zoomInBtn.onclick = () => {
    if (zoomInBtn.getAttribute('aria-disabled') === 'true') return;
    renderer.zoomAt(0.3, 0.5, 0.5);
    syncZoomLabel();
    repositionProjectedPins();
  };
  zoomOutBtn.onclick = () => {
    if (zoomOutBtn.getAttribute('aria-disabled') === 'true') return;
    renderer.zoomAt(-0.3, 0.5, 0.5);
    syncZoomLabel();
    repositionProjectedPins();
  };
  zoomResetBtn.onclick = () => {
    renderer.resetView();
    syncZoomLabel();
    repositionProjectedPins();
  };

  overlay.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-map-city]');
    if (!btn) return;
    pickDestination(btn.dataset.mapCity as CityId);
  });

  overlay.addEventListener('pointerover', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-map-city]');
    if (!btn) return;
    hovered = { kind: 'city', cityId: btn.dataset.mapCity as CityId };
    renderHovercard();
  });

  overlay.addEventListener('pointerout', (e) => {
    if ((e.target as HTMLElement).closest('[data-map-city]')) {
      hovered = null;
      renderHovercard();
    }
  });

  overlay.addEventListener('focusin', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-map-city]');
    if (!btn) return;
    hovered = { kind: 'city', cityId: btn.dataset.mapCity as CityId };
    renderHovercard();
  });

  overlay.addEventListener('focusout', () => {
    hovered = null;
    renderHovercard();
  });

  cancelLoopBtn.onclick = () => {
    loopDraft = null;
    syncUi(true);
  };
  confirmLoopBtn.onclick = finishLoopEdit;

  dispatchCard.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!target || target.disabled) return;

    if (target.dataset.pickDest) {
      pickDestination(target.dataset.pickDest as CityId);
      return;
    }
    if (target.dataset.pickGood) {
      selectedGood = target.dataset.pickGood as GoodId;
      syncUi(true);
      return;
    }

    switch (target.dataset.act) {
      case 'launch':
        launchSelected();
        break;
      case 'launch-empty': {
        ensureValidSelection();
        if (act({ type: 'dispatch', to: selectedDest, goodId: null })) {
          onManualDispatch();
          syncUi(true);
        }
        break;
      }
      case 'upgrade-car': {
        const nextCar = nextVehicle(state);
        if (nextCar && act({ type: 'buy-vehicle', tier: nextCar.id as Exclude<typeof nextCar.id, 'trike'> })) {
          syncUi(true);
        }
        break;
      }
      case 'buy-shuttle':
        if (act({ type: 'purchase-automation', tier: 'shuttle' })) syncUi(true);
        break;
      case 'buy-loop':
        if (act({ type: 'purchase-automation', tier: 'loop' })) syncUi(true);
        break;
      case 'start-shuttle':
        ensureValidSelection();
        if (act({ type: 'set-autopilot', autopilot: { mode: 'shuttle', a: state.vehicle.currentCity, b: selectedDest } })) {
          syncUi(true);
        }
        break;
      case 'start-smart':
        if (act({ type: 'set-autopilot', autopilot: { mode: 'smart' } })) syncUi(true);
        break;
      case 'edit-loop':
        loopDraft = [state.vehicle.currentCity];
        syncUi(true);
        break;
      case 'take-over':
        if (act({ type: 'take-over' })) syncUi(true);
        break;
      case 'open-factory':
        onOpenFactory();
        break;
    }
  });

  function updateFleetBubble() {
    const v = state.vehicle;
    let pt;
    if (v.status === 'traveling') {
      pt = routeCurvePoint(v.route.from, v.route.to, Math.min(1, Math.max(0, currentVehicleProgress(state))));
      fleetBubble.textContent = `${v.autopilot ? '巡航 ' : ''}${fmtSec(v.durationMs - v.progressMs)}`;
      fleetBubble.className = `fleet-bubble ${v.autopilot ? 'is-auto' : ''}`;
    } else {
      const dock = CITY_LP[v.currentCity];
      pt = { x: dock.x - 18, y: dock.y + 8 };
      fleetBubble.textContent = v.status === 'arriving' ? '结算中' : '待命';
      fleetBubble.className = 'fleet-bubble is-docked';
    }
    const pos = renderer.logicalToPercent({ x: pt.x, y: pt.y - 10 });
    const out = pos.leftPct < -4 || pos.leftPct > 104 || pos.topPct < -6 || pos.topPct > 106;
    fleetBubble.hidden = out;
    if (!out) {
      fleetBubble.style.left = `${pos.leftPct.toFixed(2)}%`;
      fleetBubble.style.top = `${pos.topPct.toFixed(2)}%`;
    }
  }

  function syncUi(force = false) {
    ensureValidSelection();
    syncZoomLabel();
    renderCityPins(force);
    renderDispatchCard(force);
    updateFleetBubble();
  }

  syncZoomLabel();

  return {
    drawFrame(timeMs, ambience, reducedMotion) {
      ensureValidSelection();
      renderer.draw({
        state,
        selectedDest: state.vehicle.status === 'traveling' ? state.vehicle.route.to : selectedDest,
        hovered,
        loopDraft,
        ambience,
        timeMs,
        reducedMotion,
      });
      updateFleetBubble();
    },
    syncUi,
    fitViewport,
    getSelectedDest: () => {
      ensureValidSelection();
      return selectedDest;
    },
    setSelectedDest(cityId) {
      pickDestination(cityId);
    },
    getSelectedGood: () => {
      ensureValidSelection();
      return selectedGood;
    },
    setSelectedGood(goodId) {
      selectedGood = goodId;
      syncUi(true);
    },
    selectCityByRank(rankIndex) {
      const recs = recommendedDestinations(state);
      const target = recs[rankIndex];
      if (target) pickDestination(target.to);
    },
    launchSelected,
    cancelLoopEdit() {
      if (loopDraft !== null) {
        loopDraft = null;
        syncUi(true);
      }
    },
    isEditingLoop: () => loopDraft !== null,
  };
}
