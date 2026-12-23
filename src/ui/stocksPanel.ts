import { PHASE_B, formatMoney as money, type StockId } from '../core/balance';
import {
  getIndustrialValuation,
  getStockQuotes,
  isStocksUnlocked,
  stockTradeFee,
} from '../core/phaseB';
import type { StockQuote } from '../core/types';
import type { PanelCtx, PanelModule } from './panelTypes';
import { renderSparklineHtml } from './sparkline';

function fmtSignedMoney(v: number): string {
  const abs = Math.abs(Math.round(v));
  if (abs === 0) return '¥0';
  return `${v > 0 ? '+' : '−'}${money(abs)}`;
}

function fmtSignedPct(v: number, digits = 1): string {
  if (Math.abs(v) < 0.05) return '0%';
  return `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(digits)}%`;
}

function fmtClock(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function createStocksPanel(): PanelModule {
  let hostEl: HTMLElement | null = null;
  let ctx: PanelCtx | null = null;
  let lastSig = '';

  function renderNewsRow(q: StockQuote): string {
    if (!q.activeNews) return '';
    const total = Math.max(1, q.newsRampTotalSteps);
    const done = Math.max(0, Math.min(total, q.newsRampSteps));
    const bars = Array.from({ length: total }, (_, i) =>
      `<span class="pb-ramp-seg${i < done ? ' is-on' : ''}"></span>`,
    ).join('');
    const phaseText = q.newsRampProgress >= 1 ? '已充分反映' : '发酵中';
    return `
      <div class="pb-signal-news">
        <span><strong>情报</strong> · ${escapeHtml(q.activeNews.title)}</span>
        <span class="pb-ramp-bars" aria-label="信息反映进度 ${done}/${total}">${bars}</span>
        <span class="pb-muted">${phaseText} · 剩 ${fmtClock(q.newsRemainingMs)}</span>
      </div>
    `;
  }

  function renderCard(q: StockQuote): string {
    const deltaCls = q.deltaPct > 0 ? 'pb-pos' : q.deltaPct < 0 ? 'pb-neg' : 'pb-muted';
    const pnlCls = q.unrealizedPnl > 0 ? 'pb-pos' : q.unrealizedPnl < 0 ? 'pb-neg' : 'pb-muted';

    const termsHtml = q.signalBreakdown
      .filter((t) => Math.abs(t.value) >= 0.0005)
      .map((t) => {
        const pct = t.value * 100;
        return `<span>${escapeHtml(t.label)} ${fmtSignedPct(pct, Math.abs(pct) < 1 ? 1 : 1)}</span>`;
      })
      .join(' · ');

    const maxBuy = q.maxBuyableShares;
    const buyDisabledReason =
      q.maxBuyableByCap <= 0 && q.maxBuyableByCash > 0
        ? '超出额度'
        : q.maxBuyableByCash <= 0
          ? '需保留周转金'
          : '';
    const oneBuyCost = q.price + stockTradeFee(q.price);
    const fiveBuyCost = q.price * 5 + stockTradeFee(q.price * 5);
    const canBuy1 = maxBuy >= 1;
    const canBuy5 = maxBuy >= 5;
    const canBuyMax = maxBuy >= 1;

    const canSell1 = q.sharesOwned >= 1;
    const canSell5 = q.sharesOwned >= 5;
    const canSellAll = q.sharesOwned >= 1;

    const feePct = (q.feeRate * 100).toFixed(1);
    const capHint =
      maxBuy === 0 && buyDisabledReason
        ? `<span>${buyDisabledReason}</span>`
        : `<span>可买上限 ${maxBuy} 股</span>`;

    return `
      <article class="pb-stock-card" data-stock-card="${q.stockId}">
        <div class="pb-stock-head">
          <span class="pb-ticker">${q.ticker}</span>
          <strong class="pb-stock-name">${q.name}</strong>
          <span class="pb-stock-sector">${q.sector}</span>
        </div>

        <div class="pb-stock-price-row">
          <span class="pb-stock-price">${money(q.price)}</span>
          <span class="pb-stock-delta ${deltaCls}">${fmtSignedPct(q.deltaPct, 1)} <span class="pb-muted">较基准 ${money(q.basePrice)}</span></span>
        </div>

        ${renderSparklineHtml(q.history, {
          basePrice: q.basePrice,
          label: `${q.name} 价格走势，当前 ${money(q.price)}，基准 ${money(q.basePrice)}`,
        })}

        <div class="pb-signal-strip">
          <div class="pb-signal-terms">${termsHtml || '<span class="pb-muted">当前无显著基本面偏离</span>'}</div>
          ${renderNewsRow(q)}
        </div>

        <div class="pb-pos-line pb-mono">
          持仓 ${q.sharesOwned} · 均价 ${q.sharesOwned > 0 ? money(q.avgCost) : '—'} · 浮动 <span class="${pnlCls}">${fmtSignedMoney(q.unrealizedPnl)}</span>
        </div>

        <div class="pb-trade-rows">
          <div class="pb-trade-group">
            <span class="pb-trade-lbl">买入</span>
            <button type="button" class="pb-trade-btn is-buy" data-st-buy="${q.stockId}" data-st-qty="1" ${canBuy1 ? `title="约 ${money(oneBuyCost)}（含手续费）"` : `disabled title="${buyDisabledReason || '额度或资金不足'}"`}>1</button>
            <button type="button" class="pb-trade-btn is-buy" data-st-buy="${q.stockId}" data-st-qty="5" ${canBuy5 ? `title="约 ${money(fiveBuyCost)}（含手续费）"` : `disabled title="${buyDisabledReason || '额度或资金不足'}"`}>5</button>
            <button type="button" class="pb-trade-btn is-buy" data-st-buy="${q.stockId}" data-st-qty="${maxBuy}" ${canBuyMax ? `title="买入最大可配 ${maxBuy} 股"` : `disabled title="${buyDisabledReason || '额度或资金不足'}"`}>最大 ${maxBuy}</button>
          </div>
          <div class="pb-trade-group">
            <span class="pb-trade-lbl">卖出</span>
            <button type="button" class="pb-trade-btn" data-st-sell="${q.stockId}" data-st-qty="1" ${canSell1 ? '' : 'disabled title="暂无持仓"'}>1</button>
            <button type="button" class="pb-trade-btn" data-st-sell="${q.stockId}" data-st-qty="5" ${canSell5 ? '' : 'disabled title="持仓不足 5 股"'}>5</button>
            <button type="button" class="pb-trade-btn" data-st-sell="${q.stockId}" data-st-qty="${q.sharesOwned}" ${canSellAll ? '' : 'disabled title="暂无持仓"'}>全部</button>
          </div>
        </div>

        <div class="pb-trade-note">
          ${capHint}
          <span class="pb-mono">手续费 ${feePct}%</span>
        </div>
      </article>
    `;
  }

  function render() {
    if (!hostEl || !ctx) return;
    const state = ctx.state;

    if (!isStocksUnlocked(state)) {
      hostEl.innerHTML = `
        <div class="pb-stocks">
          <div class="pb-empty-lock">
            <h3>实业联动盘口尚未开放</h3>
            <p>先在「工坊」建成便携电源组装线（Era 2），即可解锁 2 只与车队、工坊及航天研发强联动的模拟股票。盘口独立记账，仅限实业规模 ${Math.round(PHASE_B.stockCapRatio * 100)}% 额度内参与。</p>
            <span class="pb-muted pb-mono">解锁条件：建成便携电源工坊</span>
          </div>
        </div>
      `;
      return;
    }

    const val = getIndustrialValuation(state);
    const quotes = getStockQuotes(state);
    const capPct = val.stockCap > 0 ? Math.min(100, (val.stockInvested / val.stockCap) * 100) : 0;
    const totalUnrealized = quotes.reduce((s, q) => s + q.unrealizedPnl, 0);
    const realized = state.stocks.realizedPnl;
    const realCls = realized > 0 ? 'pb-pos' : realized < 0 ? 'pb-neg' : 'pb-muted';
    const unrealCls = totalUnrealized > 0 ? 'pb-pos' : totalUnrealized < 0 ? 'pb-neg' : 'pb-muted';

    hostEl.innerHTML = `
      <div class="pb-stocks">
        <section class="pb-cap-band" aria-label="盘口额度与资金隔离">
          <div class="pb-cap-top">
            <span>盘口额度 <strong class="pb-mono">${money(val.stockInvested)} / ${money(val.stockCap)}</strong> · 实业规模 ${Math.round(val.capRatio * 100)}%</span>
            <span class="pb-cap-meta pb-mono">剩余 ${money(val.stockRemainingCap)}</span>
          </div>
          <div class="pb-cap-track" role="progressbar" aria-label="盘口额度占用" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(capPct)}">
            <span class="pb-cap-fill" style="width:${capPct.toFixed(1)}%"></span>
            <span class="pb-cap-tick" style="left:25%"></span>
            <span class="pb-cap-tick" style="left:50%"></span>
            <span class="pb-cap-tick" style="left:75%"></span>
          </div>
          <div class="pb-cap-iso">
            独立账户 · 已实现 <span class="pb-mono ${realCls}">${fmtSignedMoney(realized)}</span> · 浮动 <span class="pb-mono ${unrealCls}">${fmtSignedMoney(totalUnrealized)}</span> · 手续费 <span class="pb-mono">${money(state.stocks.lifetimeFees)}</span> — 不计入实业净利
          </div>
        </section>

        <div class="pb-stock-grid">
          ${quotes.map(renderCard).join('')}
        </div>
      </div>
    `;
  }

  function computeSig(): string {
    if (!ctx) return '';
    const s = ctx.state;
    const unlocked = isStocksUnlocked(s) ? 1 : 0;
    const n = s.stocks.news;
    const newsSig = n ? `${n.id}:${Math.ceil(Math.max(0, n.expiresAtMs - s.simTimeMs) / 1000)}` : 'none';
    const posSig = Object.values(s.stocks.positions)
      .map((p) => `${p.shares}:${p.costBasis}`)
      .join(',');
    const priceSig = Object.values(s.stocks.prices).join(',');
    const affordSig = unlocked
      ? getStockQuotes(s)
          .map((q) => `${q.maxBuyableShares}:${q.maxBuyableByCap}:${q.maxBuyableByCash}`)
          .join(',')
      : 'locked';
    return [
      unlocked,
      s.stocks.lastUpdateEpoch,
      priceSig,
      posSig,
      affordSig,
      s.stocks.realizedPnl,
      s.stocks.lifetimeFees,
      Math.floor(s.cash / 50),
      newsSig,
      s.vehicle.tier,
      s.factory.batches,
      s.rocket.launches,
    ].join('|');
  }

  function update() {
    if (!hostEl || !ctx) return;
    const sig = computeSig();
    if (sig !== lastSig) {
      lastSig = sig;
      render();
    }
  }

  function onClick(e: Event) {
    if (!ctx) return;
    const buyBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-st-buy]');
    if (buyBtn && !buyBtn.disabled) {
      const stockId = buyBtn.dataset.stBuy as StockId;
      const shares = Number(buyBtn.dataset.stQty ?? '0');
      if (shares > 0 && ctx.act({ type: 'buy-stock', stockId, shares })) {
        lastSig = '';
        update();
      }
      return;
    }

    const sellBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-st-sell]');
    if (sellBtn && !sellBtn.disabled) {
      const stockId = sellBtn.dataset.stSell as StockId;
      const shares = Number(sellBtn.dataset.stQty ?? '0');
      if (shares > 0 && ctx.act({ type: 'sell-stock', stockId, shares })) {
        lastSig = '';
        update();
      }
    }
  }

  return {
    mount(host, nextCtx) {
      hostEl = host;
      ctx = nextCtx;
      lastSig = '';
      hostEl.addEventListener('click', onClick);
      render();
      lastSig = computeSig();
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
    },
  };
}
