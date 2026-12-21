import { describe, expect, it } from 'vitest';
import { AMBIENCES, blendAmbience } from './lighting';
import {
  ROOM_LOGICAL_H,
  ROOM_LOGICAL_W,
  ROOM_SLOT_TIERS,
  RoomRenderer,
  computeHeroAnimation,
  computeRoomViewport,
  computeWindowLighting,
  getWindowRectForWallTier,
  resolveRoomTiers,
  resolveSlotTier,
  type RoomRenderState,
  type RoomSlot,
} from './roomRenderer';

interface RecordedCall {
  op: string;
  args: unknown[];
}

function createMockCanvas(cssW = 448, cssH = 224) {
  const calls: RecordedCall[] = [];
  const ctx: Record<string, unknown> = {
    fillStyle: '',
    strokeStyle: '',
    globalAlpha: 1,
    imageSmoothingEnabled: true,
    save: () => calls.push({ op: 'save', args: [] }),
    restore: () => calls.push({ op: 'restore', args: [] }),
    translate: (x: number, y: number) => calls.push({ op: 'translate', args: [x, y] }),
    scale: (x: number, y: number) => calls.push({ op: 'scale', args: [x, y] }),
    beginPath: () => calls.push({ op: 'beginPath', args: [] }),
    rect: (x: number, y: number, w: number, h: number) => calls.push({ op: 'rect', args: [x, y, w, h] }),
    clip: () => calls.push({ op: 'clip', args: [] }),
    fillRect: (x: number, y: number, w: number, h: number) =>
      calls.push({ op: 'fillRect', args: [x, y, w, h, ctx.fillStyle] }),
    drawImage: (...args: unknown[]) => calls.push({ op: 'drawImage', args }),
  };

  const canvas = {
    width: cssW,
    height: cssH,
    getContext: (kind: string) => (kind === '2d' ? ctx : null),
    getBoundingClientRect: () => ({ width: cssW, height: cssH }),
  };

  return {
    canvas: canvas as unknown as HTMLCanvasElement,
    ctx,
    calls,
  };
}

function makeState(overrides: Partial<RoomRenderState> = {}): RoomRenderState {
  return {
    simTimeMs: 0,
    ambience: 'sunlit',
    equipped: {
      outfit: 'outfit-cap-work',
      desk: 'desk-folding',
      wall: 'wall-plaster',
      display: 'display-box',
      decor: 'decor-cactus',
    },
    milestones: {
      vehicleTier: 'trike',
      factoryBuilt: false,
      rocketLaunches: 0,
      lifetimeNet: 1200,
    },
    reducedMotion: false,
    ...overrides,
  };
}

describe('room slot tier resolution & fallbacks', () => {
  const slots: RoomSlot[] = ['outfit', 'desk', 'wall', 'display', 'decor'];

  it('resolves every canonical slot ID to its documented tier 0..3', () => {
    for (const slot of slots) {
      expect(ROOM_SLOT_TIERS[slot].map((s) => s.tier)).toEqual([0, 1, 2, 3]);
      for (const spec of ROOM_SLOT_TIERS[slot]) {
        expect(resolveSlotTier(slot, spec.id)).toBe(spec.tier);
        expect(resolveSlotTier(slot, spec.id.toUpperCase())).toBe(spec.tier);
      }
    }
  });

  it('matches sensible aliases and falls back to tier 0 for unknown or missing IDs', () => {
    expect(resolveSlotTier('outfit', 'mission-director-suit')).toBe(3);
    expect(resolveSlotTier('outfit', 'tech_hoodie')).toBe(2);
    expect(resolveSlotTier('desk', 'ergonomic-dual-monitor')).toBe(1);
    expect(resolveSlotTier('wall', 'bay-loft-brick')).toBe(2);
    expect(resolveSlotTier('display', 'glass-trophy-cabinet')).toBe(2);
    expect(resolveSlotTier('decor', 'espresso-corner')).toBe(2);
    expect(resolveSlotTier('desk', 'mystery-item-999')).toBe(0);
    expect(resolveSlotTier('wall', '')).toBe(0);
    expect(resolveSlotTier('decor', null)).toBe(0);
    expect(resolveSlotTier('outfit', undefined)).toBe(0);
  });

  it('resolves full equipped map with partial/missing fields safely', () => {
    expect(
      resolveRoomTiers({
        outfit: 'outfit-flight',
        desk: 'desk-walnut',
        wall: 'unknown-wall',
      }),
    ).toEqual({
      outfit: 3,
      desk: 2,
      wall: 0,
      display: 0,
      decor: 0,
    });
  });
});

describe('window lighting & ambience synchronization', () => {
  it('keeps interior lamps off in daylight/golden and turns them on in dusk/night', () => {
    const sunlit = computeWindowLighting('sunlit');
    const golden = computeWindowLighting('golden');
    const dusk = computeWindowLighting('dusk');
    const night = computeWindowLighting('night');

    expect(sunlit.interiorLampOn).toBe(false);
    expect(sunlit.starsVisible).toBe(false);
    expect(sunlit.isMoon).toBe(false);

    expect(golden.interiorLampOn).toBe(false);
    expect(golden.coolWashAlpha).toBeGreaterThan(sunlit.coolWashAlpha);

    expect(dusk.interiorLampOn).toBe(true);
    expect(dusk.interiorLampStrength).toBeGreaterThan(0.5);
    expect(dusk.starsVisible).toBe(true);

    expect(night.interiorLampOn).toBe(true);
    expect(night.interiorLampStrength).toBe(1);
    expect(night.isMoon).toBe(true);
    expect(night.starsVisible).toBe(true);
    expect(night.coolWashAlpha).toBeGreaterThan(dusk.coolWashAlpha);
  });

  it('accepts blended AmbienceProfile objects from lighting.ts', () => {
    const blended = blendAmbience(AMBIENCES.golden, AMBIENCES.dusk, 0.75);
    const lighting = computeWindowLighting(blended);
    expect(lighting.interiorLampOn).toBe(true);
    expect(lighting.starsVisible).toBe(true);
    expect(lighting.skyTopCss.startsWith('rgb(')).toBe(true);
  });
});

describe('layout geometry & viewport scaling', () => {
  it('uses integer scaling and centers the 224x112 logical room canvas', () => {
    const v1 = computeRoomViewport(448, 224, 1);
    expect(v1.scale).toBe(2);
    expect(v1.drawW).toBe(ROOM_LOGICAL_W * 2);
    expect(v1.drawH).toBe(ROOM_LOGICAL_H * 2);
    expect(v1.offsetX).toBe(0);
    expect(v1.offsetY).toBe(0);

    const v2 = computeRoomViewport(520, 280, 1.5);
    expect(Number.isInteger(v2.scale)).toBe(true);
    expect(v2.scale).toBe(3);
    expect(v2.drawW).toBe(672);
    expect(v2.drawH).toBe(336);
    expect(v2.offsetX).toBe(Math.floor((v2.physW - v2.drawW) / 2));
    expect(v2.offsetY).toBe(Math.floor((v2.physH - v2.drawH) / 2));
  });

  it('expands exterior window dimensions monotonically with wall tier', () => {
    const areas = ([0, 1, 2, 3] as const).map((tier) => {
      const r = getWindowRectForWallTier(tier);
      return r.w * r.h;
    });
    expect(areas[1]).toBeGreaterThan(areas[0]);
    expect(areas[2]).toBeGreaterThan(areas[1]);
    expect(areas[3]).toBeGreaterThan(areas[2]);
  });
});

describe('hero animation determinism', () => {
  it('returns identical animation state for identical simTimeMs', () => {
    const a = computeHeroAnimation(8200, false, 0, false);
    const b = computeHeroAnimation(8200, false, 0, false);
    expect(a).toEqual(b);
  });

  it('cycles through typing, coffee, and window-gazing actions and handles blinking', () => {
    expect(computeHeroAnimation(2000, false, 0, false).action).toBe('type');
    expect(computeHeroAnimation(8500, false, 0, false).action).toBe('coffee');
    expect(computeHeroAnimation(15000, false, 0, false).action).toBe('window');
    expect(computeHeroAnimation(3450, false, 0, false).blinking).toBe(true);
    expect(computeHeroAnimation(1000, false, 0, false).blinking).toBe(false);
  });

  it('triggers wave + jump when active and suppresses vertical jump under reducedMotion', () => {
    const jumping = computeHeroAnimation(1000, false, 700, false);
    expect(jumping.action).toBe('wave');
    expect(jumping.jumpOffsetY).toBeLessThan(0);

    const reduced = computeHeroAnimation(1000, true, 700, false);
    expect(reduced.action).toBe('wave');
    expect(reduced.jumpOffsetY).toBe(0);
    expect(reduced.breathingOffsetY).toBe(0);
  });
});

describe('RoomRenderer rendering, determinism & interactivity', () => {
  it('produces identical draw commands for identical state and disables smoothing', () => {
    const mockA = createMockCanvas(448, 224);
    const mockB = createMockCanvas(448, 224);
    const rendererA = new RoomRenderer(mockA.canvas);
    const rendererB = new RoomRenderer(mockB.canvas);

    const state = makeState({
      simTimeMs: 4200,
      ambience: 'dusk',
      equipped: {
        outfit: 'outfit-flight',
        desk: 'desk-holo',
        wall: 'wall-suite',
        display: 'display-museum',
        decor: 'decor-aquarium',
      },
      milestones: {
        vehicleTier: 'box-truck',
        factoryBuilt: true,
        rocketLaunches: 3,
        lifetimeNet: 250000,
      },
    });

    rendererA.render(state);
    rendererB.render(state);

    expect(mockA.ctx.imageSmoothingEnabled).toBe(false);
    expect(mockA.calls.length).toBeGreaterThan(200);
    expect(mockA.calls).toEqual(mockB.calls);

    rendererA.dispose();
    rendererB.dispose();
  });

  it('renders more lighting/furniture detail at night with upgraded rooms', () => {
    const dayMock = createMockCanvas(448, 224);
    const nightMock = createMockCanvas(448, 224);
    const rDay = new RoomRenderer(dayMock.canvas);
    const rNight = new RoomRenderer(nightMock.canvas);

    rDay.render(makeState({ simTimeMs: 1000, ambience: 'sunlit' }));
    rNight.render(
      makeState({
        simTimeMs: 1000,
        ambience: 'night',
        equipped: {
          outfit: 'outfit-founder',
          desk: 'desk-walnut',
          wall: 'wall-loft',
          display: 'display-cabinet',
          decor: 'decor-espresso',
        },
        milestones: {
          vehicleTier: 'microvan',
          factoryBuilt: true,
          rocketLaunches: 1,
          lifetimeNet: 40000,
        },
      }),
    );

    expect(nightMock.calls.length).toBeGreaterThan(dayMock.calls.length);
    rDay.dispose();
    rNight.dispose();
  });

  it('handles click/hover hit testing and decays hero wave over simTimeMs', () => {
    const mock = createMockCanvas(448, 224);
    const renderer = new RoomRenderer(mock.canvas);
    renderer.render(makeState({ simTimeMs: 0 }));

    // Hero is at logical (76, 64..94) -> CSS (152..192, 128..188) at scale 2
    const hoverHero = renderer.handlePointerMove(170, 160);
    expect(hoverHero.target).toBe('hero');
    expect(renderer.isHoveringHero()).toBe(true);

    const clickHero = renderer.handleClick(170, 160);
    expect(clickHero.target).toBe('hero');
    expect(renderer.getWaveRemainingMs()).toBeGreaterThan(900);

    // Advance by 200ms (clamped max dt step 250ms per frame)
    renderer.render(makeState({ simTimeMs: 200 }));
    expect(renderer.getWaveRemainingMs()).toBeGreaterThan(650);
    expect(renderer.getWaveRemainingMs()).toBeLessThan(850);

    // Other interactive zones
    expect(renderer.hitTest(60, 140).target).toBe('display');
    expect(renderer.hitTest(250, 150).target).toBe('desk');
    expect(renderer.hitTest(370, 150).target).toBe('decor');
    expect(renderer.hitTest(224, 68).target).toBe('window');
    expect(renderer.hitTest(-10, -10).target).toBeNull();

    renderer.handlePointerLeave();
    expect(renderer.isHoveringHero()).toBe(false);
    renderer.dispose();
  });

  it('draws baseboard & floor surface before sunlight patches, hover cue, and hero shoes', () => {
    const mock = createMockCanvas(448, 224);
    const renderer = new RoomRenderer(mock.canvas);
    renderer.render(makeState({ simTimeMs: 0, ambience: 'sunlit' }));
    // Hover over hero to trigger the floor hover cue pixel strip
    renderer.handlePointerMove(170, 160);
    mock.calls.length = 0;
    renderer.render(makeState({ simTimeMs: 0, ambience: 'sunlit' }));

    const idxBaseboard = mock.calls.findIndex(
      (c) => c.op === 'fillRect' && c.args[0] === 6 && c.args[1] === 89 && c.args[2] === 212 && c.args[3] === 5,
    );
    const idxFloorSurf = mock.calls.findIndex(
      (c) => c.op === 'fillRect' && c.args[0] === 6 && c.args[1] === 94 && c.args[2] === 212 && c.args[3] === 3,
    );
    const idxSunPatch = mock.calls.findIndex(
      (c) => c.op === 'fillRect' && c.args[1] === 94 && c.args[2] === 12 && c.args[3] === 2,
    );
    const idxHoverCue = mock.calls.findIndex(
      (c) => c.op === 'fillRect' && c.args[0] === 78 && c.args[1] === 93 && c.args[2] === 16 && c.args[3] === 1,
    );
    const idxLeftShoe = mock.calls.findIndex(
      (c) => c.op === 'fillRect' && c.args[0] === 81 && c.args[1] === 92 && c.args[2] === 4 && c.args[3] === 2,
    );
    const idxRightShoe = mock.calls.findIndex(
      (c) => c.op === 'fillRect' && c.args[0] === 87 && c.args[1] === 92 && c.args[2] === 4 && c.args[3] === 2,
    );

    expect(idxBaseboard).toBeGreaterThan(-1);
    expect(idxFloorSurf).toBeGreaterThan(-1);
    expect(idxSunPatch).toBeGreaterThan(idxFloorSurf);
    expect(idxHoverCue).toBeGreaterThan(idxBaseboard);
    expect(idxLeftShoe).toBeGreaterThan(idxBaseboard);
    expect(idxRightShoe).toBeGreaterThan(idxBaseboard);

    renderer.dispose();
  });
});
