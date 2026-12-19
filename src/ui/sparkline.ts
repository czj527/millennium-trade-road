/**
 * Crisp inline SVG sparkline & text-trend helpers for Phase B panels
 * and zero-canvas spreadsheet camouflage mode.
 */

const TREND_BLOCKS = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'] as const;

export interface SparklineOptions {
  /** Base / reference price for dashed horizontal baseline. */
  basePrice?: number;
  /** Accessible label for screen readers. */
  label?: string;
  /** Extra CSS class name. */
  className?: string;
  /** ViewBox height (width scales with sample count, default 23 for 24 points). */
  height?: number;
}

/**
 * Render an inline SVG sparkline matching the Porcelain Logbook spec (§2.4):
 * - viewBox="0 0 23 40" (or dynamic span >= 1) with preserveAspectRatio="none"
 * - 1.5px stroke in currentColor with vector-effect="non-scaling-stroke"
 * - dashed baseline at basePrice
 * - 2px terminal square marker rendered cleanly as a tiny overlay element
 *   so it never distorts under non-uniform aspect-ratio scaling.
 */
export function renderSparklineHtml(
  history: readonly number[],
  opts: SparklineOptions = {},
): string {
  const height = opts.height ?? 40;
  const padY = 4;
  const usableH = Math.max(1, height - padY * 2);
  const pts = history.length > 0 ? history : opts.basePrice ? [opts.basePrice] : [100];
  const base = opts.basePrice ?? pts[0];

  let minV = Math.min(...pts, base);
  let maxV = Math.max(...pts, base);
  if (maxV - minV < 1e-6) {
    const bump = Math.max(1, Math.abs(base) * 0.02);
    minV -= bump;
    maxV += bump;
  } else {
    const pad = (maxV - minV) * 0.08;
    minV -= pad;
    maxV += pad;
  }
  const span = maxV - minV;
  const toY = (v: number) => padY + (1 - (v - minV) / span) * usableH;

  const vbW = Math.max(1, pts.length > 1 ? pts.length - 1 : 23);
  const coords =
    pts.length === 1
      ? [`0,${toY(pts[0]).toFixed(2)}`, `${vbW},${toY(pts[0]).toFixed(2)}`]
      : pts.map((v, i) => `${i},${toY(v).toFixed(2)}`);

  const baseY = toY(base);
  const lastVal = pts[pts.length - 1];
  const lastYPct = (toY(lastVal) / height) * 100;
  const cls = opts.className ? `pb-spark-wrap ${opts.className}` : 'pb-spark-wrap';
  const aria = opts.label ? ` role="img" aria-label="${escapeAttr(opts.label)}"` : ' aria-hidden="true"';

  return `<div class="${cls}"${aria}>
  <svg class="pb-spark-svg" viewBox="0 0 ${vbW} ${height}" preserveAspectRatio="none">
    <line class="pb-spark-base" x1="0" y1="${baseY.toFixed(2)}" x2="${vbW}" y2="${baseY.toFixed(2)}" vector-effect="non-scaling-stroke" />
    <polyline class="pb-spark-line" points="${coords.join(' ')}" vector-effect="non-scaling-stroke" />
  </svg>
  <span class="pb-spark-dot" style="top:${lastYPct.toFixed(2)}%" aria-hidden="true"></span>
</div>`;
}

/**
 * Compact mono text sparkline (e.g. `▁▂▃▅▆▄`) for spreadsheet cells
 * obeying the zero-canvas 0 FPS camouflage grammar (§2.8).
 */
export function renderTextTrend(history: readonly number[], maxLen = 8): string {
  if (history.length === 0) return '—';
  const slice = history.length > maxLen ? history.slice(-maxLen) : history;
  const minV = Math.min(...slice);
  const maxV = Math.max(...slice);
  const span = maxV - minV;
  if (span < 1e-6) {
    return TREND_BLOCKS[3].repeat(slice.length);
  }
  return slice
    .map((v) => {
      const idx = Math.round(((v - minV) / span) * (TREND_BLOCKS.length - 1));
      return TREND_BLOCKS[Math.max(0, Math.min(TREND_BLOCKS.length - 1, idx))];
    })
    .join('');
}

function escapeAttr(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
