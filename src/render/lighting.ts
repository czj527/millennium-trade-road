export type AmbienceId = 'sunlit' | 'golden' | 'dusk' | 'night';

export type RGB = readonly [number, number, number];

export interface AmbienceProfile {
  id: AmbienceId;
  label: string;
  skyTop: RGB;
  skyMid: RGB;
  skyHorizon: RGB;
  sunColor: RGB;
  sunHalo: RGB;
  sunAngleDeg: number;
  isMoon: boolean;
  cloudLit: RGB;
  cloudMid: RGB;
  cloudShade: RGB;
  seaDeep: RGB;
  seaMid: RGB;
  seaShallow: RGB;
  foam: RGB;
  hazeColor: RGB;
  litWarm: RGB;
  litWarmAlpha: number;
  shadeCool: RGB;
  shadeCoolAlpha: number;
  shadowInk: RGB;
  shadowAlpha: number;
  godRay: RGB;
  godRayAlpha: number;
  lampColor: RGB;
  lampAlpha: number;
  neonAlpha: number;
  starAlpha: number;
  hillFar: RGB;
  hillNear: RGB;
  distantCity: RGB;
  roadTop: RGB;
  roadBody: RGB;
  roadLine: RGB;
  washAlpha: number;
}

export const AMBIENCE_CYCLE: readonly AmbienceId[] = ['sunlit', 'golden', 'dusk', 'night'];

export const AMBIENCES: Record<AmbienceId, AmbienceProfile> = {
  sunlit: {
    id: 'sunlit',
    label: '晴昼海湾',
    skyTop: [78, 168, 236],
    skyMid: [148, 208, 246],
    skyHorizon: [226, 244, 252],
    sunColor: [255, 250, 224],
    sunHalo: [255, 244, 204],
    sunAngleDeg: 302,
    isMoon: false,
    cloudLit: [255, 255, 255],
    cloudMid: [236, 246, 254],
    cloudShade: [192, 216, 236],
    seaDeep: [26, 120, 178],
    seaMid: [44, 156, 204],
    seaShallow: [90, 208, 214],
    foam: [246, 253, 255],
    hazeColor: [208, 234, 248],
    litWarm: [255, 236, 190],
    litWarmAlpha: 0.22,
    shadeCool: [66, 106, 164],
    shadeCoolAlpha: 0.25,
    shadowInk: [38, 68, 104],
    shadowAlpha: 0.28,
    godRay: [255, 250, 226],
    godRayAlpha: 0.16,
    lampColor: [255, 216, 130],
    lampAlpha: 0,
    neonAlpha: 0,
    starAlpha: 0,
    hillFar: [142, 194, 212],
    hillNear: [104, 168, 142],
    distantCity: [122, 170, 204],
    roadTop: [188, 198, 208],
    roadBody: [116, 128, 142],
    roadLine: [252, 248, 234],
    washAlpha: 0.05,
  },
  golden: {
    id: 'golden',
    label: '暖金黄昏',
    skyTop: [96, 146, 208],
    skyMid: [196, 196, 218],
    skyHorizon: [254, 212, 160],
    sunColor: [255, 218, 136],
    sunHalo: [255, 188, 106],
    sunAngleDeg: 330,
    isMoon: false,
    cloudLit: [255, 242, 214],
    cloudMid: [242, 208, 180],
    cloudShade: [196, 162, 158],
    seaDeep: [38, 104, 156],
    seaMid: [74, 144, 182],
    seaShallow: [138, 194, 186],
    foam: [255, 240, 218],
    hazeColor: [244, 210, 172],
    litWarm: [255, 196, 112],
    litWarmAlpha: 0.3,
    shadeCool: [98, 84, 136],
    shadeCoolAlpha: 0.28,
    shadowInk: [68, 48, 76],
    shadowAlpha: 0.32,
    godRay: [255, 216, 148],
    godRayAlpha: 0.21,
    lampColor: [255, 208, 116],
    lampAlpha: 0.18,
    neonAlpha: 0.18,
    starAlpha: 0.08,
    hillFar: [170, 168, 184],
    hillNear: [126, 142, 122],
    distantCity: [146, 148, 174],
    roadTop: [190, 180, 170],
    roadBody: [112, 108, 120],
    roadLine: [255, 228, 162],
    washAlpha: 0.08,
  },
  dusk: {
    id: 'dusk',
    label: '蓝调暮色',
    skyTop: [46, 72, 132],
    skyMid: [110, 118, 176],
    skyHorizon: [228, 164, 146],
    sunColor: [255, 178, 120],
    sunHalo: [246, 138, 116],
    sunAngleDeg: 346,
    isMoon: false,
    cloudLit: [242, 186, 172],
    cloudMid: [164, 140, 178],
    cloudShade: [94, 96, 146],
    seaDeep: [32, 60, 110],
    seaMid: [54, 86, 138],
    seaShallow: [100, 126, 170],
    foam: [228, 222, 242],
    hazeColor: [166, 148, 186],
    litWarm: [255, 154, 108],
    litWarmAlpha: 0.22,
    shadeCool: [38, 42, 94],
    shadeCoolAlpha: 0.36,
    shadowInk: [24, 28, 66],
    shadowAlpha: 0.4,
    godRay: [255, 192, 150],
    godRayAlpha: 0.09,
    lampColor: [255, 208, 118],
    lampAlpha: 0.72,
    neonAlpha: 0.68,
    starAlpha: 0.56,
    hillFar: [102, 102, 146],
    hillNear: [68, 82, 118],
    distantCity: [76, 86, 128],
    roadTop: [124, 130, 152],
    roadBody: [72, 82, 106],
    roadLine: [255, 212, 124],
    washAlpha: 0.05,
  },
  night: {
    id: 'night',
    label: '星夜霓虹',
    skyTop: [11, 19, 38],
    skyMid: [19, 34, 62],
    skyHorizon: [34, 58, 92],
    sunColor: [236, 244, 255],
    sunHalo: [148, 196, 248],
    sunAngleDeg: 312,
    isMoon: true,
    cloudLit: [74, 98, 134],
    cloudMid: [42, 62, 94],
    cloudShade: [22, 36, 62],
    seaDeep: [10, 22, 46],
    seaMid: [16, 36, 68],
    seaShallow: [26, 56, 92],
    foam: [162, 204, 238],
    hazeColor: [38, 66, 102],
    litWarm: [120, 180, 240],
    litWarmAlpha: 0.1,
    shadeCool: [12, 20, 44],
    shadeCoolAlpha: 0.48,
    shadowInk: [6, 12, 26],
    shadowAlpha: 0.58,
    godRay: [152, 202, 255],
    godRayAlpha: 0.03,
    lampColor: [255, 204, 104],
    lampAlpha: 1,
    neonAlpha: 1,
    starAlpha: 1,
    hillFar: [26, 42, 72],
    hillNear: [18, 34, 58],
    distantCity: [22, 36, 62],
    roadTop: [72, 84, 104],
    roadBody: [36, 44, 60],
    roadLine: [246, 202, 106],
    washAlpha: 0.03,
  },
};

export const rgb = (c: RGB, a = 1): string =>
  a >= 1
    ? `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`
    : `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a.toFixed(3)})`;

export const mixRgb = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function blendAmbience(a: AmbienceProfile, b: AmbienceProfile, t: number): AmbienceProfile {
  if (t <= 0) return a;
  if (t >= 1) return b;
  return {
    id: t < 0.5 ? a.id : b.id,
    label: t < 0.5 ? a.label : b.label,
    skyTop: mixRgb(a.skyTop, b.skyTop, t),
    skyMid: mixRgb(a.skyMid, b.skyMid, t),
    skyHorizon: mixRgb(a.skyHorizon, b.skyHorizon, t),
    sunColor: mixRgb(a.sunColor, b.sunColor, t),
    sunHalo: mixRgb(a.sunHalo, b.sunHalo, t),
    sunAngleDeg: lerp(a.sunAngleDeg, b.sunAngleDeg, t),
    isMoon: t < 0.5 ? a.isMoon : b.isMoon,
    cloudLit: mixRgb(a.cloudLit, b.cloudLit, t),
    cloudMid: mixRgb(a.cloudMid, b.cloudMid, t),
    cloudShade: mixRgb(a.cloudShade, b.cloudShade, t),
    seaDeep: mixRgb(a.seaDeep, b.seaDeep, t),
    seaMid: mixRgb(a.seaMid, b.seaMid, t),
    seaShallow: mixRgb(a.seaShallow, b.seaShallow, t),
    foam: mixRgb(a.foam, b.foam, t),
    hazeColor: mixRgb(a.hazeColor, b.hazeColor, t),
    litWarm: mixRgb(a.litWarm, b.litWarm, t),
    litWarmAlpha: lerp(a.litWarmAlpha, b.litWarmAlpha, t),
    shadeCool: mixRgb(a.shadeCool, b.shadeCool, t),
    shadeCoolAlpha: lerp(a.shadeCoolAlpha, b.shadeCoolAlpha, t),
    shadowInk: mixRgb(a.shadowInk, b.shadowInk, t),
    shadowAlpha: lerp(a.shadowAlpha, b.shadowAlpha, t),
    godRay: mixRgb(a.godRay, b.godRay, t),
    godRayAlpha: lerp(a.godRayAlpha, b.godRayAlpha, t),
    lampColor: mixRgb(a.lampColor, b.lampColor, t),
    lampAlpha: lerp(a.lampAlpha, b.lampAlpha, t),
    neonAlpha: lerp(a.neonAlpha, b.neonAlpha, t),
    starAlpha: lerp(a.starAlpha, b.starAlpha, t),
    hillFar: mixRgb(a.hillFar, b.hillFar, t),
    hillNear: mixRgb(a.hillNear, b.hillNear, t),
    distantCity: mixRgb(a.distantCity, b.distantCity, t),
    roadTop: mixRgb(a.roadTop, b.roadTop, t),
    roadBody: mixRgb(a.roadBody, b.roadBody, t),
    roadLine: mixRgb(a.roadLine, b.roadLine, t),
    washAlpha: lerp(a.washAlpha, b.washAlpha, t),
  };
}

/**
 * Computes ambient tint color & opacity for sunlit daylight pixel sprites
 * so external/sanitized PNG packs integrate seamlessly across all 4 day/night phases.
 */
export function spriteAmbienceTint(profile: AmbienceProfile): { tintColor?: string; tintAlpha: number } {
  if (profile.neonAlpha > 0.12) {
    return {
      tintColor: '#1B2D52',
      tintAlpha: Math.min(0.36, 0.12 + profile.neonAlpha * 0.24),
    };
  }
  if (profile.lampAlpha > 0.08) {
    return {
      tintColor: '#E68A42',
      tintAlpha: Math.min(0.18, profile.lampAlpha * 0.36),
    };
  }
  return { tintAlpha: 0 };
}
