import * as L from 'leaflet';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Cota2750Feature,
  District,
  DistrictGeoJSONCollection,
  InterventionPoint,
  MapLayerKey,
  POI,
} from '../../../core/models';
import { LeafletMapAdapter } from './leaflet-map.adapter';

describe('LeafletMapAdapter', () => {
  let adapter: LeafletMapAdapter;
  let container: HTMLDivElement;

  const MOCK_OPTIONS = {
    apiBaseUrl: 'https://eco-urba.test/api/v1',
    center: [-17.406, -66.174] as [number, number],
    zoom: 12,
  };

  const DEFAULT_LAYERS: Record<MapLayerKey, boolean> = {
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

  const MOCK_DISTRICTS: District[] = [
    {
      id: 1,
      name: 'Distrito 1',
      zone: 'Norte',
      has_fixed_sensor: false,
      centroid: { latitude: -17.35, longitude: -66.16 },
      bbox: [-66.2, -17.38, -66.12, -17.32],
      microclimate: {
        ndvi_index: 0.3,
        surface_temp_c: 28.5,
        heat_island_risk: 'Moderado',
        tree_canopy_pct: 18.0,
        resilience_action: 'Corredores verdes',
      },
    },
    {
      id: 2,
      name: 'Distrito 2',
      zone: 'Norte',
      has_fixed_sensor: true,
      station_name: 'Estación MÓNICA Norte',
      centroid: { latitude: -17.37, longitude: -66.15 },
      bbox: [-66.2, -17.4, -66.12, -17.34],
      microclimate: {
        ndvi_index: 0.22,
        surface_temp_c: 32.1,
        heat_island_risk: 'Crítico',
        tree_canopy_pct: 9.5,
        resilience_action: 'Arbolado masivo',
      },
    },
  ];

  const MOCK_GEOJSON: DistrictGeoJSONCollection = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [-66.17, -17.36],
              [-66.15, -17.36],
              [-66.15, -17.38],
              [-66.17, -17.38],
              [-66.17, -17.36],
            ],
          ],
        },
        properties: {
          id: 1,
          name: 'Distrito 1',
          zone: 'Norte',
          has_fixed_sensor: false,
          centroid: [-66.16, -17.37],
          area_km2: 12.5,
          heat_island_risk: 'Moderado',
          tree_canopy_pct: 18.0,
        },
      },
      {
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [-66.16, -17.38],
              [-66.14, -17.38],
              [-66.14, -17.4],
              [-66.16, -17.4],
              [-66.16, -17.38],
            ],
          ],
        },
        properties: {
          id: 2,
          name: 'Distrito 2',
          zone: 'Norte',
          has_fixed_sensor: true,
          station_name: 'Estación MÓNICA Norte',
          centroid: [-66.15, -17.39],
          area_km2: 9.2,
          heat_island_risk: 'Crítico',
          tree_canopy_pct: 9.5,
        },
      },
    ],
  };

  const MOCK_COTA: Cota2750Feature = {
    type: 'Feature',
    geometry: {
      type: 'LineString',
      coordinates: [
        [-66.22, -17.33],
        [-66.1, -17.33],
      ],
    },
    properties: {
      name: 'Cota 2750',
      description: 'Límite Parque Tunari',
    },
  };

  beforeEach(() => {
    container = document.createElement('div');
    container.style.width = '800px';
    container.style.height = '600px';
    document.body.appendChild(container);
    adapter = new LeafletMapAdapter();
  });

  afterEach(() => {
    adapter.destroy();
    container.remove();
    vi.restoreAllMocks();
  });

  it('initializes map with optimized tile layer options and single SVG renderer', async () => {
    await adapter.initialize(container, MOCK_OPTIONS);

    expect(container.classList.contains('leaflet-container')).toBe(true);
    expect(container.classList.contains('map-macro-view')).toBe(true);

    const internalMap = (adapter as unknown as { map: L.Map }).map;
    const osmTile = (adapter as unknown as { osmBaseTile: L.TileLayer }).osmBaseTile;
    const esriTile = (adapter as unknown as { esriTopoTile: L.TileLayer }).esriTopoTile;
    const openTopoTile = (adapter as unknown as { openTopoTile: L.TileLayer }).openTopoTile;

    expect(osmTile.options.keepBuffer).toBe(3);
    expect(osmTile.options.updateWhenIdle).toBe(true);
    expect(osmTile.options.updateWhenZooming).toBe(false);
    expect(esriTile.options.updateWhenZooming).toBe(false);
    expect(openTopoTile.options.updateWhenZooming).toBe(false);
    expect(internalMap.hasLayer(osmTile)).toBe(true);
  });

  it('renders district polygons without heavy CSS drop-shadow classes and updates metric styles', async () => {
    await adapter.initialize(container, MOCK_OPTIONS);
    const clickSpy = vi.fn();
    adapter.onDistrictClick(clickSpy);

    adapter.setDistrictsData(MOCK_GEOJSON, MOCK_DISTRICTS, 'risk');

    const svgElements = container.querySelectorAll('.leaflet-overlay-pane svg');
    expect(svgElements.length).toBe(1);

    adapter.updateMetric('vegetation');
    adapter.updateMetric('goal');
    adapter.updateMetric('risk');

    adapter.highlightAndFocusDistrict(MOCK_DISTRICTS[0]);
    expect(container.querySelector('.district-selected')).toBeNull();

    adapter.highlightAndFocusDistrict(null);
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('toggles schoolsLayer and hospitalsLayer exclusively on zoomend >= 14 when enabled', async () => {
    await adapter.initialize(container, MOCK_OPTIONS);

    const mockSchools: POI[] = [
      {
        id: 'sch-1',
        name: 'Colegio Sucre',
        type: 'school',
        lat: -17.39,
        lng: -66.15,
        latitude: -17.39,
        longitude: -66.15,
        district_id: 1,
      },
    ];
    const mockHospitals: POI[] = [
      {
        id: 'hosp-1',
        name: 'Hospital Viedma',
        type: 'hospital',
        lat: -17.38,
        lng: -66.14,
        latitude: -17.38,
        longitude: -66.14,
        district_id: 2,
      },
    ];

    adapter.setPois({
      school: mockSchools,
      hospital: mockHospitals,
      park: [],
      green_area: [],
    });

    // No L.divIcon DOM nodes created for POIs
    expect(container.querySelectorAll('.poi-custom-container').length).toBe(0);

    const internal = adapter as unknown as {
      map: L.Map;
      schoolsLayer: L.LayerGroup;
      hospitalsLayer: L.LayerGroup;
    };

    // At zoom 12 (< 14), schools and hospitals remain hidden even when layerVisibilityMap is true
    expect(internal.map.hasLayer(internal.schoolsLayer)).toBe(false);
    expect(internal.map.hasLayer(internal.hospitalsLayer)).toBe(false);

    // Zoom to 14 -> zoomend shows schools and hospitals
    internal.map.setZoom(14, { animate: false });
    expect(container.classList.contains('map-detailed-view')).toBe(true);
    expect(internal.map.hasLayer(internal.schoolsLayer)).toBe(true);
    expect(internal.map.hasLayer(internal.hospitalsLayer)).toBe(true);

    // Disable hospitals via setLayersVisibility -> hospitals hidden even at zoom 14
    adapter.setLayersVisibility({ ...DEFAULT_LAYERS, hospitals: false });
    expect(internal.map.hasLayer(internal.schoolsLayer)).toBe(true);
    expect(internal.map.hasLayer(internal.hospitalsLayer)).toBe(false);

    // Zoom back to 12 -> zoomend hides schools again
    internal.map.setZoom(12, { animate: false });
    expect(container.classList.contains('map-macro-view')).toBe(true);
    expect(internal.map.hasLayer(internal.schoolsLayer)).toBe(false);
  });

  it('renders interventions, cota2750, WMS, and rasters with configured API base URL', async () => {
    await adapter.initialize(container, MOCK_OPTIONS);

    const mockInterventions: InterventionPoint[] = [
      {
        id: 'int-1',
        title: 'Reforestación Coronilla',
        type: 'tree_planting',
        latitude: -17.4,
        longitude: -66.16,
        reason: 'Reducción de isla de calor',
        slope_pct: 12.5,
        elevation_m: 2570,
        heat_risk: 'Crítico',
        priority: 'Alta',
        buffer_distance_m: 100,
      },
    ];

    adapter.setCota2750(MOCK_COTA);
    adapter.setInterventions(mockInterventions);
    expect(container.querySelectorAll('.intervention-div-icon').length).toBe(1);

    adapter.setLayersVisibility({
      ...DEFAULT_LAYERS,
      cota2750: true,
      radioUrbano: true,
      lst2025: true,
      hotspots: true,
      deltaLst: true,
      deltaNdvi: true,
      interventions: false,
    });

    const internal = adapter as unknown as {
      map: L.Map;
      cota2750Line: L.GeoJSON;
      radioUrbanoGamcWms: L.TileLayer.WMS;
      rasterLayers: Partial<Record<MapLayerKey, L.ImageOverlay>>;
      interventionsLayer: L.LayerGroup;
    };

    expect(internal.map.hasLayer(internal.cota2750Line)).toBe(true);
    expect(internal.map.hasLayer(internal.radioUrbanoGamcWms)).toBe(true);
    expect(internal.map.hasLayer(internal.rasterLayers.lst2025!)).toBe(true);
    expect(internal.map.hasLayer(internal.rasterLayers.hotspots!)).toBe(true);
    expect(internal.map.hasLayer(internal.interventionsLayer)).toBe(false);

    adapter.setBasemap('topo');
    adapter.setBasemap('opentopo');
    adapter.setBasemap('clean');
    adapter.setBasemap('osm');

    adapter.setCota2750(null);
    expect(() => adapter.invalidateSize()).not.toThrow();
  });
});
