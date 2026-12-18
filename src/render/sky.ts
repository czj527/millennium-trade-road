// A logical pixel is an integer number of device pixels. All art is side-on.
export type Ctx = CanvasRenderingContext2D;

export function brush(ctx: Ctx) {
  return (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
}

export function dice(seed: number) {
  let n = seed;
  return (max: number) => {
    n = (Math.imul(1664525, n) + 1013904223) | 0;
    return Math.floor(((n >>> 0) / 4294967296) * max);
  };
}

export function disk(ctx: Ctx, x: number, y: number, radius: number, color: string) {
  const put = brush(ctx);
  for (let i = -radius; i <= radius; i++) {
    const span = Math.round(Math.sqrt(radius * radius - i * i));
    put(x - span, y + i, span * 2 + 1, 1, color);
  }
}

// Dusk palette in stepped horizontal bands. The water uses the same horizon light.
function bands(ctx: Ctx, w: number, top: number, bottom: number, palette: number[][]) {
  const put = brush(ctx);
  for (let y = top; y < bottom; y++) {
    const t = ((y - top) / (bottom - top)) * (palette.length - 1);
    const i = Math.floor(t);
    const rgb = palette[i].map((c, k) => Math.round(c + (t - i) * (palette[i + 1][k] - c)));
    put(0, y, w, 1, `rgb(${rgb.join(',')})`);
  }
}

export function sky(ctx: Ctx, w: number, h: number, sea: number, port: boolean) {
  const put = brush(ctx),
    rand = dice(323);
  const small = w < h * 1.55;
  const horizon = Math.round(sea * 0.94);
  bands(ctx, w, 0, horizon, [
    [12, 20, 53],
    [27, 44, 93],
    [58, 77, 145],
    port ? [142, 107, 177] : [189, 101, 161],
    [255, 155, 140],
    [255, 203, 148],
  ]);
  bands(ctx, w, horizon, sea + 1, [
    [239, 155, 131],
    [109, 101, 165],
  ]);
  bands(ctx, w, sea, h, [
    [76, 101, 170],
    [52, 84, 153],
    [36, 64, 119],
    [23, 45, 82],
    [20, 30, 66],
  ]);
  for (let i = 0; i < (w * horizon) / 290; i++) {
    const x = rand(w),
      y = rand(Math.floor(horizon * 0.82));
    const size = rand(20);
    put(x, y, 1, 1, ['#d9d9ec', '#9caddd', '#778ac5', '#636fa6'][i % 4]);
    if (size === 1) {
      put(x - 1, y, 3, 1, '#e2cdeb99');
      put(x, y - 1, 1, 3, '#e2cdeb99');
      put(x, y, 1, 1, '#fff7ca');
    }
  }
  const r = Math.max(5, Math.round(Math.min(sea * 0.124, w * 0.062)));
  const mx = Math.round(w * (small ? 0.79 : 0.67));
  const my = Math.round(Math.min(sea * 0.52, Math.max(sea * (small ? 0.41 : 0.36), r + sea * 0.27)));
  for (let i = 7; i > 0; i--) disk(ctx, mx, my, Math.round(r * (1 + i * 0.17)), '#ffd4bf09');
  disk(ctx, mx, my, r, '#ffe1af');
  disk(ctx, mx, my - 1, r - 1, '#fff6ce');
  for (let i = 0; i < 12; i++) {
    const angle = rand(63) * 0.1,
      len = rand(r * 0.74);
    disk(ctx, mx + Math.cos(angle) * len, my + Math.sin(angle) * len, rand(r / 6), '#ffdbad88');
  }
  // Cloud banks have a dark crown and a broken pink lower rim.
  function cloud(x: number, y: number, length: number, thickness: number, high: boolean) {
    const colors = high ? ['#58579b', '#8367af', '#b679b8'] : ['#af75ad', '#d887b1', '#ffb1aa'];
    for (let j = 0; j < length; j += 2) {
      const z = j / length;
      const depth = Math.round(
        thickness *
          Math.sin(z * Math.PI) *
          (0.58 + 0.16 * Math.sin(z * 23) + 0.21 * Math.cos(z * 12) + rand(3) * 0.06),
      );
      if (depth < 1) continue;
      put(x + j, y - depth, 2, depth, colors[0]);
      put(x + j, y - Math.ceil(depth * 0.46), 2, Math.ceil(depth * 0.46), colors[1]);
      if (rand(8)) put(x + j, y - 1, 2, 1, colors[2]);
    }
    for (let i = 0; i < 5; i++)
      put(x - 12 + rand(length), y + rand(5), 2 + rand(length * 0.45), 1, colors[1 + (i % 2)]);
  }
  cloud(-12, Math.floor(sea * 0.44), Math.floor(w * 0.21), Math.floor(sea * 0.13), true);
  cloud(mx + r * 0.6, my + r * 0.65, Math.min(130, w * 0.33), sea * 0.12, true);
  cloud(mx - r * 2.7, my + r * 0.85, r * 2.7, sea * 0.027, true);
  cloud(w * 0.29, sea * 0.56, w * 0.22, sea * 0.05, true);
  for (let i = 0; i < w / 47; i++)
    cloud(rand(w) - 28, sea * (0.66 + rand(24) / 100), 20 + rand(76), sea * 0.02 + rand(6), false);
  for (let i = 0; i < (w * (h - sea)) / 10; i++) {
    const y = rand(h - sea);
    put(rand(w), sea + y, 1 + rand(6), 1, ['#99b2f230', '#19336555', '#506a9ca0'][rand(3)]);
    if (!rand(3)) put(mx - r + rand(r * 2) + rand(9) - 5, sea + y, rand(6) + 1, 1, '#ffcfbb66');
  }
}
