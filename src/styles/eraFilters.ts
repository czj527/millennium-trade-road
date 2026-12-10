/**
 * 《千禧之梦》2000–2020 跨年代显影滤镜与质感叠加模块（共享正本）。
 *
 * - 同时供主游戏 `App.tsx`（含 `/?dev=1` 导演台实时覆写）与 `/studio.html` 滤镜实验室消费。
 * - 纯函数、零 DOM 依赖、100% 离线 CSS 变量输出。
 */

import type { CSSProperties } from 'react';
import type { PhoneDeviceEra } from '../types/scenario';

export type TexturePresetId = 'raw' | 'atlas' | 'film_grit' | 'risograph';

export interface EraGradeValues {
  contrast: number;
  saturate: number;
  brightness: number;
  sepia: number;
  hueRotateDeg: number;
  tintR: number;
  tintG: number;
  tintB: number;
  tintOpacity: number;
  grainOpacity: number;
  vignetteOpacity: number;
  halftoneOpacity: number;
  paperOpacity: number;
}

export interface EraKeyframe {
  id: 'act_1' | 'act_2' | 'act_3' | 'act_4';
  anchorYear: number;
  rangeLabel: string;
  titleZh: string;
  filmRefZh: string;
  moodZh: string;
  phoneDevice: PhoneDeviceEra;
  phoneLabelZh: string;
  swatches: {
    paper: string;
    ink: string;
    primary: string;
    accent: string;
    highlight: string;
  };
  grade: EraGradeValues;
}

export interface TexturePreset {
  id: TexturePresetId;
  labelZh: string;
  descZh: string;
  gradeScale: {
    enabled: boolean;
    contrastDelta: number;
    saturateDelta: number;
    grainMult: number;
    grainAdd: number;
    vignetteMult: number;
    halftoneAdd: number;
    paperAdd: number;
  };
}

export const ERA_MIN_YEAR = 2000;
export const ERA_MAX_YEAR = 2020;

export const ERA_KEYFRAMES: readonly EraKeyframe[] = [
  {
    id: 'act_1',
    anchorYear: 2000,
    rangeLabel: '2000–2005',
    titleZh: '钨丝与绿皮',
    filmRefZh: '富士 C200 褪色暖青',
    moodZh: '混沌、潮湿、便宜，刚冒头的野心与暖意',
    phoneDevice: 'pager_bw',
    phoneLabelZh: '灰炭黑白点阵直板机',
    swatches: {
      paper: '#F1EFE9',
      ink: '#1E2324',
      primary: '#234E42',
      accent: '#B8432E',
      highlight: '#C2832A',
    },
    grade: {
      contrast: 0.96,
      saturate: 0.88,
      brightness: 0.99,
      sepia: 0.14,
      hueRotateDeg: -4,
      tintR: 48,
      tintG: 86,
      tintB: 78,
      tintOpacity: 0.08,
      grainOpacity: 0.16,
      vignetteOpacity: 0.2,
      halftoneOpacity: 0.04,
      paperOpacity: 0.14,
    },
  },
  {
    id: 'act_2',
    anchorYear: 2008,
    rangeLabel: '2006–2010',
    titleZh: '烈日与脚手架',
    filmRefZh: '柯达金 200 高温硬反差',
    moodZh: '喧嚣、热风、大拆大建、野蛮加速',
    phoneDevice: 'color_sms_qq',
    phoneLabelZh: '磨砂彩屏塞班机',
    swatches: {
      paper: '#F2EEE6',
      ink: '#232421',
      primary: '#255B82',
      accent: '#B85A3A',
      highlight: '#B98026',
    },
    grade: {
      contrast: 1.07,
      saturate: 1.06,
      brightness: 1.02,
      sepia: 0.1,
      hueRotateDeg: 2,
      tintR: 184,
      tintG: 132,
      tintB: 68,
      tintOpacity: 0.07,
      grainOpacity: 0.11,
      vignetteOpacity: 0.14,
      halftoneOpacity: 0.03,
      paperOpacity: 0.09,
    },
  },
  {
    id: 'act_3',
    anchorYear: 2013,
    rangeLabel: '2011–2015',
    titleZh: '晚霞与早期数码',
    filmRefZh: '微过曝早期数码直出',
    moodZh: '高铁铺开、突然提速、旧关系悄悄走散',
    phoneDevice: 'smartphone_wechat',
    phoneLabelZh: '早期金属玻璃触屏机',
    swatches: {
      paper: '#ECEFF0',
      ink: '#1D2529',
      primary: '#1F6E75',
      accent: '#A94462',
      highlight: '#C98A4B',
    },
    grade: {
      contrast: 1.03,
      saturate: 0.98,
      brightness: 1.02,
      sepia: 0.04,
      hueRotateDeg: -6,
      tintR: 60,
      tintG: 108,
      tintB: 124,
      tintOpacity: 0.06,
      grainOpacity: 0.06,
      vignetteOpacity: 0.09,
      halftoneOpacity: 0,
      paperOpacity: 0.04,
    },
  },
  {
    id: 'act_4',
    anchorYear: 2018,
    rangeLabel: '2016–2020',
    titleZh: '灰白玻璃与回望',
    filmRefZh: '高解析冷灰中性',
    moodZh: '明亮、高效、辽阔，微凉疏离',
    phoneDevice: 'fullscreen_radar',
    phoneLabelZh: '极简冷白全面屏',
    swatches: {
      paper: '#ECEEEF',
      ink: '#1C2328',
      primary: '#4E6778',
      accent: '#3B5160',
      highlight: '#C68E45',
    },
    grade: {
      contrast: 1.01,
      saturate: 0.84,
      brightness: 1.01,
      sepia: 0.02,
      hueRotateDeg: -8,
      tintR: 84,
      tintG: 112,
      tintB: 132,
      tintOpacity: 0.06,
      grainOpacity: 0.025,
      vignetteOpacity: 0.05,
      halftoneOpacity: 0,
      paperOpacity: 0.015,
    },
  },
] as const;

export const TEXTURE_PRESETS: readonly TexturePreset[] = [
  {
    id: 'raw',
    labelZh: '原片直出',
    descZh: '关闭滤镜与压纹叠加，方便直接对比底图本身',
    gradeScale: {
      enabled: false,
      contrastDelta: 0,
      saturateDelta: 0,
      grainMult: 0,
      grainAdd: 0,
      vignetteMult: 0,
      halftoneAdd: 0,
      paperAdd: 0,
    },
  },
  {
    id: 'atlas',
    labelZh: '标准图志',
    descZh: '克制胶片颗粒与轻纸纹，兼顾长时间阅读舒适度',
    gradeScale: {
      enabled: true,
      contrastDelta: 0,
      saturateDelta: 0,
      grainMult: 1,
      grainAdd: 0,
      vignetteMult: 1,
      halftoneAdd: 0,
      paperAdd: 0,
    },
  },
  {
    id: 'film_grit',
    labelZh: '重颗粒胶片',
    descZh: '强化粗糙 35mm 颗粒、压实反差，削弱数码光滑感',
    gradeScale: {
      enabled: true,
      contrastDelta: 0.08,
      saturateDelta: -0.08,
      grainMult: 1.9,
      grainAdd: 0.1,
      vignetteMult: 1.4,
      halftoneAdd: 0.03,
      paperAdd: 0.06,
    },
  },
  {
    id: 'risograph',
    labelZh: '粗印报半调',
    descZh: '叠加印刷网点与棉纸纤维纹理，偏 2000 年旧画报与孔版印味',
    gradeScale: {
      enabled: true,
      contrastDelta: 0.12,
      saturateDelta: -0.14,
      grainMult: 1.35,
      grainAdd: 0.07,
      vignetteMult: 1.25,
      halftoneAdd: 0.18,
      paperAdd: 0.16,
    },
  },
] as const;

export const RAW_GRADE: EraGradeValues = {
  contrast: 1,
  saturate: 1,
  brightness: 1,
  sepia: 0,
  hueRotateDeg: 0,
  tintR: 0,
  tintG: 0,
  tintB: 0,
  tintOpacity: 0,
  grainOpacity: 0,
  vignetteOpacity: 0,
  halftoneOpacity: 0,
  paperOpacity: 0,
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpGrade(a: EraGradeValues, b: EraGradeValues, t: number): EraGradeValues {
  return {
    contrast: lerp(a.contrast, b.contrast, t),
    saturate: lerp(a.saturate, b.saturate, t),
    brightness: lerp(a.brightness, b.brightness, t),
    sepia: lerp(a.sepia, b.sepia, t),
    hueRotateDeg: lerp(a.hueRotateDeg, b.hueRotateDeg, t),
    tintR: Math.round(lerp(a.tintR, b.tintR, t)),
    tintG: Math.round(lerp(a.tintG, b.tintG, t)),
    tintB: Math.round(lerp(a.tintB, b.tintB, t)),
    tintOpacity: lerp(a.tintOpacity, b.tintOpacity, t),
    grainOpacity: lerp(a.grainOpacity, b.grainOpacity, t),
    vignetteOpacity: lerp(a.vignetteOpacity, b.vignetteOpacity, t),
    halftoneOpacity: lerp(a.halftoneOpacity, b.halftoneOpacity, t),
    paperOpacity: lerp(a.paperOpacity, b.paperOpacity, t),
  };
}

export function getEraKeyframeForYear(year: number): EraKeyframe {
  const y = clamp(year, ERA_MIN_YEAR, ERA_MAX_YEAR);
  if (y <= 2005) return ERA_KEYFRAMES[0];
  if (y <= 2010) return ERA_KEYFRAMES[1];
  if (y <= 2015) return ERA_KEYFRAMES[2];
  return ERA_KEYFRAMES[3];
}

export interface ComputeEraGradeOptions {
  texturePreset?: TexturePresetId;
  /** 打开回忆 / 旧信 / 五年纪事时，将画面柔和拉回一丝 2000 年暖青胶片味 */
  memoryWarmth?: boolean;
  /** 主游戏叠加层可传较小系数（如 0.65）以保长时间阅读清爽 */
  intensity?: number;
}

export function computeEraGrade(year: number, options: ComputeEraGradeOptions = {}): EraGradeValues {
  const preset = TEXTURE_PRESETS.find((p) => p.id === (options.texturePreset ?? 'atlas')) ?? TEXTURE_PRESETS[1];
  if (!preset.gradeScale.enabled) return { ...RAW_GRADE };

  const y = clamp(year, ERA_MIN_YEAR, ERA_MAX_YEAR);
  let base: EraGradeValues = ERA_KEYFRAMES[0].grade;
  const last = ERA_KEYFRAMES[ERA_KEYFRAMES.length - 1];
  if (y >= last.anchorYear) {
    base = last.grade;
  } else {
    for (let i = 0; i < ERA_KEYFRAMES.length - 1; i += 1) {
      const curr = ERA_KEYFRAMES[i];
      const next = ERA_KEYFRAMES[i + 1];
      if (y >= curr.anchorYear && y <= next.anchorYear) {
        const span = Math.max(1, next.anchorYear - curr.anchorYear);
        base = lerpGrade(curr.grade, next.grade, (y - curr.anchorYear) / span);
        break;
      }
    }
  }

  if (options.memoryWarmth) {
    const warmEcho: EraGradeValues = {
      ...ERA_KEYFRAMES[0].grade,
      sepia: 0.24,
      tintR: 176,
      tintG: 124,
      tintB: 62,
      tintOpacity: 0.13,
      grainOpacity: 0.2,
      vignetteOpacity: 0.26,
    };
    base = lerpGrade(base, warmEcho, 0.58);
  }

  const s = preset.gradeScale;
  const styled: EraGradeValues = {
    contrast: clamp(base.contrast + s.contrastDelta, 0.7, 1.5),
    saturate: clamp(base.saturate + s.saturateDelta, 0.2, 1.6),
    brightness: clamp(base.brightness, 0.75, 1.25),
    sepia: clamp(base.sepia, 0, 0.65),
    hueRotateDeg: clamp(base.hueRotateDeg, -30, 30),
    tintR: base.tintR,
    tintG: base.tintG,
    tintB: base.tintB,
    tintOpacity: clamp(base.tintOpacity, 0, 0.45),
    grainOpacity: clamp(base.grainOpacity * s.grainMult + s.grainAdd, 0, 0.55),
    vignetteOpacity: clamp(base.vignetteOpacity * s.vignetteMult, 0, 0.65),
    halftoneOpacity: clamp(base.halftoneOpacity + s.halftoneAdd, 0, 0.45),
    paperOpacity: clamp(base.paperOpacity + s.paperAdd, 0, 0.45),
  };

  const intensity = clamp(options.intensity ?? 1, 0, 1.5);
  if (intensity === 1) return styled;
  return lerpGrade(RAW_GRADE, styled, intensity);
}

export function buildCssFilterString(grade: EraGradeValues): string {
  const c = grade.contrast.toFixed(3);
  const s = grade.saturate.toFixed(3);
  const b = grade.brightness.toFixed(3);
  const sep = grade.sepia.toFixed(3);
  const hue = grade.hueRotateDeg.toFixed(1);
  return `contrast(${c}) saturate(${s}) brightness(${b}) sepia(${sep}) hue-rotate(${hue}deg)`;
}

export function gradeToCssVars(grade: EraGradeValues): CSSProperties {
  const vars: Record<string, string> = {
    '--era-filter': buildCssFilterString(grade),
    '--era-tint-color': `rgb(${Math.round(grade.tintR)} ${Math.round(grade.tintG)} ${Math.round(grade.tintB)} / ${grade.tintOpacity.toFixed(3)})`,
    '--era-grain-opacity': grade.grainOpacity.toFixed(3),
    '--era-vignette-opacity': grade.vignetteOpacity.toFixed(3),
    '--era-halftone-opacity': grade.halftoneOpacity.toFixed(3),
    '--era-paper-opacity': grade.paperOpacity.toFixed(3),
  };
  return vars as CSSProperties;
}

export function formatEraTokensCss(year: number, presetId: TexturePresetId, grade: EraGradeValues): string {
  const kf = getEraKeyframeForYear(year);
  return [
    `/* 《千禧之梦》时代显影滤镜快照 · ${Math.round(year)} 年（${kf.titleZh} / 预设: ${presetId}） */`,
    `:root[data-era-year="${Math.round(year)}"] {`,
    `  --era-filter: ${buildCssFilterString(grade)};`,
    `  --era-tint-color: rgb(${Math.round(grade.tintR)} ${Math.round(grade.tintG)} ${Math.round(grade.tintB)} / ${grade.tintOpacity.toFixed(3)});`,
    `  --era-grain-opacity: ${grade.grainOpacity.toFixed(3)};`,
    `  --era-vignette-opacity: ${grade.vignetteOpacity.toFixed(3)};`,
    `  --era-halftone-opacity: ${grade.halftoneOpacity.toFixed(3)};`,
    `  --era-paper-opacity: ${grade.paperOpacity.toFixed(3)};`,
    `  --era-swatch-paper: ${kf.swatches.paper};`,
    `  --era-swatch-ink: ${kf.swatches.ink};`,
    `  --era-swatch-primary: ${kf.swatches.primary};`,
    `  --era-swatch-accent: ${kf.swatches.accent};`,
    `  --era-swatch-highlight: ${kf.swatches.highlight};`,
    `}`,
  ].join('\n');
}
