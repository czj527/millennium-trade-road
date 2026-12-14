import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { computeEraGrade, gradeToCssVars, type TexturePresetId } from '../../styles/eraFilters';
import type { ScenarioPack } from '../../types/scenario';
import type { PendingEventState } from '../../types/state';
import { mapPortraitToIconId } from '../contracts';
import { getEraScenePlate, resolvePortraitImage } from '../visualAssets';
import { GameIcon } from './Icons';

export interface EventModalProps {
  event: PendingEventState | null;
  pack: ScenarioPack;
  currentActId: string;
  eraYear?: number;
  townNameZh?: string;
  calendarLabelZh?: string;
  texturePreset?: TexturePresetId;
  onChoose: (choiceIndex: number) => void;
}

const KIND_SEAL_MAP: Record<PendingEventState['kind'], { label: string; className: string }> = {
  event: { label: '沿途见闻', className: 'mtr-seal mtr-seal--indigo' },
  npc_arc: { label: '故人照面', className: 'mtr-seal mtr-seal--seal' },
  companion: { label: '同行偶遇', className: 'mtr-seal mtr-seal--jade' },
};

const CHOICE_NUMERALS = ['壹', '贰', '叁', '肆', '伍', '陆'];

export const EventModal: React.FC<EventModalProps> = ({
  event,
  pack,
  currentActId,
  eraYear,
  townNameZh,
  calendarLabelZh,
  texturePreset = 'atlas',
  onChoose,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [guardVisible, setGuardVisible] = useState(false);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    el.setAttribute('closedby', 'none');
    if (event) {
      setGuardVisible(false);
      if (!el.open && typeof el.showModal === 'function') {
        el.showModal();
      }
    } else if (el.open) {
      el.close();
    }
  }, [event]);

  const speakerKey = event?.speakerId ?? event?.npcId;
  const matchedNpc = speakerKey ? pack.npcs.find((n) => n.id === speakerKey) : undefined;
  const matchedCameo = speakerKey ? pack.cameos.find((c) => c.id === speakerKey) : undefined;

  const portraitRaw = matchedNpc
    ? matchedNpc.portraitByEra[currentActId] ?? Object.values(matchedNpc.portraitByEra)[0]
    : matchedCameo?.avatarSvgOrPath ?? speakerKey;
  const portraitIcon = mapPortraitToIconId(portraitRaw);
  const speakerName = matchedNpc?.nameZh ?? matchedCameo?.nameZh ?? null;
  const speakerRole = matchedNpc?.archetypeLabelZh ?? (matchedCameo ? '路遇同行' : '途中札记');
  const kindSeal = event ? KIND_SEAL_MAP[event.kind] : KIND_SEAL_MAP.event;

  // 双形态容器：主要人物 / 同行偶遇进入宽幅「文学对话舞台」，普通路遇保持轻量札记卡不打断跑商心流
  const isLiteraryStage = Boolean(
    event && (event.kind === 'npc_arc' || event.kind === 'companion' || matchedNpc)
  );

  const effectiveYear = eraYear ?? pack.eraTimeline.startYear;
  const scenePlate = useMemo(() => getEraScenePlate(effectiveYear), [effectiveYear]);
  const portraitImageSrc = useMemo(
    () => resolvePortraitImage(portraitRaw, isLiteraryStage),
    [portraitRaw, isLiteraryStage]
  );
  const stageGradeVars = useMemo(
    () => gradeToCssVars(computeEraGrade(effectiveYear, { texturePreset, intensity: 0.72 })),
    [effectiveYear, texturePreset]
  );

  const proseParagraphs = useMemo(() => {
    if (!event) return [];
    return event.bodyZh
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
  }, [event]);

  const locationStamp = [calendarLabelZh || `${effectiveYear}年`, townNameZh]
    .filter(Boolean)
    .join(' · ');

  const handleCancel = (e: React.SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    setGuardVisible(true);
  };

  return (
    <dialog
      ref={dialogRef}
      className={`mtr-dialog ${isLiteraryStage ? 'mtr-dialog--stage' : 'mtr-dialog--event'}`}
      data-event-mode={isLiteraryStage ? 'literary-stage' : 'light-card'}
      aria-labelledby="mtr-event-title"
      onCancel={handleCancel}
    >
      {event && (
        <>
          {isLiteraryStage ? (
            <>
              <div className="mtr-stage-hero mtr-era-frame" style={stageGradeVars}>
                <img
                  src={scenePlate.src}
                  alt={scenePlate.altZh}
                  className="mtr-stage-hero__img mtr-era-frame__media"
                  width={1280}
                  height={720}
                />
                <div className="mtr-era-overlay" aria-hidden="true">
                  <div className="mtr-era-overlay__tint" />
                  <div className="mtr-era-overlay__paper" />
                  <div className="mtr-era-overlay__halftone" />
                  <div className="mtr-era-overlay__grain" />
                  <div className="mtr-era-overlay__vignette" />
                </div>
                <div className="mtr-stage-hero__fade" aria-hidden="true" />
                <div className="mtr-stage-hero__bar">
                  <span className={kindSeal.className}>{kindSeal.label}</span>
                  <span className="mtr-stage-hero__loc mtr-tabular">{locationStamp}</span>
                </div>
              </div>

              <div className="mtr-dialog__body mtr-stage-body">
                <div className="mtr-stage-grid">
                  <figure className="mtr-stage-portrait">
                    <div className="mtr-stage-portrait__frame mtr-era-frame" style={stageGradeVars}>
                      {portraitImageSrc ? (
                        <img
                          src={portraitImageSrc}
                          alt={speakerName ? `${speakerName}半身像` : '行商人物半身像'}
                          className="mtr-stage-portrait__img mtr-era-frame__media"
                          width={480}
                          height={640}
                        />
                      ) : (
                        <span className="mtr-stage-portrait__svg" aria-hidden="true">
                          <GameIcon id={portraitIcon} size={52} />
                        </span>
                      )}
                      <div className="mtr-era-overlay" aria-hidden="true">
                        <div className="mtr-era-overlay__grain" />
                      </div>
                    </div>
                    <figcaption className="mtr-stage-portrait__cap">
                      <span className="mtr-stage-portrait__name">{speakerName ?? '途中来人'}</span>
                      <span className="mtr-stage-portrait__role">{speakerRole}</span>
                    </figcaption>
                  </figure>

                  <div className="mtr-stage-dialogue">
                    <header className="mtr-stage-dialogue__head">
                      <h1 id="mtr-event-title" className="mtr-stage-dialogue__title">
                        {event.titleZh}
                      </h1>
                    </header>

                    <div className="mtr-stage-prose">
                      {proseParagraphs.map((para, index) => (
                        <p key={`${event.eventId}-p-${index}`}>{para}</p>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mtr-choice-list mtr-choice-list--stage" role="group" aria-label="应对抉择">
                  {event.choices.map((choice, idx) => (
                    <button
                      key={choice.index}
                      type="button"
                      className="mtr-choice-btn mtr-choice-btn--stage"
                      autoFocus={idx === 0}
                      aria-describedby={guardVisible && idx === 0 ? 'mtr-event-guard-hint' : undefined}
                      onClick={() => onChoose(choice.index)}
                    >
                      <span className="mtr-choice-btn__main">
                        <span className="mtr-choice-btn__idx" aria-hidden="true">
                          {CHOICE_NUMERALS[idx] ?? String(idx + 1)}
                        </span>
                        <span>
                          <span className="mtr-choice-btn__label">{choice.labelZh}</span>
                          {choice.costHintZh && (
                            <span className="mtr-choice-btn__cost">{choice.costHintZh}</span>
                          )}
                        </span>
                      </span>
                      {choice.hasRisk && <span className="mtr-seal mtr-seal--amber">有风波</span>}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="mtr-dialog__header">
                <div className="mtr-dialog__eyebrow">
                  <span className={kindSeal.className}>{kindSeal.label}</span>
                  <span>{speakerRole}</span>
                  {locationStamp && <span className="mtr-dialog__loc mtr-tabular">{locationStamp}</span>}
                </div>

                <div className="mtr-speaker">
                  <span className="mtr-portrait" aria-hidden="true">
                    <GameIcon id={portraitIcon} size={28} />
                  </span>
                  <div>
                    <h1 id="mtr-event-title" className="mtr-dialog__title mtr-dialog__title--event">
                      {event.titleZh}
                    </h1>
                    {speakerName && <div className="mtr-speaker__role">来人：{speakerName}</div>}
                  </div>
                </div>
              </div>

              <div className="mtr-dialog__body">
                <div className="mtr-event-prose">
                  {proseParagraphs.map((para, index) => (
                    <p key={`${event.eventId}-p-${index}`}>{para}</p>
                  ))}
                </div>

                <div className="mtr-choice-list" role="group" aria-label="应对抉择">
                  {event.choices.map((choice, idx) => (
                    <button
                      key={choice.index}
                      type="button"
                      className="mtr-choice-btn"
                      autoFocus={idx === 0}
                      aria-describedby={guardVisible && idx === 0 ? 'mtr-event-guard-hint' : undefined}
                      onClick={() => onChoose(choice.index)}
                    >
                      <span className="mtr-choice-btn__main">
                        <span className="mtr-choice-btn__idx" aria-hidden="true">
                          {CHOICE_NUMERALS[idx] ?? String(idx + 1)}
                        </span>
                        <span>
                          <span className="mtr-choice-btn__label">{choice.labelZh}</span>
                          {choice.costHintZh && (
                            <span className="mtr-choice-btn__cost">{choice.costHintZh}</span>
                          )}
                        </span>
                      </span>
                      {choice.hasRisk && <span className="mtr-seal mtr-seal--amber">有风波</span>}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <div className="mtr-dialog__footer">
            <span
              id="mtr-event-guard-hint"
              className={`mtr-dialog__guard-hint${guardVisible ? ' is-visible' : ''}`}
              aria-live="polite"
            >
              请择一应对以继续行程
            </span>
            {isLiteraryStage && (
              <span className="mtr-stage-footer-note">凭心意作答 · 交情凭事而记</span>
            )}
          </div>
        </>
      )}
    </dialog>
  );
};
