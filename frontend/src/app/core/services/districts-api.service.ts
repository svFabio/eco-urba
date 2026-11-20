import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, shareReplay, throwError } from 'rxjs';
import { API_BASE_URL } from '../config/api.token';
import type {
  Cota2750Feature,
  District,
  DistrictGeoJSONCollection,
  HealthResponse,
  POI,
  POIType,
  SuggestionResult,
  TrendAnalysisResult,
} from '../models';

export const CACHE_KEY_DISTRICTS = 'ecourba_districts_cache_v4';
export const CACHE_KEY_GEOJSON = 'ecourba_geojson_cache_v4';

@Injectable({ providedIn: 'root' })
export class DistrictsApiService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  private cota2750$?: Observable<Cota2750Feature>;
  private readonly poisCache = new Map<POIType, Observable<POI[]>>();

  getHealth(): Observable<HealthResponse> {
    return this.http.get<HealthResponse>(`${this.apiBaseUrl}/health`);
  }

  getDistricts(): Observable<District[]> {
    return this.http.get<District[]>(`${this.apiBaseUrl}/districts`);
  }

  getCachedDistricts(): District[] | null {
    return this.getStorageItem<District[]>(CACHE_KEY_DISTRICTS);
  }

  setCachedDistricts(districts: District[]): void {
    this.setStorageItem(CACHE_KEY_DISTRICTS, districts);
  }

  getDistrictsGeoJson(): Observable<DistrictGeoJSONCollection> {
    return this.http.get<DistrictGeoJSONCollection>(`${this.apiBaseUrl}/districts/geojson`);
  }

  getCachedDistrictsGeoJson(): DistrictGeoJSONCollection | null {
    return this.getStorageItem<DistrictGeoJSONCollection>(CACHE_KEY_GEOJSON);
  }

  setCachedDistrictsGeoJson(geoJson: DistrictGeoJSONCollection): void {
    this.setStorageItem(CACHE_KEY_GEOJSON, geoJson);
  }

  getCota2750(): Observable<Cota2750Feature> {
    if (!this.cota2750$) {
      this.cota2750$ = this.http
        .get<Cota2750Feature>(`${this.apiBaseUrl}/districts/cota2750`)
        .pipe(
          catchError((err: unknown) => {
            this.cota2750$ = undefined;
            return throwError(() => err);
          }),
          shareReplay(1),
        );
    }
    return this.cota2750$;
  }

  getPois(type: POIType): Observable<POI[]> {
    const cached = this.poisCache.get(type);
    if (cached) {
      return cached;
    }

    const request$ = this.http
      .get<POI[]>(`${this.apiBaseUrl}/pois?type=${encodeURIComponent(type)}`)
      .pipe(
        catchError((err: unknown) => {
          this.poisCache.delete(type);
          return throwError(() => err);
        }),
        shareReplay(1),
      );

    this.poisCache.set(type, request$);
    return request$;
  }

  getDistrictTrend(districtId: number, startYear = 2016): Observable<TrendAnalysisResult> {
    return this.http.get<TrendAnalysisResult>(
      `${this.apiBaseUrl}/districts/${districtId}/trends?start_year=${startYear}`,
    );
  }

  getDistrictSuggestion(districtId: number, forceRefresh = false): Observable<SuggestionResult> {
    const url = forceRefresh
      ? `${this.apiBaseUrl}/districts/${districtId}/suggestion?force_refresh=true`
      : `${this.apiBaseUrl}/districts/${districtId}/suggestion`;
    return this.http.get<SuggestionResult>(url);
  }

  private getStorageItem<T>(key: string): T | null {
    if (typeof sessionStorage === 'undefined') {
      return null;
    }
    try {
      const raw = sessionStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  private setStorageItem<T>(key: string, data: T): void {
    if (typeof sessionStorage === 'undefined') {
      return;
    }
    try {
      sessionStorage.setItem(key, JSON.stringify(data));
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }
}
