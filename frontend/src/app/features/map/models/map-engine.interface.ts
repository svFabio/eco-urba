import type {
  BasemapType,
  Cota2750Feature,
  District,
  DistrictGeoJSONCollection,
  InterventionPoint,
  MapLayerKey,
  MapMode,
  MetricType,
  POI,
  POIType,
} from '../../../core/models';

/**
 * Engine-agnostic initialization parameters for EcoUrba map viewports.
 */
export interface MapInitOptions {
  apiBaseUrl: string;
  center?: [number, number];
  zoom?: number;
}

/** Alias kept for compatibility across map adapters and services. */
export type MapEngineOptions = MapInitOptions;

/**
 * Decoupled GIS & Graphics engine contract.
 * Abstracts 2D (Leaflet) and future 3D (MapLibre GL) implementations
 * without leaking Leaflet or WebGL types outside features/map/.
 */
export interface IMapEngine {
  initialize(container: HTMLElement, options: MapInitOptions): Promise<void>;
  setMode(mode: MapMode): Promise<void>;
  setBasemap(basemap: BasemapType): void;
  setDistrictsData(
    geojson: DistrictGeoJSONCollection | null,
    districts: District[],
    metric: MetricType,
  ): void;
  setCota2750(geojson: Cota2750Feature | null): void;
  setPois(poisByType: Record<POIType, POI[]>): void;
  setInterventions(points: InterventionPoint[]): void;
  updateMetric(metric: MetricType): void;
  setLayersVisibility(layers: Record<MapLayerKey, boolean>): void;
  highlightAndFocusDistrict(district: District | null): void;
  getViewport?(): { center: [number, number]; zoom: number } | null;
  invalidateSize(): void;
  onDistrictClick(callback: (districtId: number) => void): void;
  destroy(): void;
}
