import type React from 'react';
import { useMemo, useState } from 'react';
import { ERA_KEYFRAMES } from '../../styles/eraFilters';
import type { ScenarioPack } from '../../types/scenario';
import {
  ERA_TIMELINE_DRAFT,
  TIMELINE_LAYER_META,
  type TimelineLayerId,
} from '../eraTimelineDraft';

const TIMELINE_NOTES_KEY = 'mtr-studio-timeline-notes-v1';

function loadNotes(): Record<string, string> {
  try {
    const raw = localStorage.getItem(TIMELINE_NOTES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export const EraTimelineTab: React.FC<{
  pack: ScenarioPack;
  onCopyText: (text: string, okHint: string) => void;
}> = ({ pack, onCopyText }) => {
  const [actFilter, setActFilter] = useState<string>('all');
  const [visibleLayers, setVisibleLayers] = useState<Set<TimelineLayerId>>(
    () => new Set(TIMELINE_LAYER_META.map((m) => m.id))
  );
  const [query, setQuery] = useState<string>('');
  const [notes, setNotes] = useState<Record<string, string>>(loadNotes);

  const toggleLayer = (id: TimelineLayerId) => {
    setVisibleLayers((prev) => {
      const next = new Set(prev);
      if (next.has(id) && next.size > 1) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const beats = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ERA_TIMELINE_DRAFT.filter((b) => {
      if (actFilter !== 'all' && b.actId !== actFilter) return false;
      if (!q) return true;
      const blob = `${b.year} ${b.titleZh} ${b.tag} ${b.writingHookZh} ${Object.values(b.layers).join(' ')}`.toLowerCase();
      return blob.includes(q);
    });
  }, [actFilter, query]);

  const updateNote = (id: string, value: string) => {
    setNotes((prev) => {
      const next = { ...prev };
      if (value.trim()) next[id] = value;
      else delete next[id];
      try {
        localStorage.setItem(TIMELINE_NOTES_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const notedCount = Object.values(notes).filter((v) => v.trim().length > 0).length;

  const handleExport = () => {
    const lines = ['## 《千禧之梦》2000–2020 时代年表批注', ''];
    for (const b of ERA_TIMELINE_DRAFT) {
      const n = (notes[b.id] ?? '').trim();
      if (!n) continue;
      lines.push(`- **${b.year}｜${b.titleZh}**：${n}`);
    }
    if (lines.length === 2) {
      lines.push('当前尚无新增年份批注。');
    }
    onCopyText(lines.join('\n'), `已复制 ${notedCount} 条时代年表批注`);
  };

  return (
    <div className="st-section-gap">
      <div className="st-card">
        <div className="st-toolbar" style={{ marginBlockEnd: '0.45rem' }}>
          <span className="st-chip st-chip--warn">策划参考草图</span>
          <strong>2000–2020 背景空气层（不改冻结契约）</strong>
          <span className="st-muted">
            当前已加载剧本 <code>{pack.id}</code> 含 {pack.eraTimeline.acts.length} 幕 /{' '}
            {pack.eraTimeline.infraMilestones.length} 条基建里程碑（{pack.eraTimeline.startYear}–
            {pack.eraTimeline.endYear}）
          </span>
        </div>
        <p className="st-muted" style={{ margin: 0 }}>
          核心思路：历史事件与流行文化不写成“百科弹窗”，而是拆进货架兴衰、路网提速、媒介声音与普通人切口五层里，供后续正式剧本 <code>cn-2000</code> 按年份标签挂载。
        </p>
      </div>

      <div>
        <div className="st-toolbar">
          <button
            type="button"
            className={`st-btn st-btn--sm ${actFilter === 'all' ? 'st-btn--active' : ''}`}
            onClick={() => setActFilter('all')}
          >
            全部 20 年 ({ERA_TIMELINE_DRAFT.length})
          </button>
          {ERA_KEYFRAMES.map((kf) => (
            <button
              key={kf.id}
              type="button"
              className={`st-btn st-btn--sm ${actFilter === kf.id ? 'st-btn--active' : ''}`}
              onClick={() => setActFilter(kf.id)}
            >
              {kf.rangeLabel} · {kf.titleZh}
            </button>
          ))}
          <div className="st-toolbar__spacer">
            <input
              type="search"
              className="st-input"
              placeholder="搜关键词：申奥 / 山寨机 / 微信…"
              aria-label="搜索时代年表"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button type="button" className="st-btn st-btn--primary st-btn--sm" onClick={handleExport}>
              复制年表批注 ({notedCount})
            </button>
          </div>
        </div>

        <div className="st-toolbar" aria-label="显示维度筛选">
          <span className="st-muted">展开维度：</span>
          {TIMELINE_LAYER_META.map((layer) => (
            <label key={layer.id} className="st-check-label">
              <input
                type="checkbox"
                checked={visibleLayers.has(layer.id)}
                onChange={() => toggleLayer(layer.id)}
              />
              <span>{layer.labelZh}</span>
            </label>
          ))}
        </div>

        <div className="st-timeline-track">
          {beats.map((b) => {
            const act = ERA_KEYFRAMES.find((k) => k.id === b.actId);
            return (
              <article key={b.id} className="st-beat-card">
                <div className="st-beat-head">
                  <span className="st-beat-year">{b.year}</span>
                  <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                    <span className="st-chip">{act?.titleZh}</span>
                    <span className="st-chip st-chip--info">{b.tag}</span>
                  </div>
                </div>
                <h3 className="st-beat-title">{b.titleZh}</h3>
                <dl className="st-beat-dl">
                  {TIMELINE_LAYER_META.filter((m) => visibleLayers.has(m.id)).map((layer) => (
                    <div key={layer.id}>
                      <dt>{layer.labelZh}</dt>
                      <dd>{b.layers[layer.id]}</dd>
                    </div>
                  ))}
                </dl>
                <div className="st-beat-hook">
                  <strong>融合落点：</strong>
                  {b.writingHookZh}
                </div>
                <input
                  type="text"
                  className="st-input"
                  value={notes[b.id] ?? ''}
                  onChange={(e) => updateNote(b.id, e.target.value)}
                  placeholder={`补充你对 ${b.year} 年的私人记忆、事件或歌曲灵感…`}
                  aria-label={`${b.year} 年时代批注`}
                />
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
};
