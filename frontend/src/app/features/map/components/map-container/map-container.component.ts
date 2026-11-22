import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { API_BASE_URL } from '../../../../core/config/api.token';
import { EcoUrbaStore } from '../../../../core/state/ecourba.store';
import { MapEngineService } from '../../services/map-engine.service';

/**
 * High-level GIS map container component.
 *
 * Connects reactive signals from {@link EcoUrbaStore} to {@link MapEngineService}
 * in a zoneless Angular setup, handling container resize synchronization on layout transitions.
 */
@Component({
  selector: 'app-map-container',
  standalone: true,
  templateUrl: './map-container.component.html',
  styleUrls: ['./map-container.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapContainerComponent implements AfterViewInit {
  readonly store = inject(EcoUrbaStore);
  readonly engine = inject(MapEngineService);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly destroyRef = inject(DestroyRef);

  private readonly mapElement = viewChild.required<ElementRef<HTMLDivElement>>('mapContainer');
  private readonly isEngineReady = signal<boolean>(false);

  private resizeTimer?: ReturnType<typeof setTimeout>;
  private initResizeTimer?: ReturnType<typeof setTimeout>;
  private prevSelectedDistrictId: number | null = null;
  private isDestroyed = false;

  constructor() {
    // 1. Districts GeoJSON & data synchronization (metric read untracked to avoid rebuilding layers on metric switch)
    effect(() => {
      if (!this.isEngineReady()) return;
      const geojson = this.store.districtsGeoJson();
      const districts = this.store.districts();
      const metric = untracked(() => this.store.activeMetric());

      if (districts.length > 0 || geojson) {
        this.engine.setDistrictsData(geojson, districts, metric);
      }
    });

    // 2. Metric updates (style-only update without rebuilding polygons)
    effect(() => {
      if (!this.isEngineReady()) return;
      const metric = this.store.activeMetric();
      this.engine.updateMetric(metric);
    });

    // 3. Cota 2750 boundary
    effect(() => {
      if (!this.isEngineReady()) return;
      this.engine.setCota2750(this.store.cota2750GeoJson());
    });

    // 4. POIs per category (school, hospital, park, green_area)
    effect(() => {
      if (!this.isEngineReady()) return;
      this.engine.setPois(this.store.poisByType());
    });

    // 5. AI Candidate Interventions
    effect(() => {
      if (!this.isEngineReady()) return;
      const points = this.store.suggestion()?.candidate_interventions ?? [];
      this.engine.setInterventions(points);
    });

    // 6. District selection & bounds focus
    effect(() => {
      if (!this.isEngineReady()) return;
      const selected = this.store.selectedDistrict();
      const nextId = selected?.id ?? null;

      if (nextId === null && this.prevSelectedDistrictId === null) {
        return;
      }

      this.prevSelectedDistrictId = nextId;
      this.engine.highlightAndFocusDistrict(selected);
    });

    // 7. Basemap selection
    effect(() => {
      if (!this.isEngineReady()) return;
      this.engine.setBasemap(this.store.activeBasemap());
    });

    // 8. Map layer visibility across all 12 layers
    effect(() => {
      if (!this.isEngineReady()) return;
      this.engine.setLayersVisibility(this.store.layersVisible());
    });

    // 9. Map mode (2D / 3D)
    effect(() => {
      if (!this.isEngineReady()) return;
      void this.engine.setMode(this.store.mapMode());
    });

    // 10. Auto-resize after layout transitions (only when comparator modal is closed)
    effect(() => {
      this.store.sidebarCollapsed();
      this.store.rightDrawerOpen();
      const comparatorOpen = this.store.showComparator();

      if (!this.isEngineReady()) return;

      if (this.resizeTimer) {
        clearTimeout(this.resizeTimer);
        this.resizeTimer = undefined;
      }

      if (!comparatorOpen) {
        this.resizeTimer = setTimeout(() => {
          this.resizeTimer = undefined;
          if (!this.isDestroyed && !this.store.showComparator()) {
            this.engine.invalidateSize();
          }
        }, 320);
      }
    });

    this.destroyRef.onDestroy(() => {
      this.isDestroyed = true;
      if (this.resizeTimer) {
        clearTimeout(this.resizeTimer);
        this.resizeTimer = undefined;
      }
      if (this.initResizeTimer) {
        clearTimeout(this.initResizeTimer);
        this.initResizeTimer = undefined;
      }
      this.engine.destroy();
    });
  }

  async ngAfterViewInit(): Promise<void> {
    const container = this.mapElement().nativeElement;

    await this.engine.initialize(container, {
      apiBaseUrl: this.apiBaseUrl,
      center: [-17.406, -66.174],
      zoom: 12,
    });

    if (this.isDestroyed) {
      return;
    }

    this.engine.onDistrictClick((districtId) => {
      this.store.selectDistrict(districtId);
    });

    this.isEngineReady.set(true);

    // Initial resize after layout stabilizes
    this.initResizeTimer = setTimeout(() => {
      this.initResizeTimer = undefined;
      if (!this.isDestroyed && !this.store.showComparator()) {
        this.engine.invalidateSize();
      }
    }, 100);
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    if (this.isEngineReady() && !this.store.showComparator()) {
      this.engine.invalidateSize();
    }
  }
}
