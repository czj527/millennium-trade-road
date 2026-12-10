import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  computeEraGrade,
  ERA_KEYFRAMES,
  ERA_MAX_YEAR,
  ERA_MIN_YEAR,
  formatEraTokensCss,
  getEraKeyframeForYear,
  gradeToCssVars,
  RAW_GRADE,
  TEXTURE_PRESETS,
  type EraGradeValues,
  type TexturePresetId,
} from '../../styles/eraFilters';

export interface ArtPlateItem {
  name: string;
  url: string;
  bytes: number;
}

type ViewMode = 'single' | 'quad' | 'vn';

const PLATE_LABELS: Record<string, { label: string; portrait?: boolean }> = {
  '01-station-2000-dusk.jpg': { label: '01 · 2000 县城长途站' },
  '02-portrait-merchant-2000.jpg': { label: '02 · 2000 行商肖像', portrait: true },
  '03-street-2008-summer.jpg': { label: '03 · 2008 酷暑国道' },
  '04-highspeed-2018-rain.jpg': { label: '04 · 2018 雨天高铁站' },
};

const EraOverlayLayers: React.FC = () => (
  <div className="mtr-era-overlay" aria-hidden="true">
    <div className="mtr-era-overlay__tint" />
    <div className="mtr-era-overlay__paper" />
    <div className="mtr-era-overlay__halftone" />
    <div className="mtr-era-overlay__grain" />
    <div className="mtr-era-overlay__vignette" />
  </div>
);

export const FilterLabTab: React.FC<{
  plates: ArtPlateItem[];
  onCopyText: (text: string, okHint: string) => void;
}> = ({ plates, onCopyText }) => {
  const [year, setYear] = useState<number>(2000);
  const [presetId, setPresetId] = useState<TexturePresetId>('atlas');
  const [memoryWarmth, setMemoryWarmth] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<ViewMode>('single');
  const [selectedPlate, setSelectedPlate] = useState<string>('01-station-2000-dusk.jpg');
  const [compareRaw, setCompareRaw] = useState<boolean>(false);

  const computedBase = useMemo(
    () => computeEraGrade(year, { texturePreset: presetId, memoryWarmth }),
    [year, presetId, memoryWarmth]
  );
  const [customGrade, setCustomGrade] = useState<EraGradeValues>(computedBase);

  useEffect(() => {
    setCustomGrade(computedBase);
  }, [computedBase]);

  useEffect(() => {
    if (plates.length > 0 && selectedPlate !== '__atlas__' && !plates.some((p) => p.name === selectedPlate)) {
      setSelectedPlate(plates[0].name);
    }
  }, [plates, selectedPlate]);

  const activeKeyframe = getEraKeyframeForYear(year);
  const effectiveGrade = compareRaw ? RAW_GRADE : customGrade;
  const cssVars = useMemo(() => gradeToCssVars(effectiveGrade), [effectiveGrade]);
  const exportedCss = useMemo(
    () => formatEraTokensCss(year, presetId, customGrade),
    [year, presetId, customGrade]
  );

  const currentPlate = plates.find((p) => p.name === selectedPlate);
  const isPortrait = Boolean(currentPlate && PLATE_LABELS[currentPlate.name]?.portrait);
  const stationUrl =
    plates.find((p) => p.name.includes('station'))?.url ?? plates[0]?.url ?? null;
  const portraitUrl =
    plates.find((p) => p.name.includes('portrait'))?.url ?? null;

  const updateField = <K extends keyof EraGradeValues>(key: K, value: EraGradeValues[K]) => {
    setCustomGrade((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="st-lab-layout">
      <aside className="st-card st-lab-controls" aria-label="滤镜与质感调节">
        <div className="st-lab-group">
          <h3>
            <span>年份时间轴</span>
            <span className="st-mono">{year} 年 · {activeKeyframe.titleZh}</span>
          </h3>
          <input
            type="range"
            className="st-range"
            aria-label="显影滤镜年份"
            min={ERA_MIN_YEAR}
            max={ERA_MAX_YEAR}
            step={1}
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          />
          <div className="st-preset-grid">
            {ERA_KEYFRAMES.map((kf) => (
              <button
                key={kf.id}
                type="button"
                className={`st-btn st-btn--sm ${activeKeyframe.id === kf.id ? 'st-btn--active' : ''}`}
                onClick={() => setYear(kf.anchorYear)}
              >
                {kf.anchorYear} · {kf.titleZh}
              </button>
            ))}
          </div>
          <span className="st-muted">
            {activeKeyframe.filmRefZh} — {activeKeyframe.moodZh}
          </span>
        </div>

        <div className="st-lab-group">
          <h3>
            <span>压纹与去光滑预设</span>
            <span className="st-chip">打破 AI 均匀感实验</span>
          </h3>
          <div className="st-preset-grid">
            {TEXTURE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`st-btn st-btn--sm ${presetId === preset.id ? 'st-btn--active' : ''}`}
                onClick={() => setPresetId(preset.id)}
              >
                {preset.labelZh}
              </button>
            ))}
          </div>
          <span className="st-muted">
            {TEXTURE_PRESETS.find((p) => p.id === presetId)?.descZh}
          </span>
          <label className="st-check-label">
            <input
              type="checkbox"
              checked={memoryWarmth}
              onChange={(e) => setMemoryWarmth(e.target.checked)}
            />
            <span>回忆回暖（后期看旧信/纪事泛回 2000 暖光）</span>
          </label>
        </div>

        <div className="st-lab-group">
          <h3>
            <span>精细参数</span>
            <button
              type="button"
              className="st-btn st-btn--sm"
              onClick={() => setCustomGrade(computedBase)}
            >
              复原预设
            </button>
          </h3>
          {(
            [
              ['contrast', '对比度', 0.75, 1.4, 0.01],
              ['saturate', '饱和度', 0.35, 1.45, 0.01],
              ['brightness', '亮度', 0.85, 1.18, 0.01],
              ['sepia', '泛黄显影', 0, 0.5, 0.01],
              ['hueRotateDeg', '色相偏移 (°)', -24, 24, 1],
              ['tintOpacity', '色罩浓度', 0, 0.35, 0.01],
              ['grainOpacity', '胶片颗粒', 0, 0.55, 0.01],
              ['halftoneOpacity', '印报半调网点', 0, 0.4, 0.01],
              ['paperOpacity', '棉纸纤维', 0, 0.4, 0.01],
              ['vignetteOpacity', '镜头暗角', 0, 0.6, 0.01],
            ] as const
          ).map(([key, label, min, max, step]) => (
            <label key={key} className="st-slider-row">
              <span className="st-slider-row__head">
                <span>{label}</span>
                <span className="st-mono">
                  {key === 'hueRotateDeg' ? `${customGrade[key].toFixed(0)}°` : customGrade[key].toFixed(2)}
                </span>
              </span>
              <input
                type="range"
                className="st-range"
                min={min}
                max={max}
                step={step}
                value={customGrade[key]}
                onChange={(e) => updateField(key, Number(e.target.value))}
              />
            </label>
          ))}
        </div>

        <button
          type="button"
          className="st-btn st-btn--primary"
          onClick={() => onCopyText(exportedCss, '已复制当前滤镜 CSS Token')}
        >
          复制 CSS Token
        </button>
      </aside>

      <section aria-label="滤镜实时画布">
        <div className="st-toolbar">
          <button
            type="button"
            className={`st-btn ${viewMode === 'single' ? 'st-btn--active' : ''}`}
            onClick={() => setViewMode('single')}
          >
            单图精调
          </button>
          <button
            type="button"
            className={`st-btn ${viewMode === 'quad' ? 'st-btn--active' : ''}`}
            onClick={() => setViewMode('quad')}
          >
            四幕并排对比
          </button>
          <button
            type="button"
            className={`st-btn ${viewMode === 'vn' ? 'st-btn--active' : ''}`}
            onClick={() => setViewMode('vn')}
          >
            文学对话容器试验
          </button>

          {viewMode !== 'vn' && (
            <select
              className="st-select"
              aria-label="选择测试样片"
              value={selectedPlate}
              onChange={(e) => setSelectedPlate(e.target.value)}
            >
              {plates.map((p) => (
                <option key={p.name} value={p.name}>
                  {PLATE_LABELS[p.name]?.label ?? p.name}
                </option>
              ))}
              <option value="__atlas__">内置排版卡：公路交通图册底版</option>
            </select>
          )}

          {viewMode !== 'quad' && (
            <div className="st-toolbar__spacer">
              <button
                type="button"
                className={`st-btn ${compareRaw ? 'st-btn--active' : ''}`}
                onMouseDown={() => setCompareRaw(true)}
                onMouseUp={() => setCompareRaw(false)}
                onMouseLeave={() => setCompareRaw(false)}
                onClick={() => setCompareRaw((v) => !v)}
              >
                {compareRaw ? '正在看原片（点此还原）' : '按住/点击对比原片'}
              </button>
            </div>
          )}
        </div>

        {viewMode === 'single' && (
          <div className="st-card">
            <div className="mtr-era-frame st-stage-box" style={cssVars}>
              {currentPlate && selectedPlate !== '__atlas__' ? (
                <img
                  src={currentPlate.url}
                  alt={currentPlate.name}
                  className={`mtr-era-frame__media st-stage-img ${isPortrait ? 'st-stage-img--portrait' : ''}`}
                />
              ) : (
                <div className="mtr-era-frame__media st-atlas-mock">
                  <span className="st-mono st-muted">ATLAS BASE PLATE · {year}</span>
                  <div>
                    <span className="st-chip st-chip--ok">{activeKeyframe.rangeLabel}</span>
                    <h2>{activeKeyframe.titleZh}</h2>
                    <p style={{ fontFamily: 'var(--st-serif)', maxWidth: '48ch' }}>
                      二十年过去，底图仍是这片土地，只是空气、颗粒、光线与掌心里的屏幕悄悄变了样。
                    </p>
                  </div>
                  <span className="st-mono">随身媒介：{activeKeyframe.phoneLabelZh}</span>
                </div>
              )}
              <EraOverlayLayers />
            </div>

            <div className="st-stage-caption">
              <div>
                <strong>{year} 年 · {activeKeyframe.titleZh}</strong>
                <span className="st-muted"> · 随身媒介：{activeKeyframe.phoneLabelZh}</span>
              </div>
              <div className="st-swatches" aria-label="当前幕次推荐色板">
                {Object.entries(activeKeyframe.swatches).map(([name, hex]) => (
                  <span
                    key={name}
                    className="st-swatch"
                    style={{ background: hex }}
                    title={`${name}: ${hex}`}
                  />
                ))}
              </div>
            </div>
            <pre className="st-code-block">{exportedCss}</pre>
          </div>
        )}

        {viewMode === 'quad' && (
          <div className="st-quad-grid">
            {ERA_KEYFRAMES.map((kf) => {
              const g = computeEraGrade(kf.anchorYear, { texturePreset: presetId, memoryWarmth });
              const vars = gradeToCssVars(g);
              return (
                <article key={kf.id} className="st-quad-card">
                  <div className="mtr-era-frame st-quad-card__frame" style={vars}>
                    {currentPlate && selectedPlate !== '__atlas__' ? (
                      <img
                        src={currentPlate.url}
                        alt={`${kf.anchorYear} 预览`}
                        className={`mtr-era-frame__media st-stage-img ${isPortrait ? 'st-stage-img--portrait' : ''}`}
                      />
                    ) : (
                      <div className="mtr-era-frame__media st-atlas-mock" style={{ padding: '1rem' }}>
                        <span className="st-mono">{kf.anchorYear}</span>
                        <h2 style={{ fontSize: '1.3rem' }}>{kf.titleZh}</h2>
                        <span className="st-muted">{kf.phoneLabelZh}</span>
                      </div>
                    )}
                    <EraOverlayLayers />
                  </div>
                  <div className="st-quad-card__meta">
                    <div>
                      <strong>{kf.rangeLabel} · {kf.titleZh}</strong>
                      <div className="st-muted">{kf.filmRefZh} · 颗粒 {g.grainOpacity.toFixed(2)}</div>
                    </div>
                    <div className="st-swatches">
                      {Object.values(kf.swatches).map((hex) => (
                        <span key={hex} className="st-swatch" style={{ background: hex, inlineSize: 14, blockSize: 14 }} title={hex} />
                      ))}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {viewMode === 'vn' && (
          <div className="st-card">
            <div className="mtr-era-frame st-vn-stage" style={cssVars}>
              {stationUrl && (
                <img src={stationUrl} alt="场景氛围底图" className="mtr-era-frame__media st-vn-bg" />
              )}
              <div className="st-vn-scrim" />
              <div className="st-vn-dateline">
                <span>{year}.10.14</span>
                <span>·</span>
                <span>雨后傍晚</span>
                <span>·</span>
                <span>长途汽车站北广场（示意容器）</span>
              </div>
              <div className="st-vn-dialogue">
                {portraitUrl ? (
                  <img
                    src={portraitUrl}
                    alt="人物半身像示意"
                    className="mtr-era-frame__media st-vn-portrait"
                  />
                ) : (
                  <div className="st-vn-portrait" />
                )}
                <div>
                  <div className="st-vn-speaker">
                    <strong>跑长途的同行</strong>
                    <span className="st-muted">临时试排版文字 · 非正式剧本</span>
                  </div>
                  <p className="st-vn-text">
                    “省道往南那段刚塌了半幅，客车师傅说得等明早六点才放行。旁边招待所二十块一晚，热水只供到九点——你那两袋货要不先挪到屋檐里头，夜里湿气重。”
                  </p>
                </div>
              </div>
              <EraOverlayLayers />
            </div>
            <p className="st-muted" style={{ marginBlock: '0.65rem 0 0' }}>
              说明：此画框仅用于提前评估「16:9 场景 + 素底肖像 + 衬线宋体对白 + 等宽票据时间」的阅读呼吸感与滤镜压纹效果（可切左侧「重颗粒胶片 / 粗印报半调」对比）。
            </p>
          </div>
        )}
      </section>
    </div>
  );
};
