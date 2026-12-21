import { describe, expect, it } from 'vitest';
import {
  CORRIDOR_MIN_LH,
  CorridorRenderer,
  computeCorridorLayout,
  computeCorridorMetrics,
  computeIntegerScale,
  computeRocketTransform,
  computeVehicleTransform,
  hitTestCorridor,
  type CorridorRenderState,
} from './corridorRenderer';

function createMockCtx() {
  const ops: Array<{ op: string; args: unknown[]; fillStyle?: string }> = [];
  const ctx = {
    imageSmoothingEnabled: true,
    fillStyle: '#000000',
    clearRect: (...args: unknown[]) => ops.push({ op: 'clearRect', args }),
    fillRect: (...args: unknown[]) =>
      ops.push({ op: 'fillRect', args, fillStyle: String(ctx.fillStyle) }),
    drawImage: (...args: unknown[]) => ops.push({ op: 'drawImage', args }),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops };
}

function createMockCanvas(width = 1280, height = 168) {
  const { ctx, ops } = createMockCtx();
  const canvas = {
    width,
    height,
    style: { imageRendering: '' },
    getContext: (type: string) => (type === '2d' ? ctx : null),
    getBoundingClientRect: () => ({
      width,
      height,
      left: 0,
      top: 0,
      right: width,
      bottom: height,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }),
  };
  return { canvas: canvas as unknown as HTMLCanvasElement, ctx, ops };
}

function baseState(overrides: Partial<CorridorRenderState> = {}): CorridorRenderState {
  return {
    simTimeMs: 1200,
    ambience: 'sunlit',
    vehicle: {
      tier: 'trike',
      status: 'traveling',
      fromCity: 'alley',
      toCity: 'glass',
      currentCity: 'alley',
      progress: 0.5,
      cargoGoodId: 'tea-base',
      autopilotActive: true,
    },
    factoryBuilt: true,
    factoryProgress: 0.45,
    roomUpgradeLevel: 2,
    rocket: {
      stage: 3,
      phase: 'idle',
      phaseProgress: 0,
      launches: 1,
    },
    reducedMotion: false,
    lowPower: false,
    ...overrides,
  };
}

describe('corridor integer scaling and layout geometry', () => {
  it('selects clean integer pixel scales across dock (140–184px) and full strip heights', () => {
    expect(computeIntegerScale(168)).toBe(2); // 168px @1x -> 84 LP
    expect(computeIntegerScale(184)).toBe(2); // 184px @1x -> 92 LP
    expect(computeIntegerScale(210)).toBe(2); // 168px @1.25x -> 105 LP
    expect(computeIntegerScale(252)).toBe(3); // 168px @1.5x -> 84 LP
    expect(computeIntegerScale(360)).toBe(4); // 360px @1x -> 90 LP

    const dock125 = computeCorridorMetrics(1536, 168, 1.25);
    expect(dock125.scale).toBe(2);
    expect(dock125.logH).toBe(105);
    expect(dock125.logH).toBeGreaterThanOrEqual(CORRIDOR_MIN_LH);
  });

  it('orders corridor districts left-to-right without colliding anchors', () => {
    const layout = computeCorridorLayout(640, 96, 2);
    expect(layout.cityX.alley).toBeLessThan(layout.roomAnchorX);
    expect(layout.roomAnchorX).toBeLessThan(layout.cityX.night);
    expect(layout.cityX.night).toBeLessThan(layout.factoryAnchorX);
    expect(layout.factoryAnchorX).toBeLessThan(layout.cityX.tidal);
    expect(layout.cityX.tidal).toBeLessThan(layout.cityX.glass);
    expect(layout.cityX.glass).toBeLessThan(layout.padAnchorX);
    expect(layout.padAnchorX).toBeLessThan(layout.logW);

    expect(layout.horizonY).toBeLessThan(layout.sidewalkY);
    expect(layout.sidewalkY).toBeLessThan(layout.roadTopY);
    expect(layout.roadTopY).toBeLessThan(layout.roadBottomY);
  });
});

describe('vehicle interpolation along corridor highway', () => {
  const layout = computeCorridorLayout(640, 96, 2);

  it('interpolates position and facing accurately between cities', () => {
    const eastStart = computeVehicleTransform(
      {
        tier: 'microvan',
        status: 'traveling',
        fromCity: 'alley',
        toCity: 'glass',
        currentCity: 'alley',
        progress: 0,
        cargoGoodId: 'blind-boxes',
        autopilotActive: false,
      },
      layout,
      1000,
      false,
    );
    const eastMid = computeVehicleTransform(
      {
        tier: 'microvan',
        status: 'traveling',
        fromCity: 'alley',
        toCity: 'glass',
        currentCity: 'alley',
        progress: 0.5,
        cargoGoodId: 'blind-boxes',
        autopilotActive: false,
      },
      layout,
      1000,
      false,
    );
    const eastEnd = computeVehicleTransform(
      {
        tier: 'microvan',
        status: 'traveling',
        fromCity: 'alley',
        toCity: 'glass',
        currentCity: 'alley',
        progress: 1,
        cargoGoodId: 'blind-boxes',
        autopilotActive: false,
      },
      layout,
      1000,
      false,
    );

    expect(eastStart.x).toBe(layout.cityX.alley);
    expect(eastEnd.x).toBe(layout.cityX.glass);
    expect(eastMid.x).toBe(Math.round((layout.cityX.alley + layout.cityX.glass) / 2));
    expect(eastMid.facing).toBe(1);
    expect(eastMid.moving).toBe(true);

    const west = computeVehicleTransform(
      {
        tier: 'box-truck',
        status: 'traveling',
        fromCity: 'glass',
        toCity: 'night',
        currentCity: 'glass',
        progress: 0.25,
        cargoGoodId: 'compute-chips',
        autopilotActive: true,
      },
      layout,
      1000,
      true,
    );
    expect(west.facing).toBe(-1);
    expect(west.wheelFrame).toBe(0); // reducedMotion holds wheel frame static
    expect(west.x).toBe(Math.round(layout.cityX.glass + (layout.cityX.night - layout.cityX.glass) * 0.25));
  });

  it('parks cleanly at currentCity when docked', () => {
    const docked = computeVehicleTransform(
      {
        tier: 'trike',
        status: 'docked',
        fromCity: 'tidal',
        toCity: 'tidal',
        currentCity: 'tidal',
        progress: 0,
        cargoGoodId: null,
        autopilotActive: false,
      },
      layout,
      2000,
      false,
    );
    expect(docked.x).toBe(layout.cityX.tidal);
    expect(docked.moving).toBe(false);
  });
});

describe('rocket stage and launch/recovery transforms', () => {
  const padX = 570;
  const padY = 78;

  it('evolves visibility and cryo venting across stages 0..3 when idle', () => {
    const s0 = computeRocketTransform({ stage: 0, phase: 'idle', phaseProgress: 0, launches: 0 }, padX, padY, 0, false);
    const s1 = computeRocketTransform({ stage: 1, phase: 'idle', phaseProgress: 0, launches: 0 }, padX, padY, 0, false);
    const s2 = computeRocketTransform({ stage: 2, phase: 'idle', phaseProgress: 0, launches: 0 }, padX, padY, 0, false);
    const s3 = computeRocketTransform({ stage: 3, phase: 'idle', phaseProgress: 0, launches: 0 }, padX, padY, 0, false);

    expect(s0.visible).toBe(false);
    expect(s1.visible).toBe(false);
    expect(s2.visible).toBe(true);
    expect(s2.ventingSteam).toBe(false);
    expect(s3.visible).toBe(true);
    expect(s3.ventingSteam).toBe(true);
  });

  it('retracts gantry arms and ramps smoke/plume during countdown', () => {
    const early = computeRocketTransform({ stage: 3, phase: 'countdown', phaseProgress: 0.2, launches: 0 }, padX, padY, 0, false);
    const late = computeRocketTransform({ stage: 3, phase: 'countdown', phaseProgress: 0.95, launches: 0 }, padX, padY, 0, false);

    expect(early.armRetract).toBeGreaterThan(0);
    expect(late.armRetract).toBe(1);
    expect(late.baseSmokeStrength).toBeGreaterThan(early.baseSmokeStrength);
    expect(early.plumeStrength).toBe(0);
    expect(late.plumeStrength).toBeGreaterThan(0);
  });

  it('accelerates upward out of view during launching and suppresses shimmer in reducedMotion', () => {
    const start = computeRocketTransform({ stage: 3, phase: 'launching', phaseProgress: 0.05, launches: 0 }, padX, padY, 500, false);
    const mid = computeRocketTransform({ stage: 3, phase: 'launching', phaseProgress: 0.5, launches: 0 }, padX, padY, 500, false);
    const end = computeRocketTransform({ stage: 3, phase: 'launching', phaseProgress: 1, launches: 0 }, padX, padY, 500, true);

    expect(start.baseY).toBeLessThanOrEqual(padY);
    expect(mid.baseY).toBeLessThan(start.baseY);
    expect(end.baseY).toBeLessThan(0); // rocket exited top edge of strip
    expect(end.shimmerX).toBe(0);
    expect(mid.plumeStrength).toBeGreaterThan(0.5);
  });

  it('descends vertically, reignites retro-burn, deploys landing legs, and celebrates touchdown', () => {
    const entry = computeRocketTransform({ stage: 3, phase: 'landing', phaseProgress: 0.05, launches: 1 }, padX, padY, 1000, false);
    const burn = computeRocketTransform({ stage: 3, phase: 'landing', phaseProgress: 0.65, launches: 1 }, padX, padY, 1000, false);
    const touchdown = computeRocketTransform({ stage: 3, phase: 'landing', phaseProgress: 0.92, launches: 1 }, padX, padY, 1000, false);

    expect(entry.mode).toBe('booster');
    expect(entry.baseY).toBeLessThan(0);
    expect(entry.legDeploy).toBe(0);
    expect(burn.plumeStrength).toBeGreaterThan(0.5);
    expect(burn.legDeploy).toBeGreaterThan(0);
    expect(touchdown.baseY).toBe(padY);
    expect(touchdown.legDeploy).toBe(1);
    expect(touchdown.confettiStrength).toBeGreaterThan(0.5);
    expect(touchdown.touchdownGlow).toBeGreaterThan(0.5);
  });
});

describe('hitTest accuracy and CorridorRenderer mock render', () => {
  it('prioritizes vehicle over overlapping building zones and hits rocket/room/factory accurately', () => {
    const layout = computeCorridorLayout(640, 96, 2);
    const vehicleAtFactory = computeVehicleTransform(
      {
        tier: 'box-truck',
        status: 'traveling',
        fromCity: 'night',
        toCity: 'tidal',
        currentCity: 'night',
        progress: 0.5,
        cargoGoodId: 'portable-power',
        autopilotActive: true,
      },
      layout,
      0,
      true,
    );

    expect(hitTestCorridor(vehicleAtFactory.x, vehicleAtFactory.y - 4, layout, vehicleAtFactory.hitRect)).toEqual({
      target: 'vehicle',
    });
    expect(hitTestCorridor(layout.padAnchorX, layout.sidewalkY - 24, layout, null)).toEqual({
      target: 'rocket',
    });
    expect(hitTestCorridor(layout.roomAnchorX, layout.sidewalkY - 12, layout, null)).toEqual({
      target: 'room',
    });
    expect(hitTestCorridor(layout.factoryAnchorX, layout.sidewalkY - 12, layout, null)).toEqual({
      target: 'factory',
    });
    expect(hitTestCorridor(4, 4, layout, vehicleAtFactory.hitRect)).toEqual({
      target: null,
    });
  });

  it('renders cleanly on a mock canvas with imageSmoothingEnabled = false and supports CSS hitTest', () => {
    const { canvas, ctx, ops } = createMockCanvas(1280, 168);
    const renderer = new CorridorRenderer(canvas);

    renderer.render(baseState({ ambience: 'night', rocket: { stage: 3, phase: 'landing', phaseProgress: 0.9, launches: 2 } }), 1280, 168, 1);

    expect(ctx.imageSmoothingEnabled).toBe(false);
    expect(ops.some((o) => o.op === 'fillRect')).toBe(true);
    expect(canvas.style.imageRendering).toBe('pixelated');

    const layout = renderer.getLayout();
    const metrics = renderer.getMetrics();
    const rocketCssX = (layout.padAnchorX / metrics.logW) * metrics.cssW;
    const rocketCssY = ((layout.sidewalkY - 20) / metrics.logH) * metrics.cssH;
    expect(renderer.hitTest(rocketCssX, rocketCssY)).toEqual({ target: 'rocket' });
  });

  it('simplifies particle draw calls in lowPower and reducedMotion modes', () => {
    const normalMock = createMockCanvas(1280, 168);
    const lowMock = createMockCanvas(1280, 168);

    const rNormal = new CorridorRenderer(normalMock.canvas);
    const rLow = new CorridorRenderer(lowMock.canvas);

    rNormal.render(
      baseState({
        ambience: 'night',
        lowPower: false,
        reducedMotion: false,
        rocket: { stage: 3, phase: 'countdown', phaseProgress: 0.85, launches: 0 },
      }),
      1280,
      168,
      1,
    );
    rLow.render(
      baseState({
        ambience: 'night',
        lowPower: true,
        reducedMotion: true,
        rocket: { stage: 3, phase: 'countdown', phaseProgress: 0.85, launches: 0 },
      }),
      1280,
      168,
      1,
    );

    const normalRects = normalMock.ops.filter((o) => o.op === 'fillRect').length;
    const lowRects = lowMock.ops.filter((o) => o.op === 'fillRect').length;
    expect(lowRects).toBeLessThan(normalRects);
  });
});
