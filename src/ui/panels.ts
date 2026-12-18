import {
  CITIES,
  CITY_IDS,
  GOODS,
  GOOD_IDS,
  PHASE_A,
  formatMoney as money,
} from '../core/balance';
import { shortfall } from '../core/commands';
import { batchQuote, getRouteQuote } from '../core/economy';
import type { Command, GameState } from '../core/types';
import { paintGoodIcons } from '../render/emblems';
import { AMBIENCES, AMBIENCE_CYCLE, type AmbienceId } from '../render/lighting';

export type DrawerTab = 'market' | 'factory' | 'book' | 'options';
export type UiSkin = 'pixel-hud' | 'modern' | 'sheet';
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
  onResetSave: () => void;
  onDrawerStateChange?: (openTab: DrawerTab | null) => void;
}

const TITLES: Record<DrawerTab, string> = {
  market: '全城实时行情',
  factory: '便携电源工坊',
  book: '经营账本与电台日志',
  options: '界面风格、光影与存档',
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

  function renderBody() {
    text('drawerHeading', TITLES[activeTab]);
    tabs.forEach((btn) => {
      const sel = btn.dataset.tab === activeTab;
      btn.setAttribute('aria-selected', String(sel));
      btn.toggleAttribute('focusgroupstart', sel);
    });

    if (activeTab === 'market') {
      const rows = GOOD_IDS.map((gid) => {
        const g = GOODS[gid];
        const cells = CITY_IDS.map((cid) => {
          const buy = getRouteQuote(cid, cid === 'alley' ? 'tidal' : 'alley', gid, state.simTimeMs).buy;
          const isOrigin = g.origin === cid;
          const isDemand = g.destinations.includes(cid);
          const cls = isOrigin ? 'price-low' : isDemand ? 'price-high' : '';
          const tag = isOrigin ? '产' : isDemand ? '需' : '';
          return `<td class="${cls}">${money(buy)}${tag ? ` <small>(${tag})</small>` : ''}</td>`;
        }).join('');
        return `
          <tr>
            <th scope="row">
              <div class="good-cell">
                <canvas data-good="${gid}" width="16" height="16" aria-hidden="true"></canvas>
                <span>${g.name}</span>
              </div>
            </th>
            ${cells}
          </tr>
        `;
      }).join('');

      body.innerHTML = `
        <p style="font-size:12px;color:var(--text-secondary)">
          绿色 <b>(产)</b> 为低价货源地，琥珀 <b>(需)</b> 为高溢价需求城；同一货品持续单线运送会产生热度衰减（最低保底 62% 价差，永不亏损）。
        </p>
        <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="marketTableCap">
          <table class="market-table">
            <caption id="marketTableCap">全城八类货品实时买卖报价对照表</caption>
            <thead>
              <tr>
                <th scope="col">货品</th>
                ${CITY_IDS.map((cid) => `<th scope="col">${CITIES[cid].name}</th>`).join('')}
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
      paintGoodIcons(body);
      return;
    }

    if (activeTab === 'factory') {
      const f = state.factory;
      const b = batchQuote(state.simTimeMs);
      const gap = shortfall(state, PHASE_A.factoryCost);
      const pct = Math.round((f.progressMs / PHASE_A.factoryCycleMs) * 100);

      body.innerHTML = `
        <div class="ledger-stats">
          <div class="stat-card"><small>建造成本</small><strong>${money(PHASE_A.factoryCost)}</strong></div>
          <div class="stat-card"><small>每批净利（60s）</small><strong style="color:var(--profit)">+${money(b.net)}</strong></div>
          <div class="stat-card"><small>工坊累计净利</small><strong>${money(f.lifetimeNet)}</strong></div>
        </div>
        <div class="auto-box ${f.built ? 'is-active' : ''}">
          <div class="sec-head">
            <strong>${f.built ? `运转中 · 已出货 ${f.batches} 批` : '尚未建造便携电源工坊'}</strong>
            <span>${f.built ? `${pct}% · 剩 ${timer(PHASE_A.factoryCycleMs - f.progressMs)}` : '稳定离线产线'}</span>
          </div>
          ${f.built ? `<div class="transit-bar"><span style="width:${pct}%"></span></div>` : ''}
          <span class="auto-hint">
            工坊建成后不仅出现在路途旁，还会在上方海湾地图西侧工业地块实体落成（离线最多补算 12 小时，按 75% 稳健产线结算）。
          </span>
          ${
            !f.built
              ? `<button type="button" class="btn-primary pixel-cut" id="buildFactoryBtn" ${gap ? 'disabled' : ''}>
                   <span>${gap ? `建造还差 ${money(gap)}（含留存周转金）` : `立即建造便携电源工坊（${money(PHASE_A.factoryCost)}）`}</span>
                 </button>`
              : ''
          }
        </div>
      `;
      const btn = body.querySelector<HTMLButtonElement>('#buildFactoryBtn');
      if (btn) {
        btn.onclick = () => {
          if (act({ type: 'build-factory' })) renderBody();
        };
      }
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
                <span>${entry.text}</span>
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

    // Options Tab: Dual UI Skin + Decoupled 3-State Color Scheme + 4-Phase Day/Night + Save
    const curSkin = theme.getSkin();
    const curScheme = theme.getScheme();
    const sysLabel = theme.getSystemIsDark() ? '当前深色' : '当前浅色';
    const curAmb = theme.getAmbience();
    const autoCycle = theme.getAutoCycle();
    const shaderOn = theme.getShaderEnabled();

    body.innerHTML = `
      <div class="auto-box">
        <div class="sec-head"><strong>界面视觉风格（三态实时切换 · 快捷键 B 切表格伪装）</strong><span>原创无商标仿冒</span></div>
        <div class="btn-row">
          <button type="button" class="${curSkin === 'pixel-hud' ? 'btn-primary' : 'btn-secondary'}" data-pick-skin="pixel-hud">
            海湾像素游戏风
          </button>
          <button type="button" class="${curSkin === 'modern' ? 'btn-primary' : 'btn-secondary'}" data-pick-skin="modern">
            现代极简工具风
          </button>
          <button type="button" class="${curSkin === 'sheet' ? 'btn-primary' : 'btn-secondary'}" data-pick-skin="sheet">
            通用表格伪装 (B)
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
        </div>
      </div>

      <div class="auto-box">
        <div class="sec-head"><strong>动效、实验室与本地存档（Schema v2）</strong><span>${getSaveOk() ? '自动保存正常' : '只读恢复态'}</span></div>
        <div class="btn-row">
          <button type="button" class="btn-secondary" id="toggleMotionBtn">
            ${getMoving() ? '切换为减少动效' : '恢复完整动效'}
          </button>
          <a class="btn-secondary" href="/lab.html" style="flex:1;text-decoration:none;display:inline-flex;align-items:center;justify-content:center">
            打开光影标杆页
          </a>
        </div>
        <div class="btn-row">
          <button type="button" class="btn-secondary" id="exportSaveBtn">复制存档 JSON</button>
          <button type="button" class="btn-secondary" id="resetSaveBtn">重置全新开局</button>
        </div>
      </div>
    `;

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

    const motionBtn = body.querySelector<HTMLButtonElement>('#toggleMotionBtn');
    if (motionBtn) {
      motionBtn.onclick = () => {
        toggleMotion();
        renderBody();
      };
    }

    const exportBtn = body.querySelector<HTMLButtonElement>('#exportSaveBtn');
    if (exportBtn) {
      exportBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(JSON.stringify(state, null, 2));
          msg.textContent = '已复制 v2 存档 JSON 到剪贴板';
          msg.hidden = false;
        } catch {
          msg.textContent = '剪贴板不可用，请从开发者工具读取 localStorage';
          msg.hidden = false;
        }
      };
    }

    const resetBtn = body.querySelector<HTMLButtonElement>('#resetSaveBtn');
    if (resetBtn) {
      resetBtn.onclick = () => {
        theme.onResetSave();
      };
    }
  }

  function open(tab: DrawerTab) {
    activeTab = tab;
    msg.hidden = true;
    renderBody();
    if (!dialog.open) dialog.showModal();
    theme.onDrawerStateChange?.(activeTab);
  }

  function close() {
    if (dialog.open) dialog.close();
    theme.onDrawerStateChange?.(null);
  }

  dialog.addEventListener('close', () => {
    theme.onDrawerStateChange?.(null);
  });

  tabs.forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.dataset.tab as DrawerTab;
      renderBody();
      theme.onDrawerStateChange?.(activeTab);
    };
  });

  el('drawerClose').onclick = close;

  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) close();
  });

  document.querySelectorAll<HTMLElement>('[data-open]').forEach((trigger) => {
    trigger.addEventListener('click', () => open(trigger.dataset.open as DrawerTab));
  });

  return {
    open,
    close,
    refresh: () => {
      if (dialog.open && activeTab !== 'options') renderBody();
    },
  };
}
