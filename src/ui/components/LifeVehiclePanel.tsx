import React, { useMemo, useState } from 'react';
import type { HousingOptionDef, VehicleDef } from '../../types/scenario';
import type { GameController, IconId } from '../contracts';
import { formatCurrency } from '../contracts';
import { GameIcon } from './Icons';

const LIFE_SCOPED_CSS = `
.mtr-life-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 12px;
  color: var(--mtr-ink, #1E2324);
}

.mtr-life-section {
  background: var(--mtr-paper-card, #F8F6F1);
  border: 1px solid var(--mtr-rule, rgba(30, 35, 36, 0.15));
  border-radius: var(--mtr-radius-sm, 3px);
  padding: 11px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.mtr-life-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--mtr-rule, rgba(30, 35, 36, 0.15));
}

.mtr-life-heading-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: var(--mtr-font-serif, "Source Han Serif SC", "Noto Serif SC", "Songti SC", Georgia, serif);
  font-size: 13.5px;
  font-weight: 700;
  color: var(--mtr-ink, #1E2324);
}

.mtr-life-heading-sub {
  font-size: 11px;
  color: var(--mtr-ink-3, #626B6C);
}

.mtr-life-optional-banner {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 8px 10px;
  background: var(--mtr-paper-wash, #E8E5DC);
  border-left: 2.5px solid var(--mtr-jade, #234E42);
  border-radius: 2px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--mtr-ink-2, #4A5354);
}

.mtr-life-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.mtr-life-card {
  background: var(--mtr-paper-elevated, #F3F1EB);
  border: 1px solid var(--mtr-rule, rgba(30, 35, 36, 0.15));
  border-radius: var(--mtr-radius-sm, 3px);
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.mtr-life-card.is-current {
  background: var(--mtr-paper-card, #F8F6F1);
  border-color: var(--mtr-seal, #B8432E);
  box-shadow: inset 0 0 0 1px var(--mtr-seal-soft, rgba(184, 67, 46, 0.18));
}

.mtr-life-card.is-owned {
  border-color: var(--mtr-jade-border, rgba(35, 78, 66, 0.45));
}

.mtr-life-card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.mtr-life-card-title-row {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.mtr-life-card-name {
  font-family: var(--mtr-font-serif, "Source Han Serif SC", "Noto Serif SC", "Songti SC", Georgia, serif);
  font-size: 13px;
  font-weight: 700;
  color: var(--mtr-ink, #1E2324);
}

.mtr-life-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border-radius: 2px;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  border: 1px solid var(--mtr-rule-mid, rgba(30, 35, 36, 0.24));
  background: var(--mtr-paper-card, #F8F6F1);
  color: var(--mtr-ink-2, #4A5354);
}

.mtr-life-badge--current {
  background: var(--mtr-seal-soft, rgba(184, 67, 46, 0.105));
  border-color: var(--mtr-seal-border, rgba(184, 67, 46, 0.45));
  color: var(--mtr-seal, #B8432E);
}

.mtr-life-badge--owned {
  background: var(--mtr-jade-soft, rgba(35, 78, 66, 0.105));
  border-color: var(--mtr-jade-border, rgba(35, 78, 66, 0.45));
  color: var(--mtr-jade, #234E42);
}

.mtr-life-badge--locked {
  background: var(--mtr-paper-wash, #E8E5DC);
  border-color: var(--mtr-rule, rgba(30, 35, 36, 0.2));
  color: var(--mtr-ink-3, #626B6C);
}

.mtr-life-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  padding: 6px 8px;
  background: var(--mtr-paper-card, #F8F6F1);
  border: 1px solid var(--mtr-rule, rgba(30, 35, 36, 0.12));
  border-radius: 2px;
}

.mtr-life-stat {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.mtr-life-stat-label {
  font-size: 10px;
  color: var(--mtr-ink-3, #626B6C);
}

.mtr-life-stat-val {
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--mtr-ink, #1E2324);
}

.mtr-life-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.48;
  color: var(--mtr-ink-2, #4A5354);
}

.mtr-life-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 2px;
}

.mtr-life-seg {
  display: inline-flex;
  border: 1px solid var(--mtr-rule-mid, rgba(30, 35, 36, 0.24));
  border-radius: 2px;
  overflow: hidden;
  background: var(--mtr-paper-card, #F8F6F1);
}

.mtr-life-seg-btn {
  padding: 4px 8px;
  border: 0;
  background: transparent;
  font-size: 11px;
  font-weight: 600;
  color: var(--mtr-ink-2, #4A5354);
  cursor: pointer;
}

.mtr-life-seg-btn.is-active {
  background: var(--mtr-ink, #1E2324);
  color: var(--mtr-paper-card, #F8F6F1);
}

.mtr-life-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 5px 11px;
  border-radius: 2px;
  border: 1px solid var(--mtr-ink, #1E2324);
  background: var(--mtr-paper-card, #F8F6F1);
  color: var(--mtr-ink, #1E2324);
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.mtr-life-btn--primary {
  background: var(--mtr-seal, #B8432E);
  border-color: var(--mtr-seal, #B8432E);
  color: #f8f6f1;
}

.mtr-life-btn--ghost {
  border-color: var(--mtr-rule-mid, rgba(30, 35, 36, 0.25));
  color: var(--mtr-ink-2, #4A5354);
  background: transparent;
}

.mtr-life-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.mtr-life-subhead {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--mtr-ink-2, #4A5354);
  margin-top: 2px;
}

.mtr-life-hint {
  font-size: 11px;
  color: var(--mtr-ink-3, #626B6C);
  font-variant-numeric: tabular-nums;
}

.mtr-life-owned-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.mtr-life-owned-row {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 7px 9px;
  background: var(--mtr-jade-soft, rgba(35, 78, 66, 0.08));
  border: 1px solid var(--mtr-jade-border, rgba(35, 78, 66, 0.3));
  border-radius: 2px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.mtr-life-log-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mtr-life-log-item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
  color: var(--mtr-ink-2, #4A5354);
  padding: 3px 0;
  border-bottom: 1px dashed var(--mtr-rule, rgba(30, 35, 36, 0.12));
}

.mtr-life-log-item:last-child {
  border-bottom: 0;
}

.mtr-life-log-date {
  font-size: 11px;
  color: var(--mtr-ink-3, #626B6C);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
`;

function computeDisplayHousingPrice(option: HousingOptionDef, year: number): number {
  const years = Object.keys(option.priceIndexByYear)
    .map(Number)
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);
  if (years.length === 0) return Math.max(1, Math.round(option.basePrice2000));
  const first = years[0];
  const last = years[years.length - 1];
  let mult: number;
  if (year <= first) {
    mult = option.priceIndexByYear[first];
  } else if (year >= last) {
    mult = option.priceIndexByYear[last];
  } else {
    let lower = first;
    let upper = last;
    for (let i = 0; i < years.length - 1; i += 1) {
      if (years[i] <= year && year <= years[i + 1]) {
        lower = years[i];
        upper = years[i + 1];
        break;
      }
    }
    const lowMult = option.priceIndexByYear[lower];
    const highMult = option.priceIndexByYear[upper];
    const ratio = upper === lower ? 0 : (year - lower) / (upper - lower);
    mult = lowMult + (highMult - lowMult) * ratio;
  }
  return Math.max(1, Math.round(option.basePrice2000 * mult));
}

function computeDisplayMonthlyMortgage(principal: number, annualRate: number, months: number): number {
  if (months <= 0) return Math.max(0, Math.ceil(principal));
  const r = annualRate / 12;
  if (r === 0) return Math.max(0, Math.ceil(principal / months));
  const power = (1 + r) ** months;
  return Math.max(0, Math.ceil((principal * (r * power)) / (power - 1)));
}

function formatPartnerStatusZh(status: GameController['state']['life']['partnerStatus']): string {
  switch (status) {
    case 'dating':
      return '交往中';
    case 'married':
      return '已成家';
    case 'declined':
      return '已选择专注事业';
    case 'none':
    default:
      return '独身打拼';
  }
}

export const LifeVehiclePanel: React.FC<{ controller: GameController }> = ({ controller }) => {
  const { pack, state } = controller;
  const sym = pack.economy.currencySymbol;
  const [mortgageByOption, setMortgageByOption] = useState<Record<string, boolean>>({});

  const townsById = useMemo(() => {
    const map = new Map<number, (typeof pack.townsGeo)[number]>();
    for (const t of pack.townsGeo) map.set(t.id, t);
    return map;
  }, [pack.townsGeo]);

  const sortedVehicles = useMemo(
    () => [...pack.vehicles].sort((a, b) => a.rank - b.rank),
    [pack.vehicles]
  );

  const currentVehicle: VehicleDef | undefined =
    sortedVehicles.find((v) => v.id === state.vehicleId) ?? sortedVehicles[0];

  const currentTown = townsById.get(state.currentTownId);
  const homeTown = townsById.get(state.homeTownId);

  const resolveIconId = (id: string, fallback: IconId): IconId =>
    pack.validIconSvgIds.includes(id) ? (id as IconId) : fallback;

  return (
    <div className="mtr-life-panel">
      <style>{LIFE_SCOPED_CSS}</style>

      {/* Section 1: 载具阶跃 */}
      <section className="mtr-life-section" aria-label="载具阶跃">
        <div className="mtr-life-heading">
          <span className="mtr-life-heading-title">
            <GameIcon id="route" size={16} />
            <span>载具阶跃</span>
          </span>
          <span className="mtr-life-heading-sub">
            {currentVehicle ? `当前：${currentVehicle.nameZh}` : ''}
          </span>
        </div>

        <div className="mtr-life-list">
          {sortedVehicles.map((vehicle) => {
            const isCurrent = vehicle.id === state.vehicleId;
            const currentRank = currentVehicle?.rank ?? 0;
            const isLower = vehicle.rank < currentRank;
            const isLockedYear = state.calendar.year < vehicle.unlockYear;
            const canAfford = state.cash >= vehicle.cost;

            return (
              <div
                key={vehicle.id}
                className={`mtr-life-card${isCurrent ? ' is-current' : ''}`}
              >
                <div className="mtr-life-card-top">
                  <span className="mtr-life-card-title-row">
                    <GameIcon
                      id={resolveIconId(vehicle.iconSvgId, 'veh_pack_icon')}
                      size={18}
                    />
                    <span className="mtr-life-card-name">{vehicle.nameZh}</span>
                  </span>
                  <span
                    className={`mtr-life-badge ${
                      isCurrent
                        ? 'mtr-life-badge--current'
                        : isLockedYear
                          ? 'mtr-life-badge--locked'
                          : ''
                    }`}
                  >
                    {isCurrent
                      ? '当前座驾'
                      : isLower
                        ? '已迭代'
                        : `第${vehicle.rank}阶 · ${vehicle.maxCommodityTier}级货`}
                  </span>
                </div>

                <div className="mtr-life-stats">
                  <div className="mtr-life-stat">
                    <span className="mtr-life-stat-label">最大载重</span>
                    <span className="mtr-life-stat-val">{vehicle.capacityKg} kg</span>
                  </div>
                  <div className="mtr-life-stat">
                    <span className="mtr-life-stat-label">单程航程</span>
                    <span className="mtr-life-stat-val">{vehicle.maxRangeKm} km</span>
                  </div>
                  <div className="mtr-life-stat">
                    <span className="mtr-life-stat-label">月度维护</span>
                    <span className="mtr-life-stat-val">
                      {formatCurrency(vehicle.monthlyUpkeep, sym)}/月
                    </span>
                  </div>
                </div>

                <p className="mtr-life-desc">{vehicle.descZh}</p>

                {vehicle.rank > currentRank && (
                  <div className="mtr-life-actions">
                    <span className="mtr-life-hint">
                      {isLockedYear
                        ? `${vehicle.unlockYear}年解锁`
                        : canAfford
                          ? `时速 ${vehicle.speedKmh} km/h · 运力 ${vehicle.bulkAccessLevel}级`
                          : `差额 ${formatCurrency(vehicle.cost - state.cash, sym)}`}
                    </span>
                    <button
                      type="button"
                      className="mtr-life-btn mtr-life-btn--primary"
                      disabled={state.completed || isLockedYear || !canAfford}
                      onClick={() =>
                        controller.dispatch({ type: 'UPGRADE_VEHICLE', vehicleId: vehicle.id })
                      }
                    >
                      {isLockedYear
                        ? `${vehicle.unlockYear}年解锁`
                        : `购置升级 · ${formatCurrency(vehicle.cost, sym)}`}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: 可选人生支线 */}
      <section className="mtr-life-section" aria-label="可选人生支线">
        <div className="mtr-life-heading">
          <span className="mtr-life-heading-title">
            <GameIcon id="home" size={16} />
            <span>可选人生支线</span>
          </span>
          <span className="mtr-life-heading-sub">
            已激活 {state.life.activeTracks.length} 项
          </span>
        </div>

        <div className="mtr-life-optional-banner">
          <GameIcon id="shield" size={15} />
          <span>以下均为完全可选的生活选择，不参与亦可正常通关</span>
        </div>

        {/* 置业安居 */}
        <div className="mtr-life-subhead">
          <GameIcon id="home" size={14} />
          <span>置业安居</span>
        </div>

        <div className="mtr-life-list">
          {pack.lifeTracks.housingOptions.map((option) => {
            const totalPrice = computeDisplayHousingPrice(option, state.calendar.year);
            const allowsMortgage = option.mortgageMonths > 0 && option.downPaymentRatio < 1;
            const useMortgage = allowsMortgage ? (mortgageByOption[option.id] ?? true) : false;
            const downPayment = Math.round(totalPrice * option.downPaymentRatio);
            const principal = Math.max(0, totalPrice - downPayment);
            const monthlyPay = computeDisplayMonthlyMortgage(
              principal,
              option.mortgageAnnualRate,
              option.mortgageMonths
            );
            const dueNow = useMortgage ? downPayment : totalPrice;

            const alreadyOwnedHere = state.life.ownedHousing.some(
              (h) => h.optionId === option.id && h.townId === state.currentTownId
            );

            let scopeBlockedHint: string | null = null;
            if (option.scope === 'hometown' && state.currentTownId !== state.homeTownId) {
              scopeBlockedHint = `需回到故乡 ${homeTown?.nameZh ?? ''} 办理`;
            } else if (option.scope === 'tier2' && currentTown?.tier !== 2) {
              scopeBlockedHint = '需身处二级市镇方可置业';
            } else if (option.scope === 'tier1' && currentTown?.tier !== 1) {
              scopeBlockedHint = '需身处一级都市方可置业';
            }

            const canAfford = state.cash >= dueNow;

            return (
              <div
                key={option.id}
                className={`mtr-life-card${alreadyOwnedHere ? ' is-owned' : ''}`}
              >
                <div className="mtr-life-card-top">
                  <span className="mtr-life-card-name">{option.nameZh}</span>
                  <span
                    className={`mtr-life-badge${
                      alreadyOwnedHere ? ' mtr-life-badge--owned' : ''
                    }`}
                  >
                    {alreadyOwnedHere
                      ? '本城已置业'
                      : `当前估值 ${formatCurrency(totalPrice, sym)}`}
                  </span>
                </div>

                <p className="mtr-life-desc">{option.blurbZh}</p>

                {allowsMortgage && !alreadyOwnedHere && (
                  <div className="mtr-life-actions">
                    <div className="mtr-life-seg" role="group" aria-label={`${option.nameZh}付款方式`}>
                      <button
                        type="button"
                        className={`mtr-life-seg-btn${!useMortgage ? ' is-active' : ''}`}
                        onClick={() =>
                          setMortgageByOption((prev) => ({ ...prev, [option.id]: false }))
                        }
                      >
                        全款购置
                      </button>
                      <button
                        type="button"
                        className={`mtr-life-seg-btn${useMortgage ? ' is-active' : ''}`}
                        onClick={() =>
                          setMortgageByOption((prev) => ({ ...prev, [option.id]: true }))
                        }
                      >
                        按揭贷款
                      </button>
                    </div>

                    <span className="mtr-life-hint">
                      {useMortgage
                        ? `首付 ${formatCurrency(downPayment, sym)} · 月供 ${formatCurrency(monthlyPay, sym)}（${option.mortgageMonths}期）`
                        : `全款 ${formatCurrency(totalPrice, sym)} · 无月供`}
                    </span>
                  </div>
                )}

                <div className="mtr-life-actions">
                  <span className="mtr-life-hint">
                    {scopeBlockedHint
                      ? scopeBlockedHint
                      : alreadyOwnedHere
                        ? '本城出发/抵达享运费优惠'
                        : canAfford
                          ? `当前所在：${currentTown?.nameZh ?? ''}`
                          : `手头尚差 ${formatCurrency(dueNow - state.cash, sym)}`}
                  </span>
                  {!alreadyOwnedHere && (
                    <button
                      type="button"
                      className="mtr-life-btn mtr-life-btn--primary"
                      disabled={state.completed || Boolean(scopeBlockedHint) || !canAfford}
                      onClick={() =>
                        controller.dispatch({
                          type: 'BUY_HOUSING',
                          optionId: option.id,
                          townId: state.currentTownId,
                          useMortgage,
                        })
                      }
                    >
                      {useMortgage
                        ? `按揭安居 · ${formatCurrency(downPayment, sym)}`
                        : `全款购置 · ${formatCurrency(totalPrice, sym)}`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {state.life.ownedHousing.length > 0 && (
            <div className="mtr-life-owned-list" aria-label="名下房产">
              {state.life.ownedHousing.map((owned) => {
                const opt = pack.lifeTracks.housingOptions.find((o) => o.id === owned.optionId);
                const townName = townsById.get(owned.townId)?.nameZh ?? `城镇#${owned.townId}`;
                return (
                  <div
                    key={`${owned.optionId}-${owned.townId}`}
                    className="mtr-life-owned-row"
                  >
                    <strong>
                      {townName} · {opt?.nameZh ?? owned.optionId}（{owned.purchasedYear}年购入）
                    </strong>
                    <span className="mtr-life-hint">
                      {owned.remainingMonths > 0 && owned.remainingPrincipal > 0
                        ? `余本金 ${formatCurrency(owned.remainingPrincipal, sym)} · 月供 ${formatCurrency(owned.monthlyPayment, sym)} · 剩 ${owned.remainingMonths} 期`
                        : `购价 ${formatCurrency(owned.purchasePrice, sym)} · 房款已结清`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 私家代步车 */}
        <div className="mtr-life-subhead">
          <GameIcon id="car" size={14} />
          <span>私家代步车</span>
        </div>

        <div className="mtr-life-list">
          {pack.lifeTracks.personalCars.map((car) => {
            const owned = state.life.ownedCarIds.includes(car.id);
            const lockedYear = state.calendar.year < car.unlockYear;
            const canAfford = state.cash >= car.price;
            return (
              <div
                key={car.id}
                className={`mtr-life-card${owned ? ' is-owned' : ''}`}
              >
                <div className="mtr-life-card-top">
                  <span className="mtr-life-card-name">{car.nameZh}</span>
                  <span
                    className={`mtr-life-badge${
                      owned
                        ? ' mtr-life-badge--owned'
                        : lockedYear
                          ? ' mtr-life-badge--locked'
                          : ''
                    }`}
                  >
                    {owned ? '已拥有' : formatCurrency(car.price, sym)}
                  </span>
                </div>
                <p className="mtr-life-desc">{car.blurbZh}</p>
                {!owned && (
                  <div className="mtr-life-actions">
                    <span className="mtr-life-hint">
                      {lockedYear
                        ? `${car.unlockYear}年上市`
                        : canAfford
                          ? '纯个人收藏与生活品质'
                          : `差额 ${formatCurrency(car.price - state.cash, sym)}`}
                    </span>
                    <button
                      type="button"
                      className="mtr-life-btn mtr-life-btn--primary"
                      disabled={state.completed || lockedYear || !canAfford}
                      onClick={() =>
                        controller.dispatch({ type: 'BUY_PERSONAL_CAR', carId: car.id })
                      }
                    >
                      {lockedYear
                        ? `${car.unlockYear}年解锁`
                        : `购入代步车 · ${formatCurrency(car.price, sym)}`}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* 情感与家庭 */}
        <div className="mtr-life-subhead">
          <GameIcon id="heart" size={14} />
          <span>情感与家庭</span>
        </div>

        <div className="mtr-life-card">
          <div className="mtr-life-card-top">
            <span className="mtr-life-card-name">
              当前状态：{formatPartnerStatusZh(state.life.partnerStatus)}
            </span>
            {state.life.childCount > 0 && (
              <span className="mtr-life-badge mtr-life-badge--owned">
                膝下 {state.life.childCount} 孩
              </span>
            )}
          </div>

          {state.life.childCount > 0 && (
            <span className="mtr-life-hint">
              家庭月度养育支出：{formatCurrency(state.life.childCount * pack.lifeTracks.childMonthlyUpkeep, sym)}/月
            </span>
          )}

          {!state.life.romanceOptedOut && state.life.partnerStatus !== 'married' && (
            <div className="mtr-life-actions">
              <button
                type="button"
                className="mtr-life-btn mtr-life-btn--primary"
                disabled={state.completed}
                onClick={() =>
                  controller.dispatch({
                    type: 'ADVANCE_FAMILY_MILESTONE',
                    action: 'marry',
                  })
                }
              >
                <GameIcon id="heart" size={13} />
                <span>与伴侣成家</span>
              </button>
              <button
                type="button"
                className="mtr-life-btn mtr-life-btn--ghost"
                disabled={state.completed}
                onClick={() => controller.dispatch({ type: 'OPT_OUT_ROMANCE' })}
              >
                暂不考虑感情线
              </button>
            </div>
          )}

          {state.life.partnerStatus === 'married' && (
            <div className="mtr-life-actions">
              <span className="mtr-life-hint">
                每添一孩月增养育 {formatCurrency(pack.lifeTracks.childMonthlyUpkeep, sym)}
              </span>
              <button
                type="button"
                className="mtr-life-btn mtr-life-btn--primary"
                disabled={state.completed}
                onClick={() =>
                  controller.dispatch({
                    type: 'ADVANCE_FAMILY_MILESTONE',
                    action: 'welcome_child',
                  })
                }
              >
                <GameIcon id="spark" size={13} />
                <span>添丁迎喜</span>
              </button>
            </div>
          )}

          {state.life.familyLog.length > 0 && (
            <ul className="mtr-life-log-list" aria-label="家庭手记">
              {[...state.life.familyLog].reverse().map((entry, idx) => (
                <li key={`${entry.year}-${entry.month}-${idx}`} className="mtr-life-log-item">
                  <span className="mtr-life-log-date">
                    {entry.year}年{entry.month}月
                  </span>
                  <span>{entry.textZh}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
};
