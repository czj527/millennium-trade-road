import {
  CITIES,
  CITY_IDS,
  FACTORY_CITY,
  FACTORY_RAW_GOOD,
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
  factoryFinishedCap,
  factoryRawCap,
  heatExplain,
  nextVehicle,
  quoteFactoryRawSupply,
  quoteSnapshotKey,
  quoteTrip,
  recommendedDestinations,
  routeBestSummary,
  routeDurationMs,
  vehicleSpec,
} from '../core/economy';
import { currentVehicleProgress } from '../core/simulation';
import type { Command, GameState, TripGoodQuote } from '../core/types';
import type { AssetPackRegistry } from '../render/assetPack';
import { paintGoodIcons } from '../render/emblems';
import {
  CITY_LP,
  bayMapRenderer,
  hitTestMap,
  routeCurvePoint,
  type MapHit,
  type MapMilestoneKind,
} from '../render/mapCanvas';
import { FACTORY_PLOT_LP } from '../render/mapDistricts';
import type { AmbienceId } from '../render/lighting';

export interface MapControllerApi {
  drawFrame: (timeMs: number, ambience: AmbienceId, reducedMotion: boolean) => void;
  triggerMilestone: (kind: MapMilestoneKind) => void;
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
const fmtRate = (v: number) => (v >= 1000 ? `¥${(v / 1000).toFixed(1)}k/分` : `¥${Math.round(v)}/分`);
const fmtCooldown = (sec: number) =>
  sec <= 0 ? '无冷却' : sec >= 60 ? `约${Math.ceil(sec / 60)}分回冷` : `约${sec}s回冷`;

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
  onRequestUpgrade: () => void,
  notify: (msg: string) => void,
  assetPack?: AssetPackRegistry,
): MapControllerApi {
  const mapFrame = document.getElementById('mapFrame') as HTMLElement;
  const canvas = document.getElementById('bayMap') as HTMLCanvasElement;

  function fitViewport() {
    repositionProjectedPins();
  }

  new ResizeObserver(() => {
    repositionProjectedPins();
  }).observe(mapFrame);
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
  let goodManuallyPicked = false;
  let goodsExpanded = false;
  let hovered: MapHit = null;
  let loopDraft: CityId[] | null = null;
  let lastCityAnchor: CityId = state.vehicle.currentCity;
  let lastCardSig = '';
  let lastPinsSig = '';
  let lastHoverQuoteKey = '';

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
      goodManuallyPicked = false;
      return;
    }
    const trip = quoteTrip(state, selectedDest);
    if (!goodManuallyPicked || !selectedGood || !trip.goods.some((g) => g.goodId === selectedGood)) {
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
    goodManuallyPicked = false;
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
      cargoKind: chosen.quantity > 0 ? chosen.cargoKind : 'standard',
    });
    if (ok) {
      goodManuallyPicked = false;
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
        const hex = heatExplain(q.best.heat);
        tripHtml = `
          <div class="hc-row">
            <span>经由 ${link.label}</span>
            <b>${fmtSec(q.durationMs)}</b>
          </div>
          <div class="hc-row">
            <span>最优推荐 · ${GOODS[q.best.goodId].name}${q.best.cargoKind === 'factory-finished' ? '（工坊直发）' : ''}</span>
            <b class="hc-profit">+${money(q.best.net)} (${money(q.best.netPerMin)}/分)</b>
          </div>
          <div class="hc-row">
            <span>返程衔接 · →${CITIES[q.returnBest.to].name}</span>
            <b>+${money(q.returnBest.net)} · 两程 ${fmtRate(q.twoLegNetPerMin)}</b>
          </div>
          <div class="hc-row">
            <span>路线热度 · 保留${hex.retentionPct}%价差</span>
            <b><i class="sat-dot ${satClass(q.best.heat)}"></i>${hex.heatPct}%${hex.cooldownSec > 0 ? ` (${fmtCooldown(hex.cooldownSec)})` : ''}</b>
          </div>
          ${
            q.best.hasCommission
              ? `<div class="hc-row"><span>货运急单补贴</span><b class="hc-profit">+${money(q.best.commissionBonus)}</b></div>`
              : ''
          }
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
    } else if (hovered.kind === 'factory') {
      anchorPct = renderer.logicalToPercent(FACTORY_PLOT_LP);
      const f = state.factory;
      hovercard.innerHTML = f.built
        ? `
          <div class="hc-head">
            <strong>便携电源工坊</strong>
            <span>${f.mode === 'self-operated' ? '自营供应链' : '托管采购中'}</span>
          </div>
          <div class="hc-row">
            <span>原料仓（回收电芯）</span>
            <b>${f.rawStock} / ${factoryRawCap(state)} 件</b>
          </div>
          <div class="hc-row">
            <span>成品仓（便携电源）</span>
            <b class="hc-profit">${f.finishedStock} / ${factoryFinishedCap(state)} 件</b>
          </div>
          <div class="hc-row">
            <span>累计产值净利</span>
            <b>+${money(f.lifetimeNet)}</b>
          </div>
          <div class="hc-row">
            <span>点击地块管理产线</span>
            <b>巷口西谷</b>
          </div>
        `
        : `
          <div class="hc-head">
            <strong>西谷工业地块</strong>
            <span>待开发 · 临近货运铁路支线</span>
          </div>
          <div class="hc-row">
            <span>可建设施</span>
            <b>便携电源工坊 (${money(PHASE_A.factoryCost)})</b>
          </div>
          <div class="hc-row">
            <span>点击打开工坊面板</span>
            <b>潮汐港电芯直供</b>
          </div>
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
    const qKey = quoteSnapshotKey(state);
    const sig = `${qKey}:${selectedDest}:${loopDraft?.join(',') ?? ''}:${state.deliveries}:${view.zoom.toFixed(2)}:${Math.round(view.panX)}:${Math.round(view.panY)}`;
    if (!force && sig === lastPinsSig) return;
    lastPinsSig = sig;

    const recs = recommendedDestinations(state);
    const recMap = new Map(recs.map((r) => [r.to, r]));

    const tip = state.marketTip;
    overlay.innerHTML = CITY_IDS.map((cid) => {
      const city = CITIES[cid];
      const pos = renderer.logicalToPercent(CITY_LP[cid]);
      const out = pos.leftPct < -4 || pos.leftPct > 104 || pos.topPct < -6 || pos.topPct > 106;
      const isHere = cid === v.currentCity && v.status !== 'traveling';
      const isDest = cid === selectedDest && cid !== v.currentCity;
      const loopIdx = loopDraft ? loopDraft.indexOf(cid) : -1;
      const rec = recMap.get(cid);
      const isTipTarget =
        !!tip &&
        ((v.currentCity === tip.from && cid === tip.to) ||
          (v.currentCity !== tip.from && cid === tip.from));
      const hasFactoryStock =
        cid === FACTORY_CITY &&
        state.factory.built &&
        state.factory.mode === 'self-operated' &&
        state.factory.finishedStock > 0;

      return `
        <button
          type="button"
          class="map-city-pin ${isHere ? 'is-here' : ''} ${isDest ? 'is-dest' : ''} ${isTipTarget ? 'is-comm' : ''}"
          data-map-city="${cid}"
          style="left:${pos.leftPct.toFixed(2)}%;top:${pos.topPct.toFixed(2)}%"
          aria-pressed="${isDest}"
          ${out ? 'hidden' : ''}
        >
          ${loopIdx >= 0 ? `<span class="pin-loop-idx">${loopIdx + 1}</span>` : ''}
          ${isHere ? `<span class="pin-badge">停靠</span>` : `<span class="pin-arrow">▸</span>`}
          <span>${city.name}</span>
          ${isTipTarget ? `<span class="pin-comm-tag">急</span>` : ''}
          ${hasFactoryStock ? `<span class="pin-fac-tag">产${state.factory.finishedStock}</span>` : ''}
          ${!isHere && rec ? `<span class="pin-yield">+${money(rec.best.net)}</span>` : ''}
        </button>
      `;
    }).join('');
  }

  function renderCargoRow(g: TripGoodQuote, chosenId: GoodId, isTopRec: boolean): string {
    const picked = g.goodId === chosenId;
    const hex = heatExplain(g.heat);
    const isFactoryFin = g.cargoKind === 'factory-finished';
    const heatTip =
      hex.heatPct > 0
        ? `当前热度 ${hex.heatPct}%（价差保留 ${hex.retentionPct}%，${fmtCooldown(hex.cooldownSec)}）`
        : '线路冷门，保留 100% 满额价差';
    const priceDetail = isFactoryFin
      ? `工坊自产 · 0现金垫付 · ${g.quantity}件 · 售${money(g.sell)}`
      : `${money(g.buy)}→${money(g.sell)} · ${g.quantity}件 · <i class="sat-dot ${satClass(g.heat)}"></i>${hex.heatPct}%${hex.heatPct >= 20 ? `(留${hex.retentionPct}%)` : ''}`;
    return `
      <button type="button" class="cargo-row ${picked ? 'is-picked' : ''} ${g.hasCommission ? 'is-comm' : ''}" data-pick-good="${g.goodId}" role="option" aria-selected="${picked}" title="${heatTip}">
        <canvas data-good="${g.goodId}" width="16" height="16" aria-hidden="true"></canvas>
        <div class="cargo-info">
          <div class="cargo-name-line">
            <span class="cargo-name-text">${GOODS[g.goodId].name}</span>
            ${g.hasCommission ? `<span class="mini-tag comm">急单+${money(g.commissionBonus)}</span>` : ''}
            ${isFactoryFin ? '<span class="mini-tag factory">工坊直发</span>' : ''}
            ${!isFactoryFin && !g.hasCommission && isTopRec ? '<span class="mini-tag rec">推荐</span>' : ''}
            ${!isFactoryFin && g.isOrigin ? '<span class="mini-tag origin">产地</span>' : ''}
            ${g.isDemand ? '<span class="mini-tag demand">热销</span>' : ''}
          </div>
          <div class="cargo-price-line">${priceDetail}</div>
        </div>
        <div class="cargo-yield">
          <strong>+${money(g.net)}</strong>
          <small>${money(g.netPerMin)}/分</small>
        </div>
      </button>
    `;
  }

  // --- Right Pinned-CTA Dispatch & Progression Rail ---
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
    const chosenIdx = trip.goods.findIndex((g) => g.goodId === chosen.goodId);
    const link = getRoadLink(v.currentCity, selectedDest);
    const pct = Math.round(currentVehicleProgress(state) * 100);
    const qKey = quoteSnapshotKey(state);
    const showMoreOpen = goodsExpanded || chosenIdx >= 3;

    const cardSig = [
      qKey,
      v.route.from,
      v.route.to,
      v.cargoGoodId ?? '-',
      v.cargoKind,
      v.cargoQuantity,
      v.autopilot?.mode ?? 'manual',
      selectedDest,
      chosen.goodId,
      showMoreOpen ? 'open' : 'closed',
      state.deliveries,
      p.shuttleUnlocked,
      p.shuttlePurchased,
      p.loopUnlocked,
      p.loopPurchased,
      p.smartUnlocked,
      p.smartPurchased,
      state.factory.built,
      state.factory.mode,
      state.factory.rawStock,
      state.factory.finishedStock,
      Math.floor(state.factory.progressMs / 3000),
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

    // Loop Banner ONLY shows when actively drawing an L2 loop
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
          : `停靠·${CITIES[v.currentCity].name}`;

    const pendingCarName =
      v.pendingTier === 'microvan' ? '微面' : v.pendingTier === 'box-truck' ? '厢式货车' : '';

    const upgradeCtrlHtml = v.pendingTier
      ? `<span class="fleet-pending-tag" title="本趟抵达后自动完成交车换装">待交车·${pendingCarName}</span>`
      : nextCar
        ? `<button type="button" class="fleet-upgrade-btn ${nextCarGap === 0 ? 'is-ready' : ''}" data-act="upgrade-car" title="查看换购${nextCar.name}运力与周转金预测">
             ${nextCarGap === 0 ? `换${nextCar.name}` : `升级车辆`}
           </button>`
        : `<span class="mini-tag origin">顶配</span>`;

    // Compact Automation Bar (pinned cleanly at footer bottom)
    const shuttleFrom = v.status === 'traveling' ? v.route.from : v.currentCity;
    const shuttleTo = v.status === 'traveling' ? v.route.to : selectedDest;
    let autoHtml = '';
    if (!p.shuttlePurchased) {
      if (!p.shuttleUnlocked) {
        const dPct = Math.min(100, Math.round((state.deliveries / PHASE_A.shuttleUnlockDeliveries) * 100));
        const nPct = Math.min(100, Math.round((state.lifetimeNet / PHASE_A.shuttleUnlockNet) * 100));
        const progPct = Math.max(dPct, nPct);
        autoHtml = `
          <div class="auto-box">
            <div class="sec-head">
              <strong>雇佣副驾（自动往返）</strong>
              <span>${money(state.lifetimeNet)} / ${money(PHASE_A.shuttleUnlockNet)}</span>
            </div>
            <div class="auto-progress"><span style="width:${progPct}%"></span></div>
          </div>
        `;
      } else {
        const gap = shortfall(state, PHASE_A.shuttleCost);
        autoHtml = `
          <div class="auto-box is-ready">
            <button type="button" class="btn-secondary" data-act="buy-shuttle" ${gap ? 'disabled' : ''}>
              ${
                gap
                  ? `雇佣副驾还差 ${money(gap)}（含周转金）`
                  : `雇佣副驾并开启 ${CITIES[shuttleFrom].name}⇄${CITIES[shuttleTo].name} · ${money(PHASE_A.shuttleCost)}`
              }
            </button>
          </div>
        `;
      }
    } else {
      const isAuto = v.autopilot !== null;
      const loopBuyGap = shortfall(state, PHASE_A.loopCost);
      const smartBuyGap = shortfall(state, PHASE_A.smartCost);
      const shuttleShort = `${CITIES[shuttleFrom].name}⇄${CITIES[shuttleTo].name}`;
      const tierBadge = p.smartPurchased
        ? 'L3 智能调度中心'
        : p.loopPurchased
          ? 'L2 多城环线'
          : 'L1 副驾往返';
      const activeModeLabel =
        v.autopilot?.mode === 'smart'
          ? 'L3 低热均衡巡航中'
          : v.autopilot?.mode === 'loop'
            ? `L2 ${v.autopilot.cities.length}城环线巡航中`
            : 'L1 副驾往返巡航中';
      autoHtml = `
        <div class="auto-box ${isAuto ? 'is-active' : ''}">
          <div class="sec-head">
            <strong>${isAuto ? activeModeLabel : '自动调度'}</strong>
            <span>${tierBadge}</span>
          </div>
          ${
            isAuto
              ? `<button type="button" class="btn-secondary" data-act="take-over">接管手操（到站停靠）</button>`
              : `<div class="btn-row">
                   <button type="button" class="btn-secondary" data-act="start-shuttle" title="固定往返 ${shuttleShort}">开启往返</button>
                   ${p.loopPurchased ? `<button type="button" class="btn-secondary" data-act="edit-loop" title="规划 2–4 城环线，支持自营工坊全自动联运">绘环线</button>` : ''}
                   ${p.smartPurchased ? `<button type="button" class="btn-secondary" data-act="start-smart" title="全网低热均衡巡航，并自动兼容自营工坊补料提货">智能巡航</button>` : ''}
                 </div>`
          }
          ${
            !p.loopPurchased && p.loopUnlocked
              ? `<button type="button" class="btn-secondary" data-act="buy-loop" ${loopBuyGap ? 'disabled' : ''}>
                   ${loopBuyGap ? `L2 多城环线还差 ${money(loopBuyGap)}` : `开通 L2 多城环线 (${money(PHASE_A.loopCost)})`}
                 </button>`
              : !p.smartPurchased && p.smartUnlocked
                ? `<button type="button" class="btn-secondary" data-act="buy-smart" ${smartBuyGap ? 'disabled' : ''}>
                     ${smartBuyGap ? `L3 智能调度还差 ${money(smartBuyGap)}` : `建立 L3 智能调度中心 (${money(PHASE_A.smartCost)})`}
                   </button>`
                : ''
          }
        </div>
      `;
    }

    const rawSupply =
      v.status !== 'traveling' && selectedDest === FACTORY_CITY && trip.factorySupplyReady
        ? quoteFactoryRawSupply(state)
        : null;
    const rawSupplyHtml =
      rawSupply && rawSupply.quantity > 0
        ? `
          <div class="factory-supply-strip">
            <div class="factory-supply-info">
              <strong>工坊自营供料 · 回收电芯 ×${rawSupply.quantity}</strong>
              <span>原料仓 ${state.factory.rawStock}/${factoryRawCap(state)} · 成品销玻璃湾预计 +${money(rawSupply.projectedChainNet)}${rawSupply.leavesLowCash ? '（余现较紧）' : ''}</span>
            </div>
            <button type="button" class="factory-supply-btn" data-act="supply-factory-raw">运回入库</button>
          </div>
        `
        : '';

    const transitCargoLabel =
      v.cargoKind === 'factory-raw'
        ? `工坊原料 · ${GOODS[FACTORY_RAW_GOOD].name} × ${v.cargoQuantity}`
        : v.cargoKind === 'factory-finished'
          ? `工坊直发 · 便携电源 × ${v.cargoQuantity}`
          : v.cargoGoodId
            ? `${GOODS[v.cargoGoodId].name} × ${v.cargoQuantity}`
            : '空车调拨';

    const transitProfitLabel =
      v.cargoKind === 'factory-raw'
        ? '抵巷口入原料仓'
        : v.lockedProfit > 0
          ? `预计 +${money(v.lockedProfit)}${v.cargoCommissionBonus > 0 ? ' (含急单)' : ''}`
          : '无货款';

    const tip = state.marketTip;
    const bodyHtml =
      v.status === 'traveling'
        ? (() => {
            const nextHops = recommendedDestinations(state, false, v.route.to);
            return `
              <div class="transit-box">
                <div class="sec-head">
                  <strong>${CITIES[v.route.from].name} → ${CITIES[v.route.to].name}</strong>
                  <span id="cardTransitEta">${fmtSec(v.durationMs - v.progressMs)}</span>
                </div>
                <div class="transit-bar"><span style="width:${pct}%"></span></div>
                <div class="fleet-sub">
                  <span>${transitCargoLabel}</span>
                  <strong style="color:var(--profit)">${transitProfitLabel}</strong>
                </div>
                <span class="auto-hint">抵达${CITIES[v.route.to].name}自动结算${v.pendingTier ? `并完成${pendingCarName}交车` : v.autopilot ? '并按巡航发车' : '并停靠待命'}</span>
              </div>

              <div class="card-section">
                <div class="sec-head">
                  <strong>下一站参考 · 从${CITIES[v.route.to].name}出发</strong>
                  <span>两程联动快照</span>
                </div>
                <div class="next-hop-list">
                  ${nextHops
                    .map(
                      (nh) => `
                        <div class="next-hop-row" title="下一程最优：${GOODS[nh.best.goodId].name} +${money(nh.best.net)}，返程→${CITIES[nh.returnBest.to].name} 两程 ${fmtRate(nh.twoLegNetPerMin)}">
                          <strong>→ ${CITIES[nh.to].name}</strong>
                          <span>${GOODS[nh.best.goodId].name} · 返${CITIES[nh.returnBest.to].name.slice(0, 2)}</span>
                          <b>+${money(nh.best.net)}</b>
                        </div>
                      `,
                    )
                    .join('')}
                </div>
              </div>
            `;
          })()
        : `
          <div class="card-section">
            <div class="sec-head">
              <strong>目的地</strong>
              <span>1–3 快选 · 含返程两程率</span>
            </div>
            <div class="dest-chips">
              ${recs
                .map((r, idx) => {
                  const isTipDest = !!tip && v.currentCity === tip.from && r.to === tip.to;
                  const isTipOrigin = !!tip && tip.accepted && v.currentCity !== tip.from && r.to === tip.from;
                  const hex = heatExplain(r.best.heat);
                  const chipTitle = `${CITIES[r.to].name} · 本程 +${money(r.best.net)} (${money(r.best.netPerMin)}/分) · 返程→${CITIES[r.returnBest.to].name} +${money(r.returnBest.net)} · 两程合计 ${fmtRate(r.twoLegNetPerMin)} · ${hex.label}`;
                  return `
                  <button type="button" class="dest-chip ${r.to === selectedDest ? 'is-picked' : ''} ${isTipDest || isTipOrigin ? 'is-comm' : ''}" data-pick-dest="${r.to}" title="${chipTitle}">
                    <b>${idx + 1}. ${CITIES[r.to].name}${isTipDest ? '·急' : isTipOrigin ? '·接' : ''}</b>
                    <small>+${money(r.best.net)}</small>
                    <em>两程 ${fmtRate(r.twoLegNetPerMin)}</em>
                  </button>
                `;
                })
                .join('')}
            </div>
            <div class="return-preview-strip" title="抵${CITIES[selectedDest].name}后若顺势发往${CITIES[trip.returnBest.to].name}（${GOODS[trip.returnBest.goodId].name}），两程总净利 ${money(trip.twoLegNet)}">
              <span>返程→<b>${CITIES[trip.returnBest.to].name}</b>(${GOODS[trip.returnBest.goodId].name} +${money(trip.returnBest.net)})</span>
              <strong>两程 ${fmtRate(trip.twoLegNetPerMin)}</strong>
            </div>
          </div>

          ${rawSupplyHtml}

          <div class="card-section">
            <div class="sec-head">
              <strong>推荐货物 · ${link.label}</strong>
              <span>${fmtSec(trip.durationMs)}${trip.cooldownSec > 0 ? ` · 热度${Math.round(trip.best.heat * 100)}%` : ''}</span>
            </div>
            <div class="cargo-list" role="listbox" aria-label="本趟可装载货品">
              ${trip.goods
                .slice(0, 3)
                .map((g, i) => renderCargoRow(g, chosen.goodId, i === 0))
                .join('')}
            </div>
            <details class="more-goods-disclosure" id="moreGoodsDetails" ${showMoreOpen ? 'open' : ''}>
              <summary>查看其余 ${trip.goods.length - 3} 种货物</summary>
              <div class="more-goods-list" role="listbox" aria-label="其余可选货品">
                ${trip.goods
                  .slice(3)
                  .map((g) => renderCargoRow(g, chosen.goodId, false))
                  .join('')}
              </div>
            </details>
          </div>
        `;

    const launchMeta =
      chosen.quantity > 0
        ? chosen.cargoKind === 'factory-finished'
          ? `工坊直发·0垫资 · ${fmtSec(trip.durationMs)}`
          : chosen.commissionBonus > 0
            ? `含急单 +${money(chosen.commissionBonus)} · ${fmtSec(trip.durationMs)}`
            : `本金 ${money(chosen.cost)} · ${fmtSec(trip.durationMs)}`
        : `免费调车 · ${fmtSec(trip.durationMs)}`;

    const launchFooterHtml =
      v.status === 'traveling'
        ? ''
        : `
          <div class="launch-summary">
            <div class="launch-summary-left">
              <span class="launch-summary-profit">${chosen.quantity > 0 ? `+${money(chosen.net)}` : '空车调拨'}</span>
              <span class="launch-summary-meta">${launchMeta}</span>
            </div>
            ${
              chosen.quantity > 0
                ? `<button type="button" class="inline-link-btn" data-act="launch-empty" title="不进货直接空车调往${CITIES[selectedDest].name}">空车调拨</button>`
                : ''
            }
          </div>
          <button type="button" class="btn-primary pixel-cut" data-act="launch">
            <span>${
              chosen.quantity > 0
                ? `${chosen.cargoKind === 'factory-finished' ? '工坊直发' : '装满发车'} · ${GOODS[chosen.goodId].name} ×${chosen.quantity}`
                : `空车前往 ${CITIES[selectedDest].name}`
            }</span>
          </button>
        `;

    const factorySubLabel = state.factory.built
      ? state.factory.mode === 'self-operated'
        ? `自营工坊 料${state.factory.rawStock}/成${state.factory.finishedStock}`
        : `托管工坊 ${Math.round((state.factory.progressMs / PHASE_A.factoryCycleMs) * 100)}%`
      : `建工坊 ${money(PHASE_A.factoryCost)}`;

    dispatchCard.innerHTML = `
      <div class="dispatch-head">
        <div class="fleet-head">
          <div class="fleet-title">
            <strong>${car.name}</strong>
            <span class="status-chip ${statusBadgeClass}" title="${statusText}">${statusText}</span>
          </div>
          ${upgradeCtrlHtml}
        </div>
        <div class="fleet-sub">
          <span>运力 ${car.capacity} 件 · 累计 ${state.deliveries} 单</span>
          <button type="button" class="inline-link-btn" data-act="open-factory">${factorySubLabel}</button>
        </div>
      </div>

      <div class="dispatch-body">
        ${bodyHtml}
      </div>

      <div class="dispatch-footer">
        ${launchFooterHtml}
        ${autoHtml}
      </div>
    `;

    const moreDetails = dispatchCard.querySelector<HTMLDetailsElement>('#moreGoodsDetails');
    if (moreDetails) {
      moreDetails.addEventListener('toggle', () => {
        goodsExpanded = moreDetails.open;
      });
    }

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
    } else if (hit.kind === 'factory') {
      onOpenFactory();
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

  dispatchCard.addEventListener('keydown', (e) => {
    const opt = (e.target as HTMLElement)?.closest<HTMLButtonElement>('[role="option"][data-pick-good]');
    if (!opt) return;
    const listbox = opt.closest<HTMLElement>('[role="listbox"]');
    if (!listbox) return;
    const options = [...listbox.querySelectorAll<HTMLButtonElement>('[role="option"][data-pick-good]')];
    const idx = options.indexOf(opt);
    if (idx < 0) return;
    let nextIdx = -1;
    if (e.key === 'ArrowDown') nextIdx = (idx + 1) % options.length;
    else if (e.key === 'ArrowUp') nextIdx = (idx - 1 + options.length) % options.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = options.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = options[nextIdx];
      target.focus();
      if (target.dataset.pickGood) {
        selectedGood = target.dataset.pickGood as GoodId;
        goodManuallyPicked = true;
        syncUi(true);
        const refocused = dispatchCard.querySelector<HTMLButtonElement>(
          `[role="option"][data-pick-good="${selectedGood}"]`,
        );
        refocused?.focus();
      }
    }
  });

  dispatchCard.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!target || target.disabled) return;

    if (target.dataset.pickDest) {
      pickDestination(target.dataset.pickDest as CityId);
      return;
    }
    if (target.dataset.pickGood) {
      selectedGood = target.dataset.pickGood as GoodId;
      goodManuallyPicked = true;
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
          goodManuallyPicked = false;
          onManualDispatch();
          syncUi(true);
        }
        break;
      }
      case 'supply-factory-raw': {
        if (
          act({
            type: 'dispatch',
            to: FACTORY_CITY,
            goodId: FACTORY_RAW_GOOD,
            cargoKind: 'factory-raw',
          })
        ) {
          goodManuallyPicked = false;
          onManualDispatch();
          syncUi(true);
        }
        break;
      }
      case 'upgrade-car': {
        onRequestUpgrade();
        break;
      }
      case 'buy-shuttle': {
        ensureValidSelection();
        const a = state.vehicle.status === 'traveling' ? state.vehicle.route.from : state.vehicle.currentCity;
        const b = state.vehicle.status === 'traveling' ? state.vehicle.route.to : selectedDest;
        if (
          act({
            type: 'purchase-automation',
            tier: 'shuttle',
            autoStart: { mode: 'shuttle', a, b },
          })
        ) {
          syncUi(true);
        }
        break;
      }
      case 'buy-loop':
        if (act({ type: 'purchase-automation', tier: 'loop' })) syncUi(true);
        break;
      case 'buy-smart':
        if (
          act({
            type: 'purchase-automation',
            tier: 'smart',
            autoStart: { mode: 'smart' },
          })
        ) {
          syncUi(true);
        }
        break;
      case 'start-shuttle': {
        ensureValidSelection();
        const a = state.vehicle.status === 'traveling' ? state.vehicle.route.from : state.vehicle.currentCity;
        const b = state.vehicle.status === 'traveling' ? state.vehicle.route.to : selectedDest;
        if (act({ type: 'set-autopilot', autopilot: { mode: 'shuttle', a, b } })) {
          syncUi(true);
        }
        break;
      }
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
    // When docked idle, the city pin already shows an orange "停靠" badge — hide redundant "待命" bubble so landmarks stay unobstructed!
    if (v.status === 'docked') {
      fleetBubble.hidden = true;
      return;
    }
    let pt;
    if (v.status === 'traveling') {
      pt = routeCurvePoint(v.route.from, v.route.to, Math.min(1, Math.max(0, currentVehicleProgress(state))));
      fleetBubble.textContent = `${v.autopilot ? '巡航 ' : ''}${fmtSec(v.durationMs - v.progressMs)}`;
      fleetBubble.className = `fleet-bubble ${v.autopilot ? 'is-auto' : ''}`;
    } else {
      const dock = CITY_LP[v.currentCity];
      pt = { x: dock.x - 24, y: dock.y + 12 };
      fleetBubble.textContent = '结算中';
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
    const qKey = quoteSnapshotKey(state);
    if (hovered && (force || qKey !== lastHoverQuoteKey)) {
      lastHoverQuoteKey = qKey;
      renderHovercard();
    }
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
    triggerMilestone(kind) {
      renderer.triggerMilestone(kind);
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
      goodManuallyPicked = true;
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
