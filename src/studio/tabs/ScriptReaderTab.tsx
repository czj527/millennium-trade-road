import type React from 'react';
import { useMemo, useState } from 'react';
import {
  CLICHE_CATEGORY_LABEL_ZH,
  scanAiCliches,
  type ClicheHit,
} from '../../content/aiClicheWordlist';
import { createInitialState } from '../../engine';
import type { ScenarioPack } from '../../types/scenario';
import type { PendingEventState } from '../../types/state';
import { EventModal } from '../../ui/components/EventModal';
import { buildPendingFromGameEvent, buildPendingFromNpcArc } from '../../ui/directorOps';

const NOTES_STORAGE_KEY = 'mtr-studio-script-notes-v1';

type ReaderFilter = 'all' | 'new_year' | 'phone' | 'event' | 'companion' | 'npc' | 'town' | 'flagged';

interface PassageItem {
  id: string;
  group: Exclude<ReaderFilter, 'all' | 'flagged'>;
  badge: string;
  sender?: string;
  title: string;
  meta: string;
  body: string;
  hits: ClicheHit[];
  preview?: PendingEventState;
}

function loadNotes(): Record<string, string> {
  try {
    const raw = localStorage.getItem(NOTES_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function renderHighlighted(text: string, hits: ClicheHit[]): React.ReactNode {
  if (hits.length === 0) return text;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  hits.forEach((hit, idx) => {
    if (hit.index < cursor) return;
    if (hit.index > cursor) parts.push(text.slice(cursor, hit.index));
    parts.push(
      <mark
        key={`${hit.index}-${idx}`}
        className="st-cliche-mark"
        title={`${CLICHE_CATEGORY_LABEL_ZH[hit.category]}：${hit.noteZh}`}
      >
        {text.slice(hit.index, hit.index + hit.phrase.length)}
      </mark>
    );
    cursor = hit.index + hit.phrase.length;
  });
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

export const ScriptReaderTab: React.FC<{
  pack: ScenarioPack;
  onCopyText: (text: string, okHint: string) => void;
}> = ({ pack, onCopyText }) => {
  const [filter, setFilter] = useState<ReaderFilter>('all');
  const [query, setQuery] = useState<string>('');
  const [notes, setNotes] = useState<Record<string, string>>(loadNotes);
  const [previewEvent, setPreviewEvent] = useState<PendingEventState | null>(null);
  const [previewOutcome, setPreviewOutcome] = useState<string | null>(null);

  const sampleState = useMemo(() => createInitialState(pack), [pack]);

  const senderName = useMemo(() => {
    const map = new Map<string, string>([['system_press', '商情简报']]);
    for (const npc of pack.npcs) map.set(npc.id, npc.nameZh);
    for (const cameo of pack.cameos) map.set(cameo.id, cameo.nameZh);
    return map;
  }, [pack]);

  const passages = useMemo<PassageItem[]>(() => {
    const out: PassageItem[] = [];

    for (const tpl of pack.phoneFeed) {
      const sName = senderName.get(tpl.senderId) ?? tpl.senderId;
      const body = tpl.titleZh ? `【${tpl.titleZh}】\n${tpl.bodyZh}` : tpl.bodyZh;
      const isNY = tpl.channel === 'new_year';
      out.push({
        id: `phone:${tpl.id}`,
        group: isNY ? 'new_year' : 'phone',
        badge: isNY ? '拜年短信' : `手机/${tpl.channel}`,
        sender: sName,
        title: `${sName} · ${tpl.titleZh || tpl.id}`,
        meta: `条件：${JSON.stringify(tpl.condition)}`,
        body,
        hits: scanAiCliches(body),
      });
    }

    for (const ev of pack.events) {
      const choicesText = ev.choices
        .map((c, i) => `  [${i + 1}] ${c.labelZh}${c.safeTextZh ? ` → ${c.safeTextZh}` : ''}${c.riskOutcome ? ` → 顺：${c.riskOutcome.winTextZh} / 挫：${c.riskOutcome.loseTextZh}` : ''}`)
        .join('\n');
      const body = `${ev.bodyZh}\n\n选项：\n${choicesText}`;
      out.push({
        id: `event:${ev.id}`,
        group: 'event',
        badge: `事件/${ev.category}`,
        title: ev.titleZh,
        meta: `${ev.id} · 权重 ${ev.weight} · 条件 ${JSON.stringify(ev.condition)}`,
        body,
        hits: scanAiCliches(`${ev.titleZh}\n${body}`),
        preview: buildPendingFromGameEvent(pack, sampleState, ev, 'event'),
      });
    }

    for (const ev of pack.lifeTracks.companionEncounters) {
      const choicesText = ev.choices
        .map((c, i) => `  [${i + 1}] ${c.labelZh}${c.safeTextZh ? ` → ${c.safeTextZh}` : ''}`)
        .join('\n');
      const body = `${ev.bodyZh}\n\n选项：\n${choicesText}`;
      out.push({
        id: `companion:${ev.id}`,
        group: 'companion',
        badge: '同行偶遇（可选）',
        title: ev.titleZh,
        meta: `${ev.id} · 条件 ${JSON.stringify(ev.condition)}`,
        body,
        hits: scanAiCliches(`${ev.titleZh}\n${body}`),
        preview: buildPendingFromGameEvent(pack, sampleState, ev, 'companion'),
      });
    }

    for (const npc of pack.npcs) {
      for (const arc of npc.arcNodes) {
        const choicesText = arc.choices.map((c, i) => `  [${i + 1}] ${c.labelZh} → ${c.replyZh}`).join('\n');
        const body = `${arc.dialogueZh}\n\n对白分支：\n${choicesText}`;
        out.push({
          id: `arc:${npc.id}:${arc.id}`,
          group: 'npc',
          badge: '人物节点',
          sender: npc.nameZh,
          title: `${npc.nameZh}（${npc.archetypeLabelZh}）· ${arc.id}`,
          meta: `登场 ${npc.introYear} 年 · 条件 ${JSON.stringify(arc.condition)}`,
          body,
          hits: scanAiCliches(body),
          preview: buildPendingFromNpcArc(pack, sampleState, npc, arc.id) ?? undefined,
        });
      }
      for (const chr of npc.chronicleByAct) {
        const body = Object.entries(chr.byTrustTier)
          .map(([tier, line]) => `[${tier}] ${line}`)
          .join('\n');
        out.push({
          id: `chr:${npc.id}:${chr.actId}:${chr.requiredFlag ?? 'base'}`,
          group: 'npc',
          badge: '五年纪事评语',
          sender: npc.nameZh,
          title: `${npc.nameZh} · ${chr.actId} 档位回望`,
          meta: chr.requiredFlag ? `分支旗标：${chr.requiredFlag}` : '默认回望',
          body,
          hits: scanAiCliches(body),
        });
      }
    }

    for (const lore of pack.townsLore) {
      const geo = pack.townsGeo.find((t) => t.id === lore.townId);
      out.push({
        id: `town:${lore.townId}`,
        group: 'town',
        badge: `风物/${lore.confidence}`,
        title: `${geo?.nameZh ?? lore.townId} · ${lore.localSpecialtyNameZh}`,
        meta: `${geo?.belt ?? ''} · 气候带 ${lore.climateZone}`,
        body: lore.loreBlurbZh,
        hits: scanAiCliches(lore.loreBlurbZh),
      });
    }

    return out;
  }, [pack, sampleState, senderName]);

  const flaggedCount = useMemo(() => passages.filter((p) => p.hits.length > 0).length, [passages]);
  const notedCount = useMemo(
    () => Object.values(notes).filter((v) => v.trim().length > 0).length,
    [notes]
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return passages.filter((p) => {
      if (filter === 'flagged' && p.hits.length === 0) return false;
      if (filter !== 'all' && filter !== 'flagged' && p.group !== filter) return false;
      if (!q) return true;
      return `${p.id} ${p.title} ${p.meta} ${p.body}`.toLowerCase().includes(q);
    });
  }, [passages, filter, query]);

  const newYearBySender = useMemo(() => {
    const map = new Map<string, PassageItem[]>();
    for (const p of visible) {
      if (p.group !== 'new_year') continue;
      const key = p.sender ?? '未知发件人';
      const arr = map.get(key) ?? [];
      arr.push(p);
      map.set(key, arr);
    }
    return [...map.entries()];
  }, [visible]);

  const updateNote = (id: string, value: string) => {
    setNotes((prev) => {
      const next = { ...prev };
      if (value.trim()) next[id] = value;
      else delete next[id];
      try {
        localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const handleExportNotes = () => {
    const lines = [`## 《千禧之梦》剧本审稿批注（剧本：${pack.id}）`, ''];
    for (const p of passages) {
      const note = (notes[p.id] ?? '').trim();
      if (!note && p.hits.length === 0) continue;
      lines.push(`- **${p.id}｜${p.title}**`);
      if (p.hits.length > 0) {
        lines.push(`  - 自动预警词：${p.hits.map((h) => `「${h.phrase}」`).join('、')}`);
      }
      if (note) lines.push(`  - 人工批注：${note}`);
    }
    if (lines.length === 2) {
      lines.push('当前尚无人工批注或 AI 套话预警命中。');
    }
    onCopyText(lines.join('\n'), `已复制审稿批注（含 ${notedCount} 条人工备注）`);
  };

  const renderCard = (p: PassageItem) => (
    <article
      key={p.id}
      className={`st-passage ${p.hits.length > 0 ? 'st-passage--flagged' : ''}`}
    >
      <div className="st-passage__head">
        <div className="st-passage__meta">
          <span className="st-chip st-chip--info">{p.badge}</span>
          <span className="st-mono st-muted">{p.id}</span>
          {p.hits.length > 0 ? (
            <span className="st-chip st-chip--warn">命中 {p.hits.length} 处套话预警</span>
          ) : (
            <span className="st-chip st-chip--ok">零预警</span>
          )}
        </div>
        {p.preview && (
          <button
            type="button"
            className="st-btn st-btn--sm"
            onClick={() => {
              setPreviewOutcome(null);
              setPreviewEvent(p.preview ?? null);
            }}
          >
            在真实弹窗预演
          </button>
        )}
      </div>
      <h3 className="st-passage__title">{p.title}</h3>
      <div className="st-muted st-mono">{p.meta}</div>
      <p className="st-passage__body">{renderHighlighted(p.body, p.hits)}</p>
      <input
        type="text"
        className="st-input"
        value={notes[p.id] ?? ''}
        onChange={(e) => updateNote(p.id, e.target.value)}
        placeholder="留一条去 AI 味或口吻修改批注（存本机，可一键导出）…"
        aria-label={`${p.title} 审稿批注`}
      />
    </article>
  );

  return (
    <div>
      <div className="st-toolbar">
        {(
          [
            ['all', `全部 (${passages.length})`],
            ['new_year', '拜年横比'],
            ['phone', '商讯短信'],
            ['event', '沿途事件'],
            ['companion', '同行偶遇'],
            ['npc', '人物弧线/纪事'],
            ['town', '城镇风物'],
            ['flagged', `套话预警 (${flaggedCount})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`st-btn st-btn--sm ${filter === id ? 'st-btn--active' : ''}`}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}

        <div className="st-toolbar__spacer">
          <input
            type="search"
            className="st-input"
            placeholder="搜索台词、ID、发件人…"
            aria-label="搜索剧本内容"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" className="st-btn st-btn--primary st-btn--sm" onClick={handleExportNotes}>
            复制审稿批注 ({notedCount})
          </button>
        </div>
      </div>

      {previewOutcome && (
        <div className="st-card" style={{ marginBlockEnd: '0.8rem', borderInlineStart: '3px solid var(--st-railway)' }}>
          <strong>弹窗预演选择回执：</strong> {previewOutcome}
        </div>
      )}

      {filter === 'new_year' ? (
        <div className="st-section-gap">
          {newYearBySender.map(([sender, items]) => (
            <section key={sender}>
              <h2 style={{ fontFamily: 'var(--st-serif)', fontSize: '1.05rem', margin: '0 0 0.55rem' }}>
                {sender} · 历年拜年信横向对照（{items.length} 封）
              </h2>
              <div className="st-ny-compare">{items.map(renderCard)}</div>
            </section>
          ))}
          {newYearBySender.length === 0 && <p className="st-muted">当前筛选下没有拜年短信模板。</p>}
        </div>
      ) : (
        <div className="st-reader-list">
          {visible.map(renderCard)}
          {visible.length === 0 && <p className="st-muted">没有匹配的文案条目。</p>}
        </div>
      )}

      <EventModal
        event={previewEvent}
        pack={pack}
        currentActId={pack.eraTimeline.acts[0]?.id ?? 'act_1'}
        onChoose={(idx) => {
          const picked = previewEvent?.choices[idx];
          setPreviewOutcome(`你点了选项 [${idx + 1}]「${picked?.labelZh ?? ''}」（仅审阅台模拟，不改游戏存档）。`);
          setPreviewEvent(null);
        }}
      />
    </div>
  );
};
