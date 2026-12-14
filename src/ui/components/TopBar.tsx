import type React from 'react';
import { useState } from 'react';
import {
  type GameController,
  type IconId,
  formatCurrency,
  formatDateZh,
  formatSeasonZh,
  getWeatherIconId,
} from '../contracts';
import { GameIcon } from './Icons';

export interface TopBarProps {
  controller: GameController;
  directorOpen?: boolean;
  onToggleDirector?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  controller,
  directorOpen = false,
  onToggleDirector,
}) => {
  const {
    pack,
    state,
    isDevMode,
    muted,
    phoneOpen,
    setPhoneOpen,
    openChronicleModal,
    dispatch,
    resetSave,
    toggleMute,
    netWorth,
    cargoWeightKg,
    cargoCapacityKg,
    unreadPhoneCount,
    travelAnim,
  } = controller;

  const [confirmReset, setConfirmReset] = useState(false);

  const sym = pack.economy.currencySymbol;
  const currentLore = pack.townsLore.find((lore) => lore.townId === state.currentTownId);
  const currentWeatherId = currentLore
    ? state.activeWeatherByZone[currentLore.climateZone]
    : pack.weather.defaultWeatherId;
  const currentWeather = pack.weather.weathers.find((w) => w.id === currentWeatherId);
  const weatherLabel = currentWeather?.nameZh ?? '晴好';
  const isStormy =
    currentWeather?.mapOverlayStyle === 'storm' || currentWeather?.mapOverlayStyle === 'rain';

  const currentVehicle = pack.vehicles.find((v) => v.id === state.vehicleId);
  const cargoPct =
    cargoCapacityKg > 0 ? Math.min(100, Math.round((cargoWeightKg / cargoCapacityKg) * 100)) : 0;
  const cargoFillClass =
    cargoPct >= 95
      ? 'mtr-meter__fill mtr-meter__fill--danger'
      : cargoPct >= 75
        ? 'mtr-meter__fill mtr-meter__fill--warn'
        : 'mtr-meter__fill';

  const busy = Boolean(travelAnim?.active || state.pendingEvent || state.completed);
  const latestAct = state.actSummaries[state.actSummaries.length - 1];

  const handleConfirmReset = () => {
    setConfirmReset(false);
    resetSave();
  };

  return (
    <header className="mtr-topbar" aria-label="行商状态眉栏">
      <div className="mtr-topbar__left">
        <div className="mtr-brand">
          <span className="mtr-chop" aria-hidden="true">
            梦
          </span>
          <span className="mtr-brand__title">千禧之梦</span>
          <span className="mtr-brand__tag">暂定</span>
        </div>

        <span className="mtr-vrule" aria-hidden="true" />

        <div className="mtr-date-pill" title={`${formatDateZh(state.calendar)} ${formatSeasonZh(state.calendar.season)} · ${weatherLabel}`}>
          <GameIcon id="calendar" size={14} className="mtr-secondary" />
          <span className="mtr-date-pill__date">{formatDateZh(state.calendar)}</span>
          <span
            className={`mtr-date-pill__weather${isStormy ? ' mtr-date-pill__weather--storm' : ''}`}
          >
            <GameIcon id={getWeatherIconId(currentWeatherId)} size={13} />
            <span>
              {formatSeasonZh(state.calendar.season)}·{weatherLabel}
            </span>
          </span>
        </div>
      </div>

      <span className="mtr-vrule" aria-hidden="true" />

      <div className="mtr-topbar__stats" aria-label="资金与载货概览">
        <div className="mtr-stat">
          <span className="mtr-stat__label">现银</span>
          <span className="mtr-stat__value" data-testid="hud-cash">
            {formatCurrency(state.cash, sym)}
          </span>
        </div>

        <div className="mtr-stat">
          <span className="mtr-stat__label">净值</span>
          <span className="mtr-stat__value mtr-stat__value--jade" data-testid="hud-networth">
            {formatCurrency(netWorth, sym)}
          </span>
        </div>

        <div className="mtr-cargo-pill" title={`已装载 ${cargoWeightKg} / ${cargoCapacityKg} 公斤`}>
          <GameIcon id="scale" size={14} />
          <span className="mtr-cargo-pill__text" data-testid="hud-cargo">
            {cargoWeightKg}/{cargoCapacityKg}kg
          </span>
          <div className="mtr-cargo-pill__bar">
            <div className="mtr-meter" aria-hidden="true">
              <div className={cargoFillClass} style={{ width: `${cargoPct}%` }} />
            </div>
          </div>
        </div>

        {currentVehicle && (
          <div className="mtr-vehicle-tag" title={currentVehicle.nameZh}>
            <GameIcon id={currentVehicle.iconSvgId as IconId} size={14} />
            <span>{currentVehicle.nameZh}</span>
          </div>
        )}
      </div>

      <div className="mtr-topbar__actions">
        {isDevMode && (
          <div className="mtr-dev-group" aria-label="调试快进">
            <button
              type="button"
              className="mtr-dev-btn"
              disabled={busy}
              onClick={() => dispatch({ type: 'WAIT_DAYS', days: 30 })}
              title="调试快进 30 天"
            >
              +30天
            </button>
            <button
              type="button"
              className="mtr-dev-btn"
              disabled={busy}
              onClick={() => dispatch({ type: 'WAIT_DAYS', days: 180 })}
              title="调试快进 180 天"
            >
              +180天
            </button>
            {onToggleDirector && (
              <button
                type="button"
                className="mtr-director-trigger"
                aria-expanded={directorOpen}
                onClick={onToggleDirector}
                data-testid="director-toggle"
              >
                <GameIcon id="menu" size={12} />
                <span>导演台</span>
              </button>
            )}
          </div>
        )}

        {latestAct && (
          <button
            type="button"
            className="mtr-btn mtr-btn--subtle mtr-btn--sm"
            onClick={() => openChronicleModal(latestAct.actId)}
            aria-label="翻阅五年纪事"
            title="翻阅五年纪事"
          >
            <GameIcon id="chronicle" size={14} />
            <span className="mtr-btn-label-desktop">纪事</span>
          </button>
        )}

        <button
          type="button"
          className="mtr-phone-trigger"
          aria-expanded={phoneOpen}
          aria-label={unreadPhoneCount > 0 ? `打开随身机，有 ${unreadPhoneCount} 条未读` : '打开随身机'}
          onClick={() => setPhoneOpen(!phoneOpen)}
          data-testid="phone-trigger"
        >
          <span className="mtr-phone-trigger__led" aria-hidden="true" />
          <GameIcon id="phone" size={14} />
          <span className="mtr-phone-trigger__label">随身机</span>
          {unreadPhoneCount > 0 && (
            <span className="mtr-phone-trigger__badge">{unreadPhoneCount > 99 ? '99+' : unreadPhoneCount}</span>
          )}
        </button>

        <button
          type="button"
          className="mtr-btn mtr-btn--subtle mtr-btn--icon"
          aria-label={muted ? '开启音效' : '静音音效'}
          aria-pressed={muted}
          title={muted ? '音效已静音，点击开启' : '点击静音'}
          onClick={toggleMute}
        >
          <GameIcon id={muted ? 'sound_off' : 'sound_on'} size={15} />
        </button>

        <div className="mtr-reset-anchor">
          <button
            type="button"
            className="mtr-btn mtr-btn--subtle mtr-btn--icon"
            aria-label="重置存档"
            aria-expanded={confirmReset}
            title="清空存档并重开"
            onClick={() => setConfirmReset((prev) => !prev)}
          >
            <GameIcon id="reset" size={14} />
          </button>

          {confirmReset && (
            <div className="mtr-reset-pop" role="region" aria-label="确认重置存档">
              <p className="mtr-reset-pop__text">清空本地行商账本并重定起点？此操作不可撤销。</p>
              <div className="mtr-reset-pop__actions">
                <button
                  type="button"
                  className="mtr-btn mtr-btn--danger mtr-btn--xs"
                  onClick={handleConfirmReset}
                >
                  确认清空
                </button>
                <button
                  type="button"
                  className="mtr-btn mtr-btn--subtle mtr-btn--xs"
                  autoFocus
                  onClick={() => setConfirmReset(false)}
                >
                  取消
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
