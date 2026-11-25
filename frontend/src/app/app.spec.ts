import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { API_BASE_URL } from './core/config/api.token';
import type {
  Cota2750Feature,
  District,
  DistrictGeoJSONCollection,
  TrendAnalysisResult,
} from './core/models';
import { EcoUrbaStore } from './core/state/ecourba.store';
import { App } from './app';

const TEST_API_BASE = 'https://api.ecourba.test/api/v1';

describe('App Shell', () => {
  let fixture: ComponentFixture<App>;
  let app: App;
  let store: EcoUrbaStore;
  let httpTesting: HttpTestingController;

  const mockDistrict: District = {
    id: 1,
    name: 'Distrito 1',
    zone: 'Norte',
    has_fixed_sensor: false,
    station_name: null,
    centroid: { latitude: -17.38, longitude: -66.16 },
    bbox: [-66.2, -17.4, -66.1, -17.3],
    area_km2: 12.4,
    microclimate: {
      ndvi_index: 0.22,
      surface_temp_c: 28.5,
      heat_island_risk: 'Moderado',
      tree_canopy_pct: 18,
      resilience_action: 'Reforestación',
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

  const mockCercadoTrend: TrendAnalysisResult = {
    district_id: 0,
    district_name: 'Cochabamba (Cercado)',
    sensor_fusion_type: 'Sensado Virtual de IA (NASA Earthdata)',
    baseline_temp_c: 31.8,
    current_temp_c: 29.32,
    warming_rate_c_per_decade: -0.95,
    ndvi_change_pct: 4.5,
    p_value: 0.04,
    is_significant: true,
    divergence_classification: 'Estabilidad Térmica',
    earth_system_diagnosis: 'Tendencia estable',
    history: [
      { year: 2016, surface_temp_c: 31.8, ndvi_index: 0.2364, canopy_pct: 16 },
      { year: 2025, surface_temp_c: 29.32, ndvi_index: 0.2709, canopy_pct: 18 },
    ],
  };

  const mockDistrictTrend: TrendAnalysisResult = {
    district_id: 1,
    district_name: 'Distrito 1',
    sensor_fusion_type: 'Sensado Virtual de IA (NASA Earthdata)',
    baseline_temp_c: 28.5,
    current_temp_c: 29.1,
    warming_rate_c_per_decade: 0.85,
    ndvi_change_pct: -2.1,
    p_value: 0.03,
    is_significant: true,
    divergence_classification: 'Calentamiento Leve',
    earth_system_diagnosis: 'Tendencia estable',
    history: [
      { year: 2016, surface_temp_c: 28.5, ndvi_index: 0.24, canopy_pct: 18 },
      { year: 2025, surface_temp_c: 29.1, ndvi_index: 0.22, canopy_pct: 17 },
    ],
  };

  function flushInitRequests(): void {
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
      .flush(mockCercadoTrend);
  }

  beforeEach(async () => {
    sessionStorage.clear();

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: TEST_API_BASE },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(App);
    app = fixture.componentInstance;
    store = TestBed.inject(EcoUrbaStore);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    fixture.destroy();
    httpTesting.verify();
    sessionStorage.clear();
  });

  it('should create the lean app shell and initialize EcoUrbaStore on ngOnInit', () => {
    expect(app).toBeTruthy();

    fixture.detectChanges();
    flushInitRequests();
    fixture.detectChanges();

    expect(store.backendHealthy()).toBe(true);
    expect(store.districts().length).toBe(1);
    expect(store.isLoading()).toBe(false);
  });

  it('should render EcoUrba brand header and backend health badge', () => {
    fixture.detectChanges();
    flushInitRequests();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.brand-title')?.textContent).toContain('EcoUrba');
    expect(compiled.querySelector('.brand-city')?.textContent).toContain('Cochabamba');
    const healthBadge = compiled.querySelector('.backend-health-badge');
    expect(healthBadge?.classList.contains('healthy')).toBe(true);
    expect(healthBadge?.textContent).toContain('API Activa');
  });

  it('should toggle 2D / 3D map mode from the navbar segmented buttons', () => {
    fixture.detectChanges();
    flushInitRequests();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const buttons = compiled.querySelectorAll<HTMLButtonElement>('.mode-toggle-group .mode-pill-btn');
    expect(buttons.length).toBe(2);

    const btn2d = buttons[0];
    const btn3d = buttons[1];

    expect(store.mapMode()).toBe('2d');
    expect(btn2d.getAttribute('aria-pressed')).toBe('true');
    expect(btn3d.getAttribute('aria-pressed')).toBe('false');

    btn3d.click();
    fixture.detectChanges();
    expect(store.mapMode()).toBe('3d');
    expect(btn2d.getAttribute('aria-pressed')).toBe('false');
    expect(btn3d.getAttribute('aria-pressed')).toBe('true');

    btn2d.click();
    fixture.detectChanges();
    expect(store.mapMode()).toBe('2d');
    expect(btn2d.getAttribute('aria-pressed')).toBe('true');
  });

  it('should switch metrics and open comparator from the floating metric toolbar', () => {
    fixture.detectChanges();
    flushInitRequests();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const toolbarButtons = compiled.querySelectorAll<HTMLButtonElement>('.map-metric-toolbar .metric-pill-btn');
    expect(toolbarButtons.length).toBe(4);

    toolbarButtons[1].click();
    fixture.detectChanges();
    expect(store.activeMetric()).toBe('vegetation');

    toolbarButtons[3].click();
    fixture.detectChanges();
    expect(store.showComparator()).toBe(true);
    expect(compiled.querySelector('app-comparator-modal')).toBeTruthy();
  });

  describe('Escape key handling', () => {
    it('should close comparator on first Esc without clearing selectedDistrict, then clear selectedDistrict on second Esc', () => {
      fixture.detectChanges();
      flushInitRequests();

      store.selectDistrict(1);
      httpTesting
        .expectOne(`${TEST_API_BASE}/districts/1/trends?start_year=2016`)
        .flush(mockDistrictTrend);
      store.openComparator();
      fixture.detectChanges();

      expect(store.showComparator()).toBe(true);
      expect(store.selectedDistrictId()).toBe(1);
      expect(store.rightDrawerOpen()).toBe(true);

      // First Escape: closes comparator ONLY, district remains selected
      const firstEsc = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      window.dispatchEvent(firstEsc);
      fixture.detectChanges();

      expect(firstEsc.defaultPrevented).toBe(true);
      expect(store.showComparator()).toBe(false);
      expect(store.selectedDistrictId()).toBe(1);
      expect(store.rightDrawerOpen()).toBe(true);

      // Second Escape: clears selected district and closes right drawer
      const secondEsc = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      window.dispatchEvent(secondEsc);
      fixture.detectChanges();

      expect(secondEsc.defaultPrevented).toBe(true);
      expect(store.selectedDistrictId()).toBeNull();
      expect(store.selectedDistrict()).toBeNull();
      expect(store.rightDrawerOpen()).toBe(false);
    });

    it('should ignore Escape when neither comparator nor district is selected', () => {
      fixture.detectChanges();
      flushInitRequests();

      store.clearSelection();
      store.closeComparator();
      fixture.detectChanges();

      const escEvent = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      window.dispatchEvent(escEvent);

      expect(escEvent.defaultPrevented).toBe(false);
      expect(store.showComparator()).toBe(false);
      expect(store.selectedDistrictId()).toBeNull();
    });
  });
});
