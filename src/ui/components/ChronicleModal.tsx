import type React from 'react';
import { useEffect, useMemo, useRef } from 'react';
import { eraThemeToCssVars, type TexturePresetId } from '../../styles/eraFilters';
import type { ScenarioPack } from '../../types/scenario';
import type { ActSummaryRecord } from '../../types/state';
import { formatCurrency, mapPortraitToIconId } from '../contracts';
import { getEraScenePlate, resolvePortraitImage } from '../visualAssets';
import { GameIcon } from './Icons';

export interface ChronicleModalProps {
  summary: ActSummaryRecord | null;
  pack: ScenarioPack;
  completed: boolean;
  texturePreset?: TexturePresetId;
  onClose: () => void;
  onRestart: () => void;
}

function isPointerOutsideDialog(event: PointerEvent, dialog: HTMLDialogElement): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}

export const ChronicleModal: React.FC<ChronicleModalProps> = ({
  summary,
  pack,
  completed,
  texturePreset = 'atlas',
  onClose,
  onRestart,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const memoryWarmthStyle = useMemo(() => {
    const year = summary?.startYear ?? pack.eraTimeline.startYear;
    return eraThemeToCssVars(year, {
      texturePreset,
      memoryWarmth: true,
      intensity: 0.72,
    });
  }, [pack.eraTimeline.startYear, summary?.startYear, texturePreset]);

  const headerPlate = useMemo(
    () => getEraScenePlate(summary?.startYear ?? pack.eraTimeline.startYear),
    [pack.eraTimeline.startYear, summary?.startYear]
  );

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    el.setAttribute('closedby', 'any');
    if (summary) {
      if (!el.open && typeof el.showModal === 'function') {
        el.showModal();
      }
    } else if (el.open) {
      el.close();
    }
  }, [summary]);

  // 渐进增强：浏览器尚不支持 closedBy 时，通过按下与松开均在弹窗矩形外实现安全 light-dismiss
  useEffect(() => {
    const el = dialogRef.current;
    if (!el || 'closedBy' in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const handlePointerDown = (event: PointerEvent) => {
      pressedOutside = el.open && isPointerOutsideDialog(event, el);
    };
    const handlePointerUp = (event: PointerEvent) => {
      if (pressedOutside && el.open && isPointerOutsideDialog(event, el)) {
        el.close('backdrop');
      }
      pressedOutside = false;
    };
    el.addEventListener('pointerdown', handlePointerDown);
    el.addEventListener('pointerup', handlePointerUp);
    return () => {
      el.removeEventListener('pointerdown', handlePointerDown);
      el.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  const handleNativeClose = () => {
    const el = dialogRef.current;
    if (el) {
      el.returnValue = '';
    }
    if (summary) {
      onClose();
    }
  };

  const requestDismiss = () => {
    const el = dialogRef.current;
    if (el?.open) {
      el.close('dismiss');
    } else {
      onClose();
    }
  };

  const sym = pack.economy.currencySymbol;

  return (
    <dialog
      ref={dialogRef}
      className="mtr-dialog mtr-dialog--chronicle mtr-memory-warmth-frame"
      style={memoryWarmthStyle}
      data-memory-warmth="true"
      aria-labelledby="mtr-chronicle-title"
      onClose={handleNativeClose}
    >
      {summary && (
        <>
          <div className="mtr-chronicle-banner mtr-era-frame">
            <img
              src={headerPlate.src}
              alt={headerPlate.altZh}
              className="mtr-chronicle-banner__img mtr-era-frame__media"
              width={1280}
              height={720}
            />
            <div className="mtr-era-overlay" aria-hidden="true">
              <div className="mtr-era-overlay__tint" />
              <div className="mtr-era-overlay__paper" />
              <div className="mtr-era-overlay__grain" />
              <div className="mtr-era-overlay__vignette" />
            </div>
            <div className="mtr-chronicle-banner__fade" aria-hidden="true" />
            <span className="mtr-chronicle-banner__note">回忆显影 · 泛回旧岁暖光</span>
          </div>

          <div className="mtr-dialog__header mtr-dialog__header--chronicle">
            <div className="mtr-dialog__header-row">
              <div>
                <div className="mtr-dialog__eyebrow">
                  <span className="mtr-seal mtr-seal--seal">
                    {completed ? '终章合卷' : '五年纪事'}
                  </span>
                  <span>时代回望 · 账册封存</span>
                </div>
                <h1 id="mtr-chronicle-title" className="mtr-dialog__title">
                  {summary.titleZh}
                </h1>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <span className="mtr-year-stamp">
                  {summary.startYear}–{summary.endYear}
                </span>
                <button
                  type="button"
                  className="mtr-btn mtr-btn--subtle mtr-btn--icon"
                  aria-label="关闭五年纪事"
                  onClick={requestDismiss}
                >
                  <GameIcon id="close" size={16} />
                </button>
              </div>
            </div>
          </div>

          <div className="mtr-dialog__body">
            {/* 关键账面结算指标 */}
            <section aria-label="五年账目结算">
              <div className="mtr-chronicle-metrics">
                <div className="mtr-chronicle-metric">
                  <span className="mtr-chronicle-metric__label">期初现银</span>
                  <span className="mtr-chronicle-metric__val">
                    {formatCurrency(summary.startCash, sym)}
                  </span>
                </div>
                <div className="mtr-chronicle-metric">
                  <span className="mtr-chronicle-metric__label">期末现银</span>
                  <span className="mtr-chronicle-metric__val">
                    {formatCurrency(summary.endCash, sym)}
                  </span>
                </div>
                <div className="mtr-chronicle-metric">
                  <span className="mtr-chronicle-metric__label">期末净值</span>
                  <span className="mtr-chronicle-metric__val mtr-chronicle-metric__val--accent">
                    {formatCurrency(summary.endNetWorth, sym)}
                  </span>
                </div>
                <div className="mtr-chronicle-metric">
                  <span className="mtr-chronicle-metric__label">行商趟次</span>
                  <span className="mtr-chronicle-metric__val">{summary.totalTrips} 趟</span>
                </div>
                <div className="mtr-chronicle-metric">
                  <span className="mtr-chronicle-metric__label">累计里程</span>
                  <span className="mtr-chronicle-metric__val">
                    {Math.round(summary.totalDistanceKm)} 公里
                  </span>
                </div>
                <div className="mtr-chronicle-metric">
                  <span className="mtr-chronicle-metric__label">得意一单</span>
                  <span className="mtr-chronicle-metric__val mtr-chronicle-metric__val--sm">
                    {summary.bestTradeLabelZh || '稳步周转'}
                  </span>
                  {summary.bestTradeProfit > 0 && (
                    <span className="mtr-chronicle-metric__sub">
                      净赚 {formatCurrency(summary.bestTradeProfit, sym)}
                    </span>
                  )}
                </div>
              </div>
            </section>

            {/* 时代剪报标题 */}
            {summary.macroHeadlinesZh.length > 0 && (
              <section aria-label="时代风向">
                <div className="mtr-section-head">
                  <h2 className="mtr-section-title">
                    <GameIcon id="spark" size={14} />
                    <span>时代剪影</span>
                  </h2>
                </div>
                <ul className="mtr-headline-list">
                  {summary.macroHeadlinesZh.map((headline, index) => (
                    <li key={`${summary.actId}-hl-${index}`}>{headline}</li>
                  ))}
                </ul>
              </section>
            )}

            {/* 编者回望问句 */}
            {summary.reviewPromptZh && (
              <blockquote className="mtr-review-quote" style={{ margin: 0 }}>
                「{summary.reviewPromptZh}」
              </blockquote>
            )}

            {/* 故人回望卡（严格定性文本，零交情数值、零进度条） */}
            {summary.npcRetrospectives.length > 0 && (
              <section aria-label="故人回望" data-testid="chronicle-npcs">
                <div className="mtr-section-head">
                  <h2 className="mtr-section-title">
                    <GameIcon id="user" size={14} />
                    <span>沿途故人</span>
                  </h2>
                  <span className="mtr-section-meta">交情凭事而记</span>
                </div>
                <div className="mtr-npc-retro-list">
                  {summary.npcRetrospectives.map((retro) => {
                    const npcDef = pack.npcs.find((n) => n.id === retro.npcId);
                    const portraitRaw = npcDef
                      ? npcDef.portraitByEra[summary.actId] ??
                        Object.values(npcDef.portraitByEra)[0]
                      : undefined;
                    const portraitImg = resolvePortraitImage(portraitRaw, Boolean(npcDef));
                    return (
                      <article key={retro.npcId} className="mtr-npc-retro-card">
                        {portraitImg ? (
                          <span className="mtr-portrait mtr-portrait--photo" aria-hidden="true">
                            <img src={portraitImg} alt="" width={480} height={640} />
                          </span>
                        ) : (
                          <span className="mtr-portrait mtr-portrait--sm" aria-hidden="true">
                            <GameIcon id={mapPortraitToIconId(portraitRaw)} size={24} />
                          </span>
                        )}
                        <div>
                          <div className="mtr-npc-retro-card__head">
                            <span className="mtr-npc-retro-card__name">{retro.nameZh}</span>
                            <span className="mtr-npc-retro-card__role">
                              {retro.archetypeLabelZh}
                            </span>
                          </div>
                          <p className="mtr-npc-retro-card__text">{retro.summaryZh}</p>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 账册纪事摘录 */}
            {summary.highlights.length > 0 && (
              <section aria-label="纪事摘录">
                <div className="mtr-section-head">
                  <h2 className="mtr-section-title">
                    <GameIcon id="chronicle" size={14} />
                    <span>行商大事录</span>
                  </h2>
                </div>
                <ol className="mtr-timeline">
                  {summary.highlights.map((entry, idx) => (
                    <li key={`${entry.year}-${entry.month}-${idx}`} className="mtr-timeline__item">
                      <div className="mtr-timeline__meta">
                        <span>
                          {entry.year}年{entry.month}月
                        </span>
                      </div>
                      <p className="mtr-timeline__text">{entry.textZh}</p>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {/* 可选人生留影 */}
            {summary.lifeSnapshotsZh.length > 0 && (
              <section aria-label="沿途烟火">
                <div className="mtr-section-head">
                  <h2 className="mtr-section-title">
                    <GameIcon id="home" size={14} />
                    <span>沿途烟火</span>
                  </h2>
                  <span className="mtr-section-meta">可选生活记录</span>
                </div>
                <ul className="mtr-headline-list">
                  {summary.lifeSnapshotsZh.map((line, index) => (
                    <li key={`${summary.actId}-life-${index}`}>{line}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <div className="mtr-dialog__footer">
            <span className="mtr-muted" style={{ fontSize: 12 }}>
              {completed ? '本幕行程已圆满收官，可随时留在舆图复盘账册。' : '纪事已收入「行商纪要」。'}
            </span>
            <div className="mtr-dialog__footer-actions">
              <button
                type="button"
                className="mtr-btn"
                autoFocus={!completed}
                onClick={requestDismiss}
              >
                合上纪事
              </button>
              {completed && (
                <button
                  type="button"
                  className="mtr-btn mtr-btn--primary"
                  autoFocus
                  onClick={onRestart}
                >
                  再启新程
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </dialog>
  );
};
