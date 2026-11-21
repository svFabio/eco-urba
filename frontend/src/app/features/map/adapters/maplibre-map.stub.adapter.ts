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
import type { IMapEngine, MapInitOptions } from '../models/map-engine.interface';

const DEFAULT_CENTER: [number, number] = [-17.406, -66.174];
const DEFAULT_ZOOM = 12;

/**
 * Architectural 3D WebGL stub for future MapLibre GL integration (`maplibre-gl`).
 *
 * Implements {@link IMapEngine} cleanly without importing `maplibre-gl` during the
 * Leaflet refactor phase so bundle size and runtime stability remain unaffected.
 *
 * Extension hooks for the upcoming 3D milestone:
 * - `pitch`: `60` deg isometric/oblique camera tilt for Cochabamba valley relief.
 * - `bearing`: `-15` deg azimuth aligned with the Cordillera del Tunari piedmont.
 * - `terrain`: `raster-dem` source (NASA SRTM 30m / Copernicus DEM for Parque Nacional Tunari)
 *   wired via `map.setTerrain({ source: 'tunari-dem', exaggeration: 1.4 })`.
 * - `fill-extrusion`: 3D extruded district polygons (`fill-extrusion-height` and
 *   `fill-extrusion-color`) driven by thermal risk, NDVI, or 44% canopy deficit.
 * - `raster`: georeferenced NASA `image` sources (`lst_2025`, `ndvi_2025`, `hotspots_2024`,
 *   `delta_lst`, `delta_ndvi`) and GAMC WMS `raster` tile source (`radioUrbano`).
 */
export class MapLibreMapStubAdapter implements IMapEngine {
  private container?: HTMLElement;
  private options?: MapInitOptions;
  private mode: MapMode = '3d';
  private basemap: BasemapType = 'osm';
  private metric: MetricType = 'risk';
  private districts: District[] = [];
  private geojson: DistrictGeoJSONCollection | null = null;
  private cota2750GeoJson: Cota2750Feature | null = null;
  private poisByType: Record<POIType, POI[]> = {
    school: [],
    hospital: [],
    park: [],
    green_area: [],
  };
  private interventions: InterventionPoint[] = [];
  private layersVisibility: Partial<Record<MapLayerKey, boolean>> = {};
  private selectedDistrict: District | null = null;
  private districtClickCb?: (districtId: number) => void;

  /**
   * Initializes the future MapLibre GL instance with 3D terrain camera defaults:
   * `pitch: 60`, `bearing: -15`, and DEM terrain source for Parque Tunari.
   */
  async initialize(container: HTMLElement, options: MapInitOptions): Promise<void> {
    this.container = container;
    this.options = options;

    const center = options.center ?? DEFAULT_CENTER;
    const zoom = options.zoom ?? DEFAULT_ZOOM;

    console.info(
      '[MapLibreMapStubAdapter] 3D engine hook ready (Leaflet stays active until MapLibre milestone):',
      {
        center,
        zoom,
        pitch: 60,
        bearing: -15,
        terrain: 'NASA SRTM 30m DEM (Parque Nacional Tunari)',
        extrusionLayer: 'districts-fill-extrusion',
      },
    );
  }

  /**
   * Transitions camera `pitch` (0° in 2D vs 60° in 3D) and terrain exaggeration.
   */
  async setMode(mode: MapMode): Promise<void> {
    this.mode = mode;
    console.info(`[MapLibreMapStubAdapter] Target map mode: ${this.mode}`);
  }

  /**
   * Switches MapLibre GL `raster` basemap style layers (OSM, Esri Topo, OpenTopoMap, or clean).
   */
  setBasemap(basemap: BasemapType): void {
    this.basemap = basemap;
  }

  /**
   * Registers GeoJSON `districts` source and `fill-extrusion` layer properties.
   */
  setDistrictsData(
    geojson: DistrictGeoJSONCollection | null,
    districts: District[],
    metric: MetricType,
  ): void {
    this.geojson = geojson;
    this.districts = districts;
    this.metric = metric;
  }

  /**
   * Registers the Cota 2750 m.s.n.m. boundary `line` draped over the Parque Tunari `terrain` DEM.
   */
  setCota2750(geojson: Cota2750Feature | null): void {
    this.cota2750GeoJson = geojson;
  }

  /**
   * Registers `circle` / `symbol` layers for schools, hospitals, parks, and green areas.
   */
  setPois(poisByType: Record<POIType, POI[]>): void {
    this.poisByType = {
      school: poisByType.school ?? [],
      hospital: poisByType.hospital ?? [],
      park: poisByType.park ?? [],
      green_area: poisByType.green_area ?? [],
    };
  }

  /**
   * Registers 3D intervention markers/extrusions for AI candidate sites.
   */
  setInterventions(points: InterventionPoint[]): void {
    this.interventions = points;
  }

  /**
   * Updates `fill-extrusion-color` and `fill-extrusion-height` expressions for the active metric.
   */
  updateMetric(metric: MetricType): void {
    this.metric = metric;
  }

  /**
   * Toggles visibility on `fill-extrusion`, `raster` (NASA LST/NDVI/Hotspots/Delta & GAMC WMS),
   * `line` (Cota 2750), and POI `circle` layers.
   */
  setLayersVisibility(layers: Record<MapLayerKey, boolean>): void {
    this.layersVisibility = { ...layers };
  }

  /**
   * Flies the 3D camera (`flyTo` / `fitBounds` with `pitch: 60`, `bearing: -15`) to the district.
   */
  highlightAndFocusDistrict(district: District | null): void {
    this.selectedDistrict = district;
    if (this.selectedDistrict) {
      console.info(
        `[MapLibreMapStubAdapter] 3D focus hook for District ${this.selectedDistrict.id} (${this.selectedDistrict.name})`,
      );
    }
  }

  /**
   * Invokes `map.resize()` on layout transitions in the MapLibre GL instance.
   */
  invalidateSize(): void {
    // Hook: map?.resize()
  }

  /**
   * Subscribes to `fill-extrusion` click interactions to emit the clicked district ID.
   */
  onDistrictClick(callback: (districtId: number) => void): void {
    this.districtClickCb = callback;
  }

  /**
   * Tears down MapLibre GL sources, layers, and WebGL context (`map.remove()`).
   */
  destroy(): void {
    this.container = undefined;
    this.options = undefined;
    this.districts = [];
    this.geojson = null;
    this.cota2750GeoJson = null;
    this.poisByType = { school: [], hospital: [], park: [], green_area: [] };
    this.interventions = [];
    this.layersVisibility = {};
    this.selectedDistrict = null;
    this.districtClickCb = undefined;
  }
}
