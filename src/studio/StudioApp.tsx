import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { listScenarios } from '../content/registry';
import { AssetsAudioTab, type PublicAssetItem } from './tabs/AssetsAudioTab';
import { EraTimelineTab } from './tabs/EraTimelineTab';
import { FilterLabTab, type ArtPlateItem } from './tabs/FilterLabTab';
import { ScriptReaderTab } from './tabs/ScriptReaderTab';

type StudioTabId = 'filters' | 'script' | 'assets' | 'timeline';

const STUDIO_TABS: ReadonlyArray<{ id: StudioTabId; labelZh: string }> = [
  { id: 'filters', labelZh: '滤镜与视觉实验室' },
  { id: 'script', labelZh: '剧本与人物阅览室' },
  { id: 'assets', labelZh: '素材与音效画廊' },
  { id: 'timeline', labelZh: '2000–2020 时代年表' },
];

async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;inset:-9999px';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export const StudioApp: React.FC = () => {
  const scenarios = useMemo(() => listScenarios(), []);
  const [scenarioId, setScenarioId] = useState<string>(() => scenarios[0]?.id ?? '');
  const [activeTab, setActiveTab] = useState<StudioTabId>('filters');
  const [statusHint, setStatusHint] = useState<string>('');
  const [fallbackText, setFallbackText] = useState<string | null>(null);
  const [plates, setPlates] = useState<ArtPlateItem[]>([]);
  const [publicAssets, setPublicAssets] = useState<PublicAssetItem[]>([]);
  const [assetsError, setAssetsError] = useState<string | null>(null);

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const exportDialogRef = useRef<HTMLDialogElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pack = scenarios.find((s) => s.id === scenarioId) ?? scenarios[0];

  useEffect(() => {
    let alive = true;
    fetch('/__studio/art-direction')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: { files?: ArtPlateItem[] }) => {
        if (alive && Array.isArray(data.files)) setPlates(data.files);
      })
      .catch(() => {
        // Optional local plates in .local-evidence/art-direction/
      });

    fetch('/__studio/public-assets')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: { files?: PublicAssetItem[] }) => {
        if (alive && Array.isArray(data.files)) setPublicAssets(data.files);
      })
      .catch(() => {
        if (alive) setAssetsError('请在 `pnpm run dev` 开发服务下打开 `/studio.html` 以扫描实时磁盘体积。');
      });

    return () => {
      alive = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    const dlg = exportDialogRef.current;
    if (!dlg) return;
    if (fallbackText !== null && !dlg.open) dlg.showModal();
    if (fallbackText === null && dlg.open) dlg.close();
  }, [fallbackText]);

  const handleCopyText = useCallback(async (text: string, okHint: string) => {
    const ok = await writeClipboard(text);
    if (ok) {
      setStatusHint(okHint);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setStatusHint(''), 2800);
    } else {
      setFallbackText(text);
    }
  }, []);

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const currentIdx = STUDIO_TABS.findIndex((t) => t.id === activeTab);
    let nextIdx = -1;
    if (event.key === 'ArrowRight') nextIdx = (currentIdx + 1) % STUDIO_TABS.length;
    else if (event.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + STUDIO_TABS.length) % STUDIO_TABS.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = STUDIO_TABS.length - 1;
    if (nextIdx >= 0) {
      event.preventDefault();
      setActiveTab(STUDIO_TABS[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  if (!pack) {
    return <main className="st-container st-panel-inner">未在 registry 中找到任何剧本。</main>;
  }

  return (
    <div className="st-shell">
      <header className="st-header">
        <div className="st-container">
          <div className="st-header__top">
            <div className="st-brand">
              <h1>《千禧之梦》内部创作审阅台</h1>
              <span className="st-pill">只读工作台 · 不打入 dist/</span>
            </div>
            <div className="st-header__actions">
              {statusHint && (
                <span className="st-status-text" role="status" aria-live="polite">
                  {statusHint}
                </span>
              )}
              <label className="st-inline-label">
                <span>剧本包</span>
                <select
                  className="st-select"
                  value={pack.id}
                  onChange={(e) => setScenarioId(e.target.value)}
                >
                  {scenarios.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id}（{s.townsGeo.length} 城）
                    </option>
                  ))}
                </select>
              </label>
              <a href="/?dev=1" className="st-btn st-btn--sm">
                回到游戏（含导演台）↗
              </a>
            </div>
          </div>

          <div
            className="st-tablist"
            role="tablist"
            aria-label="审阅台模块"
            onKeyDown={handleTabKeyDown}
            {...({ focusgroup: 'tablist nomemory' } as Record<string, string>)}
          >
            {STUDIO_TABS.map((tab, idx) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(node) => {
                    tabRefs.current[idx] = node;
                  }}
                  type="button"
                  role="tab"
                  id={`st-tab-${tab.id}`}
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  className="st-tab"
                  onClick={() => setActiveTab(tab.id)}
                >
                  <span>{tab.labelZh}</span>
                  {tab.id === 'assets' && <span className="st-tab__badge">47 SVG · 12 SFX</span>}
                  {tab.id === 'timeline' && <span className="st-tab__badge">2000–2020</span>}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="st-container st-panels">
        <div role="tabpanel" aria-labelledby="st-tab-filters" hidden={activeTab !== 'filters'}>
          <div className="st-panel-inner">
            <FilterLabTab plates={plates} onCopyText={handleCopyText} />
          </div>
        </div>
        <div role="tabpanel" aria-labelledby="st-tab-script" hidden={activeTab !== 'script'}>
          <div className="st-panel-inner">
            <ScriptReaderTab pack={pack} onCopyText={handleCopyText} />
          </div>
        </div>
        <div role="tabpanel" aria-labelledby="st-tab-assets" hidden={activeTab !== 'assets'}>
          <div className="st-panel-inner">
            <AssetsAudioTab
              publicAssets={publicAssets}
              plates={plates}
              assetsError={assetsError}
              onCopyText={handleCopyText}
            />
          </div>
        </div>
        <div role="tabpanel" aria-labelledby="st-tab-timeline" hidden={activeTab !== 'timeline'}>
          <div className="st-panel-inner">
            <EraTimelineTab pack={pack} onCopyText={handleCopyText} />
          </div>
        </div>
      </main>

      <dialog
        ref={exportDialogRef}
        className="st-dialog"
        onClose={() => setFallbackText(null)}
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div className="st-toolbar">
          <strong>请手动全选复制</strong>
          <div className="st-toolbar__spacer">
            <button type="button" className="st-btn st-btn--sm" onClick={() => setFallbackText(null)}>
              关闭
            </button>
          </div>
        </div>
        <textarea className="st-textarea st-mono" rows={14} readOnly value={fallbackText ?? ''} />
      </dialog>
    </div>
  );
};
