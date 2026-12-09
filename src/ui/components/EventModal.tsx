import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import type { ScenarioPack } from '../../types/scenario';
import type { PendingEventState } from '../../types/state';
import { mapPortraitToIconId } from '../contracts';
import { GameIcon } from './Icons';

export interface EventModalProps {
  event: PendingEventState | null;
  pack: ScenarioPack;
  currentActId: string;
  onChoose: (choiceIndex: number) => void;
}

const KIND_SEAL_MAP: Record<PendingEventState['kind'], { label: string; className: string }> = {
  event: { label: '沿途见闻', className: 'mtr-seal mtr-seal--indigo' },
  npc_arc: { label: '故人节点', className: 'mtr-seal mtr-seal--seal' },
  companion: { label: '同行偶遇', className: 'mtr-seal mtr-seal--jade' },
};

const CHOICE_NUMERALS = ['壹', '贰', '叁', '肆', '伍', '陆'];

export const EventModal: React.FC<EventModalProps> = ({
  event,
  pack,
  currentActId,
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

  const handleCancel = (e: React.SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    setGuardVisible(true);
  };

  return (
    <dialog
      ref={dialogRef}
      className="mtr-dialog mtr-dialog--event"
      aria-labelledby="mtr-event-title"
      onCancel={handleCancel}
    >
      {event && (
        <>
          <div className="mtr-dialog__header">
            <div className="mtr-dialog__eyebrow">
              <span className={kindSeal.className}>{kindSeal.label}</span>
              <span>{speakerRole}</span>
            </div>

            <div className="mtr-speaker">
              <span className="mtr-portrait" aria-hidden="true">
                <GameIcon id={portraitIcon} size={30} />
              </span>
              <div>
                <h1 id="mtr-event-title" className="mtr-dialog__title" style={{ fontSize: 19 }}>
                  {event.titleZh}
                </h1>
                {speakerName && <div className="mtr-speaker__role">来人：{speakerName}</div>}
              </div>
            </div>
          </div>

          <div className="mtr-dialog__body">
            <p className="mtr-event-prose">{event.bodyZh}</p>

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

          <div className="mtr-dialog__footer">
            <span
              id="mtr-event-guard-hint"
              className={`mtr-dialog__guard-hint${guardVisible ? ' is-visible' : ''}`}
              aria-live="polite"
            >
              请择一应对以继续行程
            </span>
          </div>
        </>
      )}
    </dialog>
  );
};
