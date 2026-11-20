import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../config/api.token';
import type {
  Cota2750Feature,
  District,
  DistrictGeoJSONCollection,
  POI,
  SuggestionResult,
  TrendAnalysisResult,
} from '../models';
import {
  CACHE_KEY_DISTRICTS,
  CACHE_KEY_GEOJSON,
} from '../services/districts-api.service';
import {
  DEFAULT_DISTRICT_BORDER,
  DEFAULT_POLYGON_STYLE,
  getFillColorForDistrictProps,
  getHeatRiskColor,
} from '../theme-tokens';
import { CERCADO_10YR_SERIES, EcoUrbaStore } from './ecourba.store';

const TEST_API_BASE = 'https://api.ecourba.test/api/v1';

function buildDistrict(
  id: number,
  temp: number,
  ndvi: number,
  canopy: number,
  risk: 'Crítico' | 'Alto' | 'Moderado' | 'Bajo',
): District {
  return {
    id,
    name: `Distrito ${id}`,
    zone: 'Centro',
    has_fixed_sensor: id === 5,
    station_name: id === 5 ? 'Red MÓNICA' : null,
    centroid: { latitude: -17.4, longitude: -66.15 },
    bbox: [-66.2, -17.45, -66.1, -17.35],
    area_km2: 10.5,
    microclimate: {
      ndvi_index: ndvi,
      surface_temp_c: temp,
      heat_island_risk: risk,
      tree_canopy_pct: canopy,
      resilience_action: 'Arbolado urbano',
    },
  };
}

const SIX_DISTRICTS: District[] = [
  buildDistrict(1, 30.0, 0.1, 10, 'Alto'),
  buildDistrict(2, 25.0, 0.2, 35, 'Bajo'),
  buildDistrict(3, 28.0, 0.15, 20, 'Moderado'),
  buildDistrict(4, 35.0, 0.05, 5, 'Crítico'),
  buildDistrict(5, 27.0, 0.18, 25, 'Moderado'),
  buildDistrict(6, 24.0, 0.3, 45, 'Bajo'),
];

const MOCK_GEOJSON: DistrictGeoJSONCollection = {
  type: 'FeatureCollection',
  features: [],
};

const MOCK_COTA: Cota2750Feature = {
  type: 'Feature',
  geometry: { type: 'LineString', coordinates: [[-66.21, -17.32]] },
  properties: { name: 'Cota 2750', description: 'Parque Tunari' },
};

const MOCK_CERCADO_TREND: TrendAnalysisResult = {
  district_id: 0,
  district_name: 'Cochabamba (Cercado)',
  sensor_fusion_type: 'Sensado Virtual de IA (NASA Earthdata)',
  baseline_temp_c: 30.0,
  current_temp_c: 28.0,
  warming_rate_c_per_decade: -1.1,
  ndvi_change_pct: 8.2,
  p_value: 0.04,
  is_significant: true,
  divergence_classification: 'Estabilidad Térmica',
  earth_system_diagnosis: 'Promedio municipal estable',
  history: [
    { year: 2016, surface_temp_c: 30.0, ndvi_index: 0.22, canopy_pct: 16.0 },
    { year: 2020, surface_temp_c: 29.0, ndvi_index: 0.24, canopy_pct: 17.0 },
    { year: 2025, surface_temp_c: 28.0, ndvi_index: 0.26, canopy_pct: 18.0 },
  ],
};

const MOCK_DISTRICT_5_TREND: TrendAnalysisResult = {
  district_id: 5,
  district_name: 'Distrito 5',
  sensor_fusion_type: 'Estación MÓNICA Calibrada',
  baseline_temp_c: 28.5,
  current_temp_c: 31.2,
  warming_rate_c_per_decade: 2.1,
  ndvi_change_pct: -6.4,
  p_value: 0.01,
  is_significant: true,
  divergence_classification: 'Calentamiento Acelerado',
  earth_system_diagnosis: 'Requiere arbolado intensivo',
  history: [
    { year: 2016, surface_temp_c: 28.5, ndvi_index: 0.25, canopy_pct: 22.0 },
    { year: 2020, surface_temp_c: 29.8, ndvi_index: 0.21, canopy_pct: 19.5 },
    { year: 2025, surface_temp_c: 31.2, ndvi_index: 0.18, canopy_pct: 17.0 },
  ],
};

describe('EcoUrbaStore', () => {
  let store: EcoUrbaStore;
  let httpTesting: HttpTestingController;
  let fetchSpy: ReturnType<typeof vi.fn> | undefined;

  beforeEach(() => {
    sessionStorage.clear();
    if (typeof globalThis.fetch === 'function') {
      fetchSpy = vi.fn(() => Promise.reject(new Error('raw fetch is forbidden')));
      vi.stubGlobal('fetch', fetchSpy);
    }

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: TEST_API_BASE },
      ],
    });

    store = TestBed.inject(EcoUrbaStore);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function flushInitRequests(districts: District[] = SIX_DISTRICTS): void {
    httpTesting.expectOne(`${TEST_API_BASE}/health`).flush({ status: 'healthy' });
    httpTesting.expectOne(`${TEST_API_BASE}/districts`).flush(districts);
    httpTesting.expectOne(`${TEST_API_BASE}/districts/geojson`).flush(MOCK_GEOJSON);
    httpTesting.expectOne(`${TEST_API_BASE}/districts/cota2750`).flush(MOCK_COTA);
    const schoolPoi: POI = {
      id: 's1',
      name: 'Escuela 1',
      type: 'school',
      lat: -17.4,
      lng: -66.15,
      latitude: -17.4,
      longitude: -66.15,
      district_id: 1,
    };
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=school`).flush([schoolPoi]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=hospital`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=park`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=green_area`).flush([]);
    httpTesting
      .expectOne(`${TEST_API_BASE}/districts/0/trends?start_year=2016`)
      .flush(MOCK_CERCADO_TREND);
  }

  it('should initialize with expected default signal values', () => {
    expect(store.mapMode()).toBe('2d');
    expect(store.activeMetric()).toBe('risk');
    expect(store.activeBasemap()).toBe('osm');
    expect(store.isLoading()).toBe(true);
    expect(store.backendHealthy()).toBe(false);
    expect(store.selectedDistrictId()).toBeNull();
    expect(store.selectedDistrict()).toBeNull();
    expect(store.legendCollapsed()).toBe(false);
    expect(store.sidebarCollapsed()).toBe(false);
    expect(store.rightDrawerOpen()).toBe(false);
    expect(store.showComparator()).toBe(false);
    expect(store.comparatorVariable()).toBe('lst');
    expect(store.comparatorMode()).toBe('dual');
    expect(store.comparatorYearA()).toBe(2016);
    expect(store.comparatorYearB()).toBe(2025);
    expect(store.comparatorOpacity()).toBe(0.85);
    expect(store.comparatorChartCollapsed()).toBe(false);
    expect(store.layersVisible()).toEqual({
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
    });
  });

  it('should hydrate sessionStorage caches immediately and load all init resources without raw fetch', () => {
    sessionStorage.setItem(CACHE_KEY_DISTRICTS, JSON.stringify(SIX_DISTRICTS));
    sessionStorage.setItem(CACHE_KEY_GEOJSON, JSON.stringify(MOCK_GEOJSON));

    store.init();

    // Hydrated synchronously before HTTP responses arrive
    expect(store.districts().length).toBe(6);
    expect(store.districtsGeoJson()).toEqual(MOCK_GEOJSON);
    expect(store.isLoading()).toBe(false);

    flushInitRequests(SIX_DISTRICTS);

    expect(store.backendHealthy()).toBe(true);
    expect(store.cota2750GeoJson()).toEqual(MOCK_COTA);
    expect(store.poisByType().school.length).toBe(1);
    expect(store.poisByType().hospital).toEqual([]);
    expect(store.cercadoTrend()).toEqual(MOCK_CERCADO_TREND);
    if (fetchSpy) {
      expect(fetchSpy).not.toHaveBeenCalled();
    }
  });

  it('should clear isLoading when districts request fails without cache', () => {
    store.init();

    httpTesting.expectOne(`${TEST_API_BASE}/health`).flush('err', { status: 500, statusText: 'Err' });
    httpTesting
      .expectOne(`${TEST_API_BASE}/districts`)
      .flush('err', { status: 500, statusText: 'Err' });
    httpTesting.expectOne(`${TEST_API_BASE}/districts/geojson`).flush(MOCK_GEOJSON);
    httpTesting.expectOne(`${TEST_API_BASE}/districts/cota2750`).flush(MOCK_COTA);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=school`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=hospital`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=park`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=green_area`).flush([]);
    httpTesting
      .expectOne(`${TEST_API_BASE}/districts/0/trends?start_year=2016`)
      .flush(MOCK_CERCADO_TREND);

    expect(store.backendHealthy()).toBe(false);
    expect(store.isLoading()).toBe(false);
    expect(store.districts()).toEqual([]);
  });

  it('should compute top5Districts and top5Subtitle accurately across risk, vegetation, and goal', () => {
    store.init();
    flushInitRequests();

    // 1. risk (LST descending)
    store.setMetric('risk');
    expect(store.top5Subtitle()).toBe('Mayor severidad térmica (NASA LST)');
    expect(store.top5Districts().map((d) => d.id)).toEqual([4, 1, 3, 5, 2]);

    // 2. vegetation (NDVI descending)
    store.setMetric('vegetation');
    expect(store.top5Subtitle()).toBe('Mayor índice vegetal (NASA NDVI)');
    expect(store.top5Districts().map((d) => d.id)).toEqual([6, 2, 5, 3, 1]);

    // 3. goal (canopy % descending)
    store.setMetric('goal');
    expect(store.top5Subtitle()).toBe('Mayor cobertura arbórea (Alcaldía · GAMC)');
    expect(store.top5Districts().map((d) => d.id)).toEqual([6, 2, 5, 3, 1]);
  });

  it('should cancel in-flight trends and suggestion requests on rapid district switching', () => {
    store.init();
    flushInitRequests();

    // Rapid selection: 1 -> loadSuggestions(1) -> 5
    store.selectDistrict(1);
    expect(store.selectedDistrictId()).toBe(1);
    expect(store.selectedDistrict()?.id).toBe(1);
    expect(store.rightDrawerOpen()).toBe(true);
    expect(store.sidebarCollapsed()).toBe(true);
    expect(store.trendLoading()).toBe(true);

    const trendReq1 = httpTesting.expectOne(`${TEST_API_BASE}/districts/1/trends?start_year=2016`);

    store.loadSuggestions();
    expect(store.suggestionLoading()).toBe(true);
    const suggestionReq1 = httpTesting.expectOne(`${TEST_API_BASE}/districts/1/suggestion`);

    // Rapid switch to district 5 before 1 resolves
    store.selectDistrict(5);
    expect(trendReq1.cancelled).toBe(true);
    expect(suggestionReq1.cancelled).toBe(true);
    expect(store.selectedDistrictId()).toBe(5);
    expect(store.suggestion()).toBeNull();
    expect(store.suggestionLoading()).toBe(false);
    expect(store.trend()).toBeNull();
    expect(store.trendLoading()).toBe(true);

    const trendReq5 = httpTesting.expectOne(`${TEST_API_BASE}/districts/5/trends?start_year=2016`);
    trendReq5.flush(MOCK_DISTRICT_5_TREND);

    expect(store.trend()).toEqual(MOCK_DISTRICT_5_TREND);
    expect(store.trendLoading()).toBe(false);
    expect(store.selectedDistrict()?.id).toBe(5);

    if (fetchSpy) {
      expect(fetchSpy).not.toHaveBeenCalled();
    }
  });

  it('should cancel in-flight requests and reset state on clearSelection and clearInterventions', () => {
    store.init();
    flushInitRequests();

    store.selectDistrict(5);
    httpTesting
      .expectOne(`${TEST_API_BASE}/districts/5/trends?start_year=2016`)
      .flush(MOCK_DISTRICT_5_TREND);

    const mockSuggestion: SuggestionResult = {
      district_id: 5,
      district_name: 'Distrito 5',
      meets_goal: false,
      tree_canopy_pct: 25,
      suggestion_text: 'Plantar árboles',
      available_areas_hint: 'Parques',
      candidate_interventions: [],
    };

    store.loadSuggestions(true);
    const sugReq = httpTesting.expectOne(
      `${TEST_API_BASE}/districts/5/suggestion?force_refresh=true`,
    );
    sugReq.flush(mockSuggestion);
    expect(store.suggestion()).toEqual(mockSuggestion);

    store.clearInterventions();
    expect(store.suggestion()).toBeNull();
    expect(store.suggestionLoading()).toBe(false);

    // Start new suggestion request and cancel via clearSelection
    store.loadSuggestions(false);
    const pendingSug = httpTesting.expectOne(`${TEST_API_BASE}/districts/5/suggestion`);
    store.clearSelection();
    expect(pendingSug.cancelled).toBe(true);
    expect(store.selectedDistrictId()).toBeNull();
    expect(store.rightDrawerOpen()).toBe(false);
    expect(store.trend()).toBeNull();
  });

  it('should keep comparatorChartPoints and comparatorDelta consistent across Cercado and selected district', () => {
    // 1. Before init completes -> fallback CERCADO_10YR_SERIES
    expect(store.comparatorSeries()).toEqual(CERCADO_10YR_SERIES);
    expect(store.comparatorDelta()).toEqual({
      aVal: '31.80 °C',
      bVal: '29.32 °C',
      diff: '-2.48 °C',
      isReduction: true,
    });
    const fallbackPts = store.comparatorChartPoints().points;
    expect(fallbackPts.find((p) => p.isYearA)?.val).toBe(31.8);
    expect(fallbackPts.find((p) => p.isYearB)?.val).toBe(29.32);

    // 2. After init -> cercadoTrend active
    store.init();
    flushInitRequests();
    expect(store.comparatorDelta()).toEqual({
      aVal: '30.00 °C',
      bVal: '28.00 °C',
      diff: '-2.00 °C',
      isReduction: true,
    });
    const cercadoPts = store.comparatorChartPoints().points;
    expect(cercadoPts.find((p) => p.isYearA)?.val).toBe(30.0);
    expect(cercadoPts.find((p) => p.isYearB)?.val).toBe(28.0);

    // 3. Select district 5 -> both chart points and delta switch to district 5 trend
    store.selectDistrict(5);
    httpTesting
      .expectOne(`${TEST_API_BASE}/districts/5/trends?start_year=2016`)
      .flush(MOCK_DISTRICT_5_TREND);

    expect(store.comparatorDelta()).toEqual({
      aVal: '28.50 °C',
      bVal: '31.20 °C',
      diff: '+2.70 °C',
      isReduction: false,
    });
    const d5Pts = store.comparatorChartPoints().points;
    expect(d5Pts.find((p) => p.isYearA)?.val).toBe(28.5);
    expect(d5Pts.find((p) => p.isYearB)?.val).toBe(31.2);

    // 4. Switch variable to NDVI
    store.setComparatorVariable('ndvi');
    expect(store.comparatorDelta()).toEqual({
      aVal: '0.2500',
      bVal: '0.1800',
      diff: '-0.0700',
      isReduction: true,
    });
    expect(store.comparatorChartPoints().points.find((p) => p.isYearB)?.val).toBe(0.18);

    // 5. Clear selection -> returns cleanly to Cercado trend
    store.clearSelection();
    expect(store.comparatorDelta()).toEqual({
      aVal: '0.2200',
      bVal: '0.2600',
      diff: '+0.0400',
      isReduction: false,
    });
  });

  it('should update UI controls and preserve sidebar/rightDrawer mutual exclusion', () => {
    store.setMapMode('3d');
    expect(store.mapMode()).toBe('3d');

    store.setBasemap('topo');
    expect(store.activeBasemap()).toBe('topo');

    store.toggleLayer('cota2750');
    expect(store.layersVisible().cota2750).toBe(true);
    store.toggleLayer('cota2750');
    expect(store.layersVisible().cota2750).toBe(false);

    store.toggleLegend();
    expect(store.legendCollapsed()).toBe(true);

    // Mutual exclusion: opening right drawer collapses left sidebar
    expect(store.sidebarCollapsed()).toBe(false);
    expect(store.rightDrawerOpen()).toBe(false);
    store.toggleRightDrawer();
    expect(store.rightDrawerOpen()).toBe(true);
    expect(store.sidebarCollapsed()).toBe(true);

    // Expanding left sidebar closes right drawer
    store.toggleSidebar();
    expect(store.sidebarCollapsed()).toBe(false);
    expect(store.rightDrawerOpen()).toBe(false);

    // Comparator controls & opacity normalization
    store.openComparator();
    expect(store.showComparator()).toBe(true);
    store.closeComparator();
    expect(store.showComparator()).toBe(false);
    store.toggleComparator();
    expect(store.showComparator()).toBe(true);

    store.setComparatorMode('delta');
    expect(store.comparatorMode()).toBe('delta');
    store.setComparatorYearA(2020);
    store.setComparatorYearB(2025);
    expect(store.comparatorYearA()).toBe(2020);
    expect(store.comparatorYearB()).toBe(2025);

    store.setComparatorOpacity(75);
    expect(store.comparatorOpacity()).toBe(0.75);
    store.setComparatorOpacity(0.4);
    expect(store.comparatorOpacity()).toBe(0.4);
    store.setComparatorOpacity(150);
    expect(store.comparatorOpacity()).toBe(1);
    store.setComparatorOpacity(-10);
    expect(store.comparatorOpacity()).toBe(0);

    store.toggleComparatorChart();
    expect(store.comparatorChartCollapsed()).toBe(true);
  });

  it('should expose pure theme tokens and fill helpers without Leaflet imports', () => {
    expect(DEFAULT_POLYGON_STYLE).toBe(DEFAULT_DISTRICT_BORDER);
    expect(getHeatRiskColor('Crítico')).toBe('#f44336');
    expect(getHeatRiskColor('Desconocido')).toBe('#8b5cf6');
    expect(
      getFillColorForDistrictProps(
        { heat_island_risk: 'Alto', tree_canopy_pct: 45 },
        'goal',
      ),
    ).toBe('#16a34a');
    expect(
      getFillColorForDistrictProps(
        { heat_island_risk: 'Alto', tree_canopy_pct: 18 },
        'vegetation',
      ),
    ).toBe('#84cc16');
  });
});
