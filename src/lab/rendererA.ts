/**
 * Option A v2 Visual Benchmark Renderer ("De-Uncanny Clean 16-bit Pixel + Restrained Atmospheric Lighting"):
 *
 * Uses the shared `PixelRoadEngine` (`src/render/pixelRoadEngine.ts`) so `lab.html`
 * and the live main game (`src/render/scene.ts`) run on the exact same 4-pass WebGL2
 * lighting, mid-bay water reflection, restrained bloom, and sharp-bilinear pipeline.
 */

import {
  PixelRoadEngine,
  computeAtmosphere,
  type PointLight2D,
} from '../render/pixelRoadEngine';

export interface LabARenderOptions {
  /** Normalized 24h cycle: 0.18 sunlit, 0.49 golden sunset, 0.66 dusk, 0.88 neon night */
  timeOfDay: number;
  /** Toggle between full 2x panoramic showcase and 168px desktop dock strip */
  dockMode: boolean;
  /** Live toggle for atmospheric lighting, water glints, lamp pools & selective bloom */
  shaderEnabled: boolean;
  /** Selective HDR bloom strength (0..1.2, clean default ~0.32) */
  bloomStrength: number;
  /** Cruise speed multiplier (0 = parked/idle, 1 = normal cruising) */
  cruiseSpeed: number;
}

interface DustPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  warm: boolean;
}

interface CoinPop {
  x: number;
  y: number;
  age: number;
  life: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export class OptionARenderer {
  private readonly engine: PixelRoadEngine;
  private scrollX = 64;
  private elapsed = 0;
  private puffs: DustPuff[] = [];
  private coinPops: CoinPop[] = [];
  private nextCoinTimer = 2.6;

  // Seamless 1,160px coastal loop with 5 100%-unique buildings & 2 scenic coastal bay vistas
  private readonly loopLen = 1160;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new PixelRoadEngine(canvas);
  }

  async load(): Promise<void> {
    const ok = await this.engine.load('/assets/lab-a');
    if (!ok) throw new Error('Failed to load Option A pixel atlas');
  }

  render(dt: number, opts: LabARenderOptions): void {
    if (!this.engine.isReady()) return;

    const rect = this.engine.canvas.getBoundingClientRect();
    const cssW = Math.max(240, rect.width);
    const cssH = Math.max(120, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const dispW = Math.max(1, Math.round(cssW * dpr));
    const dispH = Math.max(1, Math.round(cssH * dpr));

    let targetW: number;
    let targetH: number;
    if (opts.dockMode) {
      targetH = 168;
      targetW = Math.max(420, Math.min(1600, Math.round(cssW)));
    } else {
      const intScale = Math.max(2, Math.round(cssH / 280));
      targetH = Math.max(216, Math.min(340, Math.round(cssH / intScale)));
      targetW = Math.max(360, Math.min(960, Math.round(cssW / intScale)));
    }

    this.engine.prepareFrame(targetW, targetH, dispW, dispH);
    const logW = this.engine.logW;
    const logH = this.engine.logH;
    const fgAlbCtx = this.engine.fgAlbCtx;
    const fgEmiCtx = this.engine.fgEmiCtx;

    this.elapsed += dt;
    const speedPx = 44 * opts.cruiseSpeed;
    this.scrollX = (this.scrollX + speedPx * dt) % this.loopLen;

    const roadTopY = logH - 48;
    const buildingBaseY = roadTopY + 6;
    const curbY = roadTopY + 12;
    const trikeWheelY = roadTopY + 35;
    const horizonY = opts.dockMode ? Math.max(66, roadTopY - 46) : Math.max(118, roadTopY - 64);

    const atmo = computeAtmosphere(opts.timeOfDay);
    const lampPower = Math.min(1, Math.max(0, atmo.nightFactor * 1.15 + atmo.sunsetFactor * 0.45));

    // LAYER 1 (Background Buffer): Clouds, Seagulls & Distant Bay Skyline
    const cloudYBase = opts.dockMode ? 18 : Math.round(horizonY * 0.24);
    const cloudCycle = logW + 180;
    const cloudScroll = (this.elapsed * 4.2 + this.scrollX * 0.06) % cloudCycle;
    this.engine.stampBg('env.cloudLg', logW + 80 - cloudScroll, cloudYBase);
    this.engine.stampBg(
      'env.cloudSm',
      logW + 80 - ((cloudScroll + Math.round(cloudCycle * 0.38)) % cloudCycle),
      cloudYBase + (opts.dockMode ? 10 : 18),
    );
    this.engine.stampBg(
      'env.cloudLg',
      logW + 80 - ((cloudScroll + Math.round(cloudCycle * 0.72)) % cloudCycle),
      cloudYBase - 4,
    );

    if (atmo.nightFactor < 0.6) {
      const gullFrame = Math.floor(this.elapsed * 4.2) % 2;
      const gx = logW + 24 - ((this.elapsed * 16) % (logW + 80));
      const gy = (opts.dockMode ? 14 : Math.round(horizonY * 0.2)) + Math.sin(this.elapsed * 2.4) * 3;
      this.engine.stampBg(`env.seagull.${gullFrame}`, gx, gy);
      this.engine.stampBg(`env.seagull.${(gullFrame + 1) % 2}`, gx + 17, gy + 5);
    }

    const hillParallax = Math.floor((this.scrollX * 0.14) % 280);
    for (let sx = -hillParallax; sx < logW + 280; sx += 280) {
      this.engine.stampBg('env.hills', sx, horizonY + 1);
    }

    const farLoop = Math.max(920, logW + 220);
    const wrapFar = (worldX: number): number => {
      let x = (worldX - this.scrollX * 0.18) % farLoop;
      if (x < -120) x += farLoop;
      return x;
    };
    const wheelX = wrapFar(330);
    if (wheelX > -60 && wheelX < logW + 60) {
      this.engine.stampBg('env.farWheel', wheelX, horizonY + 1);
    }
    const towersX = wrapFar(640);
    if (towersX > -120 && towersX < logW + 120) {
      this.engine.stampBg('env.farTowers', towersX, horizonY + 1);
    }

    // LAYER 2: Mid-Bay Fishing Boats
    const boatLoop = this.loopLen;
    for (const bxOff of [430, 955]) {
      let boatX = (bxOff - this.scrollX * 0.36) % boatLoop;
      if (boatX < -60) boatX += boatLoop;
      if (boatX > logW + 60) continue;
      const boatY = Math.round(
        lerp(horizonY + 10, roadTopY - 22, opts.dockMode ? 0.35 : 0.38) +
          Math.sin(this.elapsed * 2.0 + bxOff) * 1.1,
      );
      fgAlbCtx.fillStyle = 'rgba(20, 42, 66, 0.30)';
      fgAlbCtx.fillRect(Math.round(boatX - 18), boatY - 1, 36, 2);
      this.engine.stampFg('env.boat', boatX, boatY);
    }

    // LAYER 3: Coastal Promenade Railing + Grounded Road
    const railOff = Math.floor(this.scrollX % 64);
    for (let rx = -railOff; rx < logW + 64; rx += 64) {
      this.engine.stampFg('env.railing', rx, roadTopY + 1);
    }

    const roadOff = Math.floor(this.scrollX % 96);
    for (let rx = -roadOff; rx < logW + 96; rx += 96) {
      this.engine.stampFg('env.roadStrip', rx, roadTopY);
    }

    // LAYER 4: 5 Unique Coastal Buildings, Foliage, Benches & Clear Streetlamps
    const lights: PointLight2D[] = [];
    const wrapX = (worldX: number): number => {
      let x = (worldX - this.scrollX) % this.loopLen;
      if (x < -180) x += this.loopLen;
      if (x > this.loopLen - 180) x -= this.loopLen;
      return x;
    };

    const drawSidewalkAO = (cx: number, w: number) => {
      fgAlbCtx.fillStyle = 'rgba(34, 38, 52, 0.28)';
      fgAlbCtx.fillRect(Math.round(cx - w * 0.46), buildingBaseY - 2, Math.round(w * 0.92), 4);
    };

    interface StreetProp {
      x: number;
      key: string;
      aoW: number;
      yOff?: number;
      light?: { dy: number; r: number; g: number; b: number; rad: number; inten: number };
    }

    const props: StreetProp[] = [
      { x: 68, key: 'env.banyan', aoW: 36, yOff: 0 },
      { x: 122, key: 'env.planter', aoW: 26, yOff: 2 },
      {
        x: 196,
        key: 'road.alley1',
        aoW: 102,
        yOff: 1,
        light: { dy: -22, r: 1.0, g: 0.74, b: 0.42, rad: 0.15, inten: 0.72 },
      },
      {
        x: 314,
        key: 'road.alley2',
        aoW: 104,
        yOff: 1,
        light: { dy: -22, r: 1.0, g: 0.74, b: 0.42, rad: 0.15, inten: 0.72 },
      },
      { x: 408, key: 'env.bench', aoW: 28, yOff: 1 },
      { x: 468, key: 'env.palm', aoW: 18, yOff: 1 },
      { x: 504, key: 'env.planter', aoW: 26, yOff: 2 },
      {
        x: 574,
        key: 'road.night',
        aoW: 90,
        yOff: 1,
        light: { dy: -28, r: 1.0, g: 0.56, b: 0.34, rad: 0.17, inten: 0.95 },
      },
      { x: 700, key: 'env.banyan', aoW: 36, yOff: 0 },
      {
        x: 824,
        key: 'road.tidal',
        aoW: 146,
        yOff: 2,
        light: { dy: -94, r: 1.0, g: 0.94, b: 0.68, rad: 0.18, inten: 0.95 },
      },
      { x: 936, key: 'env.palm', aoW: 18, yOff: 1 },
      { x: 968, key: 'env.bench', aoW: 28, yOff: 1 },
      {
        x: 1062,
        key: 'road.factory',
        aoW: 128,
        yOff: 1,
        light: { dy: -26, r: 1.0, g: 0.76, b: 0.42, rad: 0.16, inten: 0.85 },
      },
    ];

    for (const p of props) {
      const sx = wrapX(p.x);
      if (sx < -170 || sx > logW + 170) continue;
      const py = buildingBaseY + (p.yOff ?? 0);
      drawSidewalkAO(sx, p.aoW);
      this.engine.stampFg(p.key, sx, py);

      if (p.key === 'road.night' && Math.random() < dt * 2.8) {
        this.puffs.push({
          x: sx + 8 + (Math.random() - 0.5) * 16,
          y: py - 24,
          vx: -3 - Math.random() * 2,
          vy: -8 - Math.random() * 4,
          age: 0,
          life: 1.1 + Math.random() * 0.4,
          size: 2,
          warm: true,
        });
      }

      if (p.key === 'road.factory' && Math.random() < dt * 3.8) {
        this.puffs.push({
          x: sx + 43,
          y: py - 94,
          vx: -9 - Math.random() * 4,
          vy: -11 - Math.random() * 5,
          age: 0,
          life: 1.7 + Math.random() * 0.6,
          size: 3,
          warm: false,
        });
      }

      if (p.key === 'road.tidal' && lampPower > 0.2) {
        const lx = sx + 60;
        const ly = py - 97;
        const sweep = Math.sin(this.elapsed * 0.95);
        fgEmiCtx.save();
        fgEmiCtx.globalAlpha = 0.2 * lampPower * (0.45 + 0.55 * Math.abs(sweep));
        fgEmiCtx.fillStyle = '#FFF3C0';
        fgEmiCtx.beginPath();
        fgEmiCtx.moveTo(lx, ly);
        fgEmiCtx.lineTo(lx + sweep * 135, ly - 15);
        fgEmiCtx.lineTo(lx + sweep * 135, ly + 11);
        fgEmiCtx.closePath();
        fgEmiCtx.fill();
        fgEmiCtx.restore();
      }

      if (p.light && lampPower > 0.05 && lights.length < 13) {
        const lightX = p.key === 'road.tidal' ? sx + 60 : sx;
        lights.push({
          x: lightX / logW,
          y: (py + p.light.dy) / logH,
          r: p.light.r,
          g: p.light.g,
          b: p.light.b,
          radius: p.light.rad,
          intensity: p.light.inten * lampPower,
        });
      }
    }

    const lanternFrame = Math.floor(this.elapsed * 2.0) % 2;
    const lgX = wrapX(656);
    if (lgX > -70 && lgX < logW + 70) {
      this.engine.stampFg(`env.lanterns.${lanternFrame}`, lgX, buildingBaseY - 54);
    }

    const lampXs = [22, 254, 382, 516, 648, 912, 1142];
    for (const lx of lampXs) {
      const sx = wrapX(lx);
      if (sx < -24 || sx > logW + 24) continue;
      this.engine.stampFg('env.streetlamp', sx, curbY);
      if (lampPower > 0.05 && lights.length < 14) {
        lights.push({
          x: sx / logW,
          y: (curbY - 52) / logH,
          r: 1.0,
          g: 0.8,
          b: 0.48,
          radius: 0.16,
          intensity: 0.92 * lampPower,
        });
      }
    }

    // LAYER 5: Hero Live-Parts Electric Cargo Trike
    const trikeX = Math.round(logW * (opts.dockMode ? 0.28 : 0.34));
    const bounce = opts.cruiseSpeed > 0.05 ? Math.round(Math.sin(this.elapsed * 14.0) * 0.75) : 0;
    const trikeBaseY = trikeWheelY + bounce;

    fgAlbCtx.fillStyle = 'rgba(22, 28, 42, 0.38)';
    fgAlbCtx.fillRect(trikeX - 33, trikeWheelY - 2, 66, 4);
    fgAlbCtx.fillStyle = 'rgba(22, 28, 42, 0.20)';
    fgAlbCtx.fillRect(trikeX - 37, trikeWheelY - 1, 74, 2);

    this.engine.stampFg('vehicles.trike', trikeX, trikeBaseY);

    const trikeLeft = trikeX - 38;
    const trikeTop = trikeBaseY - 46;

    this.engine.stampFg('cargo.fruit', trikeLeft + 14, trikeTop + 26);
    this.engine.stampFg('cargo.tech', trikeLeft + 26, trikeTop + 26);
    this.engine.stampFg('cargo.coffee', trikeLeft + 20, trikeTop + 18);

    const wheelFrame =
      opts.cruiseSpeed > 0.05 ? Math.floor(this.elapsed * 16 * opts.cruiseSpeed) % 4 : 0;
    this.engine.stampFg(`trike.wheel.${wheelFrame}`, trikeLeft + 17, trikeTop + 40);
    this.engine.stampFg(`trike.wheel.${(wheelFrame + 2) % 4}`, trikeLeft + 68, trikeTop + 40);

    const scarfFrame = opts.cruiseSpeed > 0.05 ? Math.floor(this.elapsed * 7.2) % 2 : 0;
    this.engine.stampFg(`trike.scarf.${scarfFrame}`, trikeLeft + 46, trikeTop + 11);

    const headX = trikeLeft + 63;
    const headY = trikeTop + 20;
    const tailX = trikeLeft + 2;
    const tailY = trikeTop + 35;

    if (lampPower > 0.08 && lights.length < 15) {
      lights.push({
        x: (headX + 18) / logW,
        y: (headY + 10) / logH,
        r: 1.0,
        g: 0.9,
        b: 0.62,
        radius: 0.14,
        intensity: 0.68 * lampPower,
      });
    }
    if (lampPower > 0.08 && lights.length < 16) {
      lights.push({
        x: tailX / logW,
        y: tailY / logH,
        r: 1.0,
        g: 0.28,
        b: 0.24,
        radius: 0.06,
        intensity: 0.62 * lampPower,
      });
    }

    if (opts.cruiseSpeed > 0.1 && Math.random() < dt * 6.5 * opts.cruiseSpeed) {
      this.puffs.push({
        x: trikeLeft + 11,
        y: trikeBaseY - 2,
        vx: -28 * opts.cruiseSpeed - Math.random() * 8,
        vy: -4 - Math.random() * 3,
        age: 0,
        life: 0.45 + Math.random() * 0.2,
        size: 2,
        warm: false,
      });
    }

    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.puffs.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const alpha = (1 - p.age / p.life) * 0.62;
      fgAlbCtx.fillStyle = p.warm
        ? `rgba(255, 244, 224, ${alpha.toFixed(2)})`
        : `rgba(234, 234, 226, ${alpha.toFixed(2)})`;
      fgAlbCtx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }

    this.nextCoinTimer -= dt;
    if (this.nextCoinTimer <= 0 && opts.cruiseSpeed > 0.05) {
      this.nextCoinTimer = 3.8;
      this.coinPops.push({ x: trikeX + 10, y: trikeTop - 4, age: 0, life: 1.25 });
    }
    for (let i = this.coinPops.length - 1; i >= 0; i--) {
      const c = this.coinPops[i];
      c.age += dt;
      if (c.age >= c.life) {
        this.coinPops.splice(i, 1);
        continue;
      }
      const cy = Math.round(c.y - c.age * 14);
      const cx = Math.round(c.x + Math.sin(c.age * 5.5) * 1.5);
      fgAlbCtx.fillStyle = '#FFE078';
      fgAlbCtx.fillRect(cx, cy, 4, 4);
      fgAlbCtx.fillStyle = '#FFFDF6';
      fgAlbCtx.fillRect(cx + 1, cy + 1, 2, 2);
      fgEmiCtx.fillStyle = '#FFE078';
      fgEmiCtx.fillRect(cx, cy, 4, 4);
    }

    this.engine.composite({
      elapsed: this.elapsed,
      horizonY,
      roadTopY,
      shaderEnabled: opts.shaderEnabled,
      bloomStrength: opts.bloomStrength,
      atmo,
      headlight: {
        x: headX,
        y: headY,
        strength: lampPower,
        lengthUv: 0.34,
      },
      lights,
    });
  }

  dispose(): void {
    this.engine.dispose();
  }
}
