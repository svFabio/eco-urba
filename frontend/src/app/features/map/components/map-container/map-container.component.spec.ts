import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL } from '../../../../core/config/api.token';
import type { District } from '../../../../core/models';
import { EcoUrbaStore } from '../../../../core/state/ecourba.store';
import { CACHE_KEY_DISTRICTS } from '../../../../core/services/districts-api.service';
import { MapEngineService } from '../../services/map-engine.service';
import { MapContainerComponent } from './map-container.component';

const TEST_API_BASE = 'https://api.test/api/v1';

const MOCK_DISTRICT: District = {
  id: 3,
  name: 'Distrito 3',
  zone: 'Oeste',
  has_fixed_sensor: false,
  centroid: { latitude: -17.39, longitude: -66.18 },
  bbox: [-66.2, -17.42, -66.15, -17.36],
  area_km2: 8.4,
  microclimate: {
    ndvi_index: 0.21,
    surface_temp_c: 30.2,
    heat_island_risk: 'Alto',
    tree_canopy_pct: 14,
    resilience_action: 'Arbolado urbano',
  },
};

describe('MapContainerComponent', () => {
  let component: MapContainerComponent;
  let fixture: ComponentFixture<MapContainerComponent>;
  let store: EcoUrbaStore;
  let httpTesting: HttpTestingController;
  let districtClickHandler: ((districtId: number) => void) | undefined;

  const engineMock = {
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
    invalidateSize: vi.fn(),
    onDistrictClick: vi.fn((cb: (districtId: number) => void) => {
      districtClickHandler = cb;
    }),
    destroy: vi.fn(),
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    sessionStorage.clear();
    sessionStorage.setItem(CACHE_KEY_DISTRICTS, JSON.stringify([MOCK_DISTRICT]));

    districtClickHandler = undefined;
    Object.values(engineMock).forEach((fn) => fn.mockClear());

    await TestBed.configureTestingModule({
      imports: [MapContainerComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        EcoUrbaStore,
        { provide: MapEngineService, useValue: engineMock },
        { provide: API_BASE_URL, useValue: TEST_API_BASE },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(MapContainerComponent);
    component = fixture.componentInstance;
    store = TestBed.inject(EcoUrbaStore);
    httpTesting = TestBed.inject(HttpTestingController);

    // Hydrate cached districts synchronously without network requests
    store.init();
    httpTesting.expectOne(`${TEST_API_BASE}/health`).flush({ status: 'healthy' });
    httpTesting.expectOne(`${TEST_API_BASE}/districts`).flush([MOCK_DISTRICT]);
    httpTesting.expectOne(`${TEST_API_BASE}/districts/geojson`).flush({
      type: 'FeatureCollection',
      features: [],
    });
    httpTesting.expectOne(`${TEST_API_BASE}/districts/cota2750`).flush({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [[-66.2, -17.33]] },
      properties: { name: 'Cota 2750', description: 'Parque Tunari' },
    });
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=school`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=hospital`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=park`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=green_area`).flush([]);
    httpTesting
      .expectOne(`${TEST_API_BASE}/districts/0/trends?start_year=2016`)
      .flush({
        district_id: 0,
        district_name: 'Cercado',
        sensor_fusion_type: 'Sensado Virtual',
        baseline_temp_c: 30,
        current_temp_c: 29,
        warming_rate_c_per_decade: -0.5,
        ndvi_change_pct: 2,
        p_value: 0.05,
        is_significant: false,
        divergence_classification: 'Estable',
        earth_system_diagnosis: 'Normal',
        history: [],
      });

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    httpTesting.verify();
    sessionStorage.clear();
    vi.useRealTimers();
  });

  it('initializes MapEngineService and binds district click callback to store.selectDistrict', () => {
    expect(component).toBeTruthy();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.map-container')).toBeTruthy();

    expect(engineMock.initialize).toHaveBeenCalledOnce();
    expect(engineMock.setDistrictsData).toHaveBeenCalledTimes(1);
    expect(engineMock.setLayersVisibility).toHaveBeenCalledWith(store.layersVisible());
    expect(engineMock.highlightAndFocusDistrict).not.toHaveBeenCalled();

    districtClickHandler?.(3);
    httpTesting.expectOne(`${TEST_API_BASE}/districts/3/trends?start_year=2016`).flush({
      district_id: 3,
      district_name: 'Distrito 3',
      sensor_fusion_type: 'Sensado Virtual',
      baseline_temp_c: 30,
      current_temp_c: 30.2,
      warming_rate_c_per_decade: 0.2,
      ndvi_change_pct: 0,
      p_value: 0.2,
      is_significant: false,
      divergence_classification: 'Estable',
      earth_system_diagnosis: 'Normal',
      history: [],
    });
    expect(store.selectedDistrictId()).toBe(3);
  });

  it('updates metric via updateMetric without rebuilding setDistrictsData', () => {
    engineMock.setDistrictsData.mockClear();
    engineMock.updateMetric.mockClear();

    store.setMetric('vegetation');
    fixture.detectChanges();

    expect(engineMock.updateMetric).toHaveBeenCalledWith('vegetation');
    expect(engineMock.setDistrictsData).not.toHaveBeenCalled();
  });

  it('synchronizes basemap, layers, mapMode, and district selection changes', () => {
    store.setBasemap('topo');
    store.toggleLayer('cota2750');
    store.setMapMode('3d');
    store.selectDistrict(3);
    httpTesting.expectOne(`${TEST_API_BASE}/districts/3/trends?start_year=2016`).flush({
      district_id: 3,
      district_name: 'Distrito 3',
      sensor_fusion_type: 'Sensado Virtual',
      baseline_temp_c: 30,
      current_temp_c: 30.2,
      warming_rate_c_per_decade: 0.2,
      ndvi_change_pct: 0,
      p_value: 0.2,
      is_significant: false,
      divergence_classification: 'Estable',
      earth_system_diagnosis: 'Normal',
      history: [],
    });
    fixture.detectChanges();

    expect(engineMock.setBasemap).toHaveBeenCalledWith('topo');
    expect(engineMock.setLayersVisibility).toHaveBeenCalledWith(
      expect.objectContaining({ cota2750: true }),
    );
    expect(engineMock.setMode).toHaveBeenCalledWith('3d');
    expect(engineMock.highlightAndFocusDistrict).toHaveBeenCalledWith(MOCK_DISTRICT);

    store.clearSelection();
    fixture.detectChanges();
    expect(engineMock.highlightAndFocusDistrict).toHaveBeenLastCalledWith(null);
  });

  it('triggers invalidateSize after layout transition only when comparator is closed', () => {
    vi.advanceTimersByTime(150);
    engineMock.invalidateSize.mockClear();

    // Open comparator -> should NOT invalidateSize while hidden
    store.openComparator();
    fixture.detectChanges();
    vi.advanceTimersByTime(350);
    expect(engineMock.invalidateSize).not.toHaveBeenCalled();

    // Close comparator -> should invalidateSize after ~320ms
    store.closeComparator();
    fixture.detectChanges();
    vi.advanceTimersByTime(320);
    expect(engineMock.invalidateSize).toHaveBeenCalledTimes(1);

    // Toggle sidebar -> should invalidateSize after ~320ms
    engineMock.invalidateSize.mockClear();
    store.toggleSidebar();
    fixture.detectChanges();
    vi.advanceTimersByTime(320);
    expect(engineMock.invalidateSize).toHaveBeenCalledTimes(1);
  });

  it('destroys engine cleanly on component destroy', () => {
    fixture.destroy();
    expect(engineMock.destroy).toHaveBeenCalled();
  });
});
