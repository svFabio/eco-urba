import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../../../core/config/api.token';
import { EcoUrbaStore } from '../../../../core/state/ecourba.store';
import { NavbarComponent } from './navbar.component';

const TEST_API_BASE = 'https://api.ecourba.test/api/v1';

describe('NavbarComponent', () => {
  let fixture: ComponentFixture<NavbarComponent>;
  let store: EcoUrbaStore;
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NavbarComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: TEST_API_BASE },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(NavbarComponent);
    store = TestBed.inject(EcoUrbaStore);
    httpTesting = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    httpTesting.verify();
  });

  it('should display brand and segmented 2D | 3D controls with aria-pressed', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.brand-title')?.textContent).toContain('EcoUrba');
    expect(compiled.querySelector('.brand-city')?.textContent).toContain('Cochabamba');

    const [btn2d, btn3d] = Array.from(
      compiled.querySelectorAll<HTMLButtonElement>('.mode-toggle-group .mode-pill-btn'),
    );
    expect(btn2d.getAttribute('aria-pressed')).toBe('true');
    expect(btn3d.getAttribute('aria-pressed')).toBe('false');
    expect(btn3d.title).toContain('MapLibre');

    btn3d.click();
    fixture.detectChanges();

    expect(store.mapMode()).toBe('3d');
    expect(btn2d.getAttribute('aria-pressed')).toBe('false');
    expect(btn3d.getAttribute('aria-pressed')).toBe('true');
  });

  it('should reflect backendHealthy signal in the header badge', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const badge = compiled.querySelector('.backend-health-badge');
    expect(badge?.classList.contains('healthy')).toBe(false);
    expect(badge?.textContent).toContain('API Offline');

    store.init();
    httpTesting.expectOne(`${TEST_API_BASE}/health`).flush({ status: 'healthy' });
    httpTesting.expectOne(`${TEST_API_BASE}/districts`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/districts/geojson`).flush({
      type: 'FeatureCollection',
      features: [],
    });
    httpTesting.expectOne(`${TEST_API_BASE}/districts/cota2750`).flush({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [] },
      properties: { name: 'Cota 2750', description: '' },
    });
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=school`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=hospital`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=park`).flush([]);
    httpTesting.expectOne(`${TEST_API_BASE}/pois?type=green_area`).flush([]);
    httpTesting
      .expectOne(`${TEST_API_BASE}/districts/0/trends?start_year=2016`)
      .error(new ProgressEvent('error'));

    fixture.detectChanges();
    expect(badge?.classList.contains('healthy')).toBe(true);
    expect(badge?.textContent).toContain('API Activa');
  });
});
