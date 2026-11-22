import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Cota2750Feature,
  District,
  DistrictGeoJSONCollection,
  InterventionPoint,
  MapLayerKey,
  POI,
} from '../../../core/models';
import type { MapInitOptions } from '../models/map-engine.interface';
import { MapEngineService } from './map-engine.service';

describe('MapEngineService', () => {
  let service: MapEngineService;
  let container: HTMLDivElement;

  const MOCK_OPTIONS: MapInitOptions = {
    apiBaseUrl: 'https://eco-urba.test/api/v1',
    center: [-17.406, -66.174],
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

  const MOCK_DISTRICT: District = {
    id: 5,
    name: 'Distrito 5',
    zone: 'Sur Central',
    has_fixed_sensor: true,
    station_name: 'Red MÓNICA',
    centroid: { latitude: -17.41, longitude: -66.15 },
    bbox: [-66.2, -17.44, -66.1, -17.38],
    microclimate: {
      ndvi_index: 0.21,
      surface_temp_c: 32.8,
      heat_island_risk: 'Crítico',
      tree_canopy_pct: 9.8,
      resilience_action: 'Anillo verde Alalay',
    },
  };

  function createMock3DEngine() {
    return {
      initialize: vi.fn().mockResolvedValue(undefined),
      setMode: vi.fn().mockResolvedValue(undefined),
      setBasemap: vi.fn(),
      setDistrictsData: vi.fn(),
      setCota2750: vi.fn(),
      setPois: vi.fn(),
      setInterventions: vi.fn(),
      updateMetric: vi.fn(),
      setLayersVisibility: vi.fn(),
      highlightAndFocusDistrict: vi.fn(),
      getViewport: vi.fn().mockReturnValue({ center: [-17.41, -66.15], zoom: 13.5 }),
      invalidateSize: vi.fn(),
      onDistrictClick: vi.fn(),
      destroy: vi.fn(),
    };
  }

  beforeEach(() => {
    container = document.createElement('div');
    container.style.width = '600px';
    container.style.height = '400px';
    document.body.appendChild(container);

    service = new MapEngineService();
  });

  afterEach(() => {
    service.destroy();
    container.remove();
    vi.restoreAllMocks();
  });

  it('initializes in 2D mode with Leaflet adapter by default', async () => {
    await service.initialize(container, MOCK_OPTIONS);
    expect(container.classList.contains('leaflet-container')).toBe(true);
    expect(service.getViewport()).not.toBeNull();
  });

  it('hot-swaps cleanly between 2D Leaflet and 3D engine while preserving full GIS state', async () => {
    const mock3D = createMock3DEngine();
    const clickCb = vi.fn();

    await service.initialize(container, MOCK_OPTIONS);
    service.onDistrictClick(clickCb);
    service.setBasemap('topo');
    service.setDistrictsData({ type: 'FeatureCollection', features: [] } as DistrictGeoJSONCollection, [MOCK_DISTRICT], 'vegetation');
    service.setCota2750({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [[-66.2, -17.3]] },
      properties: { name: 'Cota 2750', description: 'Tunari' },
    } as Cota2750Feature);
    service.setPois({
      school: [{ id: 's1', name: 'Escuela', type: 'school', lat: -17.4, lng: -66.15, latitude: -17.4, longitude: -66.15, district_id: 5 }] as POI[],
      hospital: [],
      park: [],
      green_area: [],
    });
    service.setInterventions([{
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
    service.setLayersVisibility({ ...DEFAULT_LAYERS, cota2750: true });
    service.highlightAndFocusDistrict(MOCK_DISTRICT);

    await service.register3DEngine(mock3D);
    await service.setMode('3d');

    expect(mock3D.initialize).toHaveBeenCalledOnce();
    expect(mock3D.setMode).toHaveBeenCalledWith('3d');
    expect(mock3D.setBasemap).toHaveBeenCalledWith('topo');
    expect(mock3D.setDistrictsData).toHaveBeenCalledWith(expect.anything(), [MOCK_DISTRICT], 'vegetation');
    expect(mock3D.setCota2750).toHaveBeenCalled();
    expect(mock3D.setPois).toHaveBeenCalled();
    expect(mock3D.setInterventions).toHaveBeenCalled();
    expect(mock3D.setLayersVisibility).toHaveBeenCalledWith(expect.objectContaining({ cota2750: true }));
    expect(mock3D.highlightAndFocusDistrict).toHaveBeenCalledWith(MOCK_DISTRICT);
    expect(mock3D.onDistrictClick).toHaveBeenCalledWith(clickCb);

    // Swap back to 2D Leaflet cleanly
    await service.setMode('2d');
    expect(mock3D.destroy).toHaveBeenCalledOnce();
    expect(container.classList.contains('leaflet-container')).toBe(true);
  });

  it('reverts gracefully to 2D Leaflet if 3D engine initialization fails (e.g. WebGL unavailable in jsdom)', async () => {
    const failing3D = createMock3DEngine();
    failing3D.initialize.mockRejectedValueOnce(new Error('WebGL unavailable'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await service.initialize(container, MOCK_OPTIONS);
    await service.register3DEngine(failing3D);
    await service.setMode('3d');

    expect(container.classList.contains('leaflet-container')).toBe(true);
    expect(() => service.invalidateSize()).not.toThrow();
  });
});
