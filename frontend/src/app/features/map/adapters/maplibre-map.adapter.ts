import {
  MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type ErrorEvent,
  type GeoJSONSource,
  type ImageSourceSpecification,
  type LngLatBoundsLike,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from 'maplibre-gl';
import type {
  BasemapType,
  Cota2750Feature,
  District,
  DistrictGeoJSONCollection,
  DistrictGeoJSONFeature,
  DistrictGeoJSONProperties,
  InterventionPoint,
  InterventionType,
  MapLayerKey,
  MapMode,
  MetricType,
  POI,
  POIType,
} from '../../../core/models';
import { getFillColorForDistrictProps } from '../../../core/theme-tokens';
import type { IMapEngine, MapInitOptions } from '../models/map-engine.interface';

const DEFAULT_CENTER_LNG_LAT: [number, number] = [-66.165, -17.392];
const DEFAULT_ZOOM_3D = 11.8;
const DEFAULT_PITCH_3D = 58;
const DEFAULT_BEARING_3D = -18;
const POI_DETAIL_MIN_ZOOM = 14;

/** [minLng, minLat, maxLng, maxLat] bounds constraining Cochabamba (Cercado). */
export const MAPLIBRE_MAX_BOUNDS: [[number, number], [number, number]] = [
  [-66.45, -17.68],
  [-65.85, -17.15],
];

/**
 * MapLibre ImageSource requires 4 corners in [lng, lat] order:
 * [topLeft, topRight, bottomRight, bottomLeft].
 */
export const MAPLIBRE_DEFAULT_RASTER_COORDS: [
  [number, number],
  [number, number],
  [number, number],
  [number, number],
] = [
  [-66.29457894571759, -17.264661664569346],
  [-66.05274190721205, -17.264661664569346],
  [-66.05274190721205, -17.547539808818485],
  [-66.29457894571759, -17.547539808818485],
];

export const MAPLIBRE_HOTSPOTS_RASTER_COORDS: [
  [number, number],
  [number, number],
  [number, number],
  [number, number],
] = [
  [-66.28312707797097, -17.276771630866786],
  [-66.06619722598597, -17.276771630866786],
  [-66.06619722598597, -17.535737717665434],
  [-66.28312707797097, -17.535737717665434],
];

const RASTER_LAYER_KEYS: readonly MapLayerKey[] = [
  'lst2025',
  'ndvi2025',
  'hotspots',
  'deltaLst',
  'deltaNdvi',
];

const POI_TYPES: readonly POIType[] = ['school', 'hospital', 'park', 'green_area'];

interface InterventionVisualConfig {
  iconClass: string;
  ringClass: string;
  badgeLabel: string;
  svgInner: string;
}

const INTERVENTION_VISUALS: Record<InterventionType, InterventionVisualConfig> = {
  tree_planting: {
    iconClass: 'pulse-tree-badge',
    ringClass: 'green',
    badgeLabel: 'Arbolado Urbano',
    svgInner: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 19V6"/>
      <path d="M8 19V11"/>
      <path d="M16 19V11"/>
      <path d="M12 2a5 5 0 0 0-5 5c0 2 1.5 3.5 3 4.5V19h4v-7.5c1.5-1 3-2.5 3-4.5a5 5 0 0 0-5-5z"/>
    </svg>`,
  },
  health_center: {
    iconClass: 'pulse-health-badge',
    ringClass: 'red',
    badgeLabel: 'Centro de Salud',
    svgInner: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#dc2626" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 6v12M6 12h12"/>
      <rect width="18" height="18" x="3" y="3" rx="4"/>
    </svg>`,
  },
  pocket_park: {
    iconClass: 'pulse-park-badge',
    ringClass: 'cyan',
    badgeLabel: 'Parque de Quebrada',
    svgInner: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/>
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>
    </svg>`,
  },
};

/**
 * Computes 3D extrusion height (meters) for a district feature based on the active metric.
 */
export function computeDistrictExtrusionHeight(
  props: Partial<DistrictGeoJSONProperties> | null | undefined,
  metric: MetricType,
  isSelected = false,
): number {
  let baseHeight = 160;

  if (metric === 'risk') {
    const temp = props?.microclimate?.surface_temp_c ?? 28.0;
    const hotspotBonus = (props?.hotspot_2024_pct ?? props?.microclimate?.hotspot_2024_pct ?? 0) * 3.5;
    baseHeight = Math.round(Math.max(90, (temp - 20) * 52 + hotspotBonus));
  } else if (metric === 'vegetation') {
    const ndvi = props?.microclimate?.ndvi_index ?? 0.25;
    baseHeight = Math.round(Math.max(90, ndvi * 1450));
  } else {
    const canopy = props?.tree_canopy_pct ?? props?.microclimate?.tree_canopy_pct ?? 15;
    baseHeight = Math.round(Math.max(90, canopy * 16));
  }

  return isSelected ? baseHeight + 170 : baseHeight;
}

function emptyFeatureCollection(): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

/**
 * WebGL 3D GIS Engine Adapter powered by MapLibre GL JS (`maplibre-gl`).
 *
 * Features:
 * - Real 3D DEM terrain relief for the Cochabamba valley and Parque Nacional Tunari (`raster-dem` Terrarium)
 *   with `hillshade` shading and sky horizon atmosphere.
 * - Metric-reactive `fill-extrusion` 3D district volumes with smooth transitions and camera flyTo/fitBounds.
 * - GPU-accelerated WebGL `circle` POI layers, draped Cota 2750 contour line, GAMC WMS raster tiles,
 *   georeferenced NASA `image` overlays, and pulsing AI intervention markers.
 */
export class MapLibreMapAdapter implements IMapEngine {
  private map?: MapLibreMap;
  private container?: HTMLElement;
  private apiBaseUrl = '/api/v1';
  private styleLoaded = false;
  private isDestroyed = false;

  private currentMode: MapMode = '3d';
  private currentBasemap: BasemapType = 'osm';
  private currentMetric: MetricType = 'risk';
  private activeDistrictId: number | null = null;
  private hoveredDistrictId: number | null = null;
  private hasFittedInitialBounds = false;

  private cachedDistricts: District[] = [];
  private cachedGeoJson: DistrictGeoJSONCollection | null = null;
  private cachedCota2750: Cota2750Feature | null = null;
  private cachedPois: Partial<Record<POIType, POI[]>> = {};
  private cachedInterventions: InterventionPoint[] = [];

  private layerVisibilityMap: Record<MapLayerKey, boolean> = {
    interventions: true,
    greenAreas: true,
    schools: true,
    hospitals: true,
    districts: true,
    cota2750: false,
    radioUrbano: false,
    lst2025: false,
    ndvi2025: false,
    hotspots: false,
    deltaLst: false,
    deltaNdvi: false,
  };

  private districtClickCallback?: (districtId: number) => void;
  private districtLabelMarkers: Marker[] = [];
  private interventionMarkers: Marker[] = [];
  private hoverPopup?: Popup;
  private poiPopup?: Popup;

  async initialize(container: HTMLElement, options: MapInitOptions): Promise<void> {
    if (this.map) {
      this.destroy();
    }

    this.isDestroyed = false;
    this.styleLoaded = false;
    this.container = container;
    this.apiBaseUrl = options.apiBaseUrl;

    // Clear any leftover DOM nodes or classes from previous engines (e.g. Leaflet panes)
    container.innerHTML = '';
    container.className = 'map-container';

    const initCenterLngLat: [number, number] = options.center
      ? [options.center[1], options.center[0]]
      : DEFAULT_CENTER_LNG_LAT;
    const initZoom = options.zoom ?? DEFAULT_ZOOM_3D;

    // Point MapLibre's WebWorker to the self-contained ESM worker asset so Angular/Vite
    // dependency optimization does not break relative worker URL resolution.
    setWorkerUrl?.('/assets/maplibre/maplibre-gl-worker.mjs');

    const map = new MapLibreMap({
      container,
      style: this.buildInitialStyle(this.apiBaseUrl),
      center: initCenterLngLat,
      zoom: initZoom,
      pitch: 0,
      bearing: 0,
      minZoom: 10,
      maxZoom: 18.5,
      maxPitch: 75,
      maxBounds: MAPLIBRE_MAX_BOUNDS,
      attributionControl: { compact: true },
    });

    this.map = map;
    map.addControl(
      new NavigationControl({
        visualizePitch: true,
        showCompass: true,
        showZoom: true,
      }),
      'top-left',
    );

    map.on('error', (ev: ErrorEvent) => {
      // Non-fatal: tile or image source failures should not block initialization.
      if (ev.error) {
        console.warn('[MapLibreMapAdapter] Non-fatal tile/source warning:', ev.error.message);
      }
    });

    map.once('load', () => {
      if (this.isDestroyed || this.map !== map) {
        return;
      }

      this.styleLoaded = true;

      try {
        this.registerInteractions(map);
      } catch (err) {
        console.error('[MapLibreMapAdapter] registerInteractions failed:', err);
      }

      if (this.currentMode === '3d') {
        try {
          this.applyTerrainAndSky(true);
        } catch (err) {
          console.error('[MapLibreMapAdapter] applyTerrainAndSky failed:', err);
        }
      }

      try {
        this.flushAllState();
      } catch (err) {
        console.error('[MapLibreMapAdapter] flushAllState failed:', err);
      }

      // Cinematic entry tilt into 3D valley view unless focusing a specific district
      if (this.currentMode === '3d') {
        if (this.activeDistrictId !== null) {
          const active =
            this.cachedDistricts.find((d) => d.id === this.activeDistrictId) ?? null;
          if (active) {
            this.highlightAndFocusDistrict(active);
            return;
          }
        }
        if (!this.hasFittedInitialBounds) {
          map.easeTo({
            center: initCenterLngLat,
            zoom: Math.max(initZoom, DEFAULT_ZOOM_3D),
            pitch: DEFAULT_PITCH_3D,
            bearing: DEFAULT_BEARING_3D,
            duration: 680,
            essential: true,
          });
        }
      }
    });
  }

  /**
   * Builds a raster-image source specification for a georeferenced NASA overlay.
   * Kept separate so it can be used both for lazy source injection in
   * {@link addRasterImageLayersIfMissing} without coupling it to `buildInitialStyle`.
   */
  private buildRasterImageSpec(
    id: string,
    coords: [[number, number], [number, number], [number, number], [number, number]],
  ): ImageSourceSpecification {
    return {
      type: 'image',
      url: `${this.apiBaseUrl}/rasters/${id}.png`,
      coordinates: coords,
    };
  }

  private buildInitialStyle(_apiBaseUrl: string): StyleSpecification {
    return {
      version: 8,
      sources: {
        'basemap-osm': {
          type: 'raster',
          tiles: [
            'https://a.tile.openstreetmap.org/{z}/{x}/{y}.png',
            'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png',
            'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png',
          ],
          tileSize: 256,
          maxzoom: 18,
          attribution: '&copy; OpenStreetMap contributors | EcoUrba 3D',
        },
        'basemap-topo': {
          type: 'raster',
          tiles: [
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
          ],
          tileSize: 256,
          maxzoom: 18,
          attribution: '&copy; Esri, USGS, NOAA',
        },
        'basemap-opentopo': {
          type: 'raster',
          tiles: [
            'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
            'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
          ],
          tileSize: 256,
          maxzoom: 17,
          attribution: '&copy; OpenTopoMap (CC-BY-SA)',
        },
        'terrain-dem': {
          type: 'raster-dem',
          tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
          tileSize: 256,
          maxzoom: 15,
          encoding: 'terrarium',
          attribution: '&copy; AWS Mapzen Terrarium DEM',
        },
        'gamc-wms': {
          type: 'raster',
          tiles: [
            `${this.apiBaseUrl}/gamc/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}`,
          ],
          tileSize: 256,
          attribution: '&copy; GAMC · Radio Urbano Oficial',
        },
        // NASA raster image sources are added lazily after 'load' fires via
        // addRasterImageLayersIfMissing() to avoid blocking the MapLibre load event.
        districts: {
          type: 'geojson',
          data: emptyFeatureCollection(),
          promoteId: 'id',
        },
        'district-centroids': {
          type: 'geojson',
          data: emptyFeatureCollection(),
        },
        cota2750: {
          type: 'geojson',
          data: emptyFeatureCollection(),
        },
        'pois-school': { type: 'geojson', data: emptyFeatureCollection() },
        'pois-hospital': { type: 'geojson', data: emptyFeatureCollection() },
        'pois-park': { type: 'geojson', data: emptyFeatureCollection() },
        'pois-green_area': { type: 'geojson', data: emptyFeatureCollection() },
      },
      layers: [
        {
          id: 'background-clean',
          type: 'background',
          paint: { 'background-color': '#f4f6f9' },
        },
        {
          id: 'layer-basemap-osm',
          type: 'raster',
          source: 'basemap-osm',
          layout: { visibility: this.currentBasemap === 'osm' ? 'visible' : 'none' },
        },
        {
          id: 'layer-basemap-topo',
          type: 'raster',
          source: 'basemap-topo',
          layout: { visibility: this.currentBasemap === 'topo' ? 'visible' : 'none' },
        },
        {
          id: 'layer-basemap-opentopo',
          type: 'raster',
          source: 'basemap-opentopo',
          layout: { visibility: this.currentBasemap === 'opentopo' ? 'visible' : 'none' },
        },
        // NASA raster image layers are added lazily after 'load' fires via
        // addRasterImageLayersIfMissing() - they reference image sources not in the initial style.
        // Note: terrain-hillshade is omitted so `terrain-dem` is not sampled twice per frame during 3D flight.
        {
          id: 'layer-gamc-wms',
          type: 'raster',
          source: 'gamc-wms',
          layout: { visibility: this.layerVisibilityMap.radioUrbano ? 'visible' : 'none' },
          paint: { 'raster-opacity': 0.4 },
        },
        {
          id: 'layer-districts-fill',
          type: 'fill',
          source: 'districts',
          layout: { visibility: this.layerVisibilityMap.districts ? 'visible' : 'none' },
          paint: {
            'fill-color': ['get', 'fillColor'],
            'fill-opacity': [
              'case',
              ['boolean', ['feature-state', 'selected'], false],
              0.8,
              ['boolean', ['feature-state', 'hover'], false],
              0.72,
              0.5,
            ],
            'fill-color-transition': { duration: 220, delay: 0 },
            'fill-opacity-transition': { duration: 180, delay: 0 },
          },
        },
        {
          id: 'layer-districts-outline-casing',
          type: 'line',
          source: 'districts',
          layout: {
            visibility: this.layerVisibilityMap.districts ? 'visible' : 'none',
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': [
              'case',
              ['boolean', ['feature-state', 'selected'], false],
              '#09090b',
              '#0f172a',
            ],
            'line-width': [
              'case',
              ['boolean', ['feature-state', 'selected'], false],
              5.2,
              ['boolean', ['feature-state', 'hover'], false],
              4.2,
              2.6,
            ],
            'line-opacity': [
              'case',
              ['boolean', ['feature-state', 'selected'], false],
              0.96,
              ['boolean', ['feature-state', 'hover'], false],
              0.9,
              0.5,
            ],
          },
        },
        {
          id: 'layer-districts-outline',
          type: 'line',
          source: 'districts',
          layout: {
            visibility: this.layerVisibilityMap.districts ? 'visible' : 'none',
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': [
              'case',
              ['boolean', ['feature-state', 'selected'], false],
              '#ffffff',
              ['boolean', ['feature-state', 'hover'], false],
              '#fef08a',
              '#ffffff',
            ],
            'line-width': [
              'case',
              ['boolean', ['feature-state', 'selected'], false],
              2.6,
              ['boolean', ['feature-state', 'hover'], false],
              2.2,
              1.4,
            ],
            'line-opacity': 0.96,
          },
        },
        // Subtle viewport-space lift + ground shadow for hovered/selected district (draped cleanly over mountain terrain)
        {
          id: 'layer-districts-hover-shadow',
          type: 'fill',
          source: 'districts',
          filter: ['==', ['get', 'id'], -1],
          layout: { visibility: this.layerVisibilityMap.districts ? 'visible' : 'none' },
          paint: {
            'fill-color': '#09090b',
            'fill-opacity': 0.28,
            'fill-translate': [5, 7],
            'fill-translate-anchor': 'viewport',
            'fill-translate-transition': { duration: 180, delay: 0 },
          },
        },
        {
          id: 'layer-districts-hover-lift',
          type: 'fill',
          source: 'districts',
          filter: ['==', ['get', 'id'], -1],
          layout: { visibility: this.layerVisibilityMap.districts ? 'visible' : 'none' },
          paint: {
            'fill-color': ['get', 'fillColor'],
            'fill-opacity': 0.84,
            'fill-translate': [0, -7],
            'fill-translate-anchor': 'viewport',
            'fill-translate-transition': { duration: 180, delay: 0 },
          },
        },
        {
          id: 'layer-districts-hover-outline',
          type: 'line',
          source: 'districts',
          filter: ['==', ['get', 'id'], -1],
          layout: {
            visibility: this.layerVisibilityMap.districts ? 'visible' : 'none',
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#fef08a',
            'line-width': 2.5,
            'line-opacity': 0.96,
            'line-translate': [0, -7],
            'line-translate-anchor': 'viewport',
            'line-translate-transition': { duration: 180, delay: 0 },
          },
        },
        {
          id: 'layer-cota2750',
          type: 'line',
          source: 'cota2750',
          layout: { visibility: this.layerVisibilityMap.cota2750 ? 'visible' : 'none' },
          paint: {
            'line-color': '#dc2626',
            'line-width': 3.2,
            'line-dasharray': [3, 2],
            'line-opacity': 0.92,
          },
        },
        {
          id: 'layer-district-centroids',
          type: 'circle',
          source: 'district-centroids',
          layout: { visibility: this.layerVisibilityMap.districts ? 'visible' : 'none' },
          paint: {
            'circle-radius': ['case', ['get', 'has_fixed_sensor'], 8, 5.5],
            'circle-color': ['case', ['get', 'has_fixed_sensor'], '#10b981', '#6366f1'],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2,
            'circle-opacity': 0.95,
          },
        },
        {
          id: 'layer-pois-park',
          type: 'circle',
          source: 'pois-park',
          layout: { visibility: this.layerVisibilityMap.greenAreas ? 'visible' : 'none' },
          paint: {
            'circle-radius': 6.5,
            'circle-color': '#10b981',
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2,
          },
        },
        {
          id: 'layer-pois-green_area',
          type: 'circle',
          source: 'pois-green_area',
          layout: { visibility: this.layerVisibilityMap.greenAreas ? 'visible' : 'none' },
          paint: {
            'circle-radius': 7.5,
            'circle-color': '#059669',
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2,
          },
        },
        {
          id: 'layer-pois-school',
          type: 'circle',
          source: 'pois-school',
          minzoom: POI_DETAIL_MIN_ZOOM,
          layout: { visibility: this.layerVisibilityMap.schools ? 'visible' : 'none' },
          paint: {
            'circle-radius': 5,
            'circle-color': '#2563eb',
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 1.5,
          },
        },
        {
          id: 'layer-pois-hospital',
          type: 'circle',
          source: 'pois-hospital',
          minzoom: POI_DETAIL_MIN_ZOOM,
          layout: { visibility: this.layerVisibilityMap.hospitals ? 'visible' : 'none' },
          paint: {
            'circle-radius': 6,
            'circle-color': '#dc2626',
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 1.5,
          },
        },
      ],
    };
  }

  private registerInteractions(map: MapLibreMap): void {
    this.hoverPopup = new Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
    });

    this.poiPopup = new Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 10,
    });

    const setDistrictHoverState = (id: number, hover: boolean) => {
      map.setFeatureState({ source: 'districts', id }, { hover });
    };

    const handleDistrictMouseMove = (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      if (!feature) return;

      const districtId = Number(feature.properties?.['id']);
      if (this.hoveredDistrictId !== districtId) {
        map.getCanvas().style.cursor = 'pointer';
        if (this.hoveredDistrictId !== null) {
          setDistrictHoverState(this.hoveredDistrictId, false);
        }
        if (Number.isFinite(districtId)) {
          this.hoveredDistrictId = districtId;
          setDistrictHoverState(districtId, true);
        }
        this.syncDistrictLiftLayers();

        const name = String(feature.properties?.['name'] ?? `Distrito ${districtId}`);
        const zone = String(feature.properties?.['zone'] ?? '');
        const temp = feature.properties?.['surface_temp_c'];
        const canopy = feature.properties?.['tree_canopy_pct'];
        const risk = feature.properties?.['heat_island_risk'];
        const metricsHtml =
          temp != null
            ? `<br><small>LST: <strong>${temp} °C</strong> · Dosel: <strong>${canopy ?? '--'}%</strong> · ${risk ?? ''}</small>`
            : '';

        this.hoverPopup
          ?.setLngLat(e.lngLat)
          .setHTML(`<strong>${name}</strong><br><span style="color:#71717a">${zone}</span>${metricsHtml}`)
          .addTo(map);
      } else {
        this.hoverPopup?.setLngLat(e.lngLat);
      }
    };

    const handleDistrictMouseLeave = () => {
      map.getCanvas().style.cursor = '';
      if (this.hoveredDistrictId !== null) {
        setDistrictHoverState(this.hoveredDistrictId, false);
        this.hoveredDistrictId = null;
        this.syncDistrictLiftLayers();
      }
      this.hoverPopup?.remove();
    };

    const handleDistrictSelect = (districtIdRaw: unknown) => {
      const districtId = Number(districtIdRaw);
      if (Number.isFinite(districtId)) {
        this.districtClickCallback?.(districtId);
      }
    };

    // Hover & click across terrain-draped district fills, lifted overlay, and centroid markers
    for (const districtLayerId of ['layer-districts-fill', 'layer-districts-hover-lift'] as const) {
      map.on('mousemove', districtLayerId, handleDistrictMouseMove);
      map.on('mouseleave', districtLayerId, handleDistrictMouseLeave);
      map.on('click', districtLayerId, (e: MapLayerMouseEvent) => {
        handleDistrictSelect(e.features?.[0]?.properties?.['id']);
      });
    }

    map.on('click', 'layer-district-centroids', (e: MapLayerMouseEvent) => {
      handleDistrictSelect(e.features?.[0]?.properties?.['id']);
    });

    // POI & Cota 2750 hover tooltips
    const poiLayerIds = [
      'layer-pois-school',
      'layer-pois-hospital',
      'layer-pois-park',
      'layer-pois-green_area',
    ];

    for (const layerId of poiLayerIds) {
      map.on('mouseenter', layerId, (e: MapLayerMouseEvent) => {
        const feat = e.features?.[0];
        if (!feat) return;
        map.getCanvas().style.cursor = 'pointer';
        const p = feat.properties ?? {};
        const poiType = String(p['type'] ?? '');
        const label =
          poiType === 'school'
            ? '<span style="color:#2563eb;font-weight:600">Escuela / Colegio</span>'
            : poiType === 'hospital'
              ? '<span style="color:#dc2626;font-weight:600">Hospital / Centro de Salud</span>'
              : `<span style="color:#059669;font-weight:600">${String(p['sub_type'] || 'Área Verde')}</span>`;
        this.poiPopup
          ?.setLngLat(e.lngLat)
          .setHTML(`<strong>${String(p['name'] ?? '')}</strong><br>${label}`)
          .addTo(map);
      });

      map.on('mouseleave', layerId, () => {
        map.getCanvas().style.cursor = '';
        this.poiPopup?.remove();
      });
    }
  }

  private flushAllState(): void {
    this.applyBasemap(this.currentBasemap);
    this.syncDistrictGeoJsonSource();
    this.syncDistrictCentroidsSource();
    this.syncCota2750Source();
    this.syncPoiSources();
    // Inject NASA raster sources/layers lazily (they are not in the initial style spec
    // to avoid blocking the MapLibre 'load' event with potentially missing PNG endpoints).
    this.addRasterImageLayersIfMissing();
    this.renderInterventionMarkers();
    this.applyLayerLayoutVisibility(this.layerVisibilityMap);
    this.syncSelectedFeatureState();
    this.syncDistrictLiftLayers();
  }

  /**
   * Lazily adds the 5 NASA raster image sources and their corresponding raster layers
   * to the MapLibre map after the initial 'load' event fires.
   *
   * Sources are of type 'image' (single georeferenced PNG) pointing to backend raster
   * endpoints.  They are intentionally excluded from {@link buildInitialStyle} so that
   * a 404 / network error on those URLs does NOT prevent the MapLibre 'load' event
   * from firing and block the entire 3D initialization pipeline.
   *
   * Idempotent — safe to call multiple times; skips if already added.
   */
  private addRasterImageLayersIfMissing(): void {
    if (!this.map || !this.styleLoaded) {
      return;
    }

    const rasterDefs: Array<{
      sourceId: string;
      layerId: string;
      imageId: string;
      coords: [[number, number], [number, number], [number, number], [number, number]];
      opacity: number;
      layerKey: MapLayerKey;
    }> = [
      {
        sourceId: 'raster-lst2025',
        layerId: 'layer-raster-lst2025',
        imageId: 'lst_2025',
        coords: MAPLIBRE_DEFAULT_RASTER_COORDS,
        opacity: 0.82,
        layerKey: 'lst2025',
      },
      {
        sourceId: 'raster-ndvi2025',
        layerId: 'layer-raster-ndvi2025',
        imageId: 'ndvi_2025',
        coords: MAPLIBRE_DEFAULT_RASTER_COORDS,
        opacity: 0.82,
        layerKey: 'ndvi2025',
      },
      {
        sourceId: 'raster-hotspots',
        layerId: 'layer-raster-hotspots',
        imageId: 'hotspots_2024',
        coords: MAPLIBRE_HOTSPOTS_RASTER_COORDS,
        opacity: 0.9,
        layerKey: 'hotspots',
      },
      {
        sourceId: 'raster-deltaLst',
        layerId: 'layer-raster-deltaLst',
        imageId: 'delta_lst',
        coords: MAPLIBRE_DEFAULT_RASTER_COORDS,
        opacity: 0.85,
        layerKey: 'deltaLst',
      },
      {
        sourceId: 'raster-deltaNdvi',
        layerId: 'layer-raster-deltaNdvi',
        imageId: 'delta_ndvi',
        coords: MAPLIBRE_DEFAULT_RASTER_COORDS,
        opacity: 0.85,
        layerKey: 'deltaNdvi',
      },
    ];

    for (const def of rasterDefs) {
      // Add source only if it doesn't exist yet
      if (!this.map.getSource(def.sourceId)) {
        try {
          this.map.addSource(def.sourceId, this.buildRasterImageSpec(def.imageId, def.coords));
        } catch (err) {
          console.warn(`[MapLibreMapAdapter] Could not add raster source ${def.sourceId}:`, err);
          continue;
        }
      }

      // Add layer only if it doesn't exist yet; insert before districts so rasters sit below
      if (!this.map.getLayer(def.layerId)) {
        try {
          this.map.addLayer(
            {
              id: def.layerId,
              type: 'raster',
              source: def.sourceId,
              layout: { visibility: this.layerVisibilityMap[def.layerKey] ? 'visible' : 'none' },
              paint: { 'raster-opacity': def.opacity },
            },
            'layer-districts-fill', // insert below draped district fill & outline layers
          );
        } catch (err) {
          console.warn(`[MapLibreMapAdapter] Could not add raster layer ${def.layerId}:`, err);
        }
      }
    }
  }

  private applyTerrainAndSky(enable3D: boolean): void {
    if (!this.map || !this.styleLoaded) {
      return;
    }

    if (enable3D) {
      this.map.setTerrain({ source: 'terrain-dem', exaggeration: 1.45 });
      this.map.setSky({
        'sky-color': '#7dd3fc',
        'horizon-color': '#f0f9ff',
        'fog-color': '#f8fafc',
        'fog-ground-blend': 0.55,
        'horizon-fog-blend': 0.7,
        'sky-horizon-blend': 0.55,
        'atmosphere-blend': 0.65,
      });
    } else {
      this.map.setTerrain(null);
    }
  }

  async setMode(mode: MapMode): Promise<void> {
    this.currentMode = mode;
    if (!this.map || !this.styleLoaded) {
      return;
    }

    if (mode === '3d') {
      this.applyTerrainAndSky(true);
      this.map.easeTo({
        pitch: DEFAULT_PITCH_3D,
        bearing: DEFAULT_BEARING_3D,
        duration: 600,
        essential: true,
      });
    } else {
      this.applyTerrainAndSky(false);
      this.map.easeTo({
        pitch: 0,
        bearing: 0,
        duration: 480,
        essential: true,
      });
    }
  }

  setBasemap(basemap: BasemapType): void {
    this.currentBasemap = basemap;
    this.applyBasemap(basemap);
  }

  private applyBasemap(basemap: BasemapType): void {
    if (!this.map || !this.styleLoaded) {
      return;
    }

    const visibility = (match: boolean) => (match ? 'visible' : 'none');
    this.map.setLayoutProperty('layer-basemap-osm', 'visibility', visibility(basemap === 'osm'));
    this.map.setLayoutProperty('layer-basemap-topo', 'visibility', visibility(basemap === 'topo'));
    this.map.setLayoutProperty(
      'layer-basemap-opentopo',
      'visibility',
      visibility(basemap === 'opentopo'),
    );
  }

  setDistrictsData(
    geojson: DistrictGeoJSONCollection | null,
    districts: District[],
    metric: MetricType,
  ): void {
    this.cachedGeoJson = geojson;
    this.cachedDistricts = districts;
    this.currentMetric = metric;

    if (!this.map || !this.styleLoaded) {
      return;
    }

    this.syncDistrictGeoJsonSource();
    this.syncDistrictCentroidsSource();
    this.syncSelectedFeatureState();
  }

  private buildStyledDistrictGeoJson(): GeoJSON.FeatureCollection {
    if (!this.cachedGeoJson) {
      return emptyFeatureCollection();
    }

    const features = this.cachedGeoJson.features.map((feat: DistrictGeoJSONFeature) => {
      const props = feat.properties;
      const fillColor = getFillColorForDistrictProps(props, this.currentMetric);
      // Base extrusion height; selected +170m boost is evaluated directly on the GPU via feature-state
      const extrusionHeight = computeDistrictExtrusionHeight(props, this.currentMetric, false);

      return {
        type: 'Feature' as const,
        id: props.id,
        geometry: feat.geometry as GeoJSON.Geometry,
        properties: {
          ...props,
          surface_temp_c: props.microclimate?.surface_temp_c ?? null,
          ndvi_index: props.microclimate?.ndvi_index ?? null,
          fillColor,
          extrusionHeight,
        },
      };
    });

    return {
      type: 'FeatureCollection',
      features,
    };
  }

  private syncDistrictGeoJsonSource(): void {
    if (!this.map || !this.styleLoaded) {
      return;
    }

    const source = this.map.getSource('districts') as GeoJSONSource | undefined;
    if (!source) {
      return;
    }

    const styled = this.buildStyledDistrictGeoJson();
    source.setData(styled);

    if (
      !this.hasFittedInitialBounds &&
      this.activeDistrictId === null &&
      this.cachedGeoJson &&
      this.cachedGeoJson.features.length > 0
    ) {
      const bounds = this.computeGeoJsonBounds(this.cachedGeoJson.features);
      if (bounds) {
        this.hasFittedInitialBounds = true;
        this.map.fitBounds(bounds, {
          padding: { top: 24, bottom: 24, left: 24, right: 24 },
          pitch: this.currentMode === '3d' ? DEFAULT_PITCH_3D : 0,
          bearing: this.currentMode === '3d' ? DEFAULT_BEARING_3D : 0,
          duration: 680,
          essential: true,
        });
      }
    }
  }

  private syncDistrictCentroidsSource(): void {
    if (!this.map || !this.styleLoaded) {
      return;
    }

    const source = this.map.getSource('district-centroids') as GeoJSONSource | undefined;
    if (source) {
      const features: GeoJSON.Feature[] = this.cachedDistricts.map((d) => ({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [d.centroid.longitude, d.centroid.latitude],
        },
        properties: {
          id: d.id,
          name: d.name,
          zone: d.zone,
          has_fixed_sensor: d.has_fixed_sensor,
          station_name: d.station_name ?? '',
        },
      }));
      source.setData({ type: 'FeatureCollection', features });
    }

    this.renderDistrictLabelMarkers();
  }

  private renderDistrictLabelMarkers(): void {
    this.clearMarkers(this.districtLabelMarkers);
    if (!this.map || !this.layerVisibilityMap.districts) {
      return;
    }

    for (const d of this.cachedDistricts) {
      const el = document.createElement('div');
      el.className = 'district-number-label maplibregl-district-label';
      el.textContent = `D${d.id}`;
      el.title = d.name;

      const marker = new Marker({ element: el, anchor: 'center' })
        .setLngLat([d.centroid.longitude, d.centroid.latitude])
        .addTo(this.map);

      this.districtLabelMarkers.push(marker);
    }
  }

  setCota2750(geojson: Cota2750Feature | null): void {
    this.cachedCota2750 = geojson;
    this.syncCota2750Source();
  }

  private syncCota2750Source(): void {
    if (!this.map || !this.styleLoaded) {
      return;
    }
    const source = this.map.getSource('cota2750') as GeoJSONSource | undefined;
    if (!source) {
      return;
    }
    if (!this.cachedCota2750) {
      source.setData(emptyFeatureCollection());
      return;
    }
    source.setData({
      type: 'FeatureCollection',
      features: [this.cachedCota2750 as unknown as GeoJSON.Feature],
    });
  }

  setPois(poisByType: Record<POIType, POI[]>): void {
    this.cachedPois = poisByType;
    this.syncPoiSources();
  }

  private syncPoiSources(): void {
    if (!this.map || !this.styleLoaded) {
      return;
    }

    for (const type of POI_TYPES) {
      const source = this.map.getSource(`pois-${type}`) as GeoJSONSource | undefined;
      if (!source) continue;

      const pois = this.cachedPois[type] ?? [];
      const features: GeoJSON.Feature[] = [];
      for (const poi of pois) {
        const lat = poi.latitude ?? poi.lat;
        const lng = poi.longitude ?? poi.lng;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [lng, lat] },
          properties: {
            id: poi.id,
            name: poi.name,
            type: poi.type,
            sub_type: poi.sub_type ?? '',
            description: poi.description ?? '',
          },
        });
      }
      source.setData({ type: 'FeatureCollection', features });
    }
  }

  setInterventions(points: InterventionPoint[]): void {
    this.cachedInterventions = points;
    this.renderInterventionMarkers();
  }

  private renderInterventionMarkers(): void {
    this.clearMarkers(this.interventionMarkers);
    if (!this.map || !this.styleLoaded || !this.layerVisibilityMap.interventions) {
      return;
    }

    for (const item of this.cachedInterventions) {
      const visual = INTERVENTION_VISUALS[item.type] ?? INTERVENTION_VISUALS.pocket_park;
      const wrapper = document.createElement('div');
      wrapper.className = `intervention-marker ${visual.iconClass}`;
      wrapper.title = item.title;
      wrapper.innerHTML = `<div class="pulse-ring ${visual.ringClass}"></div>${visual.svgInner}`;

      const popupHtml = `
        <div class="intervention-popup-box">
          <div class="popup-header">
            <span class="popup-tag ${item.type}">${visual.badgeLabel}</span>
            <span class="popup-prio">${item.priority}</span>
          </div>
          <h4>${item.title}</h4>
          <div class="popup-metrics">
            <div class="metric-row">
              <span class="m-label">Pendiente (NASA SRTM):</span>
              <span class="m-val ${item.slope_pct > 15 ? 'steep' : 'flat'}">${item.slope_pct}% ${item.slope_pct > 15 ? '(Ladera)' : '(Planicie)'}</span>
            </div>
            <div class="metric-row">
              <span class="m-label">Elevación:</span>
              <span class="m-val">${item.elevation_m} m s.n.m.</span>
            </div>
            <div class="metric-row">
              <span class="m-label">Isla de Calor:</span>
              <span class="m-val">${item.heat_risk}</span>
            </div>
          </div>
          <p class="popup-reason">${item.reason}</p>
        </div>
      `;

      const popup = new Popup({ maxWidth: '300px', offset: 18 }).setHTML(popupHtml);
      const marker = new Marker({ element: wrapper, anchor: 'center' })
        .setLngLat([item.longitude, item.latitude])
        .setPopup(popup)
        .addTo(this.map);

      this.interventionMarkers.push(marker);
    }
  }

  updateMetric(metric: MetricType): void {
    this.currentMetric = metric;
    this.syncDistrictGeoJsonSource();
  }

  setLayersVisibility(layers: Record<MapLayerKey, boolean>): void {
    const prevDistricts = this.layerVisibilityMap.districts;
    const prevInterventions = this.layerVisibilityMap.interventions;
    this.layerVisibilityMap = { ...layers };

    if (!this.map || !this.styleLoaded) {
      return;
    }

    this.applyLayerLayoutVisibility(layers);

    if (layers.districts !== prevDistricts) {
      this.renderDistrictLabelMarkers();
    }
    if (layers.interventions !== prevInterventions) {
      this.renderInterventionMarkers();
    }
  }

  private applyLayerLayoutVisibility(layers: Record<MapLayerKey, boolean>): void {
    if (!this.map || !this.styleLoaded) {
      return;
    }

    const vis = (flag: boolean) => (flag ? 'visible' : 'none');

    this.map.setLayoutProperty('layer-districts-fill', 'visibility', vis(layers.districts));
    this.map.setLayoutProperty('layer-districts-outline-casing', 'visibility', vis(layers.districts));
    this.map.setLayoutProperty('layer-districts-outline', 'visibility', vis(layers.districts));
    for (const liftLayerId of [
      'layer-districts-hover-shadow',
      'layer-districts-hover-lift',
      'layer-districts-hover-outline',
    ] as const) {
      if (this.map.getLayer(liftLayerId)) {
        this.map.setLayoutProperty(liftLayerId, 'visibility', vis(layers.districts));
      }
    }
    this.map.setLayoutProperty('layer-district-centroids', 'visibility', vis(layers.districts));
    this.map.setLayoutProperty('layer-cota2750', 'visibility', vis(layers.cota2750));
    this.map.setLayoutProperty('layer-gamc-wms', 'visibility', vis(layers.radioUrbano));
    this.map.setLayoutProperty('layer-pois-school', 'visibility', vis(layers.schools));
    this.map.setLayoutProperty('layer-pois-hospital', 'visibility', vis(layers.hospitals));
    this.map.setLayoutProperty('layer-pois-park', 'visibility', vis(layers.greenAreas));
    this.map.setLayoutProperty('layer-pois-green_area', 'visibility', vis(layers.greenAreas));

    for (const key of RASTER_LAYER_KEYS) {
      const layerId = `layer-raster-${key}`;
      // Guard: raster layers are added lazily via addRasterImageLayersIfMissing();
      // they may not exist yet if flushAllState hasn't run or the source failed to load.
      if (this.map.getLayer(layerId)) {
        this.map.setLayoutProperty(layerId, 'visibility', vis(layers[key]));
      }
    }
  }

  highlightAndFocusDistrict(district: District | null): void {
    const previousId = this.activeDistrictId;
    this.activeDistrictId = district ? district.id : null;

    if (!this.map || !this.styleLoaded) {
      return;
    }

    if (previousId !== null) {
      this.map.setFeatureState({ source: 'districts', id: previousId }, { selected: false });
    }
    if (this.activeDistrictId !== null) {
      this.map.setFeatureState(
        { source: 'districts', id: this.activeDistrictId },
        { selected: true },
      );
    }
    this.syncDistrictLiftLayers();

    if (!district) {
      const bounds = this.cachedGeoJson
        ? this.computeGeoJsonBounds(this.cachedGeoJson.features)
        : null;

      if (bounds) {
        this.map.fitBounds(bounds, {
          padding: { top: 24, bottom: 24, left: 24, right: 24 },
          pitch: this.currentMode === '3d' ? DEFAULT_PITCH_3D : 0,
          bearing: this.currentMode === '3d' ? DEFAULT_BEARING_3D : 0,
          duration: 650,
          essential: true,
        });
      } else {
        this.map.easeTo({
          center: DEFAULT_CENTER_LNG_LAT,
          zoom: DEFAULT_ZOOM_3D,
          pitch: this.currentMode === '3d' ? DEFAULT_PITCH_3D : 0,
          bearing: this.currentMode === '3d' ? DEFAULT_BEARING_3D : 0,
          duration: 650,
          essential: true,
        });
      }
      return;
    }

    const feat = this.cachedGeoJson?.features.find((f) => Number(f.properties.id) === district.id);
    const featBounds = feat ? this.computeGeoJsonBounds([feat]) : null;
    const targetBounds: LngLatBoundsLike | null =
      featBounds ??
      (district.bbox?.length === 4
        ? [
            [district.bbox[0], district.bbox[1]],
            [district.bbox[2], district.bbox[3]],
          ]
        : null);

    if (targetBounds) {
      this.map.fitBounds(targetBounds, {
        padding: { top: 50, bottom: 50, left: 50, right: 430 },
        maxZoom: 14.2,
        pitch: this.currentMode === '3d' ? 60 : 0,
        bearing: this.currentMode === '3d' ? -15 : 0,
        duration: 700,
        essential: true,
      });
    } else {
      this.map.easeTo({
        center: [district.centroid.longitude, district.centroid.latitude],
        zoom: 13.8,
        pitch: this.currentMode === '3d' ? 60 : 0,
        bearing: this.currentMode === '3d' ? -15 : 0,
        duration: 700,
        essential: true,
      });
    }
  }

  private syncDistrictLiftLayers(): void {
    if (!this.map || !this.styleLoaded) {
      return;
    }
    const activeIds = Array.from(
      new Set(
        [this.activeDistrictId, this.hoveredDistrictId].filter(
          (id): id is number => id !== null && Number.isFinite(id),
        ),
      ),
    );
    const filterExpr =
      activeIds.length === 0
        ? (['==', ['get', 'id'], -1] as const)
        : (['in', ['get', 'id'], ['literal', activeIds]] as const);

    for (const layerId of [
      'layer-districts-hover-shadow',
      'layer-districts-hover-lift',
      'layer-districts-hover-outline',
    ] as const) {
      if (this.map.getLayer(layerId)) {
        this.map.setFilter(layerId, filterExpr as never);
      }
    }
  }

  private syncSelectedFeatureState(): void {
    if (!this.map || !this.styleLoaded) {
      return;
    }
    for (const d of this.cachedDistricts) {
      const selected = d.id === this.activeDistrictId;
      this.map.setFeatureState({ source: 'districts', id: d.id }, { selected });
    }
  }

  invalidateSize(): void {
    this.map?.resize();
  }

  getViewport(): { center: [number, number]; zoom: number } | null {
    if (!this.map) {
      return null;
    }
    const c = this.map.getCenter();
    return {
      center: [c.lat, c.lng],
      zoom: this.map.getZoom(),
    };
  }

  onDistrictClick(callback: (districtId: number) => void): void {
    this.districtClickCallback = callback;
  }

  destroy(): void {
    this.isDestroyed = true;
    this.styleLoaded = false;
    this.hoverPopup?.remove();
    this.hoverPopup = undefined;
    this.poiPopup?.remove();
    this.poiPopup = undefined;
    this.clearMarkers(this.districtLabelMarkers);
    this.clearMarkers(this.interventionMarkers);

    if (this.map) {
      this.map.stop();
      this.map.remove();
      this.map = undefined;
    }

    this.container = undefined;
    this.hasFittedInitialBounds = false;
    this.activeDistrictId = null;
    this.hoveredDistrictId = null;
  }

  private clearMarkers(list: Marker[]): void {
    for (const m of list) {
      m.remove();
    }
    list.length = 0;
  }

  private computeGeoJsonBounds(
    features: DistrictGeoJSONFeature[],
  ): [[number, number], [number, number]] | null {
    let minLng = Infinity;
    let minLat = Infinity;
    let maxLng = -Infinity;
    let maxLat = -Infinity;

    const visitCoord = (pt: number[]) => {
      if (pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
        minLng = Math.min(minLng, pt[0]);
        minLat = Math.min(minLat, pt[1]);
        maxLng = Math.max(maxLng, pt[0]);
        maxLat = Math.max(maxLat, pt[1]);
      }
    };

    for (const feat of features) {
      const g = feat.geometry;
      if (g.type === 'Polygon') {
        for (const ring of g.coordinates) {
          for (const pt of ring) visitCoord(pt);
        }
      } else if (g.type === 'MultiPolygon') {
        for (const poly of g.coordinates) {
          for (const ring of poly) {
            for (const pt of ring) visitCoord(pt);
          }
        }
      }
    }

    if (!Number.isFinite(minLng) || !Number.isFinite(minLat)) {
      return null;
    }
    return [
      [minLng, minLat],
      [maxLng, maxLat],
    ];
  }
}
