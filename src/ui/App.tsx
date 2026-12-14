import type React from 'react';
import { useMemo, useState } from 'react';
import { TradeMap } from '../map/TradeMap';
import type { ScenarioPack } from '../types/scenario';
import { type GameController, type HudTab, type IconId, formatCurrency, formatDateZh } from './contracts';
import { eraThemeToCssVars, getEraKeyframeForYear } from '../styles/eraFilters';
import { ChronicleModal } from './components/ChronicleModal';
import { DirectorDrawer } from './components/DirectorDrawer';
import { EventModal } from './components/EventModal';
import { GameIcon } from './components/Icons';
import { LifeVehiclePanel } from './components/LifeVehiclePanel';
import { PhoneDrawer } from './components/PhoneDrawer';
import { StartModal } from './components/StartModal';
import { TopBar } from './components/TopBar';
import { TownLedgerPanel } from './components/TownLedgerPanel';
import { DEFAULT_DIRECTOR_ERA_CONFIG, type DirectorEraConfig } from './directorOps';
import { useGameController } from './useGameController';

export interface AppProps {
  pack: ScenarioPack;
}

const HUD_TABS: ReadonlyArray<{ id: HudTab; label: string; icon: IconId }> = [
  { id: 'market', label: '市集行路', icon: 'cargo' },
  { id: 'life', label: '载具人生', icon: 'veh_pack_icon' },
  { id: 'log', label: '行商纪要', icon: 'chronicle' },
];

const CHRONICLE_TAG_ZH: Record<string, string> = {
  start: '启程',
  trip: '远行',
  trade: '成交',
  vehicle: '换车',
  event: '见闻',
  npc: '故人',
  loan: '周转',
  life: '家事',
  act: '纪事',
  infra: '通途',
};

const ChronicleLogPanel: React.FC<{ controller: GameController }> = ({ controller }) => {
  const { pack, state, openChronicleModal } = controller;
  const sym = pack.economy.currencySymbol;
  const currentAct =
    pack.eraTimeline.acts.find((act) => act.id === state.calendar.currentActId) ??
    pack.eraTimeline.acts[0];
  const unlockedInfra = pack.eraTimeline.infraMilestones.filter(
    (item) => state.calendar.year >= item.year
  );
  const recentEntries = [...state.chronicle].reverse();

  return (
    <div className="mtr-log">
      {currentAct && (
        <section className="mtr-era-card" aria-label="当前时代幕次">
          <div className="mtr-era-card__top">
            <h2 className="mtr-era-card__title">{currentAct.titleZh}</h2>
            <span className="mtr-seal mtr-seal--ink mtr-tabular">
              {currentAct.startYear}–{currentAct.endYear}
            </span>
          </div>
          {currentAct.macroHeadlineZh.length > 0 && (
            <ul className="mtr-headline-list">
              {currentAct.macroHeadlineZh.map((line, index) => (
                <li key={`${currentAct.id}-${index}`}>{line}</li>
              ))}
            </ul>
          )}
          {unlockedInfra.length > 0 && (
            <div className="mtr-quote-card__tags">
              {unlockedInfra.map((infra) => (
                <span key={infra.id} className="mtr-badge mtr-badge--jade">
                  {infra.labelZh}
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="mtr-stats-trio" aria-label="累计经营摘要">
        <div className="mtr-stats-trio__cell">
          <span className="mtr-stats-trio__label">累计趟次</span>
          <span className="mtr-stats-trio__val">{state.stats.totalTrips} 趟</span>
        </div>
        <div className="mtr-stats-trio__cell">
          <span className="mtr-stats-trio__label">累计里程</span>
          <span className="mtr-stats-trio__val">{Math.round(state.stats.totalDistanceKm)} km</span>
        </div>
        <div className="mtr-stats-trio__cell">
          <span className="mtr-stats-trio__label">买卖毛利</span>
          <span className="mtr-stats-trio__val">
            {formatCurrency(state.stats.totalProfit, sym)}
          </span>
        </div>
      </div>

      {state.actSummaries.length > 0 && (
        <section aria-label="已封存的五年纪事">
          <div className="mtr-section-head">
            <h3 className="mtr-section-title">
              <GameIcon id="stamp" size={14} />
              <span>五年纪事卷宗</span>
            </h3>
          </div>
          <div className="mtr-act-list">
            {state.actSummaries.map((summary) => (
              <button
                key={summary.actId}
                type="button"
                className="mtr-act-item"
                onClick={() => openChronicleModal(summary.actId)}
              >
                <div>
                  <div className="mtr-act-item__title">{summary.titleZh}</div>
                  <div className="mtr-muted mtr-tabular" style={{ fontSize: 11.5 }}>
                    {summary.startYear}–{summary.endYear} · 净值{' '}
                    {formatCurrency(summary.endNetWorth, sym)}
                  </div>
                </div>
                <span className="mtr-seal mtr-seal--seal">翻阅</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section aria-label="流水纪要">
        <div className="mtr-section-head">
          <h3 className="mtr-section-title">
            <GameIcon id="chronicle" size={14} />
            <span>行商流水</span>
          </h3>
          <span className="mtr-section-meta">共 {recentEntries.length} 条</span>
        </div>

        {recentEntries.length > 0 ? (
          <ol className="mtr-timeline">
            {recentEntries.map((entry, idx) => (
              <li
                key={`${entry.year}-${entry.month}-${entry.tag}-${idx}`}
                className="mtr-timeline__item"
              >
                <div className="mtr-timeline__meta">
                  <span>
                    {entry.year}年{entry.month}月
                  </span>
                  <span className="mtr-badge">
                    {CHRONICLE_TAG_ZH[entry.tag] ?? entry.tag}
                  </span>
                </div>
                <p className="mtr-timeline__text">{entry.textZh}</p>
              </li>
            ))}
          </ol>
        ) : (
          <div className="mtr-empty">账簿尚新，跑几趟货或遇上几桩人事后，这里会逐笔落墨。</div>
        )}
      </section>
    </div>
  );
};

export const App: React.FC<AppProps> = ({ pack }) => {
  const controller = useGameController(pack);
  const {
    state,
    needsStartModal,
    selectedTownId,
    setSelectedTownId,
    selectedStrategy,
    activeTab,
    setActiveTab,
    phoneOpen,
    setPhoneOpen,
    phoneTab,
    setPhoneTab,
    chronicleModalActId,
    openChronicleModal,
    travelAnim,
    skipTravel,
    dispatch,
    startNewGame,
    resetSave,
    toasts,
    dismissToast,
    outcomeBanner,
    dismissOutcomeBanner,
    loadNoticeZh,
    dismissLoadNotice,
    getTownVisibility,
    getPublicNpcContacts,
    getTravelPreview,
  } = controller;

  // 移动端默认收起底抽屉，保证 390×844 首屏舆图视野开阔
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [directorOpen, setDirectorOpen] = useState(false);
  const [directorEra, setDirectorEra] = useState<DirectorEraConfig>(DEFAULT_DIRECTOR_ERA_CONFIG);

  const senderNameMap = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {
      system_press: '商情简报',
    };
    for (const npc of pack.npcs) {
      map[npc.id] = npc.nameZh;
    }
    for (const cameo of pack.cameos) {
      map[cameo.id] = cameo.nameZh;
    }
    return map;
  }, [pack.cameos, pack.npcs]);

  const mapTravelPreview =
    selectedTownId !== state.currentTownId
      ? getTravelPreview(selectedTownId, selectedStrategy)
      : null;

  const activeChronicle = chronicleModalActId
    ? state.actSummaries.find((item) => item.actId === chronicleModalActId) ?? null
    : null;

  const publicContacts = getPublicNpcContacts();
  const phoneDisabled = Boolean(travelAnim?.active || state.pendingEvent || state.completed);

  const currentTown = pack.townsGeo.find((t) => t.id === state.currentTownId);
  const selectedTown = pack.townsGeo.find((t) => t.id === selectedTownId);
  const selectedLore = pack.townsLore.find((l) => l.townId === selectedTownId);
  const selectedVis = getTownVisibility(selectedTownId);
  const mobileSeal =
    selectedTownId === state.currentTownId
      ? { label: '当前', cls: 'mtr-seal mtr-seal--seal' }
      : selectedVis === 'visited'
        ? { label: '已访', cls: 'mtr-seal mtr-seal--jade' }
        : selectedVis === 'rumored'
          ? { label: '传闻', cls: 'mtr-seal mtr-seal--amber' }
          : { label: '未探', cls: 'mtr-seal mtr-seal--muted' };

  const handleSelectTownFromMap = (townId: number) => {
    setSelectedTownId(townId);
    setActiveTab('market');
  };

  const effectiveEraYear =
    controller.isDevMode && directorEra.yearOverride !== null
      ? directorEra.yearOverride
      : state.calendar.year;
  const effectiveMemoryWarmth =
    (controller.isDevMode && directorEra.memoryWarmth) || Boolean(activeChronicle);
  const activeTexturePreset =
    controller.isDevMode && !directorEra.enabled ? 'raw' : directorEra.texturePreset;
  const effectiveEraKeyframe = useMemo(
    () => getEraKeyframeForYear(effectiveEraYear),
    [effectiveEraYear]
  );
  const shellEraVars = useMemo(() => {
    return eraThemeToCssVars(effectiveEraYear, {
      texturePreset: activeTexturePreset,
      memoryWarmth: effectiveMemoryWarmth,
      intensity: controller.isDevMode ? directorEra.intensity : 0.5,
    });
  }, [activeTexturePreset, controller.isDevMode, directorEra.intensity, effectiveEraYear, effectiveMemoryWarmth]);

  return (
    <div
      className="mtr-shell"
      style={shellEraVars}
      data-era-year={effectiveEraYear}
      data-era-act={effectiveEraKeyframe.id}
      data-texture={activeTexturePreset}
    >
      <main className="mtr-map-stage mtr-era-frame__media" aria-label="行商地理舆图">
        <TradeMap
          pack={pack}
          currentTownId={state.currentTownId}
          selectedTownId={selectedTownId}
          visitedTownIds={[...state.visitedTownIds]}
          revealedTownIds={[...state.revealedTownIds]}
          activeWeatherByZone={{ ...state.activeWeatherByZone }}
          travelPreview={mapTravelPreview}
          travelAnim={travelAnim}
          eraYear={effectiveEraYear}
          memoryWarmth={effectiveMemoryWarmth}
          onSelectTown={handleSelectTownFromMap}
          onSkipTravel={skipTravel}
        />
      </main>

      <div className="mtr-era-overlay mtr-era-overlay--shell" aria-hidden="true">
        <div className="mtr-era-overlay__tint" />
        <div className="mtr-era-overlay__paper" />
        <div className="mtr-era-overlay__halftone" />
        <div className="mtr-era-overlay__grain" />
        <div className="mtr-era-overlay__vignette" />
      </div>

      <TopBar
        controller={controller}
        directorOpen={directorOpen}
        onToggleDirector={controller.isDevMode ? () => setDirectorOpen((prev) => !prev) : undefined}
      />

      {controller.isDevMode && (
        <DirectorDrawer
          open={directorOpen}
          onClose={() => setDirectorOpen(false)}
          controller={controller}
          eraConfig={directorEra}
          onEraConfigChange={setDirectorEra}
        />
      )}

      {/* 左侧浮动消息栈：存档迁移提示 / 事件回执 / 操作简报 */}
      {(loadNoticeZh || outcomeBanner || toasts.length > 0) && (
        <div className="mtr-notices" aria-live="polite" aria-atomic="false">
          {loadNoticeZh && (
            <div className="mtr-notice-card mtr-notice-card--warn" role="status">
              <div className="mtr-notice-card__body">
                <div className="mtr-notice-card__head">
                  <GameIcon id="warn" size={13} />
                  <span>账本校验提示</span>
                </div>
                <div>{loadNoticeZh}</div>
              </div>
              <button
                type="button"
                className="mtr-notice-card__close"
                aria-label="关闭提示"
                onClick={dismissLoadNotice}
              >
                <GameIcon id="close" size={13} />
              </button>
            </div>
          )}

          {outcomeBanner && (
            <div
              className={`mtr-notice-card ${
                outcomeBanner.won === false ? 'mtr-notice-card--warn' : 'mtr-notice-card--success'
              }`}
              role="status"
            >
              <div className="mtr-notice-card__body">
                <div className="mtr-notice-card__head">
                  <GameIcon id={outcomeBanner.won === false ? 'warn' : 'check'} size={13} />
                  <span>途中回音</span>
                  {outcomeBanner.won !== undefined && (
                    <span
                      className={
                        outcomeBanner.won ? 'mtr-badge mtr-badge--jade' : 'mtr-badge mtr-badge--warn'
                      }
                    >
                      {outcomeBanner.won ? '顺遂' : '受挫'}
                    </span>
                  )}
                </div>
                <div>{outcomeBanner.outcomeTextZh}</div>
              </div>
              <button
                type="button"
                className="mtr-notice-card__close"
                aria-label="收起事件回音"
                onClick={dismissOutcomeBanner}
              >
                <GameIcon id="close" size={13} />
              </button>
            </div>
          )}

          {toasts.map((toast) => (
            <div key={toast.id} className={`mtr-notice-card mtr-notice-card--${toast.tone}`} role="status">
              <div className="mtr-notice-card__body">{toast.textZh}</div>
              <button
                type="button"
                className="mtr-notice-card__close"
                aria-label="关闭消息"
                onClick={() => dismissToast(toast.id)}
              >
                <GameIcon id="close" size={13} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 右侧年代手账抽屉（移动端收折为底栏抽屉） */}
      <aside className="mtr-drawer" data-open={mobileSheetOpen ? 'true' : 'false'} aria-label="行商手账抽屉">
        <button
          type="button"
          className="mtr-sheet-handle"
          aria-expanded={mobileSheetOpen}
          onClick={() => setMobileSheetOpen((prev) => !prev)}
        >
          <span className="mtr-sheet-handle__left">
            <span className={mobileSeal.cls}>{mobileSeal.label}</span>
            <span className="mtr-sheet-handle__town">{selectedTown?.nameZh ?? '行商账簿'}</span>
            {selectedLore && (
              <span className="mtr-sheet-handle__spec">{selectedLore.localSpecialtyNameZh}</span>
            )}
          </span>
          <span className="mtr-sheet-handle__cta">
            <span>{mobileSheetOpen ? '收起账簿' : '展开账簿'}</span>
            <GameIcon id={mobileSheetOpen ? 'chevron_down' : 'chevron_up'} size={15} />
          </span>
        </button>

        <nav className="mtr-tabs" role="tablist" aria-label="手账分页">
          {HUD_TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`mtr-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`mtr-panel-${tab.id}`}
                className="mtr-tab"
                onClick={() => {
                  setActiveTab(tab.id);
                  setMobileSheetOpen(true);
                }}
              >
                <GameIcon id={tab.icon} size={14} />
                <span>{tab.label}</span>
                {tab.id === 'log' && state.chronicle.length > 0 && (
                  <span className="mtr-tab__count">{state.chronicle.length}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div
          className="mtr-drawer__body"
          role="tabpanel"
          id={`mtr-panel-${activeTab}`}
          aria-labelledby={`mtr-tab-${activeTab}`}
        >
          {activeTab === 'market' && <TownLedgerPanel controller={controller} />}
          {activeTab === 'life' && <LifeVehiclePanel controller={controller} />}
          {activeTab === 'log' && <ChronicleLogPanel controller={controller} />}
        </div>
      </aside>

      <PhoneDrawer
        open={phoneOpen}
        activeTab={phoneTab}
        onTabChange={setPhoneTab}
        onClose={() => setPhoneOpen(false)}
        phoneDevice={state.calendar.phoneDevice}
        calendar={{ ...state.calendar }}
        messages={state.phoneInbox.map((msg) => ({ ...msg }))}
        contacts={publicContacts}
        senderNameMap={senderNameMap}
        onMarkRead={(uid) => dispatch({ type: 'MARK_PHONE_MSG_READ', uid })}
        onUseFavor={(npcId) => dispatch({ type: 'USE_NPC_FAVOR', npcId })}
        onRepayLoan={(npcId, amount) => dispatch({ type: 'REPAY_FRIEND_LOAN', npcId, amount })}
        playerCash={state.cash}
        currencySymbol={pack.economy.currencySymbol}
        disabled={phoneDisabled}
      />

      <StartModal open={needsStartModal} pack={pack} onStart={startNewGame} />

      <EventModal
        event={needsStartModal ? null : state.pendingEvent}
        pack={pack}
        currentActId={state.calendar.currentActId}
        eraYear={effectiveEraYear}
        townNameZh={currentTown?.nameZh}
        calendarLabelZh={formatDateZh(state.calendar)}
        texturePreset={activeTexturePreset}
        onChoose={(choiceIndex) => dispatch({ type: 'RESOLVE_EVENT', choiceIndex })}
      />

      <ChronicleModal
        summary={needsStartModal || state.pendingEvent ? null : activeChronicle}
        pack={pack}
        completed={state.completed}
        texturePreset={activeTexturePreset}
        onClose={() => openChronicleModal(null)}
        onRestart={() => {
          openChronicleModal(null);
          resetSave();
        }}
      />
    </div>
  );
};
