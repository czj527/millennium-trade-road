import type React from 'react';
import type { CargoTrait } from '../../types/dsl';
import type { RouteStrategyDef } from '../../types/scenario';
import {
  type GameController,
  type IconId,
  formatCurrency,
  formatErrorZh,
  formatHintBandZh,
  formatQuoteTagZh,
  getWeatherIconId,
} from '../contracts';
import { GameIcon } from './Icons';

export interface TownLedgerPanelProps {
  controller: GameController;
}

const TRAIT_LABEL_ZH: Record<CargoTrait, string> = {
  durable: '耐储',
  perishable: '生鲜',
  fragile: '易碎',
};

const TIER_LABEL_ZH: Record<1 | 2 | 3, string> = {
  1: '大埠',
  2: '县市',
  3: '集镇',
};

function getTagBadgeClass(tag: string): string {
  if (tag === 'weather_surge' || tag === 'seasonal_hot') return 'mtr-badge mtr-badge--hot';
  if (tag === 'high_spoilage') return 'mtr-badge mtr-badge--warn';
  if (tag === 'seasonal_low') return 'mtr-badge mtr-badge--indigo';
  return 'mtr-badge mtr-badge--muted';
}

function summarizeStrategyHint(strategy: RouteStrategyDef): string {
  if (strategy.fareMult < 0.95) return '省费缓行';
  if (strategy.timeMult < 0.9) return '赶路易颠';
  return '时费均衡';
}

function formatFareReadout(amount: number, currencySymbol: string): string {
  const rounded = Math.round(amount);
  if (currencySymbol === '¥') {
    return `${rounded} 元`;
  }
  return formatCurrency(rounded, currencySymbol);
}

export const TownLedgerPanel: React.FC<TownLedgerPanelProps> = ({ controller }) => {
  const {
    pack,
    state,
    selectedTownId,
    setSelectedTownId,
    selectedStrategy,
    setSelectedStrategy,
    startTravel,
    dispatch,
    cargoWeightKg,
    cargoCapacityKg,
    travelAnim,
    getTownVisibility,
    getTownMarketQuote,
    getTownCoarseIntel,
    getTravelPreview,
  } = controller;

  const town =
    pack.townsGeo.find((item) => item.id === selectedTownId) ??
    pack.townsGeo.find((item) => item.id === state.currentTownId) ??
    pack.townsGeo[0];

  if (!town) {
    return <div className="mtr-empty">当前剧本尚未载入城镇资料。</div>;
  }

  const sym = pack.economy.currencySymbol;
  const visibility = getTownVisibility(town.id);
  const isCurrentTown = town.id === state.currentTownId;
  const isBusy = Boolean(travelAnim?.active || state.pendingEvent || state.completed);

  const beltName = pack.belts.find((b) => b.id === town.belt)?.nameZh ?? town.belt;
  const currentVehicle = pack.vehicles.find((v) => v.id === state.vehicleId);
  const remainingKg = Math.max(0, cargoCapacityKg - cargoWeightKg);

  // 严格隐私分流：仅 visited 城镇读取市场报价；rumored / fog 仅读取粗略风物情报
  const marketView = visibility === 'visited' ? getTownMarketQuote(town.id) : null;
  const coarseIntel = visibility !== 'visited' ? getTownCoarseIntel(town.id) : null;
  const travelPreview = !isCurrentTown ? getTravelPreview(town.id, selectedStrategy) : null;

  const headerWeatherId = marketView ? marketView.weatherId : coarseIntel?.weatherId;
  const headerWeatherName = headerWeatherId
    ? pack.weather.weathers.find((w) => w.id === headerWeatherId)?.nameZh ?? headerWeatherId
    : null;
  const specialtyName = marketView
    ? marketView.localSpecialtyNameZh
    : coarseIntel?.localSpecialtyNameZh ?? '';
  const loreBlurb = marketView ? marketView.loreBlurbZh : coarseIntel?.loreBlurbZh ?? '';

  const sealInfo = isCurrentTown
    ? { label: '当前所在', className: 'mtr-seal mtr-seal--seal' }
    : visibility === 'visited'
      ? { label: '已访', className: 'mtr-seal mtr-seal--jade' }
      : visibility === 'rumored'
        ? { label: '传闻', className: 'mtr-seal mtr-seal--amber' }
        : { label: '未探', className: 'mtr-seal mtr-seal--muted' };

  const previewWeatherName = travelPreview
    ? pack.weather.weathers.find((w) => w.id === travelPreview.weatherId)?.nameZh ??
      travelPreview.weatherId
    : '';
  const travelBlocked = Boolean(
    !travelPreview ||
      !travelPreview.inRange ||
      !travelPreview.canAfford ||
      travelPreview.blockedReason
  );
  const travelBlockedText = travelPreview
    ? travelPreview.blockedReason
      ? formatErrorZh(travelPreview.blockedReason)
      : !travelPreview.inRange
        ? '超出当前载具最大航程，请先就近中转或升级载具。'
        : !travelPreview.canAfford
          ? '手头现银不足以支付本趟路费。'
          : ''
    : '暂无法规划前往该城的路线。';

  const hasBuffs =
    state.activeTripBuffs.bypassWeather || state.activeTripBuffs.cargoProtectionPct > 0;
  const cargoMap = new Map(state.cargo.map((lot) => [lot.commodityId, lot]));
  const commodityDefMap = new Map(pack.commodities.map((c) => [c.id, c]));

  return (
    <div className="mtr-ledger" data-town-id={town.id} data-town-visibility={visibility}>
      {/* 沿途城镇速切条（兼顾键盘与移动端，与地图点击同步） */}
      <section aria-label="沿途城镇切换">
        <div className="mtr-town-strip__label">
          <span>沿途舆图城镇</span>
          <span className="mtr-tabular">
            已访 {state.visitedTownIds.length}/{pack.townsGeo.length}
          </span>
        </div>
        <div
          className={`mtr-town-chips${pack.townsGeo.length > 12 ? ' mtr-town-chips--scroll' : ''}`}
        >
          {pack.townsGeo.map((item) => {
            const itemVis = getTownVisibility(item.id);
            const itemIsCurrent = item.id === state.currentTownId;
            const dotTone = itemIsCurrent ? 'current' : itemVis;
            const statusText = itemIsCurrent
              ? '当前'
              : itemVis === 'visited'
                ? '已访'
                : itemVis === 'rumored'
                  ? '传闻'
                  : '未探';
            return (
              <button
                key={item.id}
                type="button"
                className="mtr-town-chip"
                aria-pressed={item.id === town.id}
                aria-label={`${item.nameZh}（${statusText}）`}
                onClick={() => setSelectedTownId(item.id)}
              >
                <span className={`mtr-town-chip__dot mtr-town-chip__dot--${dotTone}`} aria-hidden="true" />
                <span className="mtr-town-chip__name">{item.nameZh}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 当前选中城镇头卡 */}
      <section className="mtr-town-head" aria-label="城镇风物概况">
        <div className="mtr-town-head__row">
          <div className="mtr-town-head__title-wrap">
            <h2 className="mtr-town-head__name">{town.nameZh}</h2>
            <span className="mtr-town-head__tier">{TIER_LABEL_ZH[town.tier]}</span>
          </div>
          <span className={sealInfo.className}>{sealInfo.label}</span>
        </div>

        <div className="mtr-town-head__meta">
          <span className="mtr-town-meta-item">
            <GameIcon id="map_pin" size={13} />
            <span>{beltName}</span>
          </span>
          {specialtyName && (
            <span className="mtr-town-meta-item">
              <GameIcon id="stamp" size={13} />
              <span>特产：{specialtyName}</span>
            </span>
          )}
          {headerWeatherName && (
            <span className="mtr-town-meta-item">
              <GameIcon id={getWeatherIconId(headerWeatherId)} size={13} />
              <span>{headerWeatherName}</span>
            </span>
          )}
        </div>

        {loreBlurb && <p className="mtr-town-head__lore">{loreBlurb}</p>}
      </section>

      {/* 生效中的下趟人情护持 */}
      {hasBuffs && (
        <div className="mtr-buff-strip" aria-label="下趟行程护持">
          {state.activeTripBuffs.bypassWeather && (
            <span className="mtr-buff-pill">
              <GameIcon id="shield" size={12} />
              <span>故人护路 · 免恶劣天气延误</span>
            </span>
          )}
          {state.activeTripBuffs.cargoProtectionPct > 0 && (
            <span className="mtr-buff-pill">
              <GameIcon id="shield" size={12} />
              <span>
                护货加固 · 损破减免 {Math.round(state.activeTripBuffs.cargoProtectionPct * 100)}%
              </span>
            </span>
          )}
        </div>
      )}

      {/* 状态 1：已访且身处当前城镇 —— 实时买卖市集账目 */}
      {visibility === 'visited' && isCurrentTown && marketView && (
        <section aria-label="当日市集行市" data-testid="town-market-ledger">
          <div className="mtr-section-head">
            <h3 className="mtr-section-title">
              <GameIcon id="cargo" size={14} />
              <span>集市牌价</span>
            </h3>
            <span className="mtr-section-meta">
              余载 {remainingKg} kg · 同城收价略低于进价
            </span>
          </div>

          <div className="mtr-quote-list">
            {marketView.quotes.map((quote) => {
              const def = commodityDefMap.get(quote.commodityId);
              const iconId = (def?.iconSvgId ?? 'cargo') as IconId;
              const lot = cargoMap.get(quote.commodityId);
              const ownedQty = lot?.qty ?? 0;
              const tierLocked = Boolean(
                def && currentVehicle && def.tier > currentVehicle.maxCommodityTier
              );
              const maxAffordable =
                quote.buyPrice > 0 ? Math.floor(state.cash / quote.buyPrice) : 0;
              const maxByWeight =
                quote.weightKg > 0 ? Math.floor(remainingKg / quote.weightKg) : quote.stock;
              const maxBuy = tierLocked
                ? 0
                : Math.max(0, Math.min(quote.stock, maxAffordable, maxByWeight));
              const freshness = lot ? Math.round(lot.freshness) : 100;
              const freshnessClass =
                freshness < 35
                  ? 'mtr-meter__fill mtr-meter__fill--danger'
                  : freshness < 65
                    ? 'mtr-meter__fill mtr-meter__fill--warn'
                    : 'mtr-meter__fill';

              return (
                <article
                  key={quote.commodityId}
                  className={`mtr-quote-card${tierLocked ? ' mtr-quote-card--locked' : ''}`}
                  title={def?.tipZh}
                >
                  <div className="mtr-quote-card__top">
                    <div className="mtr-quote-card__ident">
                      <span className="mtr-item-frame" aria-hidden="true">
                        <GameIcon id={iconId} size={21} />
                      </span>
                      <div>
                        <div className="mtr-quote-card__name">{quote.displayNameZh}</div>
                        <div className="mtr-quote-card__sub">
                          <span>{TRAIT_LABEL_ZH[quote.trait]}</span>
                          <span aria-hidden="true">·</span>
                          <span>{quote.weightKg}kg/件</span>
                          {def && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{def.tier}阶货</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mtr-quote-card__stock">
                      <span className="mtr-quote-card__stock-label">市面余货</span>
                      <span className="mtr-quote-card__stock-num">{quote.stock}</span>
                    </div>
                  </div>

                  {(quote.tags.length > 0 || tierLocked) && (
                    <div className="mtr-quote-card__tags">
                      {tierLocked && def && (
                        <span className="mtr-badge mtr-badge--warn">需 {def.tier} 阶载具进货</span>
                      )}
                      {quote.tags.map((tag) => (
                        <span key={tag} className={getTagBadgeClass(tag)}>
                          {formatQuoteTagZh(tag)}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mtr-quote-prices">
                    <div className="mtr-quote-price">
                      <span className="mtr-quote-price__label">买价</span>
                      <span className="mtr-quote-price__val">
                        {formatCurrency(quote.buyPrice, sym)}
                      </span>
                    </div>
                    <div className="mtr-quote-price">
                      <span className="mtr-quote-price__label">卖价</span>
                      <span className="mtr-quote-price__val mtr-quote-price__val--sell">
                        {formatCurrency(quote.sellPrice, sym)}
                      </span>
                    </div>
                  </div>

                  {lot && ownedQty > 0 && (
                    <div className="mtr-holding-bar">
                      <div className="mtr-holding-bar__row">
                        <span>在仓 {ownedQty} 件</span>
                        <span>均本 {formatCurrency(lot.avgUnitCost, sym)}</span>
                        {quote.trait === 'perishable' && <span>鲜度 {freshness}%</span>}
                      </div>
                      {quote.trait === 'perishable' && (
                        <div className="mtr-meter" aria-label={`鲜度 ${freshness}%`}>
                          <div className={freshnessClass} style={{ width: `${freshness}%` }} />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mtr-quote-actions">
                    <div className="mtr-quote-actions__group" aria-label={`买入${quote.displayNameZh}`}>
                      <button
                        type="button"
                        className="mtr-btn mtr-btn--xs"
                        disabled={isBusy || maxBuy < 1}
                        onClick={() =>
                          dispatch({ type: 'BUY_CARGO', commodityId: quote.commodityId, qty: 1 })
                        }
                      >
                        买1
                      </button>
                      <button
                        type="button"
                        className="mtr-btn mtr-btn--xs"
                        disabled={isBusy || maxBuy < 5}
                        onClick={() =>
                          dispatch({ type: 'BUY_CARGO', commodityId: quote.commodityId, qty: 5 })
                        }
                      >
                        买5
                      </button>
                      <button
                        type="button"
                        className="mtr-btn mtr-btn--subtle mtr-btn--xs"
                        disabled={isBusy || maxBuy < 1}
                        title={maxBuy > 0 ? `最多可购入 ${maxBuy} 件` : '当前无法继续购入'}
                        onClick={() =>
                          dispatch({
                            type: 'BUY_CARGO',
                            commodityId: quote.commodityId,
                            qty: maxBuy,
                          })
                        }
                      >
                        满仓
                      </button>
                    </div>

                    <div className="mtr-quote-actions__group" aria-label={`卖出${quote.displayNameZh}`}>
                      <button
                        type="button"
                        className="mtr-btn mtr-btn--jade mtr-btn--xs"
                        disabled={isBusy || ownedQty < 1}
                        onClick={() =>
                          dispatch({ type: 'SELL_CARGO', commodityId: quote.commodityId, qty: 1 })
                        }
                      >
                        卖1
                      </button>
                      <button
                        type="button"
                        className="mtr-btn mtr-btn--jade mtr-btn--xs"
                        disabled={isBusy || ownedQty < 1}
                        onClick={() =>
                          dispatch({
                            type: 'SELL_CARGO',
                            commodityId: quote.commodityId,
                            qty: ownedQty,
                          })
                        }
                      >
                        全部
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="mtr-rest-bar" style={{ marginTop: 11 }}>
            <span className="mtr-rest-bar__desc">在当地客栈落脚，候市补仓或等待人情冷却。</span>
            <button
              type="button"
              className="mtr-btn mtr-btn--subtle mtr-btn--sm"
              disabled={isBusy}
              onClick={() => dispatch({ type: 'WAIT_DAYS', days: 5 })}
            >
              <GameIcon id="clock" size={13} />
              <span>原地休整 5 天</span>
            </button>
          </div>
        </section>
      )}

      {/* 状态 2：已访但非当前城镇 —— 只读参考市价 */}
      {visibility === 'visited' && !isCurrentTown && marketView && (
        <section aria-label="已访城镇参考市价" data-testid="town-market-readonly">
          <div className="mtr-section-head">
            <h3 className="mtr-section-title">
              <GameIcon id="cargo" size={14} />
              <span>已访市价录</span>
            </h3>
            <span className="mtr-section-meta">只读参考</span>
          </div>

          <div className="mtr-archive-note">
            <GameIcon id="compass" size={13} />
            <span>当前不在本地，此表仅供核对差价，亲临后方可成交。</span>
          </div>

          <table className="mtr-archive-table">
            <thead>
              <tr>
                <th scope="col">货品</th>
                <th scope="col" className="is-num">
                  买价
                </th>
                <th scope="col" className="is-num">
                  卖价
                </th>
                <th scope="col" className="is-num">
                  余货
                </th>
              </tr>
            </thead>
            <tbody>
              {marketView.quotes.map((quote) => {
                const def = commodityDefMap.get(quote.commodityId);
                const iconId = (def?.iconSvgId ?? 'cargo') as IconId;
                const lot = cargoMap.get(quote.commodityId);
                return (
                  <tr key={quote.commodityId}>
                    <td>
                      <div className="mtr-archive-item">
                        <GameIcon id={iconId} size={16} />
                        <div>
                          <span className="mtr-archive-item__name">{quote.displayNameZh}</span>
                          {lot && lot.qty > 0 && (
                            <span className="mtr-archive-item__hold">在仓 {lot.qty} 件</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="is-num">{formatCurrency(quote.buyPrice, sym)}</td>
                    <td className="is-num">{formatCurrency(quote.sellPrice, sym)}</td>
                    <td className="is-num">{quote.stock}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {/* 状态 3：传闻或未探城镇 —— 仅呈现粗略风物情报，绝不泄露任何报价或库存数字 */}
      {visibility !== 'visited' && coarseIntel && (
        <section
          className={`mtr-intel-box${visibility === 'rumored' ? ' mtr-intel-box--rumored' : ''}`}
          aria-label={visibility === 'rumored' ? '城镇传闻风声' : '未探明城镇提示'}
          data-testid="town-coarse-intel"
        >
          <div className="mtr-intel-box__head">
            <GameIcon id={visibility === 'rumored' ? 'rumor' : 'fog'} size={16} />
            <span>{visibility === 'rumored' ? '道听途说的行情风声' : '尚未踏足的集镇'}</span>
          </div>

          <p className="mtr-intel-box__msg">
            {visibility === 'rumored'
              ? '仅凭过路车夫捎来的口信略知行情高低，确切牌价与余货仍需亲赴集市询盘。'
              : '尚未探明，仅闻风物，需亲临或托人打听。'}
          </p>

          <dl className="mtr-intel-rows">
            <div className="mtr-intel-row">
              <dt>当地风物</dt>
              <dd>{coarseIntel.localSpecialtyNameZh}</dd>
            </div>
            {visibility === 'rumored' && (
              <div className="mtr-intel-row">
                <dt>特产价位风声</dt>
                <dd>
                  <span className="mtr-badge mtr-badge--warn">
                    {formatHintBandZh(coarseIntel.specialtyHintBand)}
                  </span>
                </dd>
              </div>
            )}
            {headerWeatherName && (
              <div className="mtr-intel-row">
                <dt>当地天时</dt>
                <dd>{headerWeatherName}</dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {/* 异地城镇出行规划卡 */}
      {!isCurrentTown && (
        <section className="mtr-travel-card" aria-label="出行规划" data-testid="travel-planner">
          <div className="mtr-section-head" style={{ marginBottom: 0, borderTop: 0, paddingTop: 0 }}>
            <h3 className="mtr-section-title">
              <GameIcon id="route" size={14} />
              <span>出行规划 · 往{town.nameZh}</span>
            </h3>
            {currentVehicle && (
              <span className="mtr-section-meta">航程上限 {currentVehicle.maxRangeKm} 公里</span>
            )}
          </div>

          <div className="mtr-strategy-group" role="radiogroup" aria-label="行路策略">
            {pack.routeStrategies.map((strategy) => {
              const checked = strategy.id === selectedStrategy;
              return (
                <button
                  key={strategy.id}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  className="mtr-strategy-pill"
                  onClick={() => setSelectedStrategy(strategy.id)}
                >
                  <span className="mtr-strategy-pill__name">{strategy.nameZh}</span>
                  <span className="mtr-strategy-pill__hint">{summarizeStrategyHint(strategy)}</span>
                </button>
              );
            })}
          </div>

          {travelPreview && (
            <div className="mtr-travel-grid">
              <div className="mtr-travel-metric">
                <span className="mtr-travel-metric__label">直线里程</span>
                <span
                  className={`mtr-travel-metric__val${!travelPreview.inRange ? ' mtr-travel-metric__val--blocked' : ''}`}
                >
                  {Math.round(travelPreview.distanceKm)} 公里
                </span>
              </div>
              <div className="mtr-travel-metric">
                <span className="mtr-travel-metric__label">预计耗时</span>
                <span className="mtr-travel-metric__val">约 {travelPreview.estimatedDays} 天</span>
              </div>
              <div className="mtr-travel-metric">
                <span className="mtr-travel-metric__label">预估路费</span>
                <span
                  className={`mtr-travel-metric__val${!travelPreview.canAfford ? ' mtr-travel-metric__val--blocked' : ''}`}
                >
                  {formatFareReadout(travelPreview.fareCost, sym)}
                </span>
              </div>
              <div className="mtr-travel-metric">
                <span className="mtr-travel-metric__label">沿途/彼地天时</span>
                <span className="mtr-travel-metric__val">
                  <GameIcon id={getWeatherIconId(travelPreview.weatherId)} size={13} />
                  <span>{previewWeatherName}</span>
                </span>
              </div>
            </div>
          )}

          {travelBlocked && (
            <div className="mtr-travel-blocked" role="status">
              <GameIcon id="warn" size={14} />
              <span>{travelBlockedText}</span>
            </div>
          )}

          <button
            type="button"
            className="mtr-btn mtr-btn--primary mtr-btn--lg mtr-travel-cta"
            disabled={isBusy || travelBlocked}
            onClick={() => startTravel(town.id, selectedStrategy)}
          >
            <span>{travelAnim?.active ? '正在途中' : '启程出发'}</span>
            <GameIcon id="arrow_right" size={15} />
          </button>
        </section>
      )}
    </div>
  );
};
