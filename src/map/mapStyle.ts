import type { GeoJSONSource, StyleSpecification } from 'maplibre-gl';
import type { BeltDef, ScenarioPack, TownGeoRecord } from '../types/scenario';
import type { TravelPreview } from '../types/state';

export const BELT_WASH_PALETTE = ['#1F7A5E', '#C4821E', '#24586E', '#C94F38'] as const;

export type MapTownState = 'current' | 'visited' | 'rumored' | 'fog';

export interface GeoJsonPoint {
  type: 'Point';
  coordinates: [number, number];
}

export interface GeoJsonLineString {
  type: 'LineString';
  coordinates: Array<[number, number]>;
}

export interface GeoJsonFeature<G = GeoJsonPoint | GeoJsonLineString> {
  type: 'Feature';
  id?: number | string;
  properties: Record<string, string | number | boolean | null>;
  geometry: G;
}

export interface GeoJsonFeatureCollection<G = GeoJsonPoint | GeoJsonLineString> {
  type: 'FeatureCollection';
  features: Array<GeoJsonFeature<G>>;
}

export type MapGeoJsonData = Parameters<GeoJSONSource['setData']>[0];

export const EMPTY_FC: GeoJsonFeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

export function getTownMinZoom(
  town: TownGeoRecord,
  totalTowns: number,
  state: MapTownState,
  selected: boolean
): number {
  if (totalTowns <= 40) return 0;
  if (state === 'current' || state === 'visited' || state === 'rumored' || selected) return 0;
  if (town.tier === 1) return 0;
  if (town.tier === 2) return 5.2;
  return 6.8;
}

export function computeTownsBounds(
  towns: TownGeoRecord[]
): [[number, number], [number, number]] | null {
  if (towns.length === 0) return null;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const t of towns) {
    if (t.lon < minLon) minLon = t.lon;
    if (t.lon > maxLon) maxLon = t.lon;
    if (t.lat < minLat) minLat = t.lat;
    if (t.lat > maxLat) maxLat = t.lat;
  }
  const lonPad = Math.max(0.25, (maxLon - minLon) * 0.14);
  const latPad = Math.max(0.2, (maxLat - minLat) * 0.16);
  return [
    [minLon - lonPad, minLat - latPad],
    [maxLon + lonPad, maxLat + latPad],
  ];
}

export function buildGraticuleGeoJson(
  towns: TownGeoRecord[]
): GeoJsonFeatureCollection<GeoJsonLineString> {
  if (towns.length === 0) return { type: 'FeatureCollection', features: [] };
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const t of towns) {
    if (t.lon < minLon) minLon = t.lon;
    if (t.lon > maxLon) maxLon = t.lon;
    if (t.lat < minLat) minLat = t.lat;
    if (t.lat > maxLat) maxLat = t.lat;
  }
  const span = Math.max(maxLon - minLon, maxLat - minLat, 1.5);
  const step = span <= 4 ? 0.5 : span <= 12 ? 1 : span <= 25 ? 2 : 5;
  const pad = Math.max(step * 4, span * 1.4);

  const startLon = Math.floor((minLon - pad) / step) * step;
  const endLon = Math.ceil((maxLon + pad) / step) * step;
  const startLat = Math.floor((minLat - pad) / step) * step;
  const endLat = Math.ceil((maxLat + pad) / step) * step;

  const features: Array<GeoJsonFeature<GeoJsonLineString>> = [];
  for (let lon = startLon; lon <= endLon + 1e-6; lon += step) {
    const cleanLon = Number(lon.toFixed(4));
    features.push({
      type: 'Feature',
      properties: { axis: 'lon', value: cleanLon },
      geometry: {
        type: 'LineString',
        coordinates: [
          [cleanLon, startLat],
          [cleanLon, endLat],
        ],
      },
    });
  }
  for (let lat = startLat; lat <= endLat + 1e-6; lat += step) {
    const cleanLat = Number(lat.toFixed(4));
    features.push({
      type: 'Feature',
      properties: { axis: 'lat', value: cleanLat },
      geometry: {
        type: 'LineString',
        coordinates: [
          [startLon, cleanLat],
          [endLon, cleanLat],
        ],
      },
    });
  }

  return { type: 'FeatureCollection', features };
}

export function buildBeltWashGeoJson(
  towns: TownGeoRecord[],
  belts: BeltDef[]
): GeoJsonFeatureCollection<GeoJsonPoint> {
  const beltIndex = new Map<string, number>();
  belts.forEach((b, idx) => beltIndex.set(b.id, idx));

  const features: Array<GeoJsonFeature<GeoJsonPoint>> = towns.map((t) => {
    const idx = beltIndex.get(t.belt) ?? 0;
    const color = BELT_WASH_PALETTE[idx % BELT_WASH_PALETTE.length];
    return {
      type: 'Feature',
      properties: { townId: t.id, belt: t.belt, color },
      geometry: {
        type: 'Point',
        coordinates: [t.lon, t.lat],
      },
    };
  });
  return { type: 'FeatureCollection', features };
}

export function buildRoadNetworkGeoJson(
  towns: TownGeoRecord[]
): GeoJsonFeatureCollection<GeoJsonLineString> {
  if (towns.length < 2) return { type: 'FeatureCollection', features: [] };
  const seenPairs = new Set<string>();
  const features: Array<GeoJsonFeature<GeoJsonLineString>> = [];

  for (let i = 0; i < towns.length; i += 1) {
    const a = towns[i];
    const neighbors: Array<{ idx: number; distSq: number }> = [];
    for (let j = 0; j < towns.length; j += 1) {
      if (i === j) continue;
      const b = towns[j];
      const dx = b.lon - a.lon;
      const dy = b.lat - a.lat;
      neighbors.push({ idx: j, distSq: dx * dx + dy * dy });
    }
    neighbors.sort((u, v) => u.distSq - v.distSq);
    const nearest = neighbors.slice(0, 2);
    for (const item of nearest) {
      const b = towns[item.idx];
      const lo = Math.min(a.id, b.id);
      const hi = Math.max(a.id, b.id);
      const key = `${lo}:${hi}`;
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);
      features.push({
        type: 'Feature',
        properties: { fromId: lo, toId: hi },
        geometry: {
          type: 'LineString',
          coordinates: [
            [a.lon, a.lat],
            [b.lon, b.lat],
          ],
        },
      });
    }
  }

  return { type: 'FeatureCollection', features };
}

export function buildQuadraticBezierCoords(
  from: [number, number],
  to: [number, number],
  segments = 28
): Array<[number, number]> {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return [from, to];

  let perpX = -dy / dist;
  let perpY = dx / dist;
  if (perpY < 0 || (Math.abs(perpY) < 1e-5 && perpX < 0)) {
    perpX = -perpX;
    perpY = -perpY;
  }
  const offset = dist * 0.14;
  const ctrlLon = (from[0] + to[0]) / 2 + perpX * offset;
  const ctrlLat = (from[1] + to[1]) / 2 + perpY * offset;

  const coords: Array<[number, number]> = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const u = 1 - t;
    const lon = u * u * from[0] + 2 * u * t * ctrlLon + t * t * to[0];
    const lat = u * u * from[1] + 2 * u * t * ctrlLat + t * t * to[1];
    coords.push([lon, lat]);
  }
  return coords;
}

export function buildPreviewRouteGeoJson(
  townsById: Map<number, TownGeoRecord>,
  preview: TravelPreview | null
): GeoJsonFeatureCollection<GeoJsonLineString> {
  if (!preview) return { type: 'FeatureCollection', features: [] };
  const fromTown = townsById.get(preview.fromTownId);
  const toTown = townsById.get(preview.toTownId);
  if (!fromTown || !toTown) return { type: 'FeatureCollection', features: [] };

  const coords = buildQuadraticBezierCoords(
    [fromTown.lon, fromTown.lat],
    [toTown.lon, toTown.lat],
    28
  );
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          viable: Boolean(preview.inRange && preview.canAfford),
        },
        geometry: {
          type: 'LineString',
          coordinates: coords,
        },
      },
    ],
  };
}

export function buildTravelProgressGeoJson(
  coords: Array<[number, number]>,
  progress01: number
): {
  line: GeoJsonFeatureCollection<GeoJsonLineString>;
  dot: GeoJsonFeatureCollection<GeoJsonPoint>;
} {
  if (coords.length < 2) {
    return {
      line: { type: 'FeatureCollection', features: [] },
      dot: { type: 'FeatureCollection', features: [] },
    };
  }
  const clamped = Math.max(0, Math.min(1, progress01));
  const maxIdx = coords.length - 1;
  const exact = clamped * maxIdx;
  const idx = Math.floor(exact);
  const frac = exact - idx;

  const partial = coords.slice(0, idx + 1);
  let tip = coords[idx];
  if (idx < maxIdx && frac > 0) {
    const a = coords[idx];
    const b = coords[idx + 1];
    tip = [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
    partial.push(tip);
  }
  if (partial.length < 2) {
    partial.push(coords[1]);
  }

  return {
    line: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: partial },
        },
      ],
    },
    dot: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: tip },
        },
      ],
    },
  };
}

export function buildTownsGeoJson(
  pack: ScenarioPack,
  currentTownId: number,
  selectedTownId: number,
  visitedTownIds: number[],
  revealedTownIds: number[]
): GeoJsonFeatureCollection<GeoJsonPoint> {
  const visitedSet = new Set(visitedTownIds);
  const revealedSet = new Set(revealedTownIds);
  const total = pack.townsGeo.length;

  const features: Array<GeoJsonFeature<GeoJsonPoint>> = pack.townsGeo.map((town) => {
    const state: MapTownState =
      town.id === currentTownId
        ? 'current'
        : visitedSet.has(town.id)
          ? 'visited'
          : revealedSet.has(town.id)
            ? 'rumored'
            : 'fog';
    const selected = town.id === selectedTownId;
    const minZoom = getTownMinZoom(town, total, state, selected);
    return {
      type: 'Feature',
      id: town.id,
      properties: {
        id: town.id,
        nameZh: town.nameZh,
        tier: town.tier,
        belt: town.belt,
        state,
        selected,
        minZoom,
      },
      geometry: {
        type: 'Point',
        coordinates: [town.lon, town.lat],
      },
    };
  });

  return { type: 'FeatureCollection', features };
}

export function createOfflineParchmentStyle(initial: {
  graticule: GeoJsonFeatureCollection;
  beltWash: GeoJsonFeatureCollection;
  roads: GeoJsonFeatureCollection;
  towns: GeoJsonFeatureCollection;
}): StyleSpecification {
  return {
    version: 8,
    name: 'MTR Offline Parchment',
    sources: {
      graticule: { type: 'geojson', data: initial.graticule as MapGeoJsonData },
      'belt-wash': { type: 'geojson', data: initial.beltWash as MapGeoJsonData },
      roads: { type: 'geojson', data: initial.roads as MapGeoJsonData },
      'preview-route': { type: 'geojson', data: EMPTY_FC as MapGeoJsonData },
      'travel-progress': { type: 'geojson', data: EMPTY_FC as MapGeoJsonData },
      'travel-dot': { type: 'geojson', data: EMPTY_FC as MapGeoJsonData },
      towns: { type: 'geojson', data: initial.towns as MapGeoJsonData },
    },
    layers: [
      {
        id: 'paper-bg',
        type: 'background',
        paint: {
          'background-color': '#F6EFE2',
        },
      },
      {
        id: 'graticule-lines',
        type: 'line',
        source: 'graticule',
        paint: {
          'line-color': 'rgba(93, 80, 67, 0.14)',
          'line-width': 1,
        },
      },
      {
        id: 'belt-wash-circles',
        type: 'circle',
        source: 'belt-wash',
        paint: {
          'circle-color': ['get', 'color'],
          'circle-opacity': 0.09,
          'circle-blur': 0.9,
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 34, 7, 68, 10, 110],
        },
      },
      {
        id: 'road-network',
        type: 'line',
        source: 'roads',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': 'rgba(93, 80, 67, 0.28)',
          'line-width': 1.2,
        },
      },
      {
        id: 'preview-route-line',
        type: 'line',
        source: 'preview-route',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': ['case', ['==', ['get', 'viable'], true], '#C94F38', '#887A6A'],
          'line-width': 2.5,
          'line-dasharray': [3, 2.5],
          'line-opacity': 0.9,
        },
      },
      {
        id: 'travel-progress-line',
        type: 'line',
        source: 'travel-progress',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': '#C94F38',
          'line-width': 3.2,
          'line-opacity': 0.95,
        },
      },
      {
        id: 'towns-hit',
        type: 'circle',
        source: 'towns',
        filter: ['>=', ['zoom'], ['get', 'minZoom']],
        paint: {
          'circle-radius': 20,
          'circle-opacity': 0,
        },
      },
      {
        id: 'towns-selected-ring',
        type: 'circle',
        source: 'towns',
        filter: ['all', ['==', ['get', 'selected'], true], ['>=', ['zoom'], ['get', 'minZoom']]],
        paint: {
          'circle-radius': 15.5,
          'circle-color': 'rgba(36, 30, 24, 0.05)',
          'circle-stroke-color': '#241E18',
          'circle-stroke-width': 1.5,
          'circle-stroke-opacity': 0.58,
        },
      },
      {
        id: 'towns-halo',
        type: 'circle',
        source: 'towns',
        filter: ['>=', ['zoom'], ['get', 'minZoom']],
        paint: {
          'circle-radius': ['match', ['get', 'state'], 'current', 13, 'rumored', 9.5, 'visited', 9, 0],
          'circle-color': [
            'match',
            ['get', 'state'],
            'current',
            'rgba(201, 79, 56, 0.18)',
            'rumored',
            'rgba(196, 130, 30, 0.14)',
            'rgba(0, 0, 0, 0)',
          ],
          'circle-stroke-color': [
            'match',
            ['get', 'state'],
            'current',
            '#C94F38',
            'rumored',
            '#C4821E',
            'rgba(0, 0, 0, 0)',
          ],
          'circle-stroke-width': ['match', ['get', 'state'], 'current', 1.8, 'rumored', 1.2, 0],
          'circle-stroke-opacity': ['match', ['get', 'state'], 'current', 0.85, 'rumored', 0.65, 0],
        },
      },
      {
        id: 'towns-core',
        type: 'circle',
        source: 'towns',
        filter: ['>=', ['zoom'], ['get', 'minZoom']],
        paint: {
          'circle-radius': ['match', ['get', 'state'], 'current', 7.5, 'visited', 6.5, 'rumored', 5.5, 4.5],
          'circle-color': [
            'match',
            ['get', 'state'],
            'current',
            '#C94F38',
            'visited',
            '#FCF8EF',
            'rumored',
            '#EFE6D5',
            '#DDD3C1',
          ],
          'circle-stroke-color': [
            'match',
            ['get', 'state'],
            'current',
            '#FCF8EF',
            'visited',
            '#241E18',
            'rumored',
            '#C4821E',
            '#887A6A',
          ],
          'circle-stroke-width': ['match', ['get', 'state'], 'current', 2.2, 'visited', 2.2, 'rumored', 2, 1.4],
        },
      },
      {
        id: 'travel-dot-marker',
        type: 'circle',
        source: 'travel-dot',
        paint: {
          'circle-color': '#C94F38',
          'circle-radius': 6.5,
          'circle-stroke-color': '#FCF8EF',
          'circle-stroke-width': 2.2,
        },
      },
    ],
  };
}
