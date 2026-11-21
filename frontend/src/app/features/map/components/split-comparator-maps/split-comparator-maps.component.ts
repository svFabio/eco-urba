import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import * as L from 'leaflet';
import { API_BASE_URL } from '../../../../core/config/api.token';
import type {
  DistrictGeoJSONCollection,
  DistrictGeoJSONProperties,
} from '../../../../core/models';
import { EcoUrbaStore } from '../../../../core/state/ecourba.store';
import { DEFAULT_RASTER_BOUNDS } from '../../adapters/leaflet-map.adapter';

/**
 * Dual split-screen synchronized satellite comparator component.
 *
 * Encapsulates `mapA` and `mapB` Leaflet instances, bidirectional pan/zoom synchronization,
 * NASA raster `ImageOverlay` layers (`lst_*`, `ndvi_*`, `delta_*`), and district boundary overlays.
 */
@Component({
  selector: 'app-split-comparator-maps',
  standalone: true,
  templateUrl: './split-comparator-maps.component.html',
  styleUrls: ['./split-comparator-maps.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SplitComparatorMapsComponent implements AfterViewInit {
  readonly store = inject(EcoUrbaStore);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly destroyRef = inject(DestroyRef);

  private readonly mapAElement = viewChild.required<ElementRef<HTMLDivElement>>('mapAContainer');
  private readonly mapBElement = viewChild.required<ElementRef<HTMLDivElement>>('mapBContainer');

  private mapA?: L.Map;
  private mapB?: L.Map;
  private layerA?: L.ImageOverlay;
  private layerB?: L.ImageOverlay;
  private geoLayerA?: L.GeoJSON;
  private geoLayerB?: L.GeoJSON;
  private syncCleanup: Array<() => void> = [];
  private resizeTimer?: ReturnType<typeof setTimeout>;
  private isInitialized = false;
  private isDestroyed = false;

  constructor() {
    // React to comparator variable, mode, years, and opacity changes
    effect(() => {
      this.store.comparatorVariable();
      const mode = this.store.comparatorMode();
      this.store.comparatorYearA();
      this.store.comparatorYearB();
      this.store.comparatorOpacity();

      if (this.isInitialized) {
        this.updateSplitRasterLayers();
        this.scheduleInvalidateAndSync(mode === 'dual');
      }
    });

    // React to district boundaries GeoJSON availability
    effect(() => {
      const geo = this.store.districtsGeoJson();
      if (this.isInitialized && geo) {
        this.renderBoundariesOnMaps(geo);
      }
    });

    // React to comparator visibility toggle
    effect(() => {
      const show = this.store.showComparator();
      if (show && this.isInitialized) {
        this.scheduleInvalidateAndSync(this.store.comparatorMode() === 'dual');
      }
    });

    this.destroyRef.onDestroy(() => {
      this.isDestroyed = true;
      if (this.resizeTimer) {
        clearTimeout(this.resizeTimer);
        this.resizeTimer = undefined;
      }
      this.syncCleanup.forEach((fn) => fn());
      this.syncCleanup = [];

      if (this.mapA) {
        this.mapA.stop();
        this.mapA.remove();
        this.mapA = undefined;
      }

      if (this.mapB) {
        this.mapB.stop();
        this.mapB.remove();
        this.mapB = undefined;
      }

      this.layerA = undefined;
      this.layerB = undefined;
      this.geoLayerA = undefined;
      this.geoLayerB = undefined;
    });
  }

  ngAfterViewInit(): void {
    this.initMaps();
    this.isInitialized = true;
  }

  private initMaps(): void {
    const elA = this.mapAElement().nativeElement;
    const elB = this.mapBElement().nativeElement;

    this.mapA ??= this.createComparatorMap(elA);
    this.mapB ??= this.createComparatorMap(elB);

    this.setupBidirectionalSync();

    const geo = this.store.districtsGeoJson();
    if (geo) {
      this.renderBoundariesOnMaps(geo);
    }

    this.updateSplitRasterLayers();
    this.scheduleInvalidateAndSync(this.store.comparatorMode() === 'dual');
  }

  private createComparatorMap(container: HTMLElement): L.Map {
    const map = L.map(container, {
      zoomControl: false,
      attributionControl: false,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      keepBuffer: 3,
      updateWhenIdle: true,
      updateWhenZooming: false,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    map.fitBounds(DEFAULT_RASTER_BOUNDS, { padding: [14, 14] });
    return map;
  }

  private setupBidirectionalSync(): void {
    if (this.syncCleanup.length > 0 || !this.mapA || !this.mapB) {
      return;
    }

    let syncing = false;
    const bindSync = (source: L.Map, target: L.Map) => {
      const handler = () => {
        if (syncing) return;
        syncing = true;
        target.setView(source.getCenter(), source.getZoom(), { animate: false });
        syncing = false;
      };
      source.on('move', handler);
      return () => source.off('move', handler);
    };

    this.syncCleanup.push(bindSync(this.mapA, this.mapB));
    this.syncCleanup.push(bindSync(this.mapB, this.mapA));
  }

  private renderBoundariesOnMaps(geoData: DistrictGeoJSONCollection): void {
    if (this.geoLayerA && this.mapA) {
      this.mapA.removeLayer(this.geoLayerA);
    }
    if (this.geoLayerB && this.mapB) {
      this.mapB.removeLayer(this.geoLayerB);
    }

    const createGeoJsonLayer = () =>
      L.geoJSON(geoData as GeoJSON.GeoJsonObject, {
        style: {
          color: '#ffffff',
          weight: 1.5,
          fillOpacity: 0,
          opacity: 0.75,
        },
        onEachFeature: (feature, layer) => {
          const props = (feature.properties ?? {}) as Partial<DistrictGeoJSONProperties>;
          const name = props.name || `D${props.id ?? ''}`;

          layer.bindTooltip(name, {
            direction: 'center',
            className: 'district-tooltip-label',
          });
        },
      });

    if (this.mapA) {
      this.geoLayerA = createGeoJsonLayer().addTo(this.mapA);
    }
    if (this.mapB) {
      this.geoLayerB = createGeoJsonLayer().addTo(this.mapB);
    }
  }

  private updateSplitRasterLayers(): void {
    const opacity = this.store.comparatorOpacity();
    const variable = this.store.comparatorVariable();
    const mode = this.store.comparatorMode();

    if (this.layerA && this.mapA) {
      this.mapA.removeLayer(this.layerA);
      this.layerA = undefined;
    }
    if (this.layerB && this.mapB) {
      this.mapB.removeLayer(this.layerB);
      this.layerB = undefined;
    }

    if (mode === 'delta') {
      const key = `delta_${variable}`;
      if (this.mapA) {
        this.layerA = L.imageOverlay(
          `${this.apiBaseUrl}/rasters/${key}.png`,
          DEFAULT_RASTER_BOUNDS,
          { opacity, interactive: false },
        ).addTo(this.mapA);
      }
      return;
    }

    const keyA = `${variable}_${this.store.comparatorYearA()}`;
    const keyB = `${variable}_${this.store.comparatorYearB()}`;

    if (this.mapA) {
      this.layerA = L.imageOverlay(
        `${this.apiBaseUrl}/rasters/${keyA}.png`,
        DEFAULT_RASTER_BOUNDS,
        { opacity, interactive: false },
      ).addTo(this.mapA);
    }
    if (this.mapB) {
      this.layerB = L.imageOverlay(
        `${this.apiBaseUrl}/rasters/${keyB}.png`,
        DEFAULT_RASTER_BOUNDS,
        { opacity, interactive: false },
      ).addTo(this.mapB);
    }
  }

  private scheduleInvalidateAndSync(alignMapBToA: boolean): void {
    if (this.resizeTimer) {
      clearTimeout(this.resizeTimer);
    }
    this.resizeTimer = setTimeout(() => {
      this.resizeTimer = undefined;
      if (this.isDestroyed) {
        return;
      }
      this.invalidateBothMaps();
      if (alignMapBToA && this.mapA && this.mapB) {
        this.mapB.setView(this.mapA.getCenter(), this.mapA.getZoom(), { animate: false });
      }
    }, 50);
  }

  private invalidateBothMaps(): void {
    this.mapA?.invalidateSize();
    this.mapB?.invalidateSize();
  }

  @HostListener('window:resize')
  onResize(): void {
    this.invalidateBothMaps();
  }
}
