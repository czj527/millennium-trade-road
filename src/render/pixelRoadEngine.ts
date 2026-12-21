/**
 * Shared Option A v2 WebGL2 Pixel-Lighting & Sharp-Bilinear Compositor Engine.
 *
 * Powers both the live Phase A desktop road strip (`src/render/scene.ts`)
 * and the visual benchmark lab (`src/lab/rendererA.ts`) with zero duplicated shader code:
 *   - Separated Background (sky/clouds/distant bay skyline) & Foreground (promenade/town/vehicle)
 *     logical pixel canvases with surgical emissive masks.
 *   - Pass 1: Airy time-of-day grading, PCG uint-hash sparse 1px twinkling stars + crescent moon,
 *     mid-background bay water reflecting ONLY sky & distant skyline lights, pixel-stepped 2D
 *     radial lamp pools, directional vehicle headlight cone, and detail-preserving emissive glow.
 *   - Pass 2–3: Half-resolution 9-tap separable Gaussian blur for restrained selective HDR bloom.
 *   - Pass 4: Sharp-bilinear pixel-art upsampling (100% razor-sharp at integer zoom, zero mixel
 *     shimmer at Windows 125%/150% DPI) + soft filmic highlight roll-off.
 *   - Graceful Canvas2D fallback when WebGL2 is unavailable + cached uniform locations & zero
 *     per-frame typed-array allocation for low-power office-laptop idle efficiency.
 */

export interface AtlasEntry {
  sheet: 'sprites' | 'tiles';
  x: number;
  y: number;
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
}

export interface AtlasManifest {
  name: string;
  paletteSize?: number;
  entries: Record<string, AtlasEntry>;
}

export interface SheetPair {
  albedo: HTMLImageElement;
  emissive: HTMLImageElement;
}

export interface LoadedPixelAtlas {
  manifest: AtlasManifest;
  sheets: Record<'sprites' | 'tiles', SheetPair>;
}

export interface PointLight2D {
  x: number; // 0..1 logical UV x
  y: number; // 0..1 logical UV y (0=top, 1=bottom)
  r: number;
  g: number;
  b: number;
  radius: number; // UV width units
  intensity: number;
}

export interface AtmosphereState {
  sunsetFactor: number;
  nightFactor: number;
  skyTop: [number, number, number];
  skyMid: [number, number, number];
  skyHor: [number, number, number];
  sunScreenPos: [number, number];
  sunColor: [number, number, number];
  fgTint: [number, number, number];
  fgShadowTint: [number, number, number];
}

export interface PixelShaderCompositeParams {
  elapsed: number;
  horizonY: number;
  roadTopY: number;
  shaderEnabled: boolean;
  bloomStrength: number;
  atmo: AtmosphereState;
  headlight: {
    x: number;
    y: number;
    strength: number;
    lengthUv: number;
  };
  lights: readonly PointLight2D[];
}

const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = pos;
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}
`;

const SCENE_LIGHT_FS = `#version 300 es
precision highp float;

in vec2 vUv;
layout(location = 0) out vec4 outLit;
layout(location = 1) out vec4 outBright;

uniform sampler2D uBgAlbedo;
uniform sampler2D uBgEmissive;
uniform sampler2D uFgAlbedo;
uniform sampler2D uFgEmissive;

uniform vec2 uRes;
uniform float uTime;
uniform float uHorizonY;
uniform float uSidewalkY;
uniform float uShaderEnabled;
uniform float uNightFactor;
uniform float uSunsetFactor;

uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyHorizon;
uniform vec3 uSunColor;
uniform vec3 uFgTint;
uniform vec3 uFgShadowTint;
uniform vec2 uSunScreenPos;

uniform vec4 uHeadlight;

uniform int uLightCount;
uniform vec4 uLightPosRad[16];
uniform vec4 uLightColor[16];

uint pcgHash(uint v) {
  uint state = v * 747796405u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

float hash21u(uvec2 p) {
  uint h = pcgHash(p.x ^ pcgHash(p.y * 1664525u + 1013904223u));
  return float(h) * (1.0 / 4294967295.0);
}

vec3 computeSky(vec2 uv) {
  float h = clamp(uv.y / max(0.05, uHorizonY), 0.0, 1.0);
  float hQ = floor(h * 40.0) / 40.0;
  float hm = mix(h, hQ, 0.45);

  vec3 col = mix(uSkyTop, uSkyMid, smoothstep(0.0, 0.58, hm));
  col = mix(col, uSkyHorizon, smoothstep(0.46, 1.0, hm));

  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
  float dOrb = length((uv - uSunScreenPos) * aspect);
  float orbRad = mix(0.044, 0.032, uNightFactor);
  float orbDisc = 1.0 - smoothstep(orbRad * 0.88, orbRad * 1.04, dOrb);

  if (uNightFactor > 0.55) {
    float dCut = length((uv - (uSunScreenPos + vec2(0.014 / aspect.x, -0.008))) * aspect);
    float cutMask = 1.0 - smoothstep(orbRad * 0.78, orbRad * 0.94, dCut);
    orbDisc = clamp(orbDisc - cutMask * 0.82, 0.0, 1.0);
  }

  float orbHalo = exp(-dOrb * mix(4.6, 7.2, uNightFactor)) * mix(0.45, 0.22, uNightFactor);
  vec3 orbCol = mix(vec3(1.0, 0.97, 0.86), vec3(1.0, 0.72, 0.42), uSunsetFactor);
  orbCol = mix(orbCol, vec3(0.88, 0.94, 1.0), uNightFactor);

  if (uShaderEnabled > 0.5) {
    col += orbCol * orbHalo + orbCol * orbDisc * 1.05;
  } else {
    col += orbCol * orbDisc * 0.92;
  }

  if (uNightFactor > 0.22 && h < 0.78) {
    uvec2 pxCoord = uvec2(floor(uv * uRes));
    float rnd = hash21u(pxCoord);
    if (rnd > 0.9978) {
      float phase = hash21u(pxCoord + uvec2(91u, 37u));
      float twinkle = 0.52 + 0.48 * sin(uTime * (1.6 + phase * 3.0) + phase * 62.83);
      float fade = smoothstep(0.78, 0.08, h) * smoothstep(0.22, 0.78, uNightFactor);
      float tier = rnd > 0.9992 ? 0.95 : 0.48;
      vec3 starCol = phase > 0.68 ? vec3(1.0, 0.95, 0.84) : vec3(0.82, 0.91, 1.0);
      col += starCol * twinkle * fade * tier;
    }
  }
  return col;
}

vec3 sampleBackground(vec2 pxUv, out vec3 bgBright) {
  vec3 sky = computeSky(pxUv);
  bgBright = vec3(0.0);

  if (uShaderEnabled > 0.5) {
    vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
    float dOrb = length((pxUv - uSunScreenPos) * aspect);
    vec3 orbCol = mix(vec3(1.0, 0.95, 0.78), vec3(1.0, 0.68, 0.36), uSunsetFactor);
    orbCol = mix(orbCol, vec3(0.84, 0.92, 1.0), uNightFactor);
    bgBright += orbCol * exp(-dOrb * 9.0) * mix(0.45, 0.22, uNightFactor);
  }

  vec4 bgAlb = texture(uBgAlbedo, pxUv);
  if (bgAlb.a > 0.5) {
    vec4 bgEmi = texture(uBgEmissive, pxUv);
    vec3 tinted = bgAlb.rgb * mix(uFgTint, vec3(1.0), 0.18);
    float distHaze = smoothstep(uHorizonY * 0.25, uHorizonY, pxUv.y) * mix(0.32, 0.46, uSunsetFactor);
    tinted = mix(tinted, uSkyHorizon, distHaze * (1.0 - uNightFactor * 0.45));

    float emPow = mix(0.0, 0.95, clamp(uNightFactor * 1.1 + uSunsetFactor * 0.35, 0.0, 1.0));
    vec3 emAdd = bgEmi.rgb * bgEmi.a * emPow;
    sky = tinted + emAdd;
    bgBright += emAdd * 0.75;
  }
  return sky;
}

vec3 computeMidBayWater(vec2 pxUv, out vec3 waterBright) {
  waterBright = vec3(0.0);
  float depth = clamp((pxUv.y - uHorizonY) / max(0.02, uSidewalkY - uHorizonY), 0.0, 1.0);
  float rowIdx = floor((pxUv.y - uHorizonY) * uRes.y);

  vec3 shallowDay = vec3(0.28, 0.67, 0.78);
  vec3 deepDay    = vec3(0.18, 0.50, 0.68);

  vec3 shallowSun = vec3(0.68, 0.52, 0.54);
  vec3 deepSun    = vec3(0.34, 0.32, 0.48);

  vec3 shallowNgt = vec3(0.09, 0.19, 0.34);
  vec3 deepNgt    = vec3(0.05, 0.11, 0.22);

  vec3 shallow = mix(shallowDay, shallowSun, uSunsetFactor);
  shallow = mix(shallow, shallowNgt, uNightFactor);
  vec3 deep = mix(deepDay, deepSun, uSunsetFactor);
  deep = mix(deep, deepNgt, uNightFactor);

  vec3 baseWater = mix(shallow, deep, smoothstep(0.0, 0.85, depth));

  if (uShaderEnabled < 0.5) {
    float simpleWave = step(0.82, sin(pxUv.x * 46.0 + rowIdx * 1.1 + uTime * 1.6) * 0.5 + 0.5);
    return baseWater + vec3(0.08, 0.11, 0.14) * simpleWave * (1.0 - uNightFactor * 0.6);
  }

  float waveAmp = 0.0015 + depth * 0.0045;
  float rip = sin(pxUv.x * (24.0 + depth * 20.0) + uTime * 1.8 + rowIdx * 0.9) * 0.65
            + cos(pxUv.x * 42.0 - uTime * 1.2 + rowIdx * 1.5) * 0.35;
  float ripPx = floor(rip * waveAmp * uRes.x + 0.5) / uRes.x;

  float refY = clamp(uHorizonY - (pxUv.y - uHorizonY) * 0.85 - 0.002, 0.01, uHorizonY - 0.002);
  vec2 refUv = vec2(clamp(pxUv.x + ripPx, 0.002, 0.998), refY);
  vec2 refPxUv = (floor(refUv * uRes) + 0.5) / uRes;

  vec3 dummyBright;
  vec3 reflCol = sampleBackground(refPxUv, dummyBright);
  float reflWeight = mix(0.46, 0.22, depth);
  vec3 col = mix(baseWater, reflCol, reflWeight);

  vec4 refBgEmi = texture(uBgEmissive, refPxUv);
  float emPow = clamp(uNightFactor * 1.05 + uSunsetFactor * 0.35, 0.0, 1.0);
  if (refBgEmi.a > 0.05 && emPow > 0.05) {
    float shimmer = 0.65 + 0.35 * sin(rowIdx * 1.9 + uTime * 3.2);
    vec3 streak = refBgEmi.rgb * refBgEmi.a * emPow * shimmer * 0.72;
    col += streak;
    waterBright += streak * 0.65;
  }

  float dxSun = abs(pxUv.x - uSunScreenPos.x);
  float colWidth = 0.045 + depth * 0.095;
  float glitterMask = smoothstep(colWidth, 0.0, dxSun);
  float spark = step(0.68, sin(pxUv.x * 130.0 + uTime * 2.2 + rowIdx * 2.3) * 0.5 + 0.5)
              * step(0.55, cos(pxUv.x * 68.0 - uTime * 1.5 + rowIdx * 1.4) * 0.5 + 0.5);
  vec3 glintCol = mix(vec3(1.0, 0.98, 0.90), vec3(1.0, 0.78, 0.46), uSunsetFactor);
  glintCol = mix(glintCol, vec3(0.78, 0.90, 1.0), uNightFactor);
  float glintAmt = glitterMask * spark * mix(0.72, 0.44, uNightFactor);
  col += glintCol * glintAmt;
  waterBright += glintCol * glintAmt * 0.65;

  float crest = step(0.87, sin(pxUv.x * (36.0 + depth * 18.0) - uTime * 1.1 + rowIdx * 2.7) * 0.5 + 0.5)
              * step(0.5, fract(rowIdx * 0.33));
  vec3 crestCol = mix(vec3(0.78, 0.94, 0.98), vec3(0.96, 0.76, 0.62), uSunsetFactor);
  crestCol = mix(crestCol, vec3(0.32, 0.46, 0.68), uNightFactor);
  col = mix(col, crestCol, crest * 0.22);

  float horBlend = exp(-depth * 14.0) * 0.42;
  col = mix(col, uSkyHorizon, horBlend);

  return col;
}

vec3 lightForeground(vec2 pxUv, vec4 alb, vec4 emi, out vec3 fgBright) {
  fgBright = vec3(0.0);

  if (uShaderEnabled < 0.5) {
    vec3 flatDay = mix(vec3(1.0), vec3(0.96, 0.85, 0.76), uSunsetFactor * 0.45);
    flatDay = mix(flatDay, vec3(0.46, 0.54, 0.72), uNightFactor * 0.80);
    float emPow = clamp(uNightFactor * 0.95 + uSunsetFactor * 0.35, 0.0, 1.0);
    return mix(alb.rgb * flatDay, max(alb.rgb * flatDay, emi.rgb * 0.95), emi.a * emPow * 0.75);
  }

  float heightGrad = clamp(1.0 - pxUv.y, 0.0, 1.0);
  vec3 envLight = mix(uFgShadowTint, uFgTint, smoothstep(0.05, 0.78, heightGrad));

  float lum = dot(alb.rgb, vec3(0.299, 0.587, 0.114));
  if (uSunsetFactor > 0.05) {
    float warmCatch = smoothstep(0.48, 0.92, lum) * uSunsetFactor * (1.0 - uNightFactor * 0.8);
    envLight += vec3(0.16, 0.06, -0.02) * warmCatch;
  }

  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
  vec3 pointAccum = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    if (i >= uLightCount) break;
    vec2 lp = uLightPosRad[i].xy;
    float rad = uLightPosRad[i].z;
    float inten = uLightPosRad[i].w;
    vec2 diff = (pxUv - lp) * aspect;
    float dist = length(vec2(diff.x * 0.86, diff.y * 1.12));
    if (dist < rad) {
      float att = pow(clamp(1.0 - dist / rad, 0.0, 1.0), 1.85);
      float stepped = mix(att, floor(att * 7.0 + 0.5) / 7.0, 0.35);
      pointAccum += uLightColor[i].rgb * (stepped * inten);
    }
  }

  if (uHeadlight.z > 0.02) {
    vec2 dH = (pxUv - uHeadlight.xy) * aspect;
    if (dH.x > 0.0 && dH.x < uHeadlight.w) {
      float tAlong = dH.x / uHeadlight.w;
      float halfSpread = 0.014 + tAlong * 0.085;
      float dVert = abs(dH.y - tAlong * 0.028);
      if (dVert < halfSpread) {
        float edgeFade = smoothstep(halfSpread, halfSpread * 0.25, dVert);
        float lenFade = pow(1.0 - tAlong, 1.65);
        float beam = edgeFade * lenFade;
        beam = mix(beam, floor(beam * 5.0 + 0.5) / 5.0, 0.38);
        pointAccum += vec3(1.0, 0.90, 0.62) * beam * uHeadlight.z * 0.72;
      }
    }
  }

  vec3 lit = alb.rgb * (envLight + pointAccum);

  float emPow = mix(0.06, 1.05, clamp(uNightFactor * 1.08 + uSunsetFactor * 0.42, 0.0, 1.0));
  if (emi.a > 0.01) {
    float eWeight = emi.a * emPow;
    vec3 warmInterior = mix(alb.rgb * 1.35 + emi.rgb * 0.45, emi.rgb * 1.08, 0.55);
    lit = mix(lit, max(lit, warmInterior), clamp(eWeight, 0.0, 1.0));
    fgBright = emi.rgb * emi.a * emPow * 0.92;
  }

  return lit;
}

void main() {
  vec2 sceneUv = vec2(vUv.x, 1.0 - vUv.y);
  vec2 pxUv = (floor(sceneUv * uRes) + 0.5) / uRes;

  vec4 fgAlb = texture(uFgAlbedo, pxUv);
  vec4 fgEmi = texture(uFgEmissive, pxUv);

  vec3 col;
  vec3 bright = vec3(0.0);

  if (fgAlb.a > 0.5) {
    col = lightForeground(pxUv, fgAlb, fgEmi, bright);
  } else if (pxUv.y >= uHorizonY) {
    col = computeMidBayWater(pxUv, bright);
  } else {
    col = sampleBackground(pxUv, bright);
  }

  if (uShaderEnabled > 0.5 && uSunsetFactor > 0.08 && fgAlb.a < 0.5 && pxUv.y < uSidewalkY) {
    float ray = pow(max(0.0, sin(pxUv.x * 4.5 + pxUv.y * 2.0 - uTime * 0.04) * 0.5 + 0.5), 4.0);
    col += uSunColor * ray * uSunsetFactor * (1.0 - uNightFactor) * 0.06;
  }

  outLit = vec4(col, 1.0);
  outBright = vec4(bright, 1.0);
}
`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uDir;

void main() {
  const float w[5] = float[](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  vec3 sum = texture(uTex, vUv).rgb * w[0];
  for (int i = 1; i < 5; i++) {
    vec2 off = uDir * float(i) * 1.45;
    sum += texture(uTex, clamp(vUv + off, 0.002, 0.998)).rgb * w[i];
    sum += texture(uTex, clamp(vUv - off, 0.002, 0.998)).rgb * w[i];
  }
  outColor = vec4(sum, 1.0);
}
`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uLitTex;
uniform sampler2D uBloomTex;
uniform vec2 uLogRes;
uniform float uBloomStrength;
uniform float uShaderEnabled;
uniform float uSunsetFactor;
uniform float uNightFactor;

vec2 sharpPixelUv(vec2 uv, vec2 texSize) {
  vec2 texel = uv * texSize;
  vec2 seam = floor(texel + 0.5);
  vec2 dudv = max(fwidth(texel), vec2(1e-4));
  vec2 offset = clamp((texel - seam) / dudv, -0.5, 0.5);
  return (seam + offset) / texSize;
}

vec3 softFilmic(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec2 sUv = sharpPixelUv(vUv, uLogRes);
  vec3 base = texture(uLitTex, sUv).rgb;
  vec3 bloom = texture(uBloomTex, vUv).rgb * uBloomStrength * uShaderEnabled;
  vec3 col = base + bloom;

  if (uShaderEnabled > 0.5) {
    col = mix(col, softFilmic(col * 1.08), 0.36);
    vec3 balance = mix(vec3(1.01, 1.00, 0.99), vec3(1.04, 0.98, 0.94), uSunsetFactor);
    balance = mix(balance, vec3(0.97, 0.99, 1.03), uNightFactor);
    col *= balance;
  }

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerp3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

export function computeAtmosphere(tod: number): AtmosphereState {
  const t = ((tod % 1) + 1) % 1;
  const sunsetPeak = Math.exp(-Math.pow((t - 0.5) / 0.14, 2));
  const dawnPeak = Math.exp(-Math.pow((t - 0.04) / 0.08, 2)) * 0.48;
  const sunsetFactor = Math.min(1, sunsetPeak + dawnPeak);

  const nightRise = Math.max(0, Math.min(1, (t - 0.56) / 0.2));
  const nightFall = Math.max(0, Math.min(1, (0.07 - t) / 0.07));
  const nightFactor = Math.max(nightRise, nightFall);

  const dayTop: [number, number, number] = [0.27, 0.62, 0.9];
  const dayMid: [number, number, number] = [0.55, 0.81, 0.96];
  const dayHor: [number, number, number] = [0.89, 0.95, 0.98];

  const sunTop: [number, number, number] = [0.27, 0.34, 0.6];
  const sunMid: [number, number, number] = [0.88, 0.56, 0.48];
  const sunHor: [number, number, number] = [1.0, 0.82, 0.56];

  const ngtTop: [number, number, number] = [0.05, 0.09, 0.2];
  const ngtMid: [number, number, number] = [0.09, 0.15, 0.3];
  const ngtHor: [number, number, number] = [0.16, 0.25, 0.43];

  let skyTop = lerp3(dayTop, sunTop, sunsetFactor);
  let skyMid = lerp3(dayMid, sunMid, sunsetFactor);
  let skyHor = lerp3(dayHor, sunHor, sunsetFactor);
  skyTop = lerp3(skyTop, ngtTop, nightFactor);
  skyMid = lerp3(skyMid, ngtMid, nightFactor);
  skyHor = lerp3(skyHor, ngtHor, nightFactor);

  const sunAngle = (t - 0.06) * Math.PI * 1.45;
  const sunScreenX = lerp(0.16, 0.84, (t * 1.2) % 1);
  const sunScreenY =
    nightFactor > 0.55
      ? 0.12 + Math.sin(t * 5.0) * 0.02
      : Math.max(
          0.11,
          0.46 - Math.sin(Math.max(0.05, Math.min(Math.PI - 0.05, sunAngle))) * 0.33,
        );

  let sunColor = lerp3([1.0, 0.98, 0.9], [1.0, 0.72, 0.44], sunsetFactor);
  sunColor = lerp3(sunColor, [0.58, 0.72, 0.96], nightFactor);

  let fgTint = lerp3([1.03, 1.02, 0.99], [1.04, 0.84, 0.74], sunsetFactor);
  fgTint = lerp3(fgTint, [0.36, 0.44, 0.64], nightFactor);

  let fgShadowTint = lerp3([0.88, 0.92, 0.98], [0.76, 0.62, 0.72], sunsetFactor);
  fgShadowTint = lerp3(fgShadowTint, [0.24, 0.32, 0.5], nightFactor);

  return {
    sunsetFactor,
    nightFactor,
    skyTop,
    skyMid,
    skyHor,
    sunScreenPos: [sunScreenX, sunScreenY],
    sunColor,
    fgTint,
    fgShadowTint,
  };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

let cachedAtlasPromise: Promise<LoadedPixelAtlas> | null = null;

export function loadOptionAAtlas(baseUrl = '/assets/lab-a'): Promise<LoadedPixelAtlas> {
  if (cachedAtlasPromise) return cachedAtlasPromise;
  const base = baseUrl.replace(/\/+$/, '');
  cachedAtlasPromise = (async () => {
    const res = await fetch(`${base}/manifest.json`);
    if (!res.ok) throw new Error(`Option A atlas HTTP ${res.status}`);
    const manifest = (await res.json()) as AtlasManifest;
    const [sa, se, ta, te] = await Promise.all([
      loadImage(`${base}/sprites.png`),
      loadImage(`${base}/sprites_emissive.png`),
      loadImage(`${base}/tiles.png`),
      loadImage(`${base}/tiles_emissive.png`),
    ]);
    return {
      manifest,
      sheets: {
        sprites: { albedo: sa, emissive: se },
        tiles: { albedo: ta, emissive: te },
      },
    };
  })().catch((err) => {
    cachedAtlasPromise = null;
    throw err;
  });
  return cachedAtlasPromise;
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('Unable to create WebGL shader');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh) || 'unknown shader compile error';
    gl.deleteShader(sh);
    throw new Error(info);
  }
  return sh;
}

function createProgram(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const prog = gl.createProgram();
  if (!prog) throw new Error('Unable to create WebGL program');
  const v = compileShader(gl, gl.VERTEX_SHADER, vs);
  const f = compileShader(gl, gl.FRAGMENT_SHADER, fs);
  gl.attachShader(prog, v);
  gl.attachShader(prog, f);
  gl.linkProgram(prog);
  gl.deleteShader(v);
  gl.deleteShader(f);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || 'unknown link error';
    gl.deleteProgram(prog);
    throw new Error(info);
  }
  return prog;
}

interface GlPipeline {
  gl: WebGL2RenderingContext;
  sceneProg: WebGLProgram;
  blurProg: WebGLProgram;
  compProg: WebGLProgram;
  vao: WebGLVertexArrayObject;
  texBgAlb: WebGLTexture;
  texBgEmi: WebGLTexture;
  texFgAlb: WebGLTexture;
  texFgEmi: WebGLTexture;
  litFbo: WebGLFramebuffer;
  texLit: WebGLTexture;
  texBright: WebGLTexture;
  blurFboA: WebGLFramebuffer;
  texBlurA: WebGLTexture;
  blurFboB: WebGLFramebuffer;
  texBlurB: WebGLTexture;
  sceneLoc: Record<string, WebGLUniformLocation | null>;
  blurLoc: Record<string, WebGLUniformLocation | null>;
  compLoc: Record<string, WebGLUniformLocation | null>;
}

const SCENE_UNIFORMS = [
  'uBgAlbedo',
  'uBgEmissive',
  'uFgAlbedo',
  'uFgEmissive',
  'uRes',
  'uTime',
  'uHorizonY',
  'uSidewalkY',
  'uShaderEnabled',
  'uNightFactor',
  'uSunsetFactor',
  'uSkyTop',
  'uSkyMid',
  'uSkyHorizon',
  'uSunColor',
  'uFgTint',
  'uFgShadowTint',
  'uSunScreenPos',
  'uHeadlight',
  'uLightCount',
  'uLightPosRad',
  'uLightColor',
] as const;

const BLUR_UNIFORMS = ['uTex', 'uDir'] as const;

const COMP_UNIFORMS = [
  'uLitTex',
  'uBloomTex',
  'uLogRes',
  'uBloomStrength',
  'uShaderEnabled',
  'uSunsetFactor',
  'uNightFactor',
] as const;

function rgbCss(c: [number, number, number]): string {
  return `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;
}

export class PixelRoadEngine {
  readonly canvas: HTMLCanvasElement;
  private glPipe: GlPipeline | null = null;
  private fallback2d: CanvasRenderingContext2D | null = null;
  private contextLost = false;

  private atlas: LoadedPixelAtlas | null = null;
  private outlineCache = new Map<string, HTMLCanvasElement>();
  private ready = false;
  private disposed = false;

  logW = 620;
  logH = 170;
  private dispW = 620;
  private dispH = 170;

  readonly bgAlbCv: HTMLCanvasElement;
  readonly bgEmiCv: HTMLCanvasElement;
  readonly fgAlbCv: HTMLCanvasElement;
  readonly fgEmiCv: HTMLCanvasElement;
  readonly bgAlbCtx: CanvasRenderingContext2D;
  readonly bgEmiCtx: CanvasRenderingContext2D;
  readonly fgAlbCtx: CanvasRenderingContext2D;
  readonly fgEmiCtx: CanvasRenderingContext2D;

  private readonly posRadData = new Float32Array(16 * 4);
  private readonly colData = new Float32Array(16 * 4);

  private readonly onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private readonly onContextRestored = () => {
    this.contextLost = false;
    this.initWebGL();
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.bgAlbCv = document.createElement('canvas');
    this.bgEmiCv = document.createElement('canvas');
    this.fgAlbCv = document.createElement('canvas');
    this.fgEmiCv = document.createElement('canvas');
    this.bgAlbCtx = this.bgAlbCv.getContext('2d', { willReadFrequently: false })!;
    this.bgEmiCtx = this.bgEmiCv.getContext('2d', { willReadFrequently: false })!;
    this.fgAlbCtx = this.fgAlbCv.getContext('2d', { willReadFrequently: false })!;
    this.fgEmiCtx = this.fgEmiCv.getContext('2d', { willReadFrequently: false })!;

    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);

    if (!this.initWebGL()) {
      this.fallback2d = canvas.getContext('2d', { alpha: false });
    }
    this.configureLogicalSize(this.logW, this.logH);
  }

  private createTex(gl: WebGL2RenderingContext, filter: number): WebGLTexture {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private initWebGL(): boolean {
    try {
      const gl = this.canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        powerPreference: 'low-power',
        preserveDrawingBuffer: false,
      });
      if (!gl) return false;

      const sceneProg = createProgram(gl, FULLSCREEN_VS, SCENE_LIGHT_FS);
      const blurProg = createProgram(gl, FULLSCREEN_VS, BLUR_FS);
      const compProg = createProgram(gl, FULLSCREEN_VS, COMPOSITE_FS);
      const vao = gl.createVertexArray()!;

      const sceneLoc: Record<string, WebGLUniformLocation | null> = {};
      for (const name of SCENE_UNIFORMS) sceneLoc[name] = gl.getUniformLocation(sceneProg, name);
      const blurLoc: Record<string, WebGLUniformLocation | null> = {};
      for (const name of BLUR_UNIFORMS) blurLoc[name] = gl.getUniformLocation(blurProg, name);
      const compLoc: Record<string, WebGLUniformLocation | null> = {};
      for (const name of COMP_UNIFORMS) compLoc[name] = gl.getUniformLocation(compProg, name);

      this.glPipe = {
        gl,
        sceneProg,
        blurProg,
        compProg,
        vao,
        texBgAlb: this.createTex(gl, gl.NEAREST),
        texBgEmi: this.createTex(gl, gl.NEAREST),
        texFgAlb: this.createTex(gl, gl.NEAREST),
        texFgEmi: this.createTex(gl, gl.NEAREST),
        texLit: this.createTex(gl, gl.LINEAR),
        texBright: this.createTex(gl, gl.LINEAR),
        litFbo: gl.createFramebuffer()!,
        texBlurA: this.createTex(gl, gl.LINEAR),
        blurFboA: gl.createFramebuffer()!,
        texBlurB: this.createTex(gl, gl.LINEAR),
        blurFboB: gl.createFramebuffer()!,
        sceneLoc,
        blurLoc,
        compLoc,
      };
      this.allocateGlTargets(this.logW, this.logH);
      return true;
    } catch {
      this.glPipe = null;
      return false;
    }
  }

  private allocateGlTargets(w: number, h: number): void {
    const p = this.glPipe;
    if (!p) return;
    const { gl } = p;

    gl.bindTexture(gl.TEXTURE_2D, p.texLit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindTexture(gl.TEXTURE_2D, p.texBright);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, p.litFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, p.texLit, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, p.texBright, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);

    const bw = Math.max(64, Math.floor(w / 2));
    const bh = Math.max(32, Math.floor(h / 2));

    gl.bindTexture(gl.TEXTURE_2D, p.texBlurA);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, p.blurFboA);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, p.texBlurA, 0);

    gl.bindTexture(gl.TEXTURE_2D, p.texBlurB);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, p.blurFboB);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, p.texBlurB, 0);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  configureLogicalSize(w: number, h: number): void {
    if (
      this.logW === w &&
      this.logH === h &&
      this.fgAlbCv.width === w &&
      this.fgAlbCv.height === h
    ) {
      return;
    }
    this.logW = w;
    this.logH = h;
    for (const cv of [this.bgAlbCv, this.bgEmiCv, this.fgAlbCv, this.fgEmiCv]) {
      cv.width = w;
      cv.height = h;
    }
    for (const ctx of [this.bgAlbCtx, this.bgEmiCtx, this.fgAlbCtx, this.fgEmiCtx]) {
      ctx.imageSmoothingEnabled = false;
    }
    this.allocateGlTargets(w, h);
  }

  async load(baseUrl = '/assets/lab-a'): Promise<boolean> {
    try {
      this.atlas = await loadOptionAAtlas(baseUrl);
      this.ready = true;
      return true;
    } catch {
      return false;
    }
  }

  isReady(): boolean {
    return this.ready && !this.disposed && !this.contextLost;
  }

  hasWebGL2(): boolean {
    return this.glPipe !== null && !this.contextLost;
  }

  getEntry(key: string): AtlasEntry | null {
    return this.atlas?.manifest.entries[key] ?? null;
  }

  prepareFrame(logW: number, logH: number, dispW: number, dispH: number): void {
    this.dispW = Math.max(1, dispW);
    this.dispH = Math.max(1, dispH);
    if (this.canvas.width !== this.dispW || this.canvas.height !== this.dispH) {
      this.canvas.width = this.dispW;
      this.canvas.height = this.dispH;
    }
    this.configureLogicalSize(logW, logH);
    this.bgAlbCtx.clearRect(0, 0, this.logW, this.logH);
    this.bgEmiCtx.clearRect(0, 0, this.logW, this.logH);
    this.fgAlbCtx.clearRect(0, 0, this.logW, this.logH);
    this.fgEmiCtx.clearRect(0, 0, this.logW, this.logH);
  }

  stampBg(key: string, dx: number, dy: number): void {
    this.stampInto(this.bgAlbCtx, this.bgEmiCtx, key, dx, dy);
  }

  stampFg(key: string, dx: number, dy: number): void {
    this.stampInto(this.fgAlbCtx, this.fgEmiCtx, key, dx, dy);
  }

  /**
   * Stamps a foreground hero sprite with a cached 1px solid dark-ink pixel outline
   * so the protagonist & vehicle silhouette pops crisply against detailed shopfronts
   * with zero per-frame pixel-scan overhead.
   */
  stampFgOutlined(key: string, dx: number, dy: number, outlineHex = '#141E2E'): void {
    if (!this.atlas) return;
    const e = this.atlas.manifest.entries[key];
    if (!e) return;
    const pair = this.atlas.sheets[e.sheet];
    const cacheKey = `${key}|${outlineHex}`;
    let outlined = this.outlineCache.get(cacheKey);
    if (!outlined) {
      outlined = document.createElement('canvas');
      outlined.width = e.w + 2;
      outlined.height = e.h + 2;
      const octx = outlined.getContext('2d', { willReadFrequently: true });
      if (octx) {
        octx.imageSmoothingEnabled = false;
        octx.drawImage(pair.albedo, e.x, e.y, e.w, e.h, 1, 1, e.w, e.h);
        const img = octx.getImageData(0, 0, outlined.width, outlined.height);
        const src = img.data;
        const w = outlined.width;
        const h = outlined.height;
        const r = parseInt(outlineHex.slice(1, 3), 16) || 20;
        const g = parseInt(outlineHex.slice(3, 5), 16) || 30;
        const b = parseInt(outlineHex.slice(5, 7), 16) || 46;
        const out = new Uint8ClampedArray(src);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            if (src[idx + 3] > 128) continue;
            const hasNeighbor =
              (x > 0 && src[idx - 4 + 3] > 128) ||
              (x < w - 1 && src[idx + 4 + 3] > 128) ||
              (y > 0 && src[idx - w * 4 + 3] > 128) ||
              (y < h - 1 && src[idx + w * 4 + 3] > 128);
            if (hasNeighbor) {
              out[idx] = r;
              out[idx + 1] = g;
              out[idx + 2] = b;
              out[idx + 3] = 255;
            }
          }
        }
        img.data.set(out);
        octx.putImageData(img, 0, 0);
      }
      this.outlineCache.set(cacheKey, outlined);
    }
    const rx = Math.round(dx - e.anchorX);
    const ry = Math.round(dy - e.anchorY);
    this.fgAlbCtx.drawImage(outlined, rx - 1, ry - 1);
    this.fgEmiCtx.drawImage(pair.emissive, e.x, e.y, e.w, e.h, rx, ry, e.w, e.h);
  }

  private stampInto(
    albCtx: CanvasRenderingContext2D,
    emiCtx: CanvasRenderingContext2D,
    key: string,
    dx: number,
    dy: number,
  ): void {
    if (!this.atlas) return;
    const e = this.atlas.manifest.entries[key];
    if (!e) return;
    const pair = this.atlas.sheets[e.sheet];
    const rx = Math.round(dx - e.anchorX);
    const ry = Math.round(dy - e.anchorY);
    albCtx.drawImage(pair.albedo, e.x, e.y, e.w, e.h, rx, ry, e.w, e.h);
    emiCtx.drawImage(pair.emissive, e.x, e.y, e.w, e.h, rx, ry, e.w, e.h);
  }

  composite(params: PixelShaderCompositeParams): void {
    if (this.disposed || this.contextLost) return;
    const p = this.glPipe;
    if (!p) {
      this.compositeFallback2d(params);
      return;
    }

    const { gl, sceneLoc, blurLoc, compLoc } = p;
    const { atmo, horizonY, roadTopY, shaderEnabled, bloomStrength, headlight, lights, elapsed } =
      params;

    gl.bindVertexArray(p.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, p.texBgAlb);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.bgAlbCv);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, p.texBgEmi);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.bgEmiCv);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, p.texFgAlb);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.fgAlbCv);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, p.texFgEmi);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.fgEmiCv);

    // Pass 1: Scene Light + Mid-Bay Water -> litFbo
    gl.bindFramebuffer(gl.FRAMEBUFFER, p.litFbo);
    gl.viewport(0, 0, this.logW, this.logH);
    gl.useProgram(p.sceneProg);

    gl.uniform1i(sceneLoc.uBgAlbedo, 0);
    gl.uniform1i(sceneLoc.uBgEmissive, 1);
    gl.uniform1i(sceneLoc.uFgAlbedo, 2);
    gl.uniform1i(sceneLoc.uFgEmissive, 3);
    gl.uniform2f(sceneLoc.uRes, this.logW, this.logH);
    gl.uniform1f(sceneLoc.uTime, elapsed);
    gl.uniform1f(sceneLoc.uHorizonY, horizonY / this.logH);
    gl.uniform1f(sceneLoc.uSidewalkY, roadTopY / this.logH);
    gl.uniform1f(sceneLoc.uShaderEnabled, shaderEnabled ? 1.0 : 0.0);
    gl.uniform1f(sceneLoc.uNightFactor, atmo.nightFactor);
    gl.uniform1f(sceneLoc.uSunsetFactor, atmo.sunsetFactor);

    gl.uniform3fv(sceneLoc.uSkyTop, atmo.skyTop);
    gl.uniform3fv(sceneLoc.uSkyMid, atmo.skyMid);
    gl.uniform3fv(sceneLoc.uSkyHorizon, atmo.skyHor);
    gl.uniform3fv(sceneLoc.uSunColor, atmo.sunColor);
    gl.uniform3fv(sceneLoc.uFgTint, atmo.fgTint);
    gl.uniform3fv(sceneLoc.uFgShadowTint, atmo.fgShadowTint);
    gl.uniform2fv(sceneLoc.uSunScreenPos, atmo.sunScreenPos);

    gl.uniform4f(
      sceneLoc.uHeadlight,
      headlight.x / this.logW,
      headlight.y / this.logH,
      headlight.strength,
      headlight.lengthUv,
    );

    const count = Math.min(16, lights.length);
    for (let i = 0; i < count; i++) {
      const l = lights[i];
      this.posRadData[i * 4] = l.x;
      this.posRadData[i * 4 + 1] = l.y;
      this.posRadData[i * 4 + 2] = l.radius;
      this.posRadData[i * 4 + 3] = l.intensity;
      this.colData[i * 4] = l.r;
      this.colData[i * 4 + 1] = l.g;
      this.colData[i * 4 + 2] = l.b;
      this.colData[i * 4 + 3] = 1.0;
    }
    gl.uniform1i(sceneLoc.uLightCount, count);
    gl.uniform4fv(sceneLoc.uLightPosRad, this.posRadData);
    gl.uniform4fv(sceneLoc.uLightColor, this.colData);

    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Pass 2 & 3: Separable Selective Bloom (skip blur passes if shader or bloom is 0!)
    if (shaderEnabled && bloomStrength > 0.005) {
      const bw = Math.max(64, Math.floor(this.logW / 2));
      const bh = Math.max(32, Math.floor(this.logH / 2));
      gl.useProgram(p.blurProg);
      gl.uniform1i(blurLoc.uTex, 0);

      gl.bindFramebuffer(gl.FRAMEBUFFER, p.blurFboA);
      gl.viewport(0, 0, bw, bh);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, p.texBright);
      gl.uniform2f(blurLoc.uDir, 1.0 / bw, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, p.blurFboB);
      gl.bindTexture(gl.TEXTURE_2D, p.texBlurA);
      gl.uniform2f(blurLoc.uDir, 0.0, 1.0 / bh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, p.blurFboA);
      gl.bindTexture(gl.TEXTURE_2D, p.texBlurB);
      gl.uniform2f(blurLoc.uDir, 1.8 / bw, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, p.blurFboB);
      gl.bindTexture(gl.TEXTURE_2D, p.texBlurA);
      gl.uniform2f(blurLoc.uDir, 0.0, 1.8 / bh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // Pass 4: Sharp-Bilinear Crisp Upscale + Restrained Bloom -> Display Canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.dispW, this.dispH);
    gl.useProgram(p.compProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, p.texLit);
    gl.uniform1i(compLoc.uLitTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, p.texBlurB);
    gl.uniform1i(compLoc.uBloomTex, 1);

    gl.uniform2f(compLoc.uLogRes, this.logW, this.logH);
    gl.uniform1f(compLoc.uBloomStrength, bloomStrength);
    gl.uniform1f(compLoc.uShaderEnabled, shaderEnabled ? 1.0 : 0.0);
    gl.uniform1f(compLoc.uSunsetFactor, atmo.sunsetFactor);
    gl.uniform1f(compLoc.uNightFactor, atmo.nightFactor);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private compositeFallback2d(params: PixelShaderCompositeParams): void {
    const ctx = this.fallback2d;
    if (!ctx) return;
    const { atmo, horizonY, roadTopY } = params;
    const sx = this.dispW / this.logW;
    const sy = this.dispH / this.logH;

    const grad = ctx.createLinearGradient(0, 0, 0, horizonY * sy);
    grad.addColorStop(0, rgbCss(atmo.skyTop));
    grad.addColorStop(0.55, rgbCss(atmo.skyMid));
    grad.addColorStop(1, rgbCss(atmo.skyHor));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.dispW, Math.ceil(horizonY * sy));

    ctx.fillStyle = atmo.nightFactor > 0.5 ? '#102442' : atmo.sunsetFactor > 0.35 ? '#6e586a' : '#3588a8';
    ctx.fillRect(0, Math.floor(horizonY * sy), this.dispW, Math.ceil((roadTopY - horizonY) * sy) + 2);

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.bgAlbCv, 0, 0, this.logW, this.logH, 0, 0, this.dispW, this.dispH);
    ctx.drawImage(this.fgAlbCv, 0, 0, this.logW, this.logH, 0, 0, this.dispW, this.dispH);
    if (atmo.nightFactor > 0.2 || atmo.sunsetFactor > 0.3) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, atmo.nightFactor * 0.9 + atmo.sunsetFactor * 0.35);
      ctx.drawImage(this.fgEmiCv, 0, 0, this.logW, this.logH, 0, 0, this.dispW, this.dispH);
      ctx.restore();
    }
    void sx;
  }

  dispose(): void {
    this.disposed = true;
    this.outlineCache.clear();
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    const p = this.glPipe;
    if (!p) return;
    const { gl } = p;
    gl.deleteProgram(p.sceneProg);
    gl.deleteProgram(p.blurProg);
    gl.deleteProgram(p.compProg);
    gl.deleteVertexArray(p.vao);
    for (const t of [
      p.texBgAlb,
      p.texBgEmi,
      p.texFgAlb,
      p.texFgEmi,
      p.texLit,
      p.texBright,
      p.texBlurA,
      p.texBlurB,
    ]) {
      gl.deleteTexture(t);
    }
    for (const f of [p.litFbo, p.blurFboA, p.blurFboB]) {
      gl.deleteFramebuffer(f);
    }
    this.glPipe = null;
  }
}
