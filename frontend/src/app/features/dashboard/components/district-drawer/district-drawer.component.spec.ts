import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../../../core/config/api.token';
import type {
  Cota2750Feature,
  District,
  DistrictGeoJSONCollection,
  SuggestionResult,
  TrendAnalysisResult,
} from '../../../../core/models';
import { EcoUrbaStore } from '../../../../core/state/ecourba.store';
import { DistrictDrawerComponent } from './district-drawer.component';

const TEST_API_BASE = 'https://api.ecourba.test/api/v1';

describe('DistrictDrawerComponent', () => {
  let fixture: ComponentFixture<DistrictDrawerComponent>;
  let store: EcoUrbaStore;
  let httpTesting: HttpTestingController;

  const mockDistrict: District = {
    id: 3,
    name: 'Distrito 3',
    zone: 'Noroeste',
    has_fixed_sensor: false,
    station_name: null,
    centroid: { latitude: -17.37, longitude: -66.18 },
    bbox: [-66.22, -17.4, -66.14, -17.34],
    area_km2: 9.85,
    microclimate: {
      ndvi_index: 0.26,
      surface_temp_c: 27.9,
      heat_island_risk: 'Bajo',
      tree_canopy_pct: 24,
      resilience_action: 'Conservación de ladera',
    },
  };

  const mockGeoJson: DistrictGeoJSONCollection = {
    type: 'FeatureCollection',
    features: [],
  };

  const mockCota: Cota2750Feature = {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [[-66.2, -17.3]] },
    properties: { name: 'Cota 2750', description: 'Parque Tunari' },
  };

  function buildTrend(overrides: Partial<TrendAnalysisResult> = {}): TrendAnalysisResult {
    return {
      district_id: 3,
      district_name: 'Distrito 3',
      sensor_fusion_type: 'Sensado Virtual de IA (NASA Earthdata)',
      baseline_temp_c: 28.4,
      current_temp_c: 27.9,
      warming_rate_c_per_decade: -0.1,
      ndvi_change_pct: 3.4,
      p_value: 0.21,
      is_significant: false,
      divergence_classification: 'Zona de Amortiguamiento Microclimático',
      earth_system_diagnosis: 'Amortiguamiento térmico (-0.1°C/década).',
      history: [
        { year: 2016, surface_temp_c: 28.4, ndvi_index: 0.24, canopy_pct: 22 },
        { year: 2020, surface_temp_c: 28.1, ndvi_index: 0.25, canopy_pct: 23 },
        { year: 2025, surface_temp_c: 27.9, ndvi_index: 0.26, canopy_pct: 24 },
      ],
      ...overrides,
    };
  }

  function initStoreAndSelect(trend: TrendAnalysisResult): void {
    store.init();
    httpTesting.expectOne(`${TEST_API_BASE}/health`).flush({ status: 'healthy' });
    httpTesting.expectOne(`${TEST_API_BASE}/districts`).flush([mockDistrict]);
    httpTesting.expectOne(`${TEST_API_BASE}/districts/geojson`).flush(mockGeoJson);
    httpTesting.expectOne(`${TEST_API_BASE}/districts/cota2750`).flush(mockCota);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=school`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=hospital`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=park`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=green_area`).flush([]);
    httpTesting
      .expectOne(`${TEST_API_BASE}/districts/0/trends?start_year=2016`)
      .flush(buildTrend({ district_id: 0 }));

    store.selectDistrict(3);
    httpTesting.expectOne(`${TEST_API_BASE}/districts/3/trends?start_year=2016`).flush(trend);
  }

  beforeEach(async () => {
    sessionStorage.clear();

    await TestBed.configureTestingModule({
      imports: [DistrictDrawerComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: TEST_API_BASE },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DistrictDrawerComponent);
    store = TestBed.inject(EcoUrbaStore);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    fixture.destroy();
    httpTesting.verify();
    sessionStorage.clear();
  });

  it('should render dynamic 2016–2025 year labels and format negative cooling rate without "+-"', () => {
    initStoreAndSelect(buildTrend());
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const trendHeader = compiled.querySelector('.trend-title-box h4')?.textContent?.trim();
    const sparkLabels = compiled.querySelector('.sparkline-labels')?.textContent;
    const thermalRateText = compiled.querySelector('.trend-metric-item .m-val')?.textContent?.trim();

    expect(trendHeader).toBe('NASA Trend Detective (2016–2025)');
    expect(sparkLabels).toContain('2016: 28.4°C');
    expect(sparkLabels).toContain('2025: 27.9°C');
    expect(sparkLabels).not.toContain('2018:');

    expect(thermalRateText).toContain('-0.1°C');
    expect(thermalRateText).not.toContain('+-0.1');
    expect(compiled.querySelector('.trend-metric-item .m-val')?.classList.contains('cool')).toBe(
      true,
    );
  });

  it('should use custom history start and end years instead of hardcoded 2018 or 2025', () => {
    initStoreAndSelect(
      buildTrend({
        baseline_temp_c: 29.2,
        current_temp_c: 30.8,
        warming_rate_c_per_decade: 1.45,
        history: [
          { year: 2017, surface_temp_c: 29.2, ndvi_index: 0.21, canopy_pct: 19 },
          { year: 2024, surface_temp_c: 30.8, ndvi_index: 0.19, canopy_pct: 18 },
        ],
      }),
    );
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const trendHeader = compiled.querySelector('.trend-title-box h4')?.textContent?.trim();
    const sparkLabels = compiled.querySelector('.sparkline-labels')?.textContent;
    const thermalRateText = compiled.querySelector('.trend-metric-item .m-val')?.textContent?.trim();

    expect(trendHeader).toBe('NASA Trend Detective (2017–2024)');
    expect(sparkLabels).toContain('2017: 29.2°C');
    expect(sparkLabels).toContain('2024: 30.8°C');
    expect(thermalRateText).toContain('+1.45°C');
  });

  it('should fallback to 2016–2025 when history is empty and format 0 rate without plus sign', () => {
    initStoreAndSelect(
      buildTrend({
        warming_rate_c_per_decade: 0,
        history: [],
      }),
    );
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const trendHeader = compiled.querySelector('.trend-title-box h4')?.textContent?.trim();
    const sparkLabels = compiled.querySelector('.sparkline-labels')?.textContent;
    const thermalRateText = compiled.querySelector('.trend-metric-item .m-val')?.textContent?.trim();

    expect(trendHeader).toBe('NASA Trend Detective (2016–2025)');
    expect(sparkLabels).toContain('2016: 28.4°C');
    expect(sparkLabels).toContain('2025: 27.9°C');
    expect(thermalRateText).toMatch(/^0°C/);
  });

  it('should load and clear AI investment suggestions', () => {
    initStoreAndSelect(buildTrend());
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const generateBtn = compiled.querySelector<HTMLButtonElement>('.btn-generate-ai');
    expect(generateBtn).toBeTruthy();

    generateBtn!.click();
    const mockSuggestion: SuggestionResult = {
      district_id: 3,
      district_name: 'Distrito 3',
      meets_goal: false,
      tree_canopy_pct: 24,
      suggestion_text: 'Plantar arbolado urbano nativo.',
      available_areas_hint: '2 áreas verdes aptas.',
      candidate_interventions: [],
    };
    httpTesting.expectOne(`${TEST_API_BASE}/districts/3/suggestion`).flush(mockSuggestion);
    fixture.detectChanges();

    expect(compiled.querySelector('.suggestion-card')?.textContent).toContain(
      'Plantar arbolado urbano nativo.',
    );

    const clearBtn = compiled.querySelector<HTMLButtonElement>('.btn-subtle.danger');
    clearBtn!.click();
    fixture.detectChanges();

    expect(store.suggestion()).toBeNull();
    expect(compiled.querySelector('.ai-action-card')).toBeTruthy();
  });
});
