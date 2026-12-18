#!/usr/bin/env node
/**
 * Generates high-craft 16-bit sunlit coastal pixel-art hero sprites via the
 * workspace AMUX gateway configured in `.secrets/art.env` (never logs secrets).
 *
 * Outputs raw high-res PNGs into the conversation artifact directory (`amux_raw/`)
 * so `scripts/build_lab_a_assets.py` can chroma-cut, crisp-downsample, quantize
 * into the unified sunlit coastal palette, and paint surgical night emissives.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.secrets', 'art.env');
const OUT_DIR = path.resolve(
  'C:/Users/czj/.gemini/antigravity/brain/26e23d46-fa82-4dad-a0d1-acf40dfbaf41/amux_raw',
);

function loadEnv(filePath) {
  const cfg = {};
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const idx = trimmed.indexOf('=');
    cfg[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  }
  return cfg;
}

const STYLE_LOCK =
  '16-bit sunlit cozy coastal East Asian pixel art game sprite (Dave the Diver / Eastward aesthetic), crisp dark warm-espresso 1px outlines, clean solid color clusters with warm golden sunlight highlights from top-left, NO soft airbrush, NO gradients, NO anti-aliased haze, NO text, NO floor, NO ground shadow, isolated centered on a 100% flat solid pure bright magenta (#FF00FF) chroma-key background.';

const TARGETS = [
  {
    name: 'road_glass_amux.png',
    size: '1024x1024',
    prompt:
      'Strict flat 2D orthographic front elevation of a charming 3-story sunlit coastal tech-commerce boutique plaza building ("Glass Bay Plaza"): warm cream limestone architectural frame, bright sky-teal glass curtain wall windows with crisp mullions showing cozy warm office interiors, ground-floor sunlit glass atrium entrance with striped teal-and-cream café awning, neat rooftop terrace planters with small green shrubs and glass railing. Strictly straight-on front view, zero perspective tilt, ' +
      STYLE_LOCK,
  },
  {
    name: 'vehicles_microvan_amux.png',
    size: '1024x1024',
    prompt:
      'Strict 100% pure 2D side profile (flat orthographic side view, facing RIGHT, nose on right, rear on left, zero 3/4 angle!) of a cute compact coastal Asian Kei delivery microvan (Wuling / Suzuki Every proportions): sunlit warm cream-white upper body, rich coastal cobalt-teal lower body band, warm marigold-gold pinstripe, clear side cab window showing a friendly young courier driver in a terracotta cap holding the steering wheel, small wooden roof cargo rack, two distinct round black rubber wheels with silver rims resting level at the bottom. ' +
      STYLE_LOCK,
  },
  {
    name: 'vehicles_box_truck_amux.png',
    size: '1024x1024',
    prompt:
      'Strict 100% pure 2D side profile (flat orthographic side view, facing RIGHT, cab on right, cargo box on left, zero 3/4 angle!) of a compact coastal East Asian light commercial box truck (Isuzu Elf proportions): bright cobalt-teal forward-control cab with sunny window showing a young courier driver in a terracotta cap, tall rectangular sunlit warm-cream corrugated cargo box behind the cab with a crisp teal-and-marigold horizontal wave stripe, clean silver side underrun bar, two distinct round black rubber wheels with silver rims resting level at the bottom. ' +
      STYLE_LOCK,
  },
];

async function generateOne(cfg, target) {
  const outPath = path.join(OUT_DIR, target.name);
  if (fs.existsSync(outPath) && !process.argv.includes('--force')) {
    console.log(`[skip] ${target.name} already exists (pass --force to regenerate)`);
    return outPath;
  }

  const base = cfg.AMUX_BASE_URL.replace(/\/$/, '');
  const model = cfg.AMUX_IMAGE_MODEL || 'gpt-image-2.6-sunburst';
  console.log(`[gen] ${target.name} via ${model} ...`);

  const res = await fetch(`${base}/images/generations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.AMUX_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      prompt: target.prompt,
      size: target.size,
      n: 1,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status} for ${target.name}: ${errText.slice(0, 300)}`);
  }

  const json = await res.json();
  const item = json?.data?.[0];
  if (!item) {
    throw new Error(`Empty response data for ${target.name}: ${JSON.stringify(json).slice(0, 240)}`);
  }

  let buf;
  if (item.b64_json) {
    buf = Buffer.from(item.b64_json, 'base64');
  } else if (item.url) {
    const imgRes = await fetch(item.url);
    if (!imgRes.ok) throw new Error(`Failed downloading image URL: HTTP ${imgRes.status}`);
    buf = Buffer.from(await imgRes.arrayBuffer());
  } else {
    throw new Error(`Unsupported image item keys: ${Object.keys(item).join(', ')}`);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(outPath, buf);
  console.log(`[ok] ${target.name} -> ${(buf.length / 1024).toFixed(1)} KB`);
  return outPath;
}

async function main() {
  const cfg = loadEnv(ENV_PATH);
  if (!cfg.AMUX_API_KEY || !cfg.AMUX_BASE_URL) {
    throw new Error('Missing AMUX_API_KEY or AMUX_BASE_URL in .secrets/art.env');
  }
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const only = onlyArg ? onlyArg.slice('--only='.length) : null;
  const list = only ? TARGETS.filter((t) => t.name.includes(only)) : TARGETS;

  await Promise.all(list.map((t) => generateOne(cfg, t)));
  console.log('[done] All requested AMUX sprites generated.');
}

main().catch((err) => {
  console.error('[error]', err.message);
  process.exit(1);
});
