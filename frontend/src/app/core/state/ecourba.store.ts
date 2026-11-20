import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import type {
  BasemapType,
  ComparatorChartData,
  ComparatorChartPoint,
  ComparatorChartTick,
  ComparatorDelta,
  ComparatorMode,
  ComparatorSeriesPoint,
  ComparatorVariable,
  Cota2750Feature,
  District,
  DistrictGeoJSONCollection,
  MapLayerKey,
  MapMode,
  MetricType,
  POI,
  POIType,
  SuggestionResult,
  TrendAnalysisResult,
} from '../models';
import { DistrictsApiService } from '../services/districts-api.service';

export const SATELLITE_STATS: Record<number, { ndvi: number; lst: number; n: number }> = {
  2016: { ndvi: 0.2395, lst: 29.43, n: 327874 },
  2020: { ndvi: 0.2563, lst: 26.82, n: 327874 },
  2025: { ndvi: 0.2773, lst: 26.1, n: 327874 },
};

export const CERCADO_10YR_SERIES: ComparatorSeriesPoint[] = [
  { year: 2016, lst: 31.8, ndvi: 0.2364 },
  { year: 2017, lst: 30.59, ndvi: 0.2379 },
  { year: 2018, lst: 27.24, ndvi: 0.2641 },
  { year: 2019, lst: 30.65, ndvi: 0.242 },
  { year: 2020, lst: 31.37, ndvi: 0.2532 },
  { year: 2021, lst: 30.15, ndvi: 0.2622 },
  { year: 2022, lst: 30.56, ndvi: 0.2525 },
  { year: 2023, lst: 32.81, ndvi: 0.2272 },
  { year: 2024, lst: 29.81, ndvi: 0.2408 },
  { year: 2025, lst: 29.32, ndvi: 0.2709 },
];

const INITIAL_POIS_BY_TYPE: Record<POIType, POI[]> = {
  school: [],
  hospital: [],
  park: [],
  green_area: [],
};

const INITIAL_LAYERS_VISIBLE: Record<MapLayerKey, boolean> = {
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
};

const POI_TYPES: readonly POIType[] = ['school', 'hospital', 'park', 'green_area'];

@Injectable({ providedIn: 'root' })
export class EcoUrbaStore {
  private readonly api = inject(DistrictsApiService);
  private readonly destroyRef = inject(DestroyRef);

  private trendSub?: Subscription;
  private suggestionSub?: Subscription;
  private initialized = false;

  // Data state
  private readonly _districts = signal<District[]>([]);
  private readonly _districtsGeoJson = signal<DistrictGeoJSONCollection | null>(null);
  private readonly _cota2750GeoJson = signal<Cota2750Feature | null>(null);
  private readonly _poisByType = signal<Record<POIType, POI[]>>(INITIAL_POIS_BY_TYPE);
  private readonly _selectedDistrictId = signal<number | null>(null);

  // Map & UI state
  private readonly _mapMode = signal<MapMode>('2d');
  private readonly _activeMetric = signal<MetricType>('risk');
  private readonly _activeBasemap = signal<BasemapType>('osm');
  private readonly _layersVisible = signal<Record<MapLayerKey, boolean>>(INITIAL_LAYERS_VISIBLE);
  private readonly _legendCollapsed = signal<boolean>(false);
  private readonly _sidebarCollapsed = signal<boolean>(false);
  private readonly _rightDrawerOpen = signal<boolean>(false);

  // Loading & health state
  private readonly _isLoading = signal<boolean>(true);
  private readonly _backendHealthy = signal<boolean>(false);

  // Analytics & AI suggestions state
  private readonly _trend = signal<TrendAnalysisResult | null>(null);
  private readonly _cercadoTrend = signal<TrendAnalysisResult | null>(null);
  private readonly _trendLoading = signal<boolean>(false);
  private readonly _suggestion = signal<SuggestionResult | null>(null);
  private readonly _suggestionLoading = signal<boolean>(false);

  // Temporal comparator state
  private readonly _showComparator = signal<boolean>(false);
  private readonly _comparatorVariable = signal<ComparatorVariable>('lst');
  private readonly _comparatorMode = signal<ComparatorMode>('dual');
  private readonly _comparatorYearA = signal<number>(2016);
  private readonly _comparatorYearB = signal<number>(2025);
  private readonly _comparatorOpacity = signal<number>(0.85);
  private readonly _comparatorChartCollapsed = signal<boolean>(false);

  // Public readonly signals
  readonly districts = this._districts.asReadonly();
  readonly districtsGeoJson = this._districtsGeoJson.asReadonly();
  readonly cota2750GeoJson = this._cota2750GeoJson.asReadonly();
  readonly poisByType = this._poisByType.asReadonly();
  readonly selectedDistrictId = this._selectedDistrictId.asReadonly();

  readonly mapMode = this._mapMode.asReadonly();
  readonly activeMetric = this._activeMetric.asReadonly();
  readonly activeBasemap = this._activeBasemap.asReadonly();
  readonly layersVisible = this._layersVisible.asReadonly();
  readonly legendCollapsed = this._legendCollapsed.asReadonly();
  readonly sidebarCollapsed = this._sidebarCollapsed.asReadonly();
  readonly rightDrawerOpen = this._rightDrawerOpen.asReadonly();

  readonly isLoading = this._isLoading.asReadonly();
  readonly backendHealthy = this._backendHealthy.asReadonly();

  readonly trend = this._trend.asReadonly();
  readonly cercadoTrend = this._cercadoTrend.asReadonly();
  readonly trendLoading = this._trendLoading.asReadonly();
  readonly suggestion = this._suggestion.asReadonly();
  readonly suggestionLoading = this._suggestionLoading.asReadonly();

  readonly showComparator = this._showComparator.asReadonly();
  readonly comparatorVariable = this._comparatorVariable.asReadonly();
  readonly comparatorMode = this._comparatorMode.asReadonly();
  readonly comparatorYearA = this._comparatorYearA.asReadonly();
  readonly comparatorYearB = this._comparatorYearB.asReadonly();
  readonly comparatorOpacity = this._comparatorOpacity.asReadonly();
  readonly comparatorChartCollapsed = this._comparatorChartCollapsed.asReadonly();

  // Computed signals
  readonly selectedDistrict = computed<District | null>(() => {
    const id = this._selectedDistrictId();
    if (id === null) {
      return null;
    }
    return this._districts().find((d) => d.id === id) ?? null;
  });

  readonly top5Subtitle = computed<string>(() => {
    switch (this._activeMetric()) {
      case 'risk':
        return 'Mayor severidad térmica (NASA LST)';
      case 'vegetation':
        return 'Mayor índice vegetal (NASA NDVI)';
      case 'goal':
      default:
        return 'Mayor cobertura arbórea (Alcaldía · GAMC)';
    }
  });

  readonly top5Districts = computed<District[]>(() => {
    const metric = this._activeMetric();
    const list = [...this._districts()];

    if (metric === 'risk') {
      return list
        .sort((a, b) => (b.microclimate?.surface_temp_c ?? 0) - (a.microclimate?.surface_temp_c ?? 0))
        .slice(0, 5);
    }

    if (metric === 'vegetation') {
      return list
        .sort((a, b) => (b.microclimate?.ndvi_index ?? 0) - (a.microclimate?.ndvi_index ?? 0))
        .slice(0, 5);
    }

    return list
      .sort((a, b) => {
        const aVal = a.tree_canopy_pct ?? a.microclimate?.tree_canopy_pct ?? 0;
        const bVal = b.tree_canopy_pct ?? b.microclimate?.tree_canopy_pct ?? 0;
        return bVal - aVal;
      })
      .slice(0, 5);
  });

  readonly comparatorSeries = computed<ComparatorSeriesPoint[]>(() => {
    const selectedId = this._selectedDistrictId();
    const districtTrend = this._trend();
    if (selectedId !== null && districtTrend?.history && districtTrend.history.length > 0) {
      return districtTrend.history.map((h) => ({
        year: h.year,
        lst: h.surface_temp_c,
        ndvi: h.ndvi_index,
      }));
    }

    const cercado = this._cercadoTrend();
    if (cercado?.history && cercado.history.length > 0) {
      return cercado.history.map((h) => ({
        year: h.year,
        lst: h.surface_temp_c,
        ndvi: h.ndvi_index,
      }));
    }

    return CERCADO_10YR_SERIES;
  });

  readonly comparatorChartPoints = computed<ComparatorChartData>(() => {
    const variable = this._comparatorVariable();
    const yearA = this._comparatorYearA();
    const yearB = this._comparatorYearB();
    const pts = this.comparatorSeries().map((h) => ({
      year: h.year,
      val: variable === 'lst' ? h.lst : h.ndvi,
    }));

    if (pts.length === 0) {
      return {
        points: [],
        polyline: '',
        area: '',
        min: 0,
        max: 0,
        ticks: [],
      };
    }

    const vals = pts.map((p) => p.val);
    let min = Math.min(...vals);
    let max = Math.max(...vals);
    const pad = (max - min) * 0.18 || 0.5;
    min = Math.floor((min - pad) * 10) / 10;
    max = Math.ceil((max + pad) * 10) / 10;

    const width = 560;
    const height = 95;
    const paddingX = 40;
    const paddingY = 16;
    const plotW = width - paddingX * 2;
    const plotH = height - paddingY * 2;
    const denom = pts.length > 1 ? pts.length - 1 : 1;

    const mapped: ComparatorChartPoint[] = pts.map((p, idx) => {
      const x = paddingX + (idx / denom) * plotW;
      const y = paddingY + plotH - ((p.val - min) / (max - min || 1)) * plotH;
      return {
        ...p,
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        isYearA: p.year === yearA,
        isYearB: p.year === yearB,
      };
    });

    const polyline = mapped.map((p) => `${p.x},${p.y}`).join(' ');
    const area = `${mapped[0].x},${height - 4} ${polyline} ${mapped[mapped.length - 1].x},${height - 4}`;

    const ticks: ComparatorChartTick[] = [
      { y: paddingY, val: max },
      { y: paddingY + plotH / 2, val: Math.round(((min + max) / 2) * 100) / 100 },
      { y: paddingY + plotH, val: min },
    ];

    return { points: mapped, polyline, area, min, max, ticks };
  });

  readonly comparatorDelta = computed<ComparatorDelta>(() => {
    const variable = this._comparatorVariable();
    const yearA = this._comparatorYearA();
    const yearB = this._comparatorYearB();
    const series = this.comparatorSeries();

    const pointA = series.find((p) => p.year === yearA) ?? SATELLITE_STATS[yearA];
    const pointB = series.find((p) => p.year === yearB) ?? SATELLITE_STATS[yearB];
    if (!pointA || !pointB) {
      return { aVal: '', bVal: '', diff: '', isReduction: false };
    }

    if (variable === 'lst') {
      const diff = pointB.lst - pointA.lst;
      return {
        aVal: `${pointA.lst.toFixed(2)} °C`,
        bVal: `${pointB.lst.toFixed(2)} °C`,
        diff: `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} °C`,
        isReduction: diff < 0,
      };
    }

    const diff = pointB.ndvi - pointA.ndvi;
    return {
      aVal: pointA.ndvi.toFixed(4),
      bVal: pointB.ndvi.toFixed(4),
      diff: `${diff >= 0 ? '+' : ''}${diff.toFixed(4)}`,
      isReduction: diff < 0,
    };
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.trendSub?.unsubscribe();
      this.suggestionSub?.unsubscribe();
    });
  }

  init(): void {
    if (this.initialized) {
      return;
    }
    this.initialized = true;

    // 1. Hydrate session caches immediately (stale-while-revalidate)
    const cachedDistricts = this.api.getCachedDistricts();
    if (cachedDistricts && cachedDistricts.length > 0) {
      this._districts.set(cachedDistricts);
      this._isLoading.set(false);
    }

    const cachedGeoJson = this.api.getCachedDistrictsGeoJson();
    if (cachedGeoJson) {
      this._districtsGeoJson.set(cachedGeoJson);
    }

    // 2. Health check
    this.api
      .getHealth()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => this._backendHealthy.set(res.status === 'healthy'),
        error: () => this._backendHealthy.set(false),
      });

    // 3. Revalidate districts
    const cachedDistrictsSerialized = cachedDistricts ? JSON.stringify(cachedDistricts) : null;
    this.api
      .getDistricts()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          if (JSON.stringify(data) !== cachedDistrictsSerialized) {
            this.api.setCachedDistricts(data);
            this._districts.set(data);
          }
          this._isLoading.set(false);
        },
        error: () => {
          if (!cachedDistricts || cachedDistricts.length === 0) {
            this._isLoading.set(false);
          }
        },
      });

    // 4. Revalidate districts GeoJSON
    const cachedGeoSerialized = cachedGeoJson ? JSON.stringify(cachedGeoJson) : null;
    this.api
      .getDistrictsGeoJson()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (geoData) => {
          if (JSON.stringify(geoData) !== cachedGeoSerialized) {
            this.api.setCachedDistrictsGeoJson(geoData);
            this._districtsGeoJson.set(geoData);
          }
        },
        error: () => {
          // Keep hydrated GeoJSON cache if present
        },
      });

    // 5. Cota 2750 boundary line
    this.api
      .getCota2750()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (cota) => this._cota2750GeoJson.set(cota),
        error: () => {
          // Non-fatal overlay
        },
      });

    // 6. Points of Interest per category
    for (const type of POI_TYPES) {
      this.api
        .getPois(type)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (items) => {
            this._poisByType.update((curr) => ({ ...curr, [type]: items }));
          },
          error: () => {
            // Non-fatal overlay
          },
        });
    }

    // 7. Municipal baseline trend (Cercado id = 0)
    this.api
      .getDistrictTrend(0, 2016)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => this._cercadoTrend.set(res),
        error: () => {
          // CERCADO_10YR_SERIES fallback remains active
        },
      });
  }

  selectDistrict(districtId: number): void {
    if (this._selectedDistrictId() === districtId) {
      this._rightDrawerOpen.set(true);
      this._sidebarCollapsed.set(true);
      return;
    }

    // Cancel any in-flight trend or suggestion requests to prevent race conditions
    this.trendSub?.unsubscribe();
    this.suggestionSub?.unsubscribe();
    this.suggestionSub = undefined;

    this._selectedDistrictId.set(districtId);
    this._rightDrawerOpen.set(true);
    this._sidebarCollapsed.set(true);
    this._suggestion.set(null);
    this._suggestionLoading.set(false);
    this._trend.set(null);
    this._trendLoading.set(true);

    this.trendSub = this.api
      .getDistrictTrend(districtId, 2016)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this._trend.set(res);
          this._trendLoading.set(false);
        },
        error: () => {
          this._trend.set(null);
          this._trendLoading.set(false);
        },
      });
  }

  clearSelection(): void {
    this.trendSub?.unsubscribe();
    this.suggestionSub?.unsubscribe();
    this.trendSub = undefined;
    this.suggestionSub = undefined;

    this._selectedDistrictId.set(null);
    this._rightDrawerOpen.set(false);
    this._suggestion.set(null);
    this._suggestionLoading.set(false);
    this._trend.set(null);
    this._trendLoading.set(false);
  }

  loadSuggestions(forceRefresh = false): void {
    const districtId = this._selectedDistrictId();
    if (districtId === null) {
      return;
    }

    this.suggestionSub?.unsubscribe();
    this._suggestionLoading.set(true);

    this.suggestionSub = this.api
      .getDistrictSuggestion(districtId, forceRefresh)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this._suggestion.set(res);
          this._suggestionLoading.set(false);
        },
        error: () => {
          this._suggestion.set(null);
          this._suggestionLoading.set(false);
        },
      });
  }

  clearInterventions(): void {
    this.suggestionSub?.unsubscribe();
    this.suggestionSub = undefined;
    this._suggestion.set(null);
    this._suggestionLoading.set(false);
  }

  setMapMode(mode: MapMode): void {
    this._mapMode.set(mode);
  }

  setMetric(metric: MetricType): void {
    this._activeMetric.set(metric);
  }

  setBasemap(basemap: BasemapType): void {
    this._activeBasemap.set(basemap);
  }

  toggleLayer(key: MapLayerKey): void {
    this._layersVisible.update((curr) => ({
      ...curr,
      [key]: !curr[key],
    }));
  }

  toggleSidebar(): void {
    const next = !this._sidebarCollapsed();
    this._sidebarCollapsed.set(next);
    if (!next) {
      // Mutual exclusion: expanding left sidebar closes right drawer
      this._rightDrawerOpen.set(false);
    }
  }

  toggleRightDrawer(): void {
    const next = !this._rightDrawerOpen();
    this._rightDrawerOpen.set(next);
    if (next) {
      // Mutual exclusion: opening right drawer collapses left sidebar
      this._sidebarCollapsed.set(true);
    }
  }

  toggleLegend(): void {
    this._legendCollapsed.update((v) => !v);
  }

  openComparator(): void {
    this._showComparator.set(true);
  }

  closeComparator(): void {
    this._showComparator.set(false);
  }

  toggleComparator(): void {
    this._showComparator.update((v) => !v);
  }

  setComparatorVariable(variable: ComparatorVariable): void {
    this._comparatorVariable.set(variable);
  }

  setComparatorMode(mode: ComparatorMode): void {
    this._comparatorMode.set(mode);
  }

  setComparatorYearA(year: number): void {
    this._comparatorYearA.set(year);
  }

  setComparatorYearB(year: number): void {
    this._comparatorYearB.set(year);
  }

  setComparatorOpacity(val: number): void {
    if (!Number.isFinite(val)) {
      return;
    }
    const normalized = val > 1 ? val / 100 : val;
    const clamped = Math.max(0, Math.min(1, normalized));
    this._comparatorOpacity.set(clamped);
  }

  toggleComparatorChart(): void {
    this._comparatorChartCollapsed.update((v) => !v);
  }
}
