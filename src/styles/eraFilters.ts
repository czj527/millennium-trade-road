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

export interface EraPalette {
  paper: string;
  paperCard: string;
  paperElevated: string;
  paperWash: string;
  paperDeep: string;
  ink: string;
  ink2: string;
  ink3: string;
  primary: string;
  primaryHover: string;
  primarySoft: string;
  primaryBorder: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentBorder: string;
  highlight: string;
  highlightInk: string;
  mapLand: string;
  mapWaterWash: string;
  mapGraticule: string;
  mapRoadCasing: string;
  mapRoadMajor: string;
  mapRail: string;
  mapRouteActive: string;
  mapRouteMuted: string;
  beltPalette: readonly [string, string, string, string];
}

interface PaletteAnchor {
  anchorYear: number;
  paper: [number, number, number];
  paperCard: [number, number, number];
  paperElevated: [number, number, number];
  paperWash: [number, number, number];
  paperDeep: [number, number, number];
  ink: [number, number, number];
  ink2: [number, number, number];
  ink3: [number, number, number];
  primary: [number, number, number];
  accent: [number, number, number];
  highlight: [number, number, number];
  mapLand: [number, number, number];
  mapRoadMajor: [number, number, number];
  mapRail: [number, number, number];
}

const PALETTE_ANCHORS: readonly PaletteAnchor[] = [
  {
    // 第一幕 2000–2005 · 钨丝与绿皮（棉纸温灰 + 铁路绿 + 票据朱红）
    anchorYear: 2000,
    paper: [241, 239, 233],
    paperCard: [248, 246, 241],
    paperElevated: [243, 241, 235],
    paperWash: [232, 229, 220],
    paperDeep: [220, 216, 205],
    ink: [30, 35, 36],
    ink2: [74, 83, 84],
    ink3: [98, 107, 108],
    primary: [35, 78, 66],
    accent: [184, 67, 46],
    highlight: [168, 108, 27],
    mapLand: [238, 236, 228],
    mapRoadMajor: [162, 100, 74],
    mapRail: [48, 60, 58],
  },
  {
    // 第二幕 2006–2010 · 烈日与脚手架（干爽暖灰 + 围挡蓝 + 砖陶红）
    anchorYear: 2008,
    paper: [242, 238, 230],
    paperCard: [249, 246, 240],
    paperElevated: [244, 240, 232],
    paperWash: [234, 228, 218],
    paperDeep: [222, 214, 201],
    ink: [35, 36, 33],
    ink2: [79, 80, 74],
    ink3: [104, 103, 95],
    primary: [37, 91, 130],
    accent: [184, 90, 58],
    highlight: [164, 110, 28],
    mapLand: [240, 235, 225],
    mapRoadMajor: [172, 104, 68],
    mapRail: [52, 62, 68],
  },
  {
    // 第三幕 2011–2015 · 晚霞与早期数码（冷米灰 + 信号青 + 克制洋红）
    anchorYear: 2013,
    paper: [236, 239, 240],
    paperCard: [245, 247, 248],
    paperElevated: [239, 242, 243],
    paperWash: [225, 230, 232],
    paperDeep: [212, 219, 222],
    ink: [29, 37, 41],
    ink2: [70, 82, 88],
    ink3: [95, 108, 114],
    primary: [31, 110, 117],
    accent: [169, 68, 98],
    highlight: [168, 108, 42],
    mapLand: [233, 237, 238],
    mapRoadMajor: [154, 98, 92],
    mapRail: [44, 64, 72],
  },
  {
    // 第四幕 2016–2020 · 灰白玻璃与回望（雾白灰 + 钢青 + 远景琥珀）
    anchorYear: 2018,
    paper: [236, 238, 239],
    paperCard: [246, 247, 248],
    paperElevated: [240, 242, 243],
    paperWash: [226, 230, 232],
    paperDeep: [213, 219, 223],
    ink: [28, 35, 40],
    ink2: [70, 81, 89],
    ink3: [96, 108, 116],
    primary: [78, 103, 120],
    accent: [152, 74, 58],
    highlight: [168, 114, 42],
    mapLand: [234, 237, 239],
    mapRoadMajor: [132, 106, 98],
    mapRail: [58, 72, 82],
  },
] as const;

type Rgb = readonly [number, number, number];

function lerpRgb(a: Rgb, b: Rgb, t: number): [number, number, number] {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t)),
  ];
}

function rgbHex(c: Rgb): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(c[0])}${toHex(c[1])}${toHex(c[2])}`;
}

function rgbAlpha(c: Rgb, alpha: number): string {
  return `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${alpha.toFixed(3)})`;
}

function darkenRgb(c: Rgb, factor: number): [number, number, number] {
  return [
    Math.round(c[0] * (1 - factor)),
    Math.round(c[1] * (1 - factor)),
    Math.round(c[2] * (1 - factor)),
  ];
}

export function computeEraPalette(
  year: number,
  options: { memoryWarmth?: boolean } = {}
): EraPalette {
  const y = clamp(year, ERA_MIN_YEAR, ERA_MAX_YEAR);
  let a = PALETTE_ANCHORS[0];
  let b = PALETTE_ANCHORS[0];
  let t = 0;

  const last = PALETTE_ANCHORS[PALETTE_ANCHORS.length - 1];
  if (y >= last.anchorYear) {
    a = last;
    b = last;
  } else {
    for (let i = 0; i < PALETTE_ANCHORS.length - 1; i += 1) {
      const curr = PALETTE_ANCHORS[i];
      const next = PALETTE_ANCHORS[i + 1];
      if (y >= curr.anchorYear && y <= next.anchorYear) {
        a = curr;
        b = next;
        t = (y - curr.anchorYear) / Math.max(1, next.anchorYear - curr.anchorYear);
        break;
      }
    }
  }

  let paper = lerpRgb(a.paper, b.paper, t);
  let paperCard = lerpRgb(a.paperCard, b.paperCard, t);
  let paperElevated = lerpRgb(a.paperElevated, b.paperElevated, t);
  let paperWash = lerpRgb(a.paperWash, b.paperWash, t);
  let paperDeep = lerpRgb(a.paperDeep, b.paperDeep, t);
  const ink = lerpRgb(a.ink, b.ink, t);
  const ink2 = lerpRgb(a.ink2, b.ink2, t);
  const ink3 = lerpRgb(a.ink3, b.ink3, t);
  let primary = lerpRgb(a.primary, b.primary, t);
  let accent = lerpRgb(a.accent, b.accent, t);
  const highlight = lerpRgb(a.highlight, b.highlight, t);
  let mapLand = lerpRgb(a.mapLand, b.mapLand, t);
  let mapRoadMajor = lerpRgb(a.mapRoadMajor, b.mapRoadMajor, t);
  const mapRail = lerpRgb(a.mapRail, b.mapRail, t);

  if (options.memoryWarmth) {
    paper = lerpRgb(paper, [244, 237, 224], 0.55);
    paperCard = lerpRgb(paperCard, [250, 245, 236], 0.55);
    paperElevated = lerpRgb(paperElevated, [245, 238, 226], 0.55);
    paperWash = lerpRgb(paperWash, [235, 226, 211], 0.55);
    paperDeep = lerpRgb(paperDeep, [223, 213, 196], 0.55);
    primary = lerpRgb(primary, PALETTE_ANCHORS[0].primary, 0.45);
    accent = lerpRgb(accent, PALETTE_ANCHORS[0].accent, 0.5);
    mapLand = lerpRgb(mapLand, [241, 235, 223], 0.55);
    mapRoadMajor = lerpRgb(mapRoadMajor, PALETTE_ANCHORS[0].mapRoadMajor, 0.5);
  }

  return {
    paper: rgbHex(paper),
    paperCard: rgbHex(paperCard),
    paperElevated: rgbHex(paperElevated),
    paperWash: rgbHex(paperWash),
    paperDeep: rgbHex(paperDeep),
    ink: rgbHex(ink),
    ink2: rgbHex(ink2),
    ink3: rgbHex(ink3),
    primary: rgbHex(primary),
    primaryHover: rgbHex(darkenRgb(primary, 0.16)),
    primarySoft: rgbAlpha(primary, 0.105),
    primaryBorder: rgbAlpha(primary, 0.42),
    accent: rgbHex(accent),
    accentHover: rgbHex(darkenRgb(accent, 0.15)),
    accentSoft: rgbAlpha(accent, 0.105),
    accentBorder: rgbAlpha(accent, 0.44),
    highlight: rgbHex(highlight),
    highlightInk: rgbHex(darkenRgb(highlight, 0.24)),
    mapLand: rgbHex(mapLand),
    mapWaterWash: rgbAlpha(primary, 0.08),
    mapGraticule: rgbAlpha(ink2, 0.14),
    mapRoadCasing: rgbAlpha(paperCard, 0.85),
    mapRoadMajor: rgbAlpha(mapRoadMajor, 0.68),
    mapRail: rgbAlpha(mapRail, 0.48),
    mapRouteActive: rgbHex(accent),
    mapRouteMuted: rgbHex(ink3),
    beltPalette: [
      rgbHex(primary),
      rgbHex(highlight),
      '#2E6178',
      rgbHex(mapRoadMajor),
    ] as const,
  };
}

export function eraThemeToCssVars(
  year: number,
  options: ComputeEraGradeOptions = {}
): CSSProperties {
  const grade = computeEraGrade(year, options);
  const palette = computeEraPalette(year, { memoryWarmth: options.memoryWarmth });
  const base = gradeToCssVars(grade) as Record<string, string>;
  return {
    ...base,
    '--mtr-paper': palette.paper,
    '--mtr-paper-card': palette.paperCard,
    '--mtr-paper-elevated': palette.paperElevated,
    '--mtr-paper-wash': palette.paperWash,
    '--mtr-paper-deep': palette.paperDeep,
    '--mtr-ink': palette.ink,
    '--mtr-ink-2': palette.ink2,
    '--mtr-ink-3': palette.ink3,
    '--mtr-jade': palette.primary,
    '--mtr-jade-hover': palette.primaryHover,
    '--mtr-jade-soft': palette.primarySoft,
    '--mtr-jade-border': palette.primaryBorder,
    '--mtr-seal': palette.accent,
    '--mtr-seal-hover': palette.accentHover,
    '--mtr-seal-soft': palette.accentSoft,
    '--mtr-seal-border': palette.accentBorder,
    '--mtr-amber': palette.highlight,
    '--mtr-amber-ink': palette.highlightInk,
    '--bg-paper': palette.paper,
    '--bg-card': palette.paperCard,
    '--bg-tooltip': palette.paperElevated,
    '--bg-wash': palette.paperWash,
    '--ink-primary': palette.ink,
    '--ink-secondary': palette.ink2,
    '--ink-muted': palette.ink3,
    '--accent-red': palette.accent,
    '--accent-jade': palette.primary,
  } as CSSProperties;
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
