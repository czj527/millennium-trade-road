import type { GameState } from '../types/state';

/**
 * 确定性 PRNG（Mulberry32）。
 * 唯一随机源是 state.rngState，严禁调用宿主随机源或读取系统时钟。
 */

export interface RngCarrier {
  rngState: number;
}

/** 推进并返回 [0, 1) 浮点数 */
export function nextFloat(state: RngCarrier): number {
  state.rngState = (state.rngState + 0x6d2b79f5) >>> 0;
  let t = state.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** 闭区间整数 [min, max] */
export function nextInt(state: RngCarrier, min: number, max: number): number {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return 0;
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  if (hi < lo) return lo;
  return lo + Math.floor(nextFloat(state) * (hi - lo + 1));
}

export interface WeightedEntry<T> {
  item: T;
  weight: number;
}

/** 按正权重抽取；全部非正或空表时返回首项（空表抛错） */
export function pickWeighted<T>(state: RngCarrier, entries: Array<WeightedEntry<T>>): T {
  if (entries.length === 0) {
    throw new Error('pickWeighted: entries 不能为空');
  }
  let total = 0;
  for (const entry of entries) {
    if (Number.isFinite(entry.weight) && entry.weight > 0) total += entry.weight;
  }
  if (total <= 0) return entries[0].item;
  let roll = nextFloat(state) * total;
  for (const entry of entries) {
    if (!Number.isFinite(entry.weight) || entry.weight <= 0) continue;
    roll -= entry.weight;
    if (roll < 0) return entry.item;
  }
  return entries[entries.length - 1].item;
}

/** 用一个 uint32 种子初始化内部随机态（纯整数混合，不读取时钟） */
export function deriveRngState(seed: number): number {
  let h = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  h = Math.imul(h ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h ^ 0xc2b2ae35, 0x27d4eb2f) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** 便捷封装：供测试直接用 GameState 抽数 */
export type RngState = Pick<GameState, 'rngState'>;
