import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Map as MapLibreMap,
  Marker,
  setWorkerUrl,
  type GeoJSONSource,
  type MapMouseEvent,
  type PaddingOptions,
  type Point,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { computeEraPalette, getEraKeyframeForYear } from '../styles/eraFilters';
import type { ScenarioPack, TownGeoRecord } from '../types/scenario';
import type { GameState, TravelPreview } from '../types/state';
import type { TravelAnimState } from '../ui/contracts';
import { GameIcon } from '../ui/components/Icons';
import {
  applyAtlasEraPalette,
  buildBeltWashGeoJson,
  buildGraticuleGeoJson,
  buildPreviewRouteGeoJson,
  buildQuadraticBezierCoords,
  buildRoadNetworkGeoJson,
  buildTownsGeoJson,
  buildTravelProgressGeoJson,
  computeTownsBounds,
  createOfflineRoadAtlasStyle,
  EMPTY_FC,
  getTownMinZoom,
  type MapGeoJsonData,
  type MapTownState,
} from './mapStyle';

export interface TradeMapProps {
  pack: ScenarioPack;
  currentTownId: number;
  selectedTownId: number;
  visitedTownIds: number[];
  revealedTownIds: number[];
  activeWeatherByZone: GameState['activeWeatherByZone'];
  travelPreview: TravelPreview | null;
  travelAnim: TravelAnimState | null;
  eraYear?: number;
  memoryWarmth?: boolean;
  onSelectTown: (townId: number) => void;
  onSkipTravel: () => void;
}

const MAP_SCOPED_CSS = `
.mtr-map-stage {
  position: relative;
  width: 100%;
  height: 100%;
  background: var(--mtr-paper, #F1EFE9);
  overflow: hidden;
  user-select: none;
}

.mtr-map-canvas-host {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.mtr-map-stage .maplibregl-canvas {
  outline: none;
}

.mtr-town-marker {
  position: absolute;
  top: 0;
  left: 0;
  background: transparent;
  border: 0;
  padding: 0;
  cursor: pointer;
  pointer-events: auto;
}

.mtr-town-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border-radius: 2px;
  background: var(--mtr-paper-card, #F8F6F1);
  border: 1px solid var(--mtr-rule-mid, rgba(30, 35, 36, 0.28));
  box-shadow: 0 1px 3px rgba(30, 35, 36, 0.12);
  color: var(--mtr-ink, #1E2324);
  font-family: var(--mtr-font-serif, "Source Han Serif SC", "Noto Serif SC", "Songti SC", Georgia, serif);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: 0.03em;
  white-space: nowrap;
  transition: border-color 140ms ease, background-color 140ms ease, box-shadow 140ms ease;
}

@media (prefers-reduced-motion: no-preference) {
  .mtr-town-pill {
    transition: transform 140ms ease, border-color 140ms ease, background-color 140ms ease, box-shadow 140ms ease;
  }

  .mtr-town-marker:hover .mtr-town-pill,
  .mtr-town-marker:focus-visible .mtr-town-pill {
    transform: translateY(-1px);
  }
}

.mtr-town-marker:hover .mtr-town-pill,
.mtr-town-marker:focus-visible .mtr-town-pill {
  border-color: var(--mtr-ink, #1E2324);
  box-shadow: 0 2px 6px rgba(30, 35, 36, 0.18);
}

.mtr-town-marker:focus-visible {
  outline: 2px solid var(--mtr-seal, #B8432E);
  outline-offset: 2px;
  border-radius: 3px;
}

.mtr-town-marker--current .mtr-town-pill {
  background: var(--mtr-paper-card, #F8F6F1);
  border-color: var(--mtr-seal, #B8432E);
  box-shadow: 0 0 0 2px var(--mtr-seal-soft, rgba(184, 67, 46, 0.16)), 0 2px 6px rgba(30, 35, 36, 0.14);
}

.mtr-town-marker--rumored .mtr-town-pill {
  border-style: dashed;
  border-color: var(--mtr-amber-border, rgba(168, 108, 27, 0.55));
}

.mtr-town-marker--fog .mtr-town-pill {
  background: var(--mtr-paper-elevated, #F3F1EB);
  border-color: var(--mtr-rule, rgba(30, 35, 36, 0.18));
  color: var(--mtr-ink-2, #4A5354);
  opacity: 0.9;
}

.mtr-town-marker.is-selected .mtr-town-pill {
  border-color: var(--mtr-jade, #234E42);
  box-shadow: 0 0 0 2px var(--mtr-jade-soft, rgba(35, 78, 66, 0.2)), 0 3px 8px rgba(30, 35, 36, 0.18);
}

.mtr-town-marker.is-hidden-zoom {
  display: none;
}

.mtr-town-marker__dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  flex-shrink: 0;
  border: 1px solid var(--mtr-rule-mid, rgba(30, 35, 36, 0.32));
}

.mtr-town-marker--current .mtr-town-marker__dot {
  background: var(--mtr-seal, #B8432E);
  border-color: var(--mtr-paper-card, #F8F6F1);
  box-shadow: 0 0 0 1.5px var(--mtr-seal, #B8432E);
}

.mtr-town-marker--visited .mtr-town-marker__dot {
  background: var(--mtr-jade, #234E42);
  border-color: var(--mtr-ink, #1E2324);
}

.mtr-town-marker--rumored .mtr-town-marker__dot {
  background: var(--mtr-amber, #A86C1B);
  border-color: var(--mtr-ink-2, #4A5354);
}

.mtr-town-marker--fog .mtr-town-marker__dot {
  background: var(--mtr-paper-deep, #DCD8CD);
  border-color: var(--mtr-ink-3, #626B6C);
}

.mtr-town-marker__tag {
  font-family: var(--mtr-font-sans, "PingFang SC", "Microsoft YaHei UI", sans-serif);
  font-size: 10px;
  font-weight: 700;
  color: var(--mtr-seal, #B8432E);
  padding-left: 2px;
}

.mtr-map-overlay-topleft {
  position: absolute;
  top: 72px;
  left: 14px;
  z-index: 6;
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: none;
}

.mtr-compass-card {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: var(--mtr-paper-card, #F8F6F1);
  border: 1px solid var(--mtr-rule-mid, rgba(30, 35, 36, 0.24));
  border-left: 2.5px solid var(--mtr-jade, #234E42);
  border-radius: 3px;
  box-shadow: 0 2px 8px rgba(30, 35, 36, 0.1);
  color: var(--mtr-ink, #1E2324);
}

.mtr-compass-meta {
  display: flex;
  flex-direction: column;
  line-height: 1.24;
}

.mtr-compass-title {
  font-family: var(--mtr-font-serif, "Source Han Serif SC", "Noto Serif SC", "Songti SC", Georgia, serif);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.05em;
  font-variant-numeric: tabular-nums;
}

.mtr-compass-sub {
  font-size: 10.5px;
  color: var(--mtr-ink-2, #4A5354);
}

.mtr-map-controls {
  pointer-events: auto;
  display: inline-flex;
  flex-direction: column;
  width: 34px;
  background: var(--mtr-paper-card, #F8F6F1);
  border: 1px solid var(--mtr-rule-mid, rgba(30, 35, 36, 0.24));
  border-radius: 3px;
  box-shadow: 0 2px 8px rgba(30, 35, 36, 0.1);
  overflow: hidden;
}

.mtr-map-ctrl-btn {
  width: 34px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: 0;
  border-bottom: 1px solid var(--mtr-rule, rgba(30, 35, 36, 0.14));
  color: var(--mtr-ink, #1E2324);
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 120ms ease;
}

.mtr-map-ctrl-btn:last-child {
  border-bottom: 0;
}

.mtr-map-ctrl-btn:hover {
  background: var(--mtr-paper-wash, #E8E5DC);
}

.mtr-map-ctrl-btn:focus-visible {
  outline: 2px solid var(--mtr-seal, #B8432E);
  outline-offset: -2px;
}

.mtr-map-legend {
  position: absolute;
  left: 14px;
  bottom: 14px;
  z-index: 6;
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 5px 10px;
  background: var(--mtr-paper-card, #F8F6F1);
  border: 1px solid var(--mtr-rule-mid, rgba(30, 35, 36, 0.2));
  border-radius: 3px;
  box-shadow: 0 2px 8px rgba(30, 35, 36, 0.08);
  font-size: 11px;
  color: var(--mtr-ink-2, #4A5354);
}

.mtr-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}

.mtr-legend-swatch {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  border: 1.5px solid var(--mtr-ink, #1E2324);
}

.mtr-legend-swatch--current {
  background: var(--mtr-seal, #B8432E);
  border-color: var(--mtr-seal, #B8432E);
  box-shadow: 0 0 0 2px var(--mtr-seal-soft, rgba(184, 67, 46, 0.2));
}

.mtr-legend-swatch--visited {
  background: var(--mtr-paper-card, #F8F6F1);
  border-color: var(--mtr-ink, #1E2324);
}

.mtr-legend-swatch--rumored {
  background: var(--mtr-paper-wash, #E8E5DC);
  border-color: var(--mtr-amber, #A86C1B);
}

.mtr-legend-swatch--fog {
  background: var(--mtr-paper-deep, #DCD8CD);
  border-color: var(--mtr-ink-3, #626B6C);
}

.mtr-legend-line {
  width: 14px;
  height: 2px;
  background: #a2644a;
  border-radius: 1px;
}

.mtr-legend-line--rail {
  height: 3px;
  background: repeating-linear-gradient(
    90deg,
    var(--mtr-ink, #1E2324) 0 4px,
    var(--mtr-paper-card, #F8F6F1) 4px 8px
  );
  border: 0.5px solid var(--mtr-ink-2, #4A5354);
}

.mtr-travel-skip-pill {
  position: absolute;
  top: 72px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 12;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 14px;
  background: var(--mtr-paper-card, #F8F6F1);
  border: 1.5px solid var(--mtr-seal, #B8432E);
  border-radius: 999px;
  box-shadow: 0 4px 14px rgba(30, 35, 36, 0.2);
  color: var(--mtr-ink, #1E2324);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.mtr-travel-skip-pill:hover {
  background: var(--mtr-paper-wash, #E8E5DC);
}

.mtr-svg-fallback {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  background: var(--mtr-paper, #F1EFE9);
}

@media (max-width: 959px) {
  .mtr-map-overlay-topleft {
    top: 108px;
    left: 10px;
  }

  .mtr-compass-card {
    padding: 4px 8px;
  }

  .mtr-map-legend {
    top: auto;
    right: auto;
    bottom: 66px;
    left: 10px;
    gap: 7px;
    padding: 4px 8px;
    max-width: calc(100vw - 20px);
  }

  .mtr-travel-skip-pill {
    top: 108px;
    right: 10px;
    left: auto;
    transform: none;
    font-size: 12px;
    padding: 6px 11px;
  }
}
`;

function getResponsivePadding(): PaddingOptions {
  if (typeof window !== 'undefined' && window.innerWidth >= 960) {
    return { top: 82, bottom: 56, left: 68, right: 396 };
  }
  return { top: 120, bottom: 116, left: 32, right: 32 };
}

function getTownState(
  townId: number,
  currentTownId: number,
  visitedSet: Set<number>,
  revealedSet: Set<number>
): MapTownState {
  if (townId === currentTownId) return 'current';
  if (visitedSet.has(townId)) return 'visited';
  if (revealedSet.has(townId)) return 'rumored';
  return 'fog';
}

export const TradeMap: React.FC<TradeMapProps> = ({
  pack,
  currentTownId,
  selectedTownId,
  visitedTownIds,
  revealedTownIds,
  activeWeatherByZone,
  travelPreview,
  travelAnim,
  eraYear = 2000,
  memoryWarmth = false,
  onSelectTown,
  onSkipTravel,
}) => {
  const atlasPalette = useMemo(
    () => computeEraPalette(eraYear, { memoryWarmth }),
    [eraYear, memoryWarmth]
  );
  const eraKeyframe = useMemo(() => getEraKeyframeForYear(eraYear), [eraYear]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Map<number, { marker: Marker; btn: HTMLButtonElement; state: MapTownState; minZoom: number }>>(new Map());
  const [mapReady, setMapReady] = useState(false);
  const [webglFallback, setWebglFallback] = useState(false);

  const onSelectTownRef = useRef(onSelectTown);
  onSelectTownRef.current = onSelectTown;
  const onSkipTravelRef = useRef(onSkipTravel);
  onSkipTravelRef.current = onSkipTravel;
  const travelAnimRef = useRef(travelAnim);
  travelAnimRef.current = travelAnim;
  const visitedKey = visitedTownIds.join(',');
  const revealedKey = revealedTownIds.join(',');

  const stateSnapRef = useRef({
    pack,
    currentTownId,
    selectedTownId,
    visitedTownIds: [...visitedTownIds],
    revealedTownIds: [...revealedTownIds],
  });
  stateSnapRef.current = {
    pack,
    currentTownId,
    selectedTownId,
    visitedTownIds: [...visitedTownIds],
    revealedTownIds: [...revealedTownIds],
  };

  const townsById = useMemo(() => {
    const map = new Map<number, TownGeoRecord>();
    for (const t of pack.townsGeo) map.set(t.id, t);
    return map;
  }, [pack.townsGeo]);

  const loreById = useMemo(() => {
    const map = new Map<number, (typeof pack.townsLore)[number]>();
    for (const l of pack.townsLore) map.set(l.townId, l);
    return map;
  }, [pack.townsLore]);

  const beltsById = useMemo(() => {
    const map = new Map<string, (typeof pack.belts)[number]>();
    for (const b of pack.belts) map.set(b.id, b);
    return map;
  }, [pack.belts]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const visitedSet = useMemo(() => new Set(visitedTownIds), [visitedKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const revealedSet = useMemo(() => new Set(revealedTownIds), [revealedKey]);

  const graticuleGeo = useMemo(() => buildGraticuleGeoJson(pack.townsGeo), [pack.townsGeo]);
  const beltWashGeo = useMemo(() => buildBeltWashGeoJson(pack.townsGeo, pack.belts), [pack.townsGeo, pack.belts]);
  const roadsGeo = useMemo(() => buildRoadNetworkGeoJson(pack.townsGeo), [pack.townsGeo]);

  const pickTownAtPoint = useCallback((map: MapLibreMap, pt: Point): number | null => {
    try {
      const features = map.queryRenderedFeatures(
        [
          [pt.x - 18, pt.y - 18],
          [pt.x + 18, pt.y + 18],
        ],
        { layers: ['towns-core', 'towns-halo', 'towns-hit'] }
      );
      if (features.length > 0) {
        const rawId = features[0].properties?.id;
        if (rawId != null) {
          const id = Number(rawId);
          if (Number.isFinite(id)) return id;
        }
      }
    } catch {
      // Fall through to geometric picking
    }

    // Spatial pixel-distance fallback (MANDATORY for headless WebGL / DPI edge cases)
    const unprojected = map.unproject(pt);
    if (!Number.isFinite(unprojected.lng) || !Number.isFinite(unprojected.lat)) {
      return null;
    }

    const snap = stateSnapRef.current;
    const vSet = new Set(snap.visitedTownIds);
    const rSet = new Set(snap.revealedTownIds);
    const zoom = map.getZoom();
    const total = snap.pack.townsGeo.length;

    let bestId: number | null = null;
    let bestDist = 22.0001;
    for (const town of snap.pack.townsGeo) {
      const state = getTownState(town.id, snap.currentTownId, vSet, rSet);
      const minZ = getTownMinZoom(town, total, state, town.id === snap.selectedTownId);
      if (zoom < minZ) continue;
      const projected = map.project([town.lon, town.lat]);
      const dist = Math.hypot(projected.x - pt.x, projected.y - pt.y);
      if (dist <= 22 && dist < bestDist) {
        bestDist = dist;
        bestId = town.id;
      }
    }
    return bestId;
  }, []);

  const fitAllTowns = useCallback(
    (animate: boolean) => {
      const map = mapRef.current;
      if (!map) return;
      const bounds = computeTownsBounds(stateSnapRef.current.pack.townsGeo);
      if (!bounds) return;
      map.fitBounds(bounds, {
        padding: getResponsivePadding(),
        maxZoom: 9.5,
        duration: animate ? 450 : 0,
      });
    },
    []
  );

  // Initialize MapLibre instance
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialTownsGeo = buildTownsGeoJson(
      pack,
      currentTownId,
      selectedTownId,
      visitedTownIds,
      revealedTownIds
    );
    const initialStyle = createOfflineRoadAtlasStyle(
      {
        graticule: graticuleGeo,
        beltWash: beltWashGeo,
        roads: roadsGeo,
        towns: initialTownsGeo,
      },
      atlasPalette
    );

    let map: MapLibreMap;
    try {
      setWorkerUrl(maplibreWorkerUrl);
      map = new MapLibreMap({
        container,
        style: initialStyle,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        center: [
          pack.townsGeo[0]?.lon ?? 120.5,
          pack.townsGeo[0]?.lat ?? 30.4,
        ],
        zoom: 7,
        minZoom: 3,
        maxZoom: 12,
      });
    } catch {
      setWebglFallback(true);
      return;
    }

    mapRef.current = map;

    const syncMarkersZoom = () => {
      const z = map.getZoom();
      for (const entry of markersRef.current.values()) {
        entry.btn.classList.toggle('is-hidden-zoom', z < entry.minZoom);
      }
    };

    map.on('load', () => {
      setMapReady(true);
      const bounds = computeTownsBounds(stateSnapRef.current.pack.townsGeo);
      if (bounds) {
        map.fitBounds(bounds, {
          padding: getResponsivePadding(),
          maxZoom: 9.5,
          duration: 0,
        });
      }
      syncMarkersZoom();
    });

    map.on('zoom', syncMarkersZoom);

    map.on('error', (evt: { error?: { message?: string } }) => {
      const msg = String(evt?.error?.message ?? '').toLowerCase();
      if (msg.includes('webgl') && !map.loaded()) {
        setWebglFallback(true);
      }
    });

    map.on('click', (e: MapMouseEvent) => {
      if (travelAnimRef.current?.active) {
        onSkipTravelRef.current();
        return;
      }
      const pickedId = pickTownAtPoint(map, e.point);
      if (pickedId != null) {
        onSelectTownRef.current(pickedId);
      }
    });

    map.on('mousemove', (e: MapMouseEvent) => {
      if (travelAnimRef.current?.active) {
        map.getCanvas().style.cursor = 'pointer';
        return;
      }
      const pickedId = pickTownAtPoint(map, e.point);
      map.getCanvas().style.cursor = pickedId != null ? 'pointer' : '';
    });

    return () => {
      for (const entry of markersRef.current.values()) {
        entry.marker.remove();
      }
      markersRef.current.clear();
      mapRef.current = null;
      setMapReady(false);
      map.remove();
    };
    // Intentionally initialize once per pack instance
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pack]);

  // Keep GeoJSON static layers updated if pack changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    (map.getSource('graticule') as GeoJSONSource | undefined)?.setData(graticuleGeo as MapGeoJsonData);
    (map.getSource('belt-wash') as GeoJSONSource | undefined)?.setData(beltWashGeo as MapGeoJsonData);
    (map.getSource('roads') as GeoJSONSource | undefined)?.setData(roadsGeo as MapGeoJsonData);
  }, [mapReady, graticuleGeo, beltWashGeo, roadsGeo]);

  // 随 2000–2020 年份与回忆回暖动态插值更新纸质公路图册底图色板
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    applyAtlasEraPalette(map, atlasPalette);
  }, [mapReady, atlasPalette]);

  // Synchronize towns GeoJSON + DOM Marker nameplates (100% offline, zero remote glyphs)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const townsGeo = buildTownsGeoJson(
      pack,
      currentTownId,
      selectedTownId,
      visitedTownIds,
      revealedTownIds
    );
    (map.getSource('towns') as GeoJSONSource | undefined)?.setData(townsGeo as MapGeoJsonData);

    const activeIds = new Set<number>();
    const total = pack.townsGeo.length;
    const zoom = map.getZoom();

    for (const town of pack.townsGeo) {
      activeIds.add(town.id);
      const state = getTownState(town.id, currentTownId, visitedSet, revealedSet);
      const selected = town.id === selectedTownId;
      const minZoom = getTownMinZoom(town, total, state, selected);

      let entry = markersRef.current.get(town.id);
      if (!entry) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.townId = String(town.id);
        btn.setAttribute('aria-label', town.nameZh);

        const pill = document.createElement('span');
        pill.className = 'mtr-town-pill';

        const dot = document.createElement('span');
        dot.className = 'mtr-town-marker__dot';

        const label = document.createElement('span');
        label.className = 'mtr-town-marker__name';
        label.textContent = town.nameZh;

        const tag = document.createElement('span');
        tag.className = 'mtr-town-marker__tag';

        pill.appendChild(dot);
        pill.appendChild(label);
        pill.appendChild(tag);
        btn.appendChild(pill);

        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (travelAnimRef.current?.active) {
            onSkipTravelRef.current();
            return;
          }
          onSelectTownRef.current(town.id);
        });

        const marker = new Marker({
          element: btn,
          anchor: 'bottom',
          offset: [0, -11],
        })
          .setLngLat([town.lon, town.lat])
          .addTo(map);

        entry = { marker, btn, state, minZoom };
        markersRef.current.set(town.id, entry);
      }

      entry.state = state;
      entry.minZoom = minZoom;
      entry.btn.className = [
        'maplibregl-marker',
        'mtr-town-marker',
        `mtr-town-marker--${state}`,
        selected ? 'is-selected' : '',
        zoom < minZoom ? 'is-hidden-zoom' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const tagEl = entry.btn.querySelector('.mtr-town-marker__tag');
      if (tagEl) {
        tagEl.textContent = state === 'current' ? '当前' : '';
        (tagEl as HTMLElement).style.display = state === 'current' ? 'inline' : 'none';
      }
    }

    for (const [id, entry] of markersRef.current.entries()) {
      if (!activeIds.has(id)) {
        entry.marker.remove();
        markersRef.current.delete(id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, pack, currentTownId, selectedTownId, visitedKey, revealedKey, visitedSet, revealedSet]);

  // Synchronize dashed preview route line
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const data = buildPreviewRouteGeoJson(townsById, travelPreview);
    (map.getSource('preview-route') as GeoJSONSource | undefined)?.setData(data as MapGeoJsonData);
  }, [mapReady, townsById, travelPreview]);

  // Smooth rAF travel animation directly updating GeoJSONSource without React state per frame
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (!travelAnim || !travelAnim.active) {
      (map.getSource('travel-progress') as GeoJSONSource | undefined)?.setData(EMPTY_FC as MapGeoJsonData);
      (map.getSource('travel-dot') as GeoJSONSource | undefined)?.setData(EMPTY_FC as MapGeoJsonData);
      return;
    }

    const fromTown = townsById.get(travelAnim.fromTownId);
    const toTown = townsById.get(travelAnim.toTownId);
    if (!fromTown || !toTown) return;

    const coords = buildQuadraticBezierCoords(
      [fromTown.lon, fromTown.lat],
      [toTown.lon, toTown.lat],
      36
    );
    let rafId = 0;

    const step = () => {
      const now = performance.now();
      const raw = (now - travelAnim.startedAtMs) / Math.max(1, travelAnim.durationMs);
      const t = Math.max(0, Math.min(1, raw));
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const frame = buildTravelProgressGeoJson(coords, eased);

      (map.getSource('travel-progress') as GeoJSONSource | undefined)?.setData(frame.line as MapGeoJsonData);
      (map.getSource('travel-dot') as GeoJSONSource | undefined)?.setData(frame.dot as MapGeoJsonData);

      if (t < 1 && travelAnimRef.current?.active) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      (map.getSource('travel-progress') as GeoJSONSource | undefined)?.setData(EMPTY_FC as MapGeoJsonData);
      (map.getSource('travel-dot') as GeoJSONSource | undefined)?.setData(EMPTY_FC as MapGeoJsonData);
    };
  }, [mapReady, travelAnim, townsById]);

  const currentTown = townsById.get(currentTownId);
  const currentLore = currentTown ? loreById.get(currentTown.id) : undefined;
  const currentBelt = currentTown ? beltsById.get(currentTown.belt) : undefined;
  const currentZone = currentLore?.climateZone ?? currentBelt?.defaultClimateZone;
  const currentWeatherId = currentZone ? activeWeatherByZone[currentZone] : undefined;
  const currentWeatherDef = currentWeatherId
    ? pack.weather.weathers.find((w) => w.id === currentWeatherId)
    : undefined;

  const destTownName = travelAnim ? townsById.get(travelAnim.toTownId)?.nameZh ?? '目的地' : '';

  const handleZoomIn = () => {
    mapRef.current?.zoomIn({ duration: 240 });
  };
  const handleZoomOut = () => {
    mapRef.current?.zoomOut({ duration: 240 });
  };
  const handleRecenter = () => {
    fitAllTowns(true);
  };

  return (
    <div className="mtr-map-stage" aria-label="千禧商路舆图">
      <style>{MAP_SCOPED_CSS}</style>

      {!webglFallback ? (
        <div ref={containerRef} className="mtr-map-canvas-host" />
      ) : (
        <SvgFallbackMap
          pack={pack}
          currentTownId={currentTownId}
          selectedTownId={selectedTownId}
          visitedSet={visitedSet}
          revealedSet={revealedSet}
          travelPreview={travelPreview}
          travelAnim={travelAnim}
          onSelectTown={onSelectTown}
          onSkipTravel={onSkipTravel}
        />
      )}

      {travelAnim?.active && (
        <button
          type="button"
          className="mtr-travel-skip-pill"
          onClick={onSkipTravel}
        >
          <GameIcon id="route" size={15} />
          <span>前往 {destTownName} · 点击跳过</span>
          <GameIcon id="skip" size={14} />
        </button>
      )}

      <div className="mtr-map-overlay-topleft">
        <div className="mtr-compass-card">
          <GameIcon id="compass" size={18} />
          <div className="mtr-compass-meta">
            <span className="mtr-compass-title">
              公路图志 · {Math.round(eraYear)}
            </span>
            <span className="mtr-compass-sub">
              {currentTown
                ? `${currentTown.nameZh}${currentWeatherDef ? ` · ${currentWeatherDef.nameZh}` : ''} · ${eraKeyframe.titleZh}`
                : eraKeyframe.titleZh}
            </span>
          </div>
        </div>

        {!webglFallback && (
          <div className="mtr-map-controls" aria-label="地图缩放控制">
            <button
              type="button"
              className="mtr-map-ctrl-btn"
              onClick={handleZoomIn}
              aria-label="放大地图"
              title="放大"
            >
              +
            </button>
            <button
              type="button"
              className="mtr-map-ctrl-btn"
              onClick={handleZoomOut}
              aria-label="缩小地图"
              title="缩小"
            >
              -
            </button>
            <button
              type="button"
              className="mtr-map-ctrl-btn"
              onClick={handleRecenter}
              aria-label="重置视角"
              title="回到全图"
            >
              <GameIcon id="map_pin" size={15} />
            </button>
          </div>
        )}
      </div>

      <div className="mtr-map-legend" aria-label="地图图例">
        <span className="mtr-legend-item">
          <span className="mtr-legend-swatch mtr-legend-swatch--current" />
          当前
        </span>
        <span className="mtr-legend-item">
          <span className="mtr-legend-swatch mtr-legend-swatch--visited" />
          已访
        </span>
        <span className="mtr-legend-item">
          <span className="mtr-legend-swatch mtr-legend-swatch--rumored" />
          传闻
        </span>
        <span className="mtr-legend-item">
          <span className="mtr-legend-swatch mtr-legend-swatch--fog" />
          未探
        </span>
        <span className="mtr-legend-item">
          <span className="mtr-legend-line" />
          国道
        </span>
        <span className="mtr-legend-item">
          <span className="mtr-legend-line mtr-legend-line--rail" />
          干线
        </span>
      </div>
    </div>
  );
};

interface SvgFallbackMapProps {
  pack: ScenarioPack;
  currentTownId: number;
  selectedTownId: number;
  visitedSet: Set<number>;
  revealedSet: Set<number>;
  travelPreview: TravelPreview | null;
  travelAnim: TravelAnimState | null;
  onSelectTown: (townId: number) => void;
  onSkipTravel: () => void;
}

const SvgFallbackMap: React.FC<SvgFallbackMapProps> = ({
  pack,
  currentTownId,
  selectedTownId,
  visitedSet,
  revealedSet,
  travelPreview,
  travelAnim,
  onSelectTown,
  onSkipTravel,
}) => {
  const { project, width, height, roads, previewPath } = useMemo(() => {
    const w = 1000;
    const h = 700;
    const towns = pack.townsGeo;
    if (towns.length === 0) {
      return {
        project: (): [number, number] => [w / 2, h / 2],
        width: w,
        height: h,
        roads: [] as Array<{ key: string; a: [number, number]; b: [number, number] }>,
        previewPath: '',
      };
    }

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
    const lonSpan = Math.max(0.5, maxLon - minLon);
    const latSpan = Math.max(0.5, maxLat - minLat);
    const padX = 120;
    const padRight = 320;
    const padY = 110;
    const drawW = w - padX - padRight;
    const drawH = h - padY * 2;

    const proj = (lon: number, lat: number): [number, number] => {
      const x = padX + ((lon - minLon) / lonSpan) * drawW;
      const y = padY + (1 - (lat - minLat) / latSpan) * drawH;
      return [x, y];
    };

    const roadFc = buildRoadNetworkGeoJson(towns);
    const roadSegs = roadFc.features.map((f, idx) => {
      const coords = f.geometry.coordinates;
      return {
        key: `r-${idx}`,
        a: proj(coords[0][0], coords[0][1]),
        b: proj(coords[1][0], coords[1][1]),
      };
    });

    let pPath = '';
    if (travelPreview) {
      const fromT = towns.find((t) => t.id === travelPreview.fromTownId);
      const toT = towns.find((t) => t.id === travelPreview.toTownId);
      if (fromT && toT) {
        const pts = buildQuadraticBezierCoords([fromT.lon, fromT.lat], [toT.lon, toT.lat], 24).map(
          ([lon, lat]) => proj(lon, lat)
        );
        pPath = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
      }
    }

    return { project: proj, width: w, height: h, roads: roadSegs, previewPath: pPath };
  }, [pack.townsGeo, travelPreview]);

  return (
    <svg
      className="mtr-svg-fallback"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      onClick={() => {
        if (travelAnim?.active) onSkipTravel();
      }}
    >
      <rect x={0} y={0} width={width} height={height} fill="var(--mtr-paper, #F1EFE9)" />
      {roads.map((r) => (
        <line
          key={r.key}
          x1={r.a[0]}
          y1={r.a[1]}
          x2={r.b[0]}
          y2={r.b[1]}
          stroke="rgba(162, 100, 74, 0.55)"
          strokeWidth={1.6}
        />
      ))}
      {previewPath && (
        <path
          d={previewPath}
          fill="none"
          stroke={travelPreview?.inRange && travelPreview?.canAfford ? 'var(--mtr-seal, #B8432E)' : 'var(--mtr-ink-3, #626B6C)'}
          strokeWidth={2.5}
          strokeDasharray="6 5"
        />
      )}
      {pack.townsGeo.map((town) => {
        const [cx, cy] = project(town.lon, town.lat);
        const state = getTownState(town.id, currentTownId, visitedSet, revealedSet);
        const selected = town.id === selectedTownId;
        const fill =
          state === 'current'
            ? '#B8432E'
            : state === 'visited'
              ? '#F8F6F1'
              : state === 'rumored'
                ? '#E8E5DC'
                : '#DCD8CD';
        const stroke =
          state === 'current'
            ? '#F8F6F1'
            : state === 'visited'
              ? '#1E2324'
              : state === 'rumored'
                ? '#A86C1B'
                : '#626B6C';
        return (
          <g
            key={town.id}
            transform={`translate(${cx}, ${cy})`}
            style={{ cursor: 'pointer' }}
            onClick={(e) => {
              e.stopPropagation();
              if (travelAnim?.active) {
                onSkipTravel();
                return;
              }
              onSelectTown(town.id);
            }}
          >
            {selected && (
              <circle r={16} fill="rgba(36, 30, 24, 0.06)" stroke="#241E18" strokeWidth={1.5} />
            )}
            <circle r={state === 'current' ? 8 : 6.5} fill={fill} stroke={stroke} strokeWidth={2} />
            <rect
              x={-34}
              y={-32}
              width={68}
              height={20}
              rx={3}
              fill="#F7F1E3"
              stroke={state === 'current' ? '#C94F38' : 'rgba(36, 30, 24, 0.35)'}
              strokeWidth={1}
            />
            <text
              x={0}
              y={-18}
              textAnchor="middle"
              fill="#241E18"
              fontSize={12}
              fontWeight={600}
            >
              {town.nameZh}
            </text>
          </g>
        );
      })}
    </svg>
  );
};
