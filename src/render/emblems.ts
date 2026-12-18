import type { GoodId } from '../core/balance';
import { brush, disk, type Ctx } from './sky';

function pixel(canvas: HTMLCanvasElement, w: number, h: number, draw: (ctx: Ctx) => void) {
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, w, h);
  draw(ctx);
}

/**
 * Draws crisp 16x16 sunlit shaded pixel icons for all 8 Phase A goods (Porcelain Logbook palette).
 */
export function drawGoodIcon(canvas: HTMLCanvasElement, goodId: GoodId): void {
  pixel(canvas, 16, 16, (ctx) => {
    const put = brush(ctx);
    const ink = '#2A3848';

    switch (goodId) {
      case 'tea-base': {
        put(4, 3, 8, 2, ink);
        put(5, 4, 6, 1, '#A67C46');
        put(3, 5, 10, 9, ink);
        put(4, 6, 8, 7, '#D8C08A');
        put(4, 6, 8, 2, '#F4E4B8');
        put(4, 11, 8, 2, '#B6965C');
        put(6, 8, 4, 3, '#3E8A44');
        put(7, 8, 2, 1, '#92D874');
        break;
      }
      case 'blind-boxes': {
        put(2, 3, 12, 11, ink);
        put(3, 4, 10, 9, '#F28AB8');
        put(3, 4, 10, 2, '#FFC8E0');
        put(3, 11, 10, 2, '#C25888');
        put(7, 4, 2, 9, '#FFF2B8');
        put(3, 7, 10, 2, '#FFF2B8');
        put(5, 2, 2, 2, '#F7D25A');
        put(9, 2, 2, 2, '#F7D25A');
        break;
      }
      case 'used-gpu': {
        put(1, 4, 14, 8, ink);
        put(2, 5, 12, 6, '#36404E');
        put(2, 5, 12, 1, '#6C7C90');
        disk(ctx, 5, 8, 2, '#1E242E');
        put(5, 8, 1, 1, '#9AD3F7');
        disk(ctx, 10, 8, 2, '#1E242E');
        put(10, 8, 1, 1, '#9AD3F7');
        put(4, 12, 8, 2, '#E8901E');
        put(5, 12, 6, 1, '#FFE49C');
        break;
      }
      case 'reclaimed-cells': {
        put(3, 4, 5, 10, ink);
        put(4, 5, 3, 8, '#6CB260');
        put(4, 5, 1, 8, '#B0E8A0');
        put(4, 2, 3, 2, '#C9D3DC');
        put(8, 4, 5, 10, ink);
        put(9, 5, 3, 8, '#549A4C');
        put(9, 5, 1, 8, '#98DA88');
        put(9, 2, 3, 2, '#C9D3DC');
        put(6, 7, 4, 2, '#FFF2A8');
        break;
      }
      case 'data-cables': {
        put(3, 3, 10, 10, ink);
        put(4, 4, 8, 8, '#3E4A5C');
        put(5, 5, 6, 6, '#FBF8F1');
        put(6, 6, 4, 4, '#5A687A');
        put(7, 7, 2, 2, '#FBF8F1');
        put(11, 2, 3, 5, ink);
        put(12, 3, 1, 3, '#5FB4F0');
        put(12, 2, 1, 1, '#FFFFFF');
        break;
      }
      case 'night-snacks': {
        put(3, 4, 10, 10, ink);
        put(4, 5, 8, 8, '#E8763A');
        put(4, 5, 8, 2, '#FFB67E');
        put(4, 11, 8, 2, '#B64E20');
        put(4, 8, 8, 2, '#FFF6D8');
        put(6, 2, 4, 2, '#5A4A40');
        break;
      }
      case 'portable-power': {
        put(5, 2, 6, 2, ink);
        put(2, 4, 12, 10, ink);
        put(3, 5, 10, 8, '#4A5666');
        put(3, 5, 10, 2, '#7E8E9E');
        put(4, 8, 5, 3, '#1E2836');
        put(5, 9, 3, 1, '#6CE09A');
        put(10, 8, 2, 3, '#E8901E');
        break;
      }
      case 'compute-chips': {
        put(2, 2, 12, 12, ink);
        put(3, 3, 10, 10, '#C9D3DC');
        put(5, 3, 1, 10, '#7E8E9E');
        put(8, 3, 1, 10, '#7E8E9E');
        put(11, 3, 1, 10, '#FFFFFF');
        put(5, 5, 6, 6, '#2E5470');
        put(6, 6, 4, 4, '#5FB4F0');
        put(7, 7, 2, 2, '#FFFFFF');
        break;
      }
    }
  });
}

export function paintGoodIcons(root: ParentNode = document): void {
  root.querySelectorAll<HTMLCanvasElement>('canvas[data-good]').forEach((canvas) => {
    const id = canvas.dataset.good as GoodId | undefined;
    if (id) drawGoodIcon(canvas, id);
  });
}

export function illustrate(): void {
  // Sunlit brand trike badge emblem (28x20)
  const logo = document.getElementById('logo') as HTMLCanvasElement | null;
  if (logo) {
    pixel(logo, 28, 20, (ctx) => {
      const put = brush(ctx);
      const ink = '#1E4E3E';
      put(2, 7, 13, 7, ink);
      put(3, 8, 11, 5, '#6CCB9C');
      put(3, 8, 11, 1, '#C8F4DC');
      put(4, 4, 9, 4, '#D8A86A');
      put(5, 5, 7, 2, '#F4D8A4');
      put(16, 4, 5, 4, '#13385C');
      put(17, 5, 4, 2, '#2E86C8'); // blue cap
      put(16, 8, 5, 6, '#6E5634');
      put(17, 9, 3, 4, '#EAD39A'); // jacket
      put(13, 8, 4, 2, '#F0703A'); // scarf
      put(21, 9, 3, 5, ink);
      put(23, 10, 2, 2, '#FFE084');
      disk(ctx, 7, 15, 3, '#1E2D3A');
      put(7, 15, 1, 1, '#FFFFFF');
      disk(ctx, 21, 15, 3, '#1E2D3A');
      put(21, 15, 1, 1, '#FFFFFF');
    });
  }

  // Sunlit gold trade coin emblem (16x16)
  const coin = document.getElementById('coin') as HTMLCanvasElement | null;
  if (coin) {
    pixel(coin, 16, 16, (ctx) => {
      const put = brush(ctx);
      disk(ctx, 8, 8, 7, '#9C6214');
      disk(ctx, 8, 8, 6, '#F4B840');
      disk(ctx, 7, 7, 5, '#FFE084');
      disk(ctx, 8, 8, 4, '#E8901E');
      put(6, 5, 4, 1, '#FFF6D8');
      put(7, 6, 2, 5, '#FFF6D8');
      put(6, 8, 4, 1, '#FFF6D8');
    });
  }
}
