import type { CompactGeoFile, CompactTownTuple, TownGeoRecord } from '../types/scenario';

const FIELD_ORDER = [
  'id',
  'en',
  'zh',
  'cc',
  'adm',
  'lon',
  'lat',
  'pop',
  'tier',
  'arch',
  'belt',
  'spec',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseTuple(tuple: unknown, index: number): TownGeoRecord {
  if (!Array.isArray(tuple) || tuple.length < FIELD_ORDER.length) {
    throw new Error(`geoLoader: towns[${index}] 不是合法的 12 字段紧凑元组`);
  }
  const row = tuple as CompactTownTuple;
  const [id, en, zh, cc, adm, lon, lat, pop, tier, arch, belt, spec] = row;
  if (typeof id !== 'number' || !Number.isFinite(id)) {
    throw new Error(`geoLoader: towns[${index}] 的 id 非法`);
  }
  if (typeof lon !== 'number' || typeof lat !== 'number') {
    throw new Error(`geoLoader: towns[${index}] 的经纬度非法`);
  }
  if (tier !== 1 && tier !== 2 && tier !== 3) {
    throw new Error(`geoLoader: towns[${index}] 的 tier 非法 (${String(tier)})`);
  }
  return {
    id,
    nameEn: String(en),
    nameZh: String(zh),
    countryCode: String(cc),
    adminRegion: String(adm),
    lon,
    lat,
    population: typeof pop === 'number' ? pop : Number(pop) || 0,
    tier,
    arch: typeof arch === 'number' ? arch : Number(arch) || 0,
    belt: String(belt),
    legacySpecId: spec === null || spec === undefined ? null : String(spec),
  };
}

/**
 * 解析仓内 12 字段紧凑元组格式（public/data/towns-cn.json 等）。
 * 字段顺序固定为：id, en, zh, cc, adm, lon, lat, pop, tier, arch, belt, spec
 */
export function decodeCompactGeo(raw: unknown): TownGeoRecord[] {
  if (!isRecord(raw)) {
    throw new Error('geoLoader: 顶层结构必须是对象');
  }
  if (!Array.isArray(raw.towns)) {
    throw new Error('geoLoader: 缺少 towns 数组');
  }
  const fields = Array.isArray(raw.fields) ? raw.fields.map(String) : [];
  if (fields.length > 0) {
    const mismatch = FIELD_ORDER.findIndex((field, index) => fields[index] !== field);
    if (mismatch >= 0) {
      throw new Error(`geoLoader: fields 第 ${mismatch} 项与冻结契约不一致 (${fields[mismatch]})`);
    }
  }
  return raw.towns.map((tuple, index) => parseTuple(tuple, index));
}

export function decodeCompactGeoJson(text: string): TownGeoRecord[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`geoLoader: JSON 解析失败 (${(error as Error).message})`);
  }
  return decodeCompactGeo(parsed);
}

/** 校验并返回紧凑文件本身的统计信息（供测试与门禁使用） */
export function inspectCompactGeo(raw: unknown): { file: CompactGeoFile; towns: TownGeoRecord[] } {
  const towns = decodeCompactGeo(raw);
  const file = raw as unknown as CompactGeoFile;
  return { file, towns };
}
