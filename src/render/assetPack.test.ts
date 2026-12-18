import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAssetPackRegistry,
  drawSpriteSlice,
  parseAssetManifest,
  type AssetPackManifest,
} from './assetPack.ts';

const VALID_MANIFEST: AssetPackManifest = {
  name: 'Kenney Urban Sample',
  license: 'CC0-1.0',
  tileSize: 16,
  sheets: {
    buildings: 'buildings.png',
    vehicles: 'vehicles.png',
  },
  sprites: {
    'building.shop': {
      sheet: 'buildings',
      x: 0,
      y: 16,
      w: 32,
      h: 48,
      anchorX: 16,
      anchorY: 48,
    },
    'vehicle.van': {
      sheet: 'vehicles',
      x: 64,
      y: 0,
      w: 24,
      h: 16,
    },
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('parseAssetManifest', () => {
  it('parses a valid manifest with optional anchors', () => {
    const parsed = parseAssetManifest(VALID_MANIFEST);
    expect(parsed).toEqual(VALID_MANIFEST);
  });

  it('rejects non-object and primitive inputs', () => {
    expect(parseAssetManifest(null)).toBeNull();
    expect(parseAssetManifest(undefined)).toBeNull();
    expect(parseAssetManifest('manifest')).toBeNull();
    expect(parseAssetManifest(42)).toBeNull();
    expect(parseAssetManifest([])).toBeNull();
  });

  it('rejects missing or invalid top-level fields', () => {
    expect(parseAssetManifest({ ...VALID_MANIFEST, name: '' })).toBeNull();
    expect(parseAssetManifest({ ...VALID_MANIFEST, name: 123 })).toBeNull();
    expect(parseAssetManifest({ ...VALID_MANIFEST, license: null })).toBeNull();
    expect(parseAssetManifest({ ...VALID_MANIFEST, tileSize: 0 })).toBeNull();
    expect(parseAssetManifest({ ...VALID_MANIFEST, tileSize: -16 })).toBeNull();
    expect(parseAssetManifest({ ...VALID_MANIFEST, tileSize: Number.NaN })).toBeNull();
    expect(parseAssetManifest({ ...VALID_MANIFEST, sheets: [] })).toBeNull();
    expect(parseAssetManifest({ ...VALID_MANIFEST, sprites: null })).toBeNull();
  });

  it('rejects invalid sheet entries and malformed sprite slices', () => {
    expect(
      parseAssetManifest({
        ...VALID_MANIFEST,
        sheets: { buildings: '' },
      }),
    ).toBeNull();

    expect(
      parseAssetManifest({
        ...VALID_MANIFEST,
        sprites: {
          badSheet: { sheet: 'missing', x: 0, y: 0, w: 16, h: 16 },
        },
      }),
    ).toBeNull();

    expect(
      parseAssetManifest({
        ...VALID_MANIFEST,
        sprites: {
          negX: { sheet: 'buildings', x: -1, y: 0, w: 16, h: 16 },
        },
      }),
    ).toBeNull();

    expect(
      parseAssetManifest({
        ...VALID_MANIFEST,
        sprites: {
          zeroW: { sheet: 'buildings', x: 0, y: 0, w: 0, h: 16 },
        },
      }),
    ).toBeNull();

    expect(
      parseAssetManifest({
        ...VALID_MANIFEST,
        sprites: {
          badAnchor: {
            sheet: 'buildings',
            x: 0,
            y: 0,
            w: 16,
            h: 16,
            anchorX: Number.POSITIVE_INFINITY,
          },
        },
      }),
    ).toBeNull();
  });
});

describe('createAssetPackRegistry', () => {
  it('starts unloaded with null manifest and slices', () => {
    const registry = createAssetPackRegistry();
    expect(registry.isLoaded()).toBe(false);
    expect(registry.getManifest()).toBeNull();
    expect(registry.getSlice('building.shop')).toBeNull();
  });

  it('falls back gracefully when fetch returns 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      }),
    );

    const registry = createAssetPackRegistry();
    const ok = await registry.load('/assets/pack');

    expect(ok).toBe(false);
    expect(registry.isLoaded()).toBe(false);
    expect(registry.getManifest()).toBeNull();
    expect(registry.getSlice('building.shop')).toBeNull();
  });

  it('falls back gracefully when fetch rejects', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('Network offline')),
    );

    const registry = createAssetPackRegistry();
    const ok = await registry.load();

    expect(ok).toBe(false);
    expect(registry.isLoaded()).toBe(false);
    expect(registry.getManifest()).toBeNull();
  });

  it('falls back gracefully when manifest JSON is malformed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ invalid: true }),
      }),
    );

    const registry = createAssetPackRegistry();
    const ok = await registry.load();

    expect(ok).toBe(false);
    expect(registry.isLoaded()).toBe(false);
  });

  it('loads manifest and sheets when fetch and Image succeed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => VALID_MANIFEST,
      }),
    );

    class MockImage {
      decoding = '';
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private _src = '';
      set src(value: string) {
        this._src = value;
        queueMicrotask(() => this.onload?.());
      }
      get src(): string {
        return this._src;
      }
    }
    vi.stubGlobal('Image', MockImage);

    const registry = createAssetPackRegistry();
    const ok = await registry.load('/assets/pack/');

    expect(ok).toBe(true);
    expect(registry.isLoaded()).toBe(true);
    expect(registry.getManifest()).toEqual(VALID_MANIFEST);

    const entry = registry.getSlice('building.shop');
    expect(entry).not.toBeNull();
    expect(entry?.slice.w).toBe(32);
    expect((entry?.img as unknown as MockImage).src).toBe('/assets/pack/buildings.png');
    expect(registry.getSlice('unknown.sprite')).toBeNull();

    registry.unload();
    expect(registry.isLoaded()).toBe(false);
    expect(registry.getManifest()).toBeNull();
    expect(registry.getSlice('building.shop')).toBeNull();
  });
});

describe('drawSpriteSlice', () => {
  it('disables image smoothing during drawImage and applies scale and anchors', () => {
    const drawImage = vi.fn();
    let smoothingDuringDraw: boolean | undefined;
    const ctx = {
      imageSmoothingEnabled: true,
      drawImage: (...args: unknown[]) => {
        smoothingDuringDraw = ctx.imageSmoothingEnabled;
        drawImage(...args);
      },
    } as unknown as CanvasRenderingContext2D;

    const fakeImg = {} as HTMLImageElement;
    drawSpriteSlice(
      ctx,
      {
        img: fakeImg,
        slice: { sheet: 'buildings', x: 10, y: 20, w: 32, h: 48, anchorX: 16, anchorY: 48 },
      },
      100,
      200,
      2,
    );

    expect(smoothingDuringDraw).toBe(false);
    expect(ctx.imageSmoothingEnabled).toBe(true);
    expect(drawImage).toHaveBeenCalledWith(fakeImg, 10, 20, 32, 48, 68, 104, 64, 96);
  });
});
