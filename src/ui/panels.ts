import {
  CITIES,
  CITY_IDS,
  FACTORY_CITY,
  GOODS,
  GOOD_IDS,
  PHASE_A,
  formatMoney as money,
  type CityId,
} from '../core/balance';
import { shortfall } from '../core/commands';
import {
  batchQuote,
  commissionMatches,
  factoryFinishedCap,
  factoryFinishedUnitPrice,
  factoryRawCap,
  factorySelfBatchUnits,
  getRouteQuote,
  heatExplain,
  msUntilNextMarketTick,
  quoteFactoryFinished,
  routeKey,
} from '../core/economy';
import type { DesktopSnapshot } from '../desktop/tauriBridge';
import type { Command, GameState } from '../core/types';
import { paintGoodIcons } from '../render/emblems';
import { AMBIENCES, AMBIENCE_CYCLE, type AmbienceId } from '../render/lighting';
import type { DrawerTab, PanelCtx, PanelModule } from './panelTypes';

export type { DrawerTab };
export type UiSkin = 'pixel-hud' | 'sheet';
export type SchemePref = 'light' | 'dark' | 'system';

export interface DrawerThemeCallbacks {
  getSkin: () => UiSkin;
  setSkin: (skin: UiSkin) => void;
  getScheme: () => SchemePref;
  setScheme: (scheme: SchemePref) => void;
  getSystemIsDark: () => boolean;
  getAmbience: () => AmbienceId;
  setAmbience: (next: AmbienceId) => void;
  getAutoCycle: () => boolean;
  toggleAutoCycle: () => void;
  getShaderEnabled: () => boolean;
  toggleShader: () => void;
  getLowPower: () => boolean;
  toggleLowPower: () => void;
  getMuted: () => boolean;
  toggleMuted: () => void;
  isCompact: () => boolean;
  getPanelCtx: () => PanelCtx;
  modules?: Partial<Record<'rocket' | 'stocks' | 'room', PanelModule>>;
  saveModule?: PanelModule;
  onRequestResetSave: () => void;
  onDrawerStateChange?: (openTab: DrawerTab | null) => void;
  desktop?: {
    getSnapshot: () => DesktopSnapshot | null;
    toggleClickThrough: () => void;
    hideToTray: () => void;
    realignDock: () => void;
    getStartSkin: () => UiSkin;
    setStartSkin: (next: UiSkin) => void;
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const TITLES: Record<DrawerTab, string> = {
  market: '全城实时行情与收购价',
  factory: '便携电源工坊',
  rocket: '航天研发与发射',
  stocks: '实业联动盘口',
  room: '个人小屋与陈列',
  book: '经营账本与电台日志',
  options: '视图、光影、音效与存档',
};

export const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;

export const text = (id: string, value: string) => {
  const node = document.getElementById(id);
  if (node) node.textContent = value;
};

export const timer = (ms: number) => {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};

export function createDrawerController(
  state: GameState,
  act: (cmd: Command) => boolean,
  getMoving: () => boolean,
  toggleMotion: () => void,
  getSaveOk: () => boolean,
  theme: DrawerThemeCallbacks,
) {
  const dialog = el<HTMLDialogElement>('drawer');
  const body = el('drawerBody');
  const msg = el('drawerMsg');
  const tabs = [...dialog.querySelectorAll<HTMLButtonElement>('[data-tab]')];

  let activeTab: DrawerTab = 'market';
  let marketOrigin: CityId | null = null;
  let mountedModule: PanelModule | null = null;
  let mountedKind: DrawerTab | 'save' | null = null;
  let suppressCloseEvent = false;
  let presentedModal: boolean | null = null;

  function unmountActiveModule() {
    if (mountedModule) {
      mountedModule.unmount();
      mountedModule = null;
      mountedKind = null;
    }
  }

  function syncTabMeta() {
    const stocksUnlocked = state.factory.built;
    text('drawerHeading', TITLES[activeTab]);
    tabs.forEach((btn) => {
      const tabId = btn.dataset.tab as DrawerTab;
      const sel = tabId === activeTab;
      btn.setAttribute('aria-selected', String(sel));
      btn.toggleAttribute('focusgroupstart', sel);
      if (tabId === 'stocks') {
        if (stocksUnlocked) {
          btn.removeAttribute('data-locked');
          btn.title = '实业联动盘口';
        } else {
          btn.setAttribute('data-locked', 'true');
          btn.title = '建成便携电源工坊后解锁';
        }
      }
    });
  }

  function desktopModeLabel(snap: DesktopSnapshot | null): string {
    if (!snap) return '桌面壳已连接';
    const modeLabel =
      snap.windowMode === 'dock-quiet'
        ? '32px 静默条'
        : snap.windowMode === 'dock'
          ? '168px 贴底'
          : snap.windowMode === 'dock-map'
            ? '底栏+弹窗'
            : '完整窗口';
    return `${modeLabel} · ${snap.bounds.scaleFactor}× DPI`;
  }

  function renderOptionsDesktopStatus() {
    const snap = theme.desktop?.getSnapshot() ?? null;
    const modeSpan = body.querySelector('#optDesktopMode');
    if (modeSpan) modeSpan.textContent = desktopModeLabel(snap);
    const passBtn = body.querySelector<HTMLButtonElement>('#desktopPassBtn');
    if (passBtn) {
      const active = Boolean(snap?.ignoreCursorEvents);
      passBtn.className = active ? 'btn-primary' : 'btn-secondary';
      passBtn.textContent = active
        ? '解除鼠标穿透 (Ctrl+Alt+T)'
        : '开启鼠标穿透 (Ctrl+Alt+T)';
    }
    const note = body.querySelector('#optDesktopNote');
    if (note) {
      note.textContent = snap
        ? `物理 ${snap.bounds.outerSize.width}×${snap.bounds.outerSize.height}px（逻辑 ${Math.round(snap.bounds.logicalOuterSize.width)}×${Math.round(snap.bounds.logicalOuterSize.height)}px） · 托盘${snap.trayReady ? '就绪' : '未启用'} · 热键 ${snap.hotkeysRegistered.length ? snap.hotkeysRegistered.join(' / ') : '无'}`
        : '全局快捷键：Ctrl+Alt+H 老板键，Ctrl+Alt+T 鼠标穿透，Ctrl+Alt+D 切底栏/完整窗。';
    }
  }

  function renderBody(preserveModule = false) {
    syncTabMeta();

    if (activeTab === 'rocket' || activeTab === 'stocks' || activeTab === 'room') {
      const mod = theme.modules?.[activeTab] ?? null;
      if (preserveModule && mountedKind === activeTab && mountedModule) {
        mountedModule.update();
        return;
      }
      unmountActiveModule();
      body.innerHTML = '';
      if (mod) {
        mountedModule = mod;
        mountedKind = activeTab;
        mod.mount(body, theme.getPanelCtx());
      } else {
        body.innerHTML = `<div class="auto-box"><span class="auto-hint">模块加载中…</span></div>`;
      }
      return;
    }

    if (activeTab === 'options' && preserveModule && mountedKind === 'save' && body.querySelector('#saveSlot')) {
      renderOptionsDesktopStatus();
      mountedModule?.update();
      return;
    }

    if (activeTab !== 'options') {
      unmountActiveModule();
    }

    if (activeTab === 'market') {
      const fromCity: CityId = marketOrigin ?? state.vehicle.currentCity;
      const destCities = CITY_IDS.filter((cid) => cid !== fromCity);
      const nextTickSec = Math.max(1, Math.ceil(msUntilNextMarketTick(state.simTimeMs) / 1000));

      const rows = GOOD_IDS.map((gid) => {
        const g = GOODS[gid];
        const quotes = destCities.map((to) => {
          const heat = state.saturation[routeKey(fromCity, to, gid)] ?? 0;
          return {
            to,
            heat,
            q: getRouteQuote(fromCity, to, gid, state.simTimeMs, heat, false),
          };
        });
        const buyPrice = quotes[0].q.buy;
        const maxMargin = Math.max(...quotes.map((item) => item.q.margin));
        const isOriginHere = g.origin === fromCity;

        const destCells = quotes
          .map(({ to, heat, q }) => {
            const isBest = q.margin === maxMargin;
            const isDemand = g.destinations.includes(to);
            const isComm = commissionMatches(state.marketTip, fromCity, to, gid, state.simTimeMs);
            const hex = heatExplain(heat);
            const cls = isBest ? 'price-best' : isDemand ? 'price-high' : '';
            const heatTag = hex.heatPct >= 5 ? ` · 热${hex.heatPct}%(留${hex.retentionPct}%)` : '';
            const coolTip =
              hex.cooldownSec > 0
                ? `热度 ${hex.heatPct}%，保留 ${hex.retentionPct}% 价差，约 ${Math.ceil(hex.cooldownSec / 60)} 分钟回冷`
                : '低热顺畅，保留 100% 价差';
            return `<td class="${cls}" title="${coolTip}">${money(q.sell)}${isComm ? ' <b class="market-comm-mark">急</b>' : ''}<span class="market-margin-sub">(+${money(q.margin)}${heatTag})</span></td>`;
          })
          .join('');

        return `
          <tr>
            <th scope="row">
              <div class="good-cell">
                <canvas data-good="${gid}" width="16" height="16" aria-hidden="true"></canvas>
                <span>${g.name}</span>
              </div>
            </th>
            <td class="${isOriginHere ? 'price-low' : ''}">${money(buyPrice)}${isOriginHere ? ' <small>(产地)</small>' : ''}</td>
            ${destCells}
          </tr>
        `;
      }).join('');

      const tableStyle = [
        `--label-2:'${CITIES[fromCity].name}采购价'`,
        ...destCities.map((cid, idx) => `--label-${idx + 3}:'${CITIES[cid].name}收购价'`),
      ].join(';');

      body.innerHTML = `
        <div class="market-toolbar">
          <div class="market-origin-picks" role="group" aria-label="选择出发采购城">
            <span style="font-size:12px;font-weight:700;color:var(--text-secondary)">出发城：</span>
            ${CITY_IDS.map(
              (cid) => `
              <button type="button" class="market-origin-btn" data-market-origin="${cid}" aria-pressed="${cid === fromCity}">
                ${CITIES[cid].name}${cid === state.vehicle.currentCity ? '·当前' : ''}
              </button>
            `,
            ).join('')}
          </div>
          <span class="market-tick-pill">统一快照 · 约 ${nextTickSec}s 后刷新</span>
        </div>
        <p style="font-size:12px;color:var(--text-secondary)">
          第 2 列为从「${CITIES[fromCity].name}」采购的进货单价，右侧 3 列为运抵各目标城的<b>实际收购价（含单件毛利）</b>；实际成交扣 8% 运营费，与地图、调度台、工作台报价完全一致。
        </p>
        <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="marketTableCap">
          <table class="market-table" style="${tableStyle}">
            <caption id="marketTableCap">从${CITIES[fromCity].name}出发的八类货品实时采购价与目标城收购价对照表</caption>
            <thead>
              <tr>
                <th scope="col">货品</th>
                <th scope="col">${CITIES[fromCity].name}采购价</th>
                ${destCities.map((cid) => `<th scope="col">${CITIES[cid].name}收购价</th>`).join('')}
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;

      body.querySelectorAll<HTMLButtonElement>('[data-market-origin]').forEach((btn) => {
        btn.onclick = () => {
          marketOrigin = btn.dataset.marketOrigin as CityId;
          renderBody();
        };
      });
      paintGoodIcons(body);
      return;
    }

    if (activeTab === 'factory') {
      const f = state.factory;
      const b = batchQuote(state.simTimeMs);
      const gap = shortfall(state, PHASE_A.factoryCost);
      const pct = Math.round((f.progressMs / PHASE_A.factoryCycleMs) * 100);
      const rawCap = factoryRawCap(state);
      const finCap = factoryFinishedCap(state);
      const selfUnits = factorySelfBatchUnits(state);
      const rawPct = Math.round((f.rawStock / rawCap) * 100);
      const finPct = Math.round((f.finishedStock / finCap) * 100);
      const glassRetailUnit = factoryFinishedUnitPrice('glass', state.simTimeMs, 0, false);
      const finPreview = quoteFactoryFinished(state, 'glass', false, false);

      body.innerHTML = `
        <div class="ledger-stats">
          <div class="stat-card"><small>建造成本</small><strong>${money(PHASE_A.factoryCost)}</strong></div>
          <div class="stat-card"><small>托管单批（60s）</small><strong style="color:var(--profit)">+${money(b.net)}</strong></div>
          <div class="stat-card"><small>工坊累计净利</small><strong>${money(f.lifetimeNet)}</strong></div>
        </div>
        <div class="auto-box ${f.built ? 'is-active' : ''}">
          <div class="sec-head">
            <strong>${f.built ? `${f.mode === 'self-operated' ? '自营供应链模式' : '托管采购模式'} · 已出货 ${f.batches} 批` : `尚未建造便携电源工坊（${CITIES[FACTORY_CITY].name}西侧工业地块）`}</strong>
            <span>${f.built ? `${pct}% · 剩 ${timer(PHASE_A.factoryCycleMs - f.progressMs)}` : '托管保底 / 自营高溢价'}</span>
          </div>
          ${f.built ? `<div class="transit-bar"><span style="width:${pct}%"></span></div>` : ''}
          ${
            f.built
              ? `
                <div class="factory-mode-grid" role="group" aria-label="工坊运营模式切换">
                  <button type="button" class="factory-mode-card ${f.mode === 'managed' ? 'is-selected' : ''}" data-factory-mode="managed" aria-pressed="${f.mode === 'managed'}">
                    <strong>托管采购（省心保底）</strong>
                    <span>每 60s 自动采购并批发出货 6 件，净赚约 +${money(b.net)}/批，无需车队维护。</span>
                  </button>
                  <button type="button" class="factory-mode-card ${f.mode === 'self-operated' ? 'is-selected' : ''}" data-factory-mode="self-operated" aria-pressed="${f.mode === 'self-operated'}">
                    <strong>自营供应链（高溢价 · ${selfUnits} 件/分${state.vehicle.tier === 'box-truck' ? ' 厢货扩容' : ''}）</strong>
                    <span>每 60s 加工 ${selfUnits} 件！潮汐港运「回收电芯」入巷口库 → 成品直发玻璃湾（单价 ${money(glassRetailUnit)}），缺料自动保底。${state.vehicle.tier !== 'box-truck' ? '升级厢式货车后自动扩容至 14 件/分。' : ''}</span>
                  </button>
                </div>
                <div class="factory-stock-grid">
                  <div class="stock-meter">
                    <div class="sec-head">
                      <strong>原料仓 · 回收电芯</strong>
                      <span>${f.rawStock} / ${rawCap} 件（成本 ${money(f.rawCostBasis)}）</span>
                    </div>
                    <div class="auto-progress"><span style="width:${rawPct}%"></span></div>
                  </div>
                  <div class="stock-meter">
                    <div class="sec-head">
                      <strong>成品仓 · 便携电源</strong>
                      <span>${f.finishedStock} / ${finCap} 件${finPreview ? ` · 直发玻璃湾预计 +${money(finPreview.net)}` : ''}</span>
                    </div>
                    <div class="auto-progress"><span style="width:${finPct}%"></span></div>
                  </div>
                </div>
                <span class="auto-hint">
                  供应链闭环：<b>潮汐港采购回收电芯 → 运回${CITIES[FACTORY_CITY].name}入原料仓 → 工坊加工 → 零现金提货直发玻璃湾</b>。L2 多城环线与 L3 智能调度均支持自营工坊自动补料提货！（离线固定按 75% 托管基线补算，不损耗库存）
                </span>
              `
              : `
                <span class="auto-hint">
                  工坊落成于<b>${CITIES[FACTORY_CITY].name}西侧工业地块</b>，建成后可在海湾地图与实景路途直接看见。支持「托管保底」与「自营原料/成品联运」双模式自由切换。
                </span>
                <button type="button" class="btn-primary pixel-cut" id="buildFactoryBtn" ${gap ? 'disabled' : ''}>
                  <span>${gap ? `建造还差 ${money(gap)}（含留存周转金）` : `立即建造便携电源工坊（${money(PHASE_A.factoryCost)}）`}</span>
                </button>
              `
          }
        </div>
      `;
      const btn = body.querySelector<HTMLButtonElement>('#buildFactoryBtn');
      if (btn) {
        btn.onclick = () => {
          if (act({ type: 'build-factory' })) renderBody();
        };
      }
      body.querySelectorAll<HTMLButtonElement>('[data-factory-mode]').forEach((modeBtn) => {
        modeBtn.onclick = () => {
          const mode = modeBtn.dataset.factoryMode as 'managed' | 'self-operated';
          if (act({ type: 'set-factory-mode', mode })) renderBody();
        };
      });
      return;
    }

    if (activeTab === 'book') {
      body.innerHTML = `
        <div class="ledger-stats">
          <div class="stat-card"><small>当前现金</small><strong>${money(state.cash)}</strong></div>
          <div class="stat-card"><small>累计净利润</small><strong style="color:var(--profit)">+${money(state.lifetimeNet)}</strong></div>
          <div class="stat-card"><small>累计完成跑商</small><strong>${state.deliveries} 单</strong></div>
        </div>
        <ul class="feed-list">
          ${state.feed
            .map(
              (entry) => `
              <li>
                <span>${escapeHtml(entry.text)}</span>
                ${
                  entry.amount !== undefined
                    ? `<span class="${entry.amount >= 0 ? 'feed-pos' : 'feed-neg'}">${entry.amount >= 0 ? '+' : '−'}${money(Math.abs(entry.amount))}</span>`
                    : ''
                }
              </li>
            `,
            )
            .join('')}
        </ul>
      `;
      return;
    }

    // Options Tab: Two-Mode View + Color Scheme + 4-Phase Day/Night + Audio + Save
    const curSkin = theme.getSkin();
    const curScheme = theme.getScheme();
    const sysLabel = theme.getSystemIsDark() ? '当前深色' : '当前浅色';
    const curAmb = theme.getAmbience();
    const autoCycle = theme.getAutoCycle();
    const shaderOn = theme.getShaderEnabled();
    const lowPowerOn = theme.getLowPower();
    const isMuted = theme.getMuted();
    const desktopSnap = theme.desktop?.getSnapshot() ?? null;
    const startSkin = theme.desktop?.getStartSkin() ?? 'pixel-hud';
    const desktopWarningsHtml =
      desktopSnap && desktopSnap.setupWarnings.length > 0
        ? `<p class="dim-note" style="margin-top:6px;font-size:12px;color:var(--loss)">热键/环境提示：${escapeHtml(desktopSnap.setupWarnings.join('；'))}（可通过系统托盘菜单操作）</p>`
        : '';
    const desktopHtml = theme.desktop
      ? `
      <div class="auto-box">
        <div class="sec-head">
          <strong>Windows 桌面壳控制（Tauri 2）</strong>
          <span id="optDesktopMode">${desktopModeLabel(desktopSnap)}</span>
        </div>
        <div class="btn-row">
          <button type="button" class="${desktopSnap?.ignoreCursorEvents ? 'btn-primary' : 'btn-secondary'}" id="desktopPassBtn">
            ${desktopSnap?.ignoreCursorEvents ? '解除鼠标穿透 (Ctrl+Alt+T)' : '开启鼠标穿透 (Ctrl+Alt+T)'}
          </button>
          <button type="button" class="btn-secondary" id="desktopBossBtn">
            老板键隐藏到托盘 (Ctrl+Alt+H)
          </button>
          <button type="button" class="btn-secondary" id="desktopRealignBtn">
            当前屏贴底对齐
          </button>
        </div>
        <div class="btn-row" style="margin-top:6px">
          <button type="button" class="${startSkin === 'pixel-hud' ? 'btn-primary' : 'btn-secondary'}" data-desktop-start="pixel-hud">
            默认启动：168px 底栏（不抢焦点）
          </button>
          <button type="button" class="${startSkin === 'sheet' ? 'btn-primary' : 'btn-secondary'}" data-desktop-start="sheet">
            默认启动：商业工作台（全窗）
          </button>
        </div>
        <p class="dim-note" id="optDesktopNote" style="margin-top:6px;font-size:12px">
          ${
            desktopSnap
              ? `物理 ${desktopSnap.bounds.outerSize.width}×${desktopSnap.bounds.outerSize.height}px（逻辑 ${Math.round(desktopSnap.bounds.logicalOuterSize.width)}×${Math.round(desktopSnap.bounds.logicalOuterSize.height)}px） · 托盘${desktopSnap.trayReady ? '就绪' : '未启用'} · 热键 ${desktopSnap.hotkeysRegistered.length ? desktopSnap.hotkeysRegistered.join(' / ') : '无'}`
              : '全局快捷键：Ctrl+Alt+H 老板键，Ctrl+Alt+T 鼠标穿透，Ctrl+Alt+D 切底栏/完整窗。'
          }
        </p>
        ${desktopWarningsHtml}
      </div>
      `
      : '';

    const prevSaveSlot =
      mountedKind === 'save' ? body.querySelector<HTMLElement>('#saveSlot') : null;

    body.innerHTML = `
      <div class="auto-box">
        <div class="sec-head"><strong>经营视图形态（快捷键 B 随时切换）</strong><span>双形态共享同一内核</span></div>
        <div class="btn-row">
          <button type="button" class="${curSkin === 'pixel-hud' ? 'btn-primary' : 'btn-secondary'}" data-pick-skin="pixel-hud">
            海湾像素游戏视图
          </button>
          <button type="button" class="${curSkin === 'sheet' ? 'btn-primary' : 'btn-secondary'}" data-pick-skin="sheet">
            商业数据工作台 (B / H 纯表)
          </button>
        </div>
      </div>

      <div class="auto-box">
        <div class="sec-head"><strong>界面明暗主题（独立于场景昼夜）</strong><span>可自由搭配星夜场景</span></div>
        <div class="btn-row">
          <button type="button" class="${curScheme === 'light' ? 'btn-primary' : 'btn-secondary'}" data-pick-scheme="light">浅色界面</button>
          <button type="button" class="${curScheme === 'dark' ? 'btn-primary' : 'btn-secondary'}" data-pick-scheme="dark">深色界面</button>
          <button type="button" class="${curScheme === 'system' ? 'btn-primary' : 'btn-secondary'}" data-pick-scheme="system">跟随系统（${sysLabel}）</button>
        </div>
      </div>

      <div class="auto-box">
        <div class="sec-head">
          <strong>海湾四时段光影</strong>
          <span>${autoCycle ? '自动昼夜轮转中' : '已锁定当前时段'}</span>
        </div>
        <div class="btn-row">
          ${AMBIENCE_CYCLE.map(
            (id) => `
            <button type="button" class="${id === curAmb ? 'btn-primary' : 'btn-secondary'}" data-pick-amb="${id}">
              ${AMBIENCES[id].label}
            </button>
          `,
          ).join('')}
        </div>
        <div class="btn-row">
          <button type="button" class="btn-secondary" id="toggleAutoCycleBtn">
            ${autoCycle ? '关闭自动昼夜循环' : '开启温和自动昼夜（90s）'}
          </button>
          <button type="button" class="btn-secondary" id="toggleShaderBtn">
            ${shaderOn ? '像素光影着色器：开' : '像素光影着色器：关'}
          </button>
          <button type="button" class="${lowPowerOn ? 'btn-primary' : 'btn-secondary'}" id="toggleLowPowerBtn">
            ${lowPowerOn ? '低功耗底栏 (15 FPS)：开' : '低功耗底栏 (15 FPS)：关'}
          </button>
        </div>
      </div>

      ${desktopHtml}

      <div class="auto-box">
        <div class="sec-head"><strong>音效、动效与本地存档（Schema v3）</strong><span>${getSaveOk() ? '自动保存正常' : '只读恢复态'}</span></div>
        <div class="btn-row">
          <button type="button" class="btn-secondary" id="toggleSoundOptBtn">
            ${isMuted ? '提示音效：关' : '提示音效：开'}
          </button>
          <button type="button" class="btn-secondary" id="toggleMotionBtn">
            ${getMoving() ? '动效：完整' : '动效：精简'}
          </button>
          <a class="btn-secondary" href="/lab.html" style="text-decoration:none;display:inline-flex;align-items:center;justify-content:center">
            光影标杆页
          </a>
        </div>
        <div id="saveSlot"></div>
        <div class="btn-row">
          <button type="button" class="btn-secondary" id="resetSaveBtn">重置全新开局…</button>
        </div>
      </div>
    `;

    const newSaveSlot = body.querySelector<HTMLElement>('#saveSlot');
    if (newSaveSlot) {
      if (prevSaveSlot && mountedKind === 'save') {
        newSaveSlot.replaceWith(prevSaveSlot);
        mountedModule?.update();
      } else {
        unmountActiveModule();
        if (theme.saveModule) {
          mountedModule = theme.saveModule;
          mountedKind = 'save';
          theme.saveModule.mount(newSaveSlot, theme.getPanelCtx());
        }
      }
    }

    body.querySelectorAll<HTMLButtonElement>('[data-pick-skin]').forEach((b) => {
      b.onclick = () => {
        theme.setSkin(b.dataset.pickSkin as UiSkin);
        renderBody();
      };
    });

    body.querySelectorAll<HTMLButtonElement>('[data-pick-scheme]').forEach((b) => {
      b.onclick = () => {
        theme.setScheme(b.dataset.pickScheme as SchemePref);
        renderBody();
      };
    });

    body.querySelectorAll<HTMLButtonElement>('[data-pick-amb]').forEach((b) => {
      b.onclick = () => {
        theme.setAmbience(b.dataset.pickAmb as AmbienceId);
        renderBody();
      };
    });

    const cycleBtn = body.querySelector<HTMLButtonElement>('#toggleAutoCycleBtn');
    if (cycleBtn) {
      cycleBtn.onclick = () => {
        theme.toggleAutoCycle();
        renderBody();
      };
    }

    const shaderBtn = body.querySelector<HTMLButtonElement>('#toggleShaderBtn');
    if (shaderBtn) {
      shaderBtn.onclick = () => {
        theme.toggleShader();
        renderBody();
      };
    }

    const lowPowerBtn = body.querySelector<HTMLButtonElement>('#toggleLowPowerBtn');
    if (lowPowerBtn) {
      lowPowerBtn.onclick = () => {
        theme.toggleLowPower();
        renderBody();
      };
    }

    const desktopPassBtn = body.querySelector<HTMLButtonElement>('#desktopPassBtn');
    if (desktopPassBtn && theme.desktop) {
      desktopPassBtn.onclick = () => {
        theme.desktop!.toggleClickThrough();
      };
    }

    const desktopBossBtn = body.querySelector<HTMLButtonElement>('#desktopBossBtn');
    if (desktopBossBtn && theme.desktop) {
      desktopBossBtn.onclick = () => {
        close();
        theme.desktop!.hideToTray();
      };
    }

    const desktopRealignBtn = body.querySelector<HTMLButtonElement>('#desktopRealignBtn');
    if (desktopRealignBtn && theme.desktop) {
      desktopRealignBtn.onclick = () => {
        theme.desktop!.realignDock();
      };
    }

    body.querySelectorAll<HTMLButtonElement>('[data-desktop-start]').forEach((b) => {
      b.onclick = () => {
        theme.desktop?.setStartSkin(b.dataset.desktopStart as UiSkin);
        renderBody();
      };
    });

    const soundOptBtn = body.querySelector<HTMLButtonElement>('#toggleSoundOptBtn');
    if (soundOptBtn) {
      soundOptBtn.onclick = () => {
        theme.toggleMuted();
        renderBody();
      };
    }

    const motionBtn = body.querySelector<HTMLButtonElement>('#toggleMotionBtn');
    if (motionBtn) {
      motionBtn.onclick = () => {
        toggleMotion();
        renderBody();
      };
    }

    const resetBtn = body.querySelector<HTMLButtonElement>('#resetSaveBtn');
    if (resetBtn) {
      resetBtn.onclick = () => {
        theme.onRequestResetSave();
      };
    }
  }

  function presentDialog(wantModal: boolean) {
    if (dialog.open && presentedModal === wantModal) return;
    if (dialog.open) {
      suppressCloseEvent = true;
      dialog.close();
      suppressCloseEvent = false;
    }
    presentedModal = wantModal;
    if (wantModal) {
      dialog.showModal();
    } else {
      dialog.show();
    }
  }

  function open(tab: DrawerTab) {
    activeTab = tab;
    if (tab === 'market') marketOrigin = state.vehicle.currentCity;
    msg.hidden = true;
    renderBody(false);
    presentDialog(!theme.isCompact());
    if (document.hasFocus()) {
      tabs.find((btn) => btn.dataset.tab === activeTab)?.focus();
    }
    theme.onDrawerStateChange?.(activeTab);
  }

  function close() {
    unmountActiveModule();
    presentedModal = null;
    if (dialog.open) dialog.close();
    theme.onDrawerStateChange?.(null);
  }

  function reSyncPresentation() {
    if (!dialog.open) return;
    presentDialog(!theme.isCompact());
  }

  dialog.addEventListener('close', () => {
    if (suppressCloseEvent) return;
    unmountActiveModule();
    presentedModal = null;
    theme.onDrawerStateChange?.(null);
  });

  // Non-modal dock drawer Esc dismiss
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && dialog.open && presentedModal === false) {
      e.preventDefault();
      close();
    }
  });

  // Dismiss dock drawer when clicking outside both #drawer and #roadStrip
  document.addEventListener('pointerdown', (e) => {
    if (!dialog.open || presentedModal !== false) return;
    const target = e.target as Node | null;
    if (!target) return;
    if (dialog.contains(target)) return;
    const roadStrip = document.getElementById('roadStrip');
    if (roadStrip?.contains(target)) return;
    const actionModal = document.getElementById('actionModal');
    if (actionModal?.contains(target)) return;
    close();
  });

  tabs.forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.dataset.tab as DrawerTab;
      if (activeTab === 'market') marketOrigin = state.vehicle.currentCity;
      msg.hidden = true;
      renderBody(false);
      theme.onDrawerStateChange?.(activeTab);
    };
  });
  el('drawerClose').onclick = close;

  return {
    open,
    close,
    reSyncPresentation,
    getActiveTab: () => (dialog.open ? activeTab : null),
    isOpen: () => dialog.open,
    notify(message: string) {
      if (!dialog.open) return;
      msg.textContent = message;
      msg.hidden = false;
    },
    refresh() {
      if (dialog.open) renderBody(true);
    },
  };
}
