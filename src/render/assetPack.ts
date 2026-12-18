export interface SpriteSlice {
  sheet: string;
  x: number;
  y: number;
  w: number;
  h: number;
  anchorX?: number;
  anchorY?: number;
}

export interface AssetPackManifest {
  name: string;
  license: string;
  tileSize: number;
  sheets: Record<string, string>;
  sprites: Record<string, SpriteSlice>;
}

export interface AssetPackState {
  loaded: boolean;
  manifest: AssetPackManifest | null;
  sheets: Map<string, HTMLImageElement>;
}

export interface SpriteSliceEntry {
  img: HTMLImageElement;
  slice: SpriteSlice;
}

export interface AssetPackRegistry {
  load(baseUrl?: string): Promise<boolean>;
  unload(): void;
  getSlice(key: string): SpriteSliceEntry | null;
  getManifest(): AssetPackManifest | null;
  isLoaded(): boolean;
}

export interface SpriteDrawOptions {
  scale?: number;
  flipX?: boolean;
  tintColor?: string;
  tintAlpha?: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isFinitePositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function parseSpriteSlice(
  raw: unknown,
  sheets: Record<string, string>,
): SpriteSlice | null {
  if (!isPlainObject(raw)) return null;

  const { sheet, x, y, w, h, anchorX, anchorY } = raw;
  if (
    typeof sheet !== 'string' ||
    sheet.length === 0 ||
    !Object.prototype.hasOwnProperty.call(sheets, sheet)
  ) {
    return null;
  }
  if (
    !isFiniteNonNegative(x) ||
    !isFiniteNonNegative(y) ||
    !isFinitePositive(w) ||
    !isFinitePositive(h)
  ) {
    return null;
  }
  if (anchorX !== undefined && (typeof anchorX !== 'number' || !Number.isFinite(anchorX))) {
    return null;
  }
  if (anchorY !== undefined && (typeof anchorY !== 'number' || !Number.isFinite(anchorY))) {
    return null;
  }

  const slice: SpriteSlice = { sheet, x, y, w, h };
  if (anchorX !== undefined) slice.anchorX = anchorX;
  if (anchorY !== undefined) slice.anchorY = anchorY;
  return slice;
}

export function parseAssetManifest(raw: unknown): AssetPackManifest | null {
  if (!isPlainObject(raw)) return null;

  const { name, license, tileSize, sheets: rawSheets, sprites: rawSprites } = raw;
  if (typeof name !== 'string' || name.trim().length === 0) return null;
  if (typeof license !== 'string') return null;
  if (!isFinitePositive(tileSize)) return null;
  if (!isPlainObject(rawSheets) || !isPlainObject(rawSprites)) return null;

  const sheets: Record<string, string> = {};
  for (const [key, val] of Object.entries(rawSheets)) {
    if (key.length === 0 || typeof val !== 'string' || val.trim().length === 0) {
      return null;
    }
    sheets[key] = val;
  }

  const sprites: Record<string, SpriteSlice> = {};
  for (const [key, val] of Object.entries(rawSprites)) {
    if (key.length === 0) return null;
    const parsed = parseSpriteSlice(val, sheets);
    if (!parsed) return null;
    sprites[key] = parsed;
  }

  return {
    name,
    license,
    tileSize,
    sheets,
    sprites,
  };
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function createAssetPackRegistry(): AssetPackRegistry {
  const state: AssetPackState = {
    loaded: false,
    manifest: null,
    sheets: new Map(),
  };

  function reset(): void {
    state.loaded = false;
    state.manifest = null;
    state.sheets.clear();
  }

  return {
    async load(baseUrl = '/assets/pack'): Promise<boolean> {
      reset();
      if (typeof fetch !== 'function') {
        return false;
      }

      const base = baseUrl.replace(/\/+$/, '');
      try {
        const res = await fetch(`${base}/manifest.json`);
        if (!res.ok) {
          return false;
        }
        const json: unknown = await res.json();
        const manifest = parseAssetManifest(json);
        if (!manifest) {
          return false;
        }

        const sheetEntries = Object.entries(manifest.sheets);
        const loadedSheets = await Promise.all(
          sheetEntries.map(async ([id, relPath]) => {
            const cleanPath = relPath.replace(/^\/+/, '');
            const img = await loadImage(`${base}/${cleanPath}`);
            return [id, img] as const;
          }),
        );

        for (const [id, img] of loadedSheets) {
          if (!img) {
            reset();
            return false;
          }
          state.sheets.set(id, img);
        }

        state.manifest = manifest;
        state.loaded = true;
        return true;
      } catch {
        reset();
        return false;
      }
    },

    unload(): void {
      reset();
    },

    getSlice(key: string): SpriteSliceEntry | null {
      if (!state.loaded || !state.manifest) {
        return null;
      }
      if (!Object.prototype.hasOwnProperty.call(state.manifest.sprites, key)) {
        return null;
      }
      const slice = state.manifest.sprites[key];
      const img = state.sheets.get(slice.sheet);
      if (!img) {
        return null;
      }
      return { img, slice };
    },

    getManifest(): AssetPackManifest | null {
      return state.manifest;
    },

    isLoaded(): boolean {
      return state.loaded;
    },
  };
}

export function drawSpriteSlice(
  ctx: CanvasRenderingContext2D,
  entry: SpriteSliceEntry,
  x: number,
  y: number,
  scale = 1,
): void {
  drawTintedSpriteSlice(ctx, entry, x, y, { scale });
}

let tintCanvas: HTMLCanvasElement | null = null;
let tintCtx: CanvasRenderingContext2D | null = null;

/**
 * Draws a crisp nearest-neighbor sprite slice with optional horizontal flip
 * and day/dusk/night ambient color tinting strictly masked to opaque pixels.
 */
export function drawTintedSpriteSlice(
  ctx: CanvasRenderingContext2D,
  entry: SpriteSliceEntry,
  x: number,
  y: number,
  opts: SpriteDrawOptions = {},
): void {
  const { img, slice } = entry;
  const scale = opts.scale ?? 1;
  const flipX = opts.flipX ?? false;
  const tintAlpha = opts.tintAlpha ?? 0;
  const tintColor = opts.tintColor;

  const drawW = Math.round(slice.w * scale);
  const drawH = Math.round(slice.h * scale);
  const ax = Math.round((slice.anchorX ?? 0) * scale);
  const ay = Math.round((slice.anchorY ?? 0) * scale);
  const dx = Math.round(x - ax);
  const dy = Math.round(y - ay);

  let source: CanvasImageSource = img;
  let sx = slice.x;
  let sy = slice.y;
  let sw = slice.w;
  let sh = slice.h;

  if (tintColor && tintAlpha > 0.02 && typeof document !== 'undefined') {
    if (!tintCanvas) {
      tintCanvas = document.createElement('canvas');
      tintCtx = tintCanvas.getContext('2d');
    }
    if (tintCanvas && tintCtx) {
      if (tintCanvas.width < slice.w || tintCanvas.height < slice.h) {
        tintCanvas.width = Math.max(tintCanvas.width, slice.w);
        tintCanvas.height = Math.max(tintCanvas.height, slice.h);
      }
      tintCtx.globalCompositeOperation = 'source-over';
      tintCtx.globalAlpha = 1;
      tintCtx.clearRect(0, 0, slice.w, slice.h);
      tintCtx.imageSmoothingEnabled = false;
      tintCtx.drawImage(img, slice.x, slice.y, slice.w, slice.h, 0, 0, slice.w, slice.h);

      tintCtx.globalCompositeOperation = 'source-atop';
      tintCtx.fillStyle = tintColor;
      tintCtx.globalAlpha = Math.min(0.82, Math.max(0, tintAlpha));
      tintCtx.fillRect(0, 0, slice.w, slice.h);
      tintCtx.globalCompositeOperation = 'source-over';
      tintCtx.globalAlpha = 1;

      source = tintCanvas;
      sx = 0;
      sy = 0;
    }
  }

  const prevSmoothing = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  if (flipX) {
    ctx.save();
    ctx.translate(Math.round(x), 0);
    ctx.scale(-1, 1);
    ctx.drawImage(source, sx, sy, sw, sh, -ax, dy, drawW, drawH);
    ctx.restore();
  } else {
    ctx.drawImage(source, sx, sy, sw, sh, dx, dy, drawW, drawH);
  }
  ctx.imageSmoothingEnabled = prevSmoothing;
}
