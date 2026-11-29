import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  District,
  DistrictGeoJSONCollection,
  InterventionPoint,
  MapLayerKey,
  POI,
} from '../../../core/models';

const mockSources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
const mockHandlers = new Map<string, Array<(...args: unknown[]) => void>>();

const mockMapInstance = {
  addControl: vi.fn(),
  on: vi.fn((event: string, layerOrCb: unknown, maybeCb?: unknown) => {
    const key = typeof layerOrCb === 'string' ? `${event}:${layerOrCb}` : event;
    const cb = (typeof layerOrCb === 'function' ? layerOrCb : maybeCb) as (...args: unknown[]) => void;
    const list = mockHandlers.get(key) ?? [];
    list.push(cb);
    mockHandlers.set(key, list);
  }),
  once: vi.fn((event: string, cb: (...args: unknown[]) => void) => {
    const list = mockHandlers.get(event) ?? [];
    list.push(cb);
    mockHandlers.set(event, list);
  }),
  getSource: vi.fn((id: string) => {
    if (!mockSources.has(id)) {
      mockSources.set(id, { setData: vi.fn() });
    }
    return mockSources.get(id);
  }),
  addSource: vi.fn(),
  addLayer: vi.fn(),
  getLayer: vi.fn((id: string) => ({ id })),
  setFilter: vi.fn(),
  setLayoutProperty: vi.fn(),
  setFeatureState: vi.fn(),
  setTerrain: vi.fn(),
  setSky: vi.fn(),
  flyTo: vi.fn(),
  easeTo: vi.fn(),
  fitBounds: vi.fn(),
  resize: vi.fn(),
  stop: vi.fn(),
  remove: vi.fn(),
  getCenter: vi.fn(() => ({ lat: -17.4, lng: -66.16 })),
  getZoom: vi.fn(() => 12.5),
  getCanvas: vi.fn(() => ({ style: { cursor: '' } })),
};

const mockMarkerInstances: Array<{ remove: ReturnType<typeof vi.fn> }> = [];
const mockPopupInstances: Array<{ remove: ReturnType<typeof vi.fn> }> = [];

vi.mock('maplibre-gl', () => {
  class MockMap {
    constructor(public readonly options: unknown) {
      return mockMapInstance as unknown as MockMap;
    }
  }
  class MockNavigationControl {}
  class MockPopup {
    setLngLat = vi.fn(() => this);
    setHTML = vi.fn(() => this);
    addTo = vi.fn(() => this);
    remove = vi.fn();
    constructor() {
      mockPopupInstances.push(this);
    }
  }
  class MockMarker {
    setLngLat = vi.fn(() => this);
    setPopup = vi.fn(() => this);
    addTo = vi.fn(() => this);
    remove = vi.fn();
    constructor() {
      mockMarkerInstances.push(this);
    }
  }
  return {
    MapLibreMap: MockMap,
    NavigationControl: MockNavigationControl,
    Popup: MockPopup,
    Marker: MockMarker,
    setWorkerUrl: vi.fn(),
  };
});

import {
  MAPLIBRE_DEFAULT_RASTER_COORDS,
  MAPLIBRE_HOTSPOTS_RASTER_COORDS,
  MapLibreMapAdapter,
  computeDistrictExtrusionHeight,
} from './maplibre-map.adapter';

describe('MapLibreMapAdapter', () => {
  let adapter: MapLibreMapAdapter;
  let container: HTMLDivElement;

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
      id: 5,
      name: 'Distrito 5',
      zone: 'Sur Central',
      has_fixed_sensor: true,
      station_name: 'Red MÓNICA',
      centroid: { latitude: -17.41, longitude: -66.15 },
      bbox: [-66.17, -17.43, -66.13, -17.39],
      microclimate: {
        ndvi_index: 0.21,
        surface_temp_c: 32.8,
        heat_island_risk: 'Crítico',
        tree_canopy_pct: 9.8,
        resilience_action: 'Anillo verde',
        hotspot_2024_pct: 50.2,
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
              [-66.17, -17.43],
              [-66.13, -17.43],
              [-66.13, -17.39],
              [-66.17, -17.43],
            ],
          ],
        },
        properties: {
          id: 5,
          name: 'Distrito 5',
          zone: 'Sur Central',
          has_fixed_sensor: true,
          centroid: [-66.15, -17.41],
          area_km2: 8.5,
          heat_island_risk: 'Crítico',
          tree_canopy_pct: 9.8,
          hotspot_2024_pct: 50.2,
          microclimate: MOCK_DISTRICTS[0].microclimate,
        },
      },
    ],
  };

  beforeEach(() => {
    mockSources.clear();
    mockHandlers.clear();
    mockMarkerInstances.length = 0;
    mockPopupInstances.length = 0;
    vi.clearAllMocks();

    container = document.createElement('div');
    container.classList.add('map-macro-view');
    document.body.appendChild(container);
    adapter = new MapLibreMapAdapter();
  });

  afterEach(() => {
    adapter.destroy();
    container.remove();
  });

  it('computes 3D extrusion heights by metric and applies selection boost', () => {
    const props = MOCK_GEOJSON.features[0].properties;
    const riskH = computeDistrictExtrusionHeight(props, 'risk', false);
    const riskSelectedH = computeDistrictExtrusionHeight(props, 'risk', true);
    const vegH = computeDistrictExtrusionHeight(props, 'vegetation', false);
    const goalH = computeDistrictExtrusionHeight(props, 'goal', false);

    expect(riskH).toBeGreaterThan(600);
    expect(riskSelectedH).toBe(riskH + 170);
    expect(vegH).toBeGreaterThan(200);
    expect(goalH).toBeGreaterThan(100);
  });

  it('defines valid [lng, lat] 4-corner coordinates for NASA raster image sources', () => {
    expect(MAPLIBRE_DEFAULT_RASTER_COORDS).toHaveLength(4);
    expect(MAPLIBRE_HOTSPOTS_RASTER_COORDS).toHaveLength(4);
    // Top-left lng is west (-66.29...), lat is north (-17.26...)
    expect(MAPLIBRE_DEFAULT_RASTER_COORDS[0][0]).toBeLessThan(-66.2);
    expect(MAPLIBRE_DEFAULT_RASTER_COORDS[0][1]).toBeGreaterThan(-17.3);
  });

  it('initializes terrain, extrusions, POIs, interventions, and mode transitions on load', async () => {
    const clickSpy = vi.fn();
    adapter.onDistrictClick(clickSpy);

    await adapter.initialize(container, {
      apiBaseUrl: 'https://eco-urba.test/api/v1',
      center: [-17.406, -66.174],
      zoom: 12,
    });

    expect(container.classList.contains('map-macro-view')).toBe(false);

    // Push state prior to style load
    adapter.setBasemap('topo');
    adapter.setDistrictsData(MOCK_GEOJSON, MOCK_DISTRICTS, 'risk');
    adapter.setPois({
      school: [{ id: 's1', name: 'Escuela 1', type: 'school', lat: -17.41, lng: -66.15, latitude: -17.41, longitude: -66.15, district_id: 5 }] as POI[],
      hospital: [],
      park: [],
      green_area: [],
    });
    adapter.setInterventions([{
      id: 'int-1',
      title: 'Arbolado',
      type: 'tree_planting',
      latitude: -17.41,
      longitude: -66.15,
      reason: 'Sombra',
      slope_pct: 2,
      elevation_m: 2560,
      heat_risk: 'Crítico',
      priority: 'Alta',
      buffer_distance_m: 200,
    }] as InterventionPoint[]);
    adapter.setLayersVisibility({ ...DEFAULT_LAYERS, cota2750: true, lst2025: true });

    // Trigger MapLibre load event
    const loadHandlers = mockHandlers.get('load') ?? [];
    expect(loadHandlers.length).toBe(1);
    loadHandlers[0]();

    expect(mockMapInstance.setTerrain).toHaveBeenCalledWith({
      source: 'terrain-dem',
      exaggeration: 1.45,
    });
    expect(mockMapInstance.setSky).toHaveBeenCalled();
    expect(mockMapInstance.setLayoutProperty).toHaveBeenCalledWith(
      'layer-basemap-topo',
      'visibility',
      'visible',
    );
    expect(mockMapInstance.setLayoutProperty).toHaveBeenCalledWith(
      'layer-raster-lst2025',
      'visibility',
      'visible',
    );
    expect(mockSources.get('districts')?.setData).toHaveBeenCalled();
    expect(mockSources.get('pois-school')?.setData).toHaveBeenCalled();
    expect(mockMarkerInstances.length).toBe(2); // 1 district label + 1 intervention marker

    // Hover draped district fill -> sets GPU hover state & lifts district overlay
    const moveHandlers = mockHandlers.get('mousemove:layer-districts-fill') ?? [];
    moveHandlers[0]({ features: [{ properties: { id: 5, name: 'Distrito 5' } }], lngLat: { lng: -66.15, lat: -17.41 } });
    expect(mockMapInstance.setFeatureState).toHaveBeenCalledWith(
      { source: 'districts', id: 5 },
      { hover: true },
    );
    expect(mockMapInstance.setFilter).toHaveBeenCalledWith(
      'layer-districts-hover-lift',
      ['in', ['get', 'id'], ['literal', [5]]],
    );

    // Click draped district fill -> forwards ID
    const fillClickHandlers = mockHandlers.get('click:layer-districts-fill') ?? [];
    fillClickHandlers[0]({ features: [{ properties: { id: 5 } }] });
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledWith(5);

    // Focus district & update metric
    adapter.highlightAndFocusDistrict(MOCK_DISTRICTS[0]);
    expect(mockMapInstance.setFeatureState).toHaveBeenCalledWith(
      { source: 'districts', id: 5 },
      { selected: true },
    );
    expect(mockMapInstance.fitBounds).toHaveBeenCalled();

    // Toggling districts visibility toggles fill, outline casing, outline, lift layers & centroids
    adapter.setLayersVisibility({ ...DEFAULT_LAYERS, districts: false });
    expect(mockMapInstance.setLayoutProperty).toHaveBeenCalledWith('layer-districts-fill', 'visibility', 'none');
    expect(mockMapInstance.setLayoutProperty).toHaveBeenCalledWith('layer-districts-outline-casing', 'visibility', 'none');
    expect(mockMapInstance.setLayoutProperty).toHaveBeenCalledWith('layer-districts-outline', 'visibility', 'none');
    expect(mockMapInstance.setLayoutProperty).toHaveBeenCalledWith('layer-districts-hover-shadow', 'visibility', 'none');
    expect(mockMapInstance.setLayoutProperty).toHaveBeenCalledWith('layer-districts-hover-lift', 'visibility', 'none');
    expect(mockMapInstance.setLayoutProperty).toHaveBeenCalledWith('layer-districts-hover-outline', 'visibility', 'none');
    expect(mockMapInstance.setLayoutProperty).toHaveBeenCalledWith('layer-district-centroids', 'visibility', 'none');

    adapter.updateMetric('vegetation');
    expect(mockSources.get('districts')?.setData).toHaveBeenCalledTimes(2);

    // Switch camera pitch to 2D and back to 3D
    await adapter.setMode('2d');
    expect(mockMapInstance.setTerrain).toHaveBeenCalledWith(null);
    expect(mockMapInstance.easeTo).toHaveBeenCalledWith(expect.objectContaining({ pitch: 0, bearing: 0 }));

    await adapter.setMode('3d');
    expect(mockMapInstance.easeTo).toHaveBeenCalledWith(expect.objectContaining({ pitch: 58 }));

    expect(adapter.getViewport()).toEqual({ center: [-17.4, -66.16], zoom: 12.5 });
    adapter.invalidateSize();
    expect(mockMapInstance.resize).toHaveBeenCalled();
  });
});
