import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type * as L from 'leaflet';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL } from '../../../../core/config/api.token';
import type { DistrictGeoJSONCollection } from '../../../../core/models';
import { CACHE_KEY_GEOJSON } from '../../../../core/services/districts-api.service';
import { EcoUrbaStore } from '../../../../core/state/ecourba.store';
import { SplitComparatorMapsComponent } from './split-comparator-maps.component';

const TEST_API_BASE = 'https://api.test/api/v1';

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
        id: 7,
        name: 'Distrito 7 (Valle Hermoso)',
        zone: 'Sur',
        has_fixed_sensor: false,
        centroid: [-66.16, -17.37],
        area_km2: 7.5,
      },
    },
  ],
};

describe('SplitComparatorMapsComponent', () => {
  let component: SplitComparatorMapsComponent;
  let fixture: ComponentFixture<SplitComparatorMapsComponent>;
  let store: EcoUrbaStore;
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    vi.useFakeTimers();
    sessionStorage.clear();
    sessionStorage.setItem(CACHE_KEY_GEOJSON, JSON.stringify(MOCK_GEOJSON));

    await TestBed.configureTestingModule({
      imports: [SplitComparatorMapsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        EcoUrbaStore,
        { provide: API_BASE_URL, useValue: TEST_API_BASE },
      ],
    }).compileComponents();

    store = TestBed.inject(EcoUrbaStore);
    httpTesting = TestBed.inject(HttpTestingController);

    store.init();
    httpTesting.expectOne(`${TEST_API_BASE}/health`).flush({ status: 'healthy' });
    httpTesting.expectOne(`${TEST_API_BASE}/districts`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/districts/geojson`).flush(MOCK_GEOJSON);
    httpTesting.expectOne(`${TEST_API_BASE}/districts/cota2750`).flush({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [[-66.2, -17.33]] },
      properties: { name: 'Cota 2750', description: 'Parque Tunari' },
    });
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=school`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=hospital`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=park`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=green_area`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/districts/0/trends?start_year=2016`).flush({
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

    fixture = TestBed.createComponent(SplitComparatorMapsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    httpTesting.verify();
    sessionStorage.clear();
    vi.useRealTimers();
  });

  it('creates split panes, resolves feature.properties.name for boundaries, and configures raster overlays', () => {
    expect(component).toBeTruthy();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('#comparator-map-a')).toBeTruthy();
    expect(compiled.querySelector('#comparator-map-b')).toBeTruthy();

    const internal = component as unknown as {
      mapA: L.Map;
      mapB: L.Map;
      layerA: L.ImageOverlay & { _url?: string };
      layerB: L.ImageOverlay & { _url?: string };
      geoLayerA: L.GeoJSON;
    };

    expect(internal.layerA._url).toBe(`${TEST_API_BASE}/rasters/lst_2016.png`);
    expect(internal.layerB._url).toBe(`${TEST_API_BASE}/rasters/lst_2025.png`);

    const layers = internal.geoLayerA.getLayers();
    expect(layers.length).toBe(1);
    const tooltip = layers[0].getTooltip();
    expect(tooltip?.getContent()).toBe('Distrito 7 (Valle Hermoso)');
  });

  it('updates years via floating pill buttons, switches to delta mode, and syncs map views', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const leftYearBtns = compiled.querySelectorAll('.split-pane-left .year-pill');
    const rightYearBtns = compiled.querySelectorAll('.split-pane-right .year-pill');

    (leftYearBtns[1] as HTMLButtonElement).click(); // 2020
    (rightYearBtns[0] as HTMLButtonElement).click(); // 2016
    fixture.detectChanges();

    expect(store.comparatorYearA()).toBe(2020);
    expect(store.comparatorYearB()).toBe(2016);

    const internal = component as unknown as {
      mapA: L.Map;
      mapB: L.Map;
      layerA?: L.ImageOverlay & { _url?: string };
      layerB?: L.ImageOverlay & { _url?: string };
    };

    expect(internal.layerA?._url).toBe(`${TEST_API_BASE}/rasters/lst_2020.png`);
    expect(internal.layerB?._url).toBe(`${TEST_API_BASE}/rasters/lst_2016.png`);

    // Bidirectional move sync
    internal.mapA.setView([-17.41, -66.16], 13, { animate: false });
    expect(internal.mapB.getCenter().lat).toBeCloseTo(-17.41, 2);
    expect(internal.mapB.getZoom()).toBe(13);

    // Switch to delta mode
    store.setComparatorVariable('ndvi');
    store.setComparatorMode('delta');
    fixture.detectChanges();

    expect(compiled.querySelector('.split-maps-grid')?.classList.contains('single-view')).toBe(true);
    expect(compiled.querySelector('.split-pane-right')?.classList.contains('hidden')).toBe(true);
    expect(internal.layerA?._url).toBe(`${TEST_API_BASE}/rasters/delta_ndvi.png`);
    expect(internal.layerB).toBeUndefined();

    vi.advanceTimersByTime(60);
    expect(() => component.onResize()).not.toThrow();
  });
});
