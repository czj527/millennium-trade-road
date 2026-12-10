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

type ViewMode = 'single' | 'quad' | 'styles' | 'vn';

interface PlateMeta {
  label: string;
  subtitle?: string;
  portrait?: boolean;
  styleProbe?: boolean;
}

const PLATE_LABELS: Record<string, PlateMeta> = {
  '01-station-2000-dusk': {
    label: '01 · 柔和水彩图志（首轮母版）',
    subtitle: '钢笔细线 × 柔和罩染水彩，氛围稳但略偏工整',
    styleProbe: true,
  },
  '02-portrait-merchant-2000': {
    label: '02 · 2000 行商肖像',
    subtitle: '素底半身像基准',
    portrait: true,
  },
  '03-street-2008-summer': {
    label: '03 · 2008 酷暑国道',
    subtitle: '第二幕烈日与脚手架对照',
  },
  '04-highspeed-2018-rain': {
    label: '04 · 2018 雨天高铁站',
    subtitle: '第四幕灰白玻璃与回望对照',
  },
  '05-probe-2000-drybrush': {
    label: '05 · 粗干笔墨线淡彩（反工整试片）',
    subtitle: '枯笔飞白 × 矿物薄彩，手绘报道分镜气质',
    styleProbe: true,
  },
  '06-probe-2000-risograph': {
    label: '06 · 四色套印孔版画（反工整试片）',
    subtitle: '大块暗部 × 微错位套印，独立出版物气质',
    styleProbe: true,
  },
  '07-probe-2000-filmphoto': {
    label: '07 · 千禧 35mm 廉价胶片（反工整试片）',
    subtitle: '粗颗粒负片纪实，克制反糖水电影静帧',
    styleProbe: true,
  },
};

function getPlateMeta(fileName: string): PlateMeta | undefined {
  const stem = fileName.replace(/\.[^.]+$/, '');
  return PLATE_LABELS[stem];
}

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
  const isPortrait = Boolean(currentPlate && getPlateMeta(currentPlate.name)?.portrait);
  const landscapePlates = useMemo(
    () => plates.filter((p) => !getPlateMeta(p.name)?.portrait),
    [plates]
  );
  const styleProbePlates = useMemo(
    () => plates.filter((p) => getPlateMeta(p.name)?.styleProbe),
    [plates]
  );
  const activeVnPlate =
    (!isPortrait && currentPlate) ||
    landscapePlates.find((p) => p.name.includes('station')) ||
    landscapePlates[0] ||
    null;
  const stationUrl = activeVnPlate?.url ?? null;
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
            className={`st-btn ${viewMode === 'styles' ? 'st-btn--active' : ''}`}
            onClick={() => setViewMode('styles')}
          >
            画风试片对比 ({styleProbePlates.length})
          </button>
          <button
            type="button"
            className={`st-btn ${viewMode === 'vn' ? 'st-btn--active' : ''}`}
            onClick={() => setViewMode('vn')}
          >
            文学对话容器试验
          </button>

          {viewMode !== 'styles' && (
            <select
              className="st-select"
              aria-label={viewMode === 'vn' ? '选择对话容器背景图' : '选择测试样片'}
              value={viewMode === 'vn' ? (activeVnPlate?.name ?? '') : selectedPlate}
              onChange={(e) => setSelectedPlate(e.target.value)}
            >
              {(viewMode === 'vn' ? landscapePlates : plates).map((p) => (
                <option key={p.name} value={p.name}>
                  {getPlateMeta(p.name)?.label ?? p.name}
                </option>
              ))}
              {viewMode !== 'vn' && (
                <option value="__atlas__">内置排版卡：公路交通图册底版</option>
              )}
            </select>
          )}

          {viewMode !== 'quad' && (
            <div className="st-toolbar__spacer">
              <button
                type="button"
                aria-pressed={compareRaw}
                className={`st-btn ${compareRaw ? 'st-btn--active' : ''}`}
                onClick={() => setCompareRaw((v) => !v)}
              >
                {compareRaw ? '正在看原片（点此还原滤镜）' : '切换对比原片'}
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

        {viewMode === 'styles' && (
          <div className="st-section-gap">
            <div className="st-quad-grid">
              {styleProbePlates.map((plate) => {
                const meta = getPlateMeta(plate.name);
                return (
                  <article key={plate.name} className="st-quad-card">
                    <div className="mtr-era-frame st-quad-card__frame" style={cssVars}>
                      <img
                        src={plate.url}
                        alt={meta?.label ?? plate.name}
                        className="mtr-era-frame__media st-stage-img"
                      />
                      <EraOverlayLayers />
                    </div>
                    <div className="st-quad-card__meta">
                      <div>
                        <strong>{meta?.label ?? plate.name}</strong>
                        <div className="st-muted">
                          {meta?.subtitle ?? `${(plate.bytes / 1024).toFixed(0)} KB`}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="st-btn st-btn--sm"
                        onClick={() => {
                          setSelectedPlate(plate.name);
                          setViewMode('single');
                        }}
                      >
                        放大精调
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
            <p className="st-muted" style={{ margin: 0 }}>
              同题对照（2000 年 10 月南方县城长途站雨后黄昏）：上方同步套用左侧当前年份与压纹预设，点右上角「切换对比原片」可直看无滤镜原画。
            </p>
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
