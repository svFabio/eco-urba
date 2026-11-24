import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../../../core/config/api.token';
import type { Cota2750Feature, District, TrendAnalysisResult } from '../../../../core/models';
import { EcoUrbaStore } from '../../../../core/state/ecourba.store';
import { ComparatorModalComponent } from './comparator-modal.component';

const TEST_API_BASE = 'https://api.ecourba.test/api/v1';

describe('ComparatorModalComponent', () => {
  let fixture: ComponentFixture<ComparatorModalComponent>;
  let store: EcoUrbaStore;
  let httpTesting: HttpTestingController;

  const mockDistrict: District = {
    id: 5,
    name: 'Distrito 5',
    zone: 'Sur',
    has_fixed_sensor: true,
    station_name: 'Red MÓNICA',
    centroid: { latitude: -17.41, longitude: -66.15 },
    bbox: [-66.2, -17.45, -66.1, -17.38],
    area_km2: 8.2,
    microclimate: {
      ndvi_index: 0.18,
      surface_temp_c: 31.2,
      heat_island_risk: 'Crítico',
      tree_canopy_pct: 12,
      resilience_action: 'Corredor verde',
    },
  };

  const mockCota: Cota2750Feature = {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [[-66.2, -17.3]] },
    properties: { name: 'Cota 2750', description: 'Parque Tunari' },
  };

  const mockDistrict5Trend: TrendAnalysisResult = {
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
      { year: 2016, surface_temp_c: 28.5, ndvi_index: 0.25, canopy_pct: 16 },
      { year: 2020, surface_temp_c: 29.8, ndvi_index: 0.21, canopy_pct: 14 },
      { year: 2025, surface_temp_c: 31.2, ndvi_index: 0.18, canopy_pct: 12 },
    ],
  };

  beforeEach(async () => {
    sessionStorage.clear();

    await TestBed.configureTestingModule({
      imports: [ComparatorModalComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: TEST_API_BASE },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ComparatorModalComponent);
    store = TestBed.inject(EcoUrbaStore);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    fixture.destroy();
    httpTesting.verify();
    sessionStorage.clear();
  });

  it('should keep toolbar inline delta and chart header pills strictly aligned in dual and delta modes', () => {
    store.init();
    httpTesting.expectOne(`${TEST_API_BASE}/health`).flush({ status: 'healthy' });
    httpTesting.expectOne(`${TEST_API_BASE}/districts`).flush([mockDistrict]);
    httpTesting.expectOne(`${TEST_API_BASE}/districts/geojson`).flush({
      type: 'FeatureCollection',
      features: [],
    });
    httpTesting.expectOne(`${TEST_API_BASE}/districts/cota2750`).flush(mockCota);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=school`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=hospital`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=park`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=green_area`).flush([]);
    httpTesting
      .expectOne(`${TEST_API_BASE}/districts/0/trends?start_year=2016`)
      .flush({ ...mockDistrict5Trend, district_id: 0, district_name: 'Cercado' });

    store.selectDistrict(5);
    httpTesting
      .expectOne(`${TEST_API_BASE}/districts/5/trends?start_year=2016`)
      .flush(mockDistrict5Trend);
    store.openComparator();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const expectedDiff = store.comparatorDelta().diff; // "+2.70 °C"
    expect(expectedDiff).toBe('+2.70 °C');

    // Dual mode checks
    expect(compiled.querySelector('.split-telemetry-inline')?.textContent).toContain(expectedDiff);
    expect(compiled.querySelector('.delta-pill')?.textContent).toContain(expectedDiff);

    // Switch to Delta mode -> must STILL match store.comparatorDelta().diff (no hardcoded -3.33 °C)
    store.setComparatorMode('delta');
    fixture.detectChanges();

    const deltaToolbarText = compiled.querySelector('.split-telemetry-inline')?.textContent;
    expect(deltaToolbarText).toContain(expectedDiff);
    expect(deltaToolbarText).not.toContain('3.33');
    expect(compiled.querySelector('.delta-pill')?.textContent).toContain(expectedDiff);

    // Switch variable to NDVI in Delta mode -> must STILL match store.comparatorDelta().diff (no hardcoded +0.0378)
    store.setComparatorVariable('ndvi');
    fixture.detectChanges();

    const ndviDeltaText = compiled.querySelector('.split-telemetry-inline')?.textContent;
    expect(ndviDeltaText).toContain('-0.0700');
    expect(ndviDeltaText).not.toContain('0.0378');
    expect(compiled.querySelector('.delta-pill')?.textContent).toContain('-0.0700');
  });
});
