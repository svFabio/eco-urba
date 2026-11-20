import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL, resolveApiBaseUrl } from '../config/api.token';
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
  DistrictsApiService,
} from './districts-api.service';

const MOCK_API_BASE = 'https://api.ecourba.test/api/v1';

const MOCK_DISTRICTS: District[] = [
  {
    id: 1,
    name: 'Distrito 1 - Tunari',
    zone: 'Norte',
    has_fixed_sensor: false,
    station_name: null,
    centroid: { latitude: -17.34, longitude: -66.16 },
    bbox: [-66.2, -17.36, -66.12, -17.31],
    area_km2: 18.4,
    microclimate: {
      ndvi_index: 0.36,
      surface_temp_c: 27.1,
      heat_island_risk: 'Bajo',
      tree_canopy_pct: 24.0,
      resilience_action: 'Protección Cota 2750',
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
            [-66.2, -17.36],
            [-66.12, -17.36],
            [-66.12, -17.31],
            [-66.2, -17.36],
          ],
        ],
      },
      properties: {
        id: 1,
        name: 'Distrito 1 - Tunari',
        zone: 'Norte',
        has_fixed_sensor: false,
        station_name: null,
        centroid: [-66.16, -17.34],
        area_km2: 18.4,
      },
    },
  ],
};

const MOCK_COTA_2750: Cota2750Feature = {
  type: 'Feature',
  geometry: {
    type: 'LineString',
    coordinates: [
      [-66.21, -17.3241],
      [-66.18, -17.3375],
    ],
  },
  properties: {
    name: 'Línea Cota 2750 m.s.n.m.',
    description: 'Límite Parque Nacional Tunari',
    elevation_m: 2750,
  },
};

const MOCK_SCHOOL_POIS: POI[] = [
  {
    id: 'school-1',
    name: 'Unidad Educativa Tunari',
    type: 'school',
    lat: -17.35,
    lng: -66.15,
    latitude: -17.35,
    longitude: -66.15,
    district_id: 1,
  },
];

const MOCK_HOSPITAL_POIS: POI[] = [
  {
    id: 'hosp-1',
    name: 'Centro de Salud Norte',
    type: 'hospital',
    lat: -17.36,
    lng: -66.16,
    latitude: -17.36,
    longitude: -66.16,
    district_id: 1,
  },
];

describe('resolveApiBaseUrl & DistrictsApiService', () => {
  let service: DistrictsApiService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    delete (window as unknown as { __API_BASE__?: string }).__API_BASE__;

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: MOCK_API_BASE },
      ],
    });

    service = TestBed.inject(DistrictsApiService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    sessionStorage.clear();
    delete (window as unknown as { __API_BASE__?: string }).__API_BASE__;
    vi.restoreAllMocks();
  });

  it('resolveApiBaseUrl should return localhost backend URL by default in local jsdom', () => {
    expect(resolveApiBaseUrl()).toBe('http://localhost:8000/api/v1');
  });

  it('resolveApiBaseUrl should rewrite Render private hostname and respect custom __API_BASE__', () => {
    const win = window as unknown as { __API_BASE__?: string };

    win.__API_BASE__ = 'https://eco-urba-api/api/v1';
    expect(resolveApiBaseUrl()).toBe('https://eco-urba-api.onrender.com/api/v1');

    win.__API_BASE__ = 'https://eco-urba-api';
    expect(resolveApiBaseUrl()).toBe('https://eco-urba-api.onrender.com');

    win.__API_BASE__ = 'https://custom.ecourba.org/api/v1';
    expect(resolveApiBaseUrl()).toBe('https://custom.ecourba.org/api/v1');

    win.__API_BASE__ = '   ';
    expect(resolveApiBaseUrl()).toBe('http://localhost:8000/api/v1');
  });

  it('should call health endpoint using injected API_BASE_URL', () => {
    let actual: { status: string; service?: string } | undefined;
    service.getHealth().subscribe((res) => (actual = res));

    const req = httpTesting.expectOne(`${MOCK_API_BASE}/health`);
    expect(req.request.method).toBe('GET');
    req.flush({ status: 'healthy', service: 'eco-urba-api' });

    expect(actual).toEqual({ status: 'healthy', service: 'eco-urba-api' });
  });

  it('should fetch districts and read/write sessionStorage cache safely', () => {
    expect(service.getCachedDistricts()).toBeNull();

    service.setCachedDistricts(MOCK_DISTRICTS);
    expect(sessionStorage.getItem(CACHE_KEY_DISTRICTS)).toBe(JSON.stringify(MOCK_DISTRICTS));
    expect(service.getCachedDistricts()).toEqual(MOCK_DISTRICTS);

    sessionStorage.setItem(CACHE_KEY_DISTRICTS, '{invalid-json');
    expect(service.getCachedDistricts()).toBeNull();

    let fetched: District[] | undefined;
    service.getDistricts().subscribe((res) => (fetched = res));

    const req = httpTesting.expectOne(`${MOCK_API_BASE}/districts`);
    expect(req.request.method).toBe('GET');
    req.flush(MOCK_DISTRICTS);

    expect(fetched).toEqual(MOCK_DISTRICTS);
  });

  it('should fetch districts GeoJSON and read/write sessionStorage cache safely', () => {
    expect(service.getCachedDistrictsGeoJson()).toBeNull();

    service.setCachedDistrictsGeoJson(MOCK_GEOJSON);
    expect(sessionStorage.getItem(CACHE_KEY_GEOJSON)).toBe(JSON.stringify(MOCK_GEOJSON));
    expect(service.getCachedDistrictsGeoJson()).toEqual(MOCK_GEOJSON);

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => service.setCachedDistrictsGeoJson(MOCK_GEOJSON)).not.toThrow();

    let fetched: DistrictGeoJSONCollection | undefined;
    service.getDistrictsGeoJson().subscribe((res) => (fetched = res));

    const req = httpTesting.expectOne(`${MOCK_API_BASE}/districts/geojson`);
    expect(req.request.method).toBe('GET');
    req.flush(MOCK_GEOJSON);

    expect(fetched).toEqual(MOCK_GEOJSON);
  });

  it('should replay Cota 2750 in memory and clear cache on HTTP error', () => {
    let first: Cota2750Feature | undefined;
    let second: Cota2750Feature | undefined;

    service.getCota2750().subscribe((res) => (first = res));
    const req = httpTesting.expectOne(`${MOCK_API_BASE}/districts/cota2750`);
    expect(req.request.method).toBe('GET');
    req.flush(MOCK_COTA_2750);

    service.getCota2750().subscribe((res) => (second = res));
    httpTesting.expectNone(`${MOCK_API_BASE}/districts/cota2750`);

    expect(first).toEqual(MOCK_COTA_2750);
    expect(second).toEqual(MOCK_COTA_2750);
  });

  it('should allow retrying Cota 2750 after a failed request', () => {
    let failed = false;
    service.getCota2750().subscribe({ error: () => (failed = true) });

    const req1 = httpTesting.expectOne(`${MOCK_API_BASE}/districts/cota2750`);
    req1.flush('Server Error', { status: 500, statusText: 'Server Error' });
    expect(failed).toBe(true);

    let recovered: Cota2750Feature | undefined;
    service.getCota2750().subscribe((res) => (recovered = res));
    const req2 = httpTesting.expectOne(`${MOCK_API_BASE}/districts/cota2750`);
    req2.flush(MOCK_COTA_2750);
    expect(recovered).toEqual(MOCK_COTA_2750);
  });

  it('should cache POIs per type via shareReplay and isolate distinct types', () => {
    let schools1: POI[] | undefined;
    let schools2: POI[] | undefined;
    let hospitals: POI[] | undefined;

    service.getPois('school').subscribe((res) => (schools1 = res));
    const schoolReq = httpTesting.expectOne(`${MOCK_API_BASE}/pois?type=school`);
    expect(schoolReq.request.method).toBe('GET');
    schoolReq.flush(MOCK_SCHOOL_POIS);

    service.getPois('school').subscribe((res) => (schools2 = res));
    httpTesting.expectNone(`${MOCK_API_BASE}/pois?type=school`);

    service.getPois('hospital').subscribe((res) => (hospitals = res));
    const hospReq = httpTesting.expectOne(`${MOCK_API_BASE}/pois?type=hospital`);
    hospReq.flush(MOCK_HOSPITAL_POIS);

    expect(schools1).toEqual(MOCK_SCHOOL_POIS);
    expect(schools2).toEqual(MOCK_SCHOOL_POIS);
    expect(hospitals).toEqual(MOCK_HOSPITAL_POIS);
  });

  it('should retry POIs per type after error', () => {
    let errCount = 0;
    service.getPois('park').subscribe({ error: () => errCount++ });
    httpTesting
      .expectOne(`${MOCK_API_BASE}/pois?type=park`)
      .flush('Err', { status: 503, statusText: 'Unavailable' });
    expect(errCount).toBe(1);

    let parks: POI[] | undefined;
    service.getPois('park').subscribe((res) => (parks = res));
    httpTesting.expectOne(`${MOCK_API_BASE}/pois?type=park`).flush([]);
    expect(parks).toEqual([]);
  });

  it('should fetch district trend with default startYear=2016 and support Cercado id=0', () => {
    const mockTrend: TrendAnalysisResult = {
      district_id: 0,
      district_name: 'Cochabamba (Cercado)',
      sensor_fusion_type: 'Sensado Virtual de IA (NASA Earthdata)',
      baseline_temp_c: 29.4,
      current_temp_c: 26.1,
      warming_rate_c_per_decade: -0.4,
      ndvi_change_pct: 12.5,
      p_value: 0.03,
      is_significant: true,
      divergence_classification: 'Zona de Amortiguamiento Microclimático',
      earth_system_diagnosis: 'Tendencia estable',
      history: [{ year: 2016, surface_temp_c: 29.4, ndvi_index: 0.24, canopy_pct: 17.5 }],
    };

    let result: TrendAnalysisResult | undefined;
    service.getDistrictTrend(0).subscribe((res) => (result = res));
    const req0 = httpTesting.expectOne(`${MOCK_API_BASE}/districts/0/trends?start_year=2016`);
    expect(req0.request.method).toBe('GET');
    req0.flush(mockTrend);
    expect(result).toEqual(mockTrend);

    service.getDistrictTrend(5, 2018).subscribe();
    const req5 = httpTesting.expectOne(`${MOCK_API_BASE}/districts/5/trends?start_year=2018`);
    expect(req5.request.method).toBe('GET');
    req5.flush({ ...mockTrend, district_id: 5 });
  });

  it('should fetch district suggestion with optional force_refresh query flag', () => {
    const mockSuggestion: SuggestionResult = {
      district_id: 5,
      district_name: 'Distrito 5',
      meets_goal: false,
      tree_canopy_pct: 14.5,
      suggestion_text: 'Plantar arbolado nativo',
      available_areas_hint: 'Franjas peatonales',
      candidate_interventions: [],
    };

    let resDefault: SuggestionResult | undefined;
    service.getDistrictSuggestion(5).subscribe((res) => (resDefault = res));
    const req1 = httpTesting.expectOne(`${MOCK_API_BASE}/districts/5/suggestion`);
    expect(req1.request.method).toBe('GET');
    req1.flush(mockSuggestion);
    expect(resDefault).toEqual(mockSuggestion);

    let resForced: SuggestionResult | undefined;
    service.getDistrictSuggestion(5, true).subscribe((res) => (resForced = res));
    const req2 = httpTesting.expectOne(`${MOCK_API_BASE}/districts/5/suggestion?force_refresh=true`);
    expect(req2.request.method).toBe('GET');
    req2.flush(mockSuggestion);
    expect(resForced).toEqual(mockSuggestion);
  });
});
