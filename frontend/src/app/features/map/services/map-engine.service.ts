import { Injectable } from '@angular/core';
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
import { LeafletMapAdapter } from '../adapters/leaflet-map.adapter';
import { MapLibreMapStubAdapter } from '../adapters/maplibre-map.stub.adapter';
import type { IMapEngine, MapInitOptions } from '../models/map-engine.interface';

const EMPTY_POIS: Record<POIType, POI[]> = {
  school: [],
  hospital: [],
  park: [],
  green_area: [],
};

/**
 * Orchestrator service for EcoUrba's GIS & Graphics rendering engines.
 *
 * Delegates all rendering to an active {@link IMapEngine} adapter:
 * - 2D: {@link LeafletMapAdapter} (lightweight initial bundle, optimized SVG/Canvas)
 * - 3D: lazy-loaded `MapLibreMapAdapter` (WebGL terrain DEM + 3D district extrusions)
 */
@Injectable({ providedIn: 'root' })
export class MapEngineService implements IMapEngine {
  private readonly leafletAdapter = new LeafletMapAdapter();
  private mapLibreAdapter: IMapEngine = new MapLibreMapStubAdapter();
  private hasReal3DEngine = false;
  private activeEngine: IMapEngine = this.leafletAdapter;
  private modeEpoch = 0;

  private container?: HTMLElement;
  private options?: MapInitOptions;
  private currentMode: MapMode = '2d';
  private currentMetric: MetricType = 'risk';
  private currentBasemap: BasemapType = 'osm';
  private cachedDistricts: District[] = [];
  private cachedGeoJson: DistrictGeoJSONCollection | null = null;
  private cachedCota2750: Cota2750Feature | null = null;
  private cachedPois: Record<POIType, POI[]> = { ...EMPTY_POIS };
  private cachedInterventions: InterventionPoint[] = [];
  private cachedLayersVisibility?: Record<MapLayerKey, boolean>;
  private cachedSelectedDistrict: District | null = null;
  private districtClickCallback?: (districtId: number) => void;

  /**
   * Registers a concrete 3D engine instance (used by lazy loader or tests).
   */
  async register3DEngine(engine: IMapEngine): Promise<void> {
    this.mapLibreAdapter = engine;
    this.hasReal3DEngine = true;
    if (this.currentMode === '3d' && this.container && this.options) {
      await this.swapActiveEngine(this.mapLibreAdapter);
    }
  }

  async initialize(container: HTMLElement, options: MapInitOptions): Promise<void> {
    this.container = container;
    this.options = options;

    if (this.currentMode === '3d') {
      await this.ensureReal3DEngineLoaded();
      this.activeEngine = this.hasReal3DEngine ? this.mapLibreAdapter : this.leafletAdapter;
    } else {
      this.activeEngine = this.leafletAdapter;
    }

    await this.activeEngine.initialize(container, options);
    this.syncStateToEngine(this.activeEngine);
  }

  async setMode(mode: MapMode): Promise<void> {
    if (this.currentMode === mode) {
      return;
    }

    const epoch = ++this.modeEpoch;
    this.currentMode = mode;

    if (mode === '3d' && !this.hasReal3DEngine) {
      await this.ensureReal3DEngineLoaded();
      if (epoch !== this.modeEpoch || this.currentMode !== '3d') {
        return;
      }
    }

    if (!this.hasReal3DEngine) {
      this.syncStateToEngine(this.mapLibreAdapter);
      await this.mapLibreAdapter.setMode(mode);
      await this.activeEngine.setMode(mode);
      return;
    }

    const targetEngine = mode === '3d' ? this.mapLibreAdapter : this.leafletAdapter;
    await this.swapActiveEngine(targetEngine, epoch);
    if (epoch !== this.modeEpoch) {
      return;
    }
    await this.activeEngine.setMode(this.currentMode);
  }

  setBasemap(basemap: BasemapType): void {
    this.currentBasemap = basemap;
    this.activeEngine.setBasemap(basemap);
  }

  setDistrictsData(
    geojson: DistrictGeoJSONCollection | null,
    districts: District[],
    metric: MetricType,
  ): void {
    this.cachedGeoJson = geojson;
    this.cachedDistricts = districts;
    this.currentMetric = metric;
    this.activeEngine.setDistrictsData(geojson, districts, metric);
  }

  setCota2750(geojson: Cota2750Feature | null): void {
    this.cachedCota2750 = geojson;
    this.activeEngine.setCota2750(geojson);
  }

  setPois(poisByType: Record<POIType, POI[]>): void {
    this.cachedPois = poisByType;
    this.activeEngine.setPois(poisByType);
  }

  setInterventions(points: InterventionPoint[]): void {
    this.cachedInterventions = points;
    this.activeEngine.setInterventions(points);
  }

  updateMetric(metric: MetricType): void {
    this.currentMetric = metric;
    this.activeEngine.updateMetric(metric);
  }

  setLayersVisibility(layers: Record<MapLayerKey, boolean>): void {
    this.cachedLayersVisibility = { ...layers };
    this.activeEngine.setLayersVisibility(layers);
  }

  highlightAndFocusDistrict(district: District | null): void {
    this.cachedSelectedDistrict = district;
    this.activeEngine.highlightAndFocusDistrict(district);
  }

  getViewport(): { center: [number, number]; zoom: number } | null {
    return this.activeEngine.getViewport?.() ?? null;
  }

  invalidateSize(): void {
    this.activeEngine.invalidateSize();
  }

  onDistrictClick(callback: (districtId: number) => void): void {
    this.districtClickCallback = callback;
    this.activeEngine.onDistrictClick(callback);
  }

  destroy(): void {
    this.modeEpoch++;
    this.activeEngine.destroy();
    if (this.mapLibreAdapter !== this.activeEngine) {
      this.mapLibreAdapter.destroy();
    }
    this.activeEngine = this.leafletAdapter;
    this.currentMode = '2d';
    this.container = undefined;
    this.options = undefined;
    this.cachedDistricts = [];
    this.cachedGeoJson = null;
    this.cachedCota2750 = null;
    this.cachedPois = { ...EMPTY_POIS };
    this.cachedInterventions = [];
    this.cachedLayersVisibility = undefined;
    this.cachedSelectedDistrict = null;
    this.districtClickCallback = undefined;
  }

  private async ensureReal3DEngineLoaded(): Promise<void> {
    if (this.hasReal3DEngine) {
      return;
    }
    try {
      const mod = await import('../adapters/maplibre-map.adapter');
      this.mapLibreAdapter = new mod.MapLibreMapAdapter();
      this.hasReal3DEngine = true;
    } catch (err) {
      console.warn('[MapEngineService] Failed to lazy-load MapLibre 3D engine:', err);
    }
  }

  private async swapActiveEngine(targetEngine: IMapEngine, epoch?: number): Promise<void> {
    if (targetEngine === this.activeEngine) {
      return;
    }

    const prevViewport = this.activeEngine.getViewport?.() ?? null;
    this.activeEngine.destroy();
    this.activeEngine = targetEngine;

    if (this.container && this.options) {
      const nextOptions: MapInitOptions = prevViewport
        ? { ...this.options, center: prevViewport.center, zoom: prevViewport.zoom }
        : this.options;
      try {
        await this.activeEngine.initialize(this.container, nextOptions);
        if (epoch !== undefined && epoch !== this.modeEpoch) {
          return;
        }
        this.syncStateToEngine(this.activeEngine);
        this.activeEngine.invalidateSize();
      } catch (err) {
        console.warn('[MapEngineService] Engine initialization failed, reverting to 2D Leaflet:', err);
        this.activeEngine.destroy();
        this.activeEngine = this.leafletAdapter;
        this.currentMode = '2d';
        await this.activeEngine.initialize(this.container, nextOptions);
        this.syncStateToEngine(this.activeEngine);
        this.activeEngine.invalidateSize();
      }
    }
  }

  private syncStateToEngine(engine: IMapEngine): void {
    engine.setBasemap(this.currentBasemap);

    if (this.cachedDistricts.length > 0 || this.cachedGeoJson) {
      engine.setDistrictsData(this.cachedGeoJson, this.cachedDistricts, this.currentMetric);
    }

    if (this.cachedCota2750) {
      engine.setCota2750(this.cachedCota2750);
    }

    engine.setPois(this.cachedPois);

    if (this.cachedInterventions.length > 0) {
      engine.setInterventions(this.cachedInterventions);
    }

    if (this.cachedLayersVisibility) {
      engine.setLayersVisibility(this.cachedLayersVisibility);
    }

    if (this.cachedSelectedDistrict) {
      engine.highlightAndFocusDistrict(this.cachedSelectedDistrict);
    }

    if (this.districtClickCallback) {
      engine.onDistrictClick(this.districtClickCallback);
    }
  }
}
