import * as L from 'leaflet';
import type {
  BasemapType,
  Cota2750Feature,
  District,
  DistrictGeoJSONCollection,
  DistrictGeoJSONProperties,
  InterventionPoint,
  InterventionType,
  MapLayerKey,
  MapMode,
  MetricType,
  POI,
  POIType,
} from '../../../core/models';
import {
  DEFAULT_DISTRICT_BORDER,
  getFillColorForDistrictProps,
} from '../../../core/theme-tokens';
import type { IMapEngine, MapInitOptions } from '../models/map-engine.interface';

const DEFAULT_CENTER: [number, number] = [-17.406, -66.174];
const DEFAULT_ZOOM = 12;
const POI_DETAIL_MIN_ZOOM = 14;

export const CERCADO_MAX_BOUNDS: L.LatLngBoundsExpression = [
  [-17.65, -66.4],
  [-17.18, -65.9],
];

export const DEFAULT_RASTER_BOUNDS: L.LatLngBoundsExpression = [
  [-17.547539808818485, -66.29457894571759],
  [-17.264661664569346, -66.05274190721205],
];

export const HOTSPOTS_BOUNDS: L.LatLngBoundsExpression = [
  [-17.535737717665434, -66.28312707797097],
  [-17.276771630866786, -66.06619722598597],
];

const RASTER_LAYER_KEYS: readonly MapLayerKey[] = [
  'lst2025',
  'ndvi2025',
  'hotspots',
  'deltaLst',
  'deltaNdvi',
];

const POI_TYPES: readonly POIType[] = ['school', 'hospital', 'park', 'green_area'];

interface PoiStyleConfig {
  radius: number;
  fillColor: string;
  weight: number;
  fillOpacity: number;
}

const POI_STYLES: Record<POIType, PoiStyleConfig> = {
  school: { radius: 5, fillColor: '#2563eb', weight: 1.5, fillOpacity: 0.92 },
  hospital: { radius: 6, fillColor: '#dc2626', weight: 1.5, fillOpacity: 0.92 },
  park: { radius: 7, fillColor: '#10b981', weight: 2, fillOpacity: 0.95 },
  green_area: { radius: 8, fillColor: '#059669', weight: 2, fillOpacity: 0.95 },
};

interface InterventionVisualConfig {
  iconClass: string;
  ringClass: string;
  badgeLabel: string;
  svgInner: string;
}

const INTERVENTION_VISUALS: Record<InterventionType, InterventionVisualConfig> = {
  tree_planting: {
    iconClass: 'pulse-tree-badge',
    ringClass: 'green',
    badgeLabel: 'Arbolado Urbano',
    svgInner: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 19V6"/>
      <path d="M8 19V11"/>
      <path d="M16 19V11"/>
      <path d="M12 2a5 5 0 0 0-5 5c0 2 1.5 3.5 3 4.5V19h4v-7.5c1.5-1 3-2.5 3-4.5a5 5 0 0 0-5-5z"/>
    </svg>`,
  },
  health_center: {
    iconClass: 'pulse-health-badge',
    ringClass: 'red',
    badgeLabel: 'Centro de Salud',
    svgInner: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#dc2626" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 6v12M6 12h12"/>
      <rect width="18" height="18" x="3" y="3" rx="4"/>
    </svg>`,
  },
  pocket_park: {
    iconClass: 'pulse-park-badge',
    ringClass: 'cyan',
    badgeLabel: 'Parque de Quebrada',
    svgInner: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/>
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>
    </svg>`,
  },
};

type FeaturePathLayer = L.Path & {
  feature?: { properties?: DistrictGeoJSONProperties };
  getBounds?: () => L.LatLngBounds;
};

/**
 * High-performance 2D GIS Map Engine Adapter backed by Leaflet.
 *
 * Optimizations:
 * 1. Single `L.svg({ padding: 0.5 })` renderer shared across all 15 district polygons, centroids,
 *    and Cota 2750 line; crisp vector selection styles without `.district-selected` CSS drop-shadow animations.
 * 2. Single `L.canvas({ padding: 0.5 })` renderer for all school, hospital, park, and green-area POIs
 *    rendered as `L.circleMarker` (eliminates 366 heavy HTML `L.divIcon` DOM nodes).
 * 3. `updatePolygonOpacities()` and `schoolsLayer` / `hospitalsLayer` detail visibility (`zoom >= 14`)
 *    run exclusively on `zoomend`, never on continuous `zoom` frames.
 * 4. Tile layers use `keepBuffer: 3`, `updateWhenIdle: true`, and `updateWhenZooming: false`.
 * 5. Zoneless compatible (no `NgZone`) and zero `fetch()` / `HttpClient` calls.
 */
export class LeafletMapAdapter implements IMapEngine {
  private map?: L.Map;
  private readonly svgRenderer = L.svg({ padding: 0.5 });
  private canvasRenderer?: L.Canvas;

  private readonly districtLayer = L.layerGroup();
  private readonly schoolsLayer = L.layerGroup();
  private readonly hospitalsLayer = L.layerGroup();
  private readonly parksLayer = L.layerGroup();
  private readonly greenAreasLayer = L.layerGroup();
  private readonly interventionsLayer = L.layerGroup();

  private geoJsonLayer?: L.GeoJSON;
  private cota2750Line?: L.GeoJSON;
  private radioUrbanoGamcWms?: L.TileLayer.WMS;
  private rasterLayers: Partial<Record<MapLayerKey, L.ImageOverlay>> = {};

  private osmBaseTile?: L.TileLayer;
  private esriTopoTile?: L.TileLayer;
  private openTopoTile?: L.TileLayer;

  private currentMetric: MetricType = 'risk';
  private currentBasemap: BasemapType = 'osm';
  private polygonMap = new Map<number, FeaturePathLayer>();
  private activePolygon?: FeaturePathLayer;
  private activeDistrictId: number | null = null;
  private hasFittedInitialBounds = false;

  private cachedDistricts: District[] = [];
  private renderedDistricts?: District[];
  private cachedGeoJson: DistrictGeoJSONCollection | null = null;
  private renderedGeoJson: DistrictGeoJSONCollection | null = null;
  private cachedCota2750: Cota2750Feature | null = null;
  private cachedPois: Partial<Record<POIType, POI[]>> = {};
  private cachedInterventions: InterventionPoint[] = [];

  private layerVisibilityMap: Record<MapLayerKey, boolean> = {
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

  private districtClickCallback?: (districtId: number) => void;
  private zoomEndHandler?: () => void;

  private readonly selectedPolygonStyle: L.PathOptions = {
    color: '#0f172a',
    weight: 3.5,
    opacity: 1,
  };

  private hasCanvasSupport(): boolean {
    if (typeof document === 'undefined') {
      return false;
    }
    try {
      const canvas = document.createElement('canvas');
      return Boolean(canvas.getContext?.('2d'));
    } catch {
      return false;
    }
  }

  private get poiRenderer(): L.Renderer {
    if (this.hasCanvasSupport()) {
      this.canvasRenderer ??= L.canvas({ padding: 0.5 });
      return this.canvasRenderer;
    }
    return this.svgRenderer;
  }

  async initialize(container: HTMLElement, options: MapInitOptions): Promise<void> {
    if (this.map) {
      this.destroy();
    }

    const center = options.center ?? DEFAULT_CENTER;
    const zoom = options.zoom ?? DEFAULT_ZOOM;

    this.map = L.map(container, {
      renderer: this.svgRenderer,
      maxBounds: CERCADO_MAX_BOUNDS,
      maxBoundsViscosity: 0.7,
      minZoom: 10,
      maxZoom: 18,
      scrollWheelZoom: true,
      doubleClickZoom: true,
    }).setView(center, zoom);

    this.osmBaseTile = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors | EcoUrba Cochabamba',
      maxZoom: 18,
      keepBuffer: 3,
      updateWhenIdle: true,
      updateWhenZooming: false,
    });

    this.esriTopoTile = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: '&copy; Esri, USGS, NOAA | Relieve Topográfico Oficial',
        maxZoom: 18,
        keepBuffer: 3,
        updateWhenIdle: true,
        updateWhenZooming: false,
      },
    );

    this.openTopoTile = L.tileLayer('https://{s}.opentopomap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenTopoMap (CC-BY-SA) | Curvas de Nivel',
      maxZoom: 17,
      keepBuffer: 3,
      updateWhenIdle: true,
      updateWhenZooming: false,
    });

    this.applyBasemap(this.currentBasemap);
    this.initExternalLayers(options.apiBaseUrl);

    // Rehydrate any data pushed prior to map initialization
    if (this.cachedDistricts.length > 0 || this.cachedGeoJson) {
      this.setDistrictsData(this.cachedGeoJson, this.cachedDistricts, this.currentMetric);
    }
    if (this.cachedCota2750) {
      this.setCota2750(this.cachedCota2750);
    }
    if (Object.keys(this.cachedPois).length > 0) {
      this.setPois({
        school: this.cachedPois.school ?? [],
        hospital: this.cachedPois.hospital ?? [],
        park: this.cachedPois.park ?? [],
        green_area: this.cachedPois.green_area ?? [],
      });
    }
    if (this.cachedInterventions.length > 0) {
      this.setInterventions(this.cachedInterventions);
    }

    this.setLayersVisibility(this.layerVisibilityMap);

    // Update polygon fill opacities & detailed POI layers strictly on zoomend
    this.zoomEndHandler = () => {
      this.updateZoomState();
    };
    this.map.on('zoomend', this.zoomEndHandler);
    this.updateZoomState();
  }

  private initExternalLayers(apiBaseUrl: string): void {
    // Official GAMC WMS: Radio Urbano Homologado (proxy assigns layer via service_id)
    this.radioUrbanoGamcWms = L.tileLayer.wms(`${apiBaseUrl}/gamc/wms`, {
      layers: '',
      format: 'image/png',
      transparent: true,
      version: '1.1.1',
      maxZoom: 19,
      opacity: 0.35,
      attribution: '&copy; GAMC · Límite del Radio Urbano Oficial',
    });

    this.rasterLayers = {
      lst2025: L.imageOverlay(`${apiBaseUrl}/rasters/lst_2025.png`, DEFAULT_RASTER_BOUNDS, {
        opacity: 0.82,
        interactive: false,
      }),
      ndvi2025: L.imageOverlay(`${apiBaseUrl}/rasters/ndvi_2025.png`, DEFAULT_RASTER_BOUNDS, {
        opacity: 0.82,
        interactive: false,
      }),
      hotspots: L.imageOverlay(`${apiBaseUrl}/rasters/hotspots_2024.png`, HOTSPOTS_BOUNDS, {
        opacity: 0.9,
        interactive: false,
      }),
      deltaLst: L.imageOverlay(`${apiBaseUrl}/rasters/delta_lst.png`, DEFAULT_RASTER_BOUNDS, {
        opacity: 0.85,
        interactive: false,
      }),
      deltaNdvi: L.imageOverlay(`${apiBaseUrl}/rasters/delta_ndvi.png`, DEFAULT_RASTER_BOUNDS, {
        opacity: 0.85,
        interactive: false,
      }),
    };
  }

  async setMode(mode: MapMode): Promise<void> {
    if (mode === '3d') {
      console.info(
        '[LeafletMapAdapter] 3D mode requested. Leaflet remains active in 2D until MapLibre GL WebGL engine milestone is enabled.',
      );
    }
    this.invalidateSize();
  }

  setBasemap(basemap: BasemapType): void {
    this.currentBasemap = basemap;
    this.applyBasemap(basemap);
  }

  private applyBasemap(basemap: BasemapType): void {
    if (!this.map) {
      return;
    }

    this.setLayerOnMap(this.osmBaseTile, basemap === 'osm');
    this.setLayerOnMap(this.esriTopoTile, basemap === 'topo');
    this.setLayerOnMap(this.openTopoTile, basemap === 'opentopo');
  }

  setDistrictsData(
    geojson: DistrictGeoJSONCollection | null,
    districts: District[],
    metric: MetricType,
  ): void {
    this.cachedGeoJson = geojson;
    this.cachedDistricts = districts;
    this.currentMetric = metric;

    if (!this.map) {
      return;
    }

    if (districts !== this.renderedDistricts) {
      this.renderedDistricts = districts;
      this.renderCentroids(districts);
    }

    if (geojson !== this.renderedGeoJson) {
      this.renderedGeoJson = geojson;
      if (geojson) {
        this.renderGeoJson(geojson);
      } else if (this.geoJsonLayer) {
        this.map.removeLayer(this.geoJsonLayer);
        this.geoJsonLayer = undefined;
        this.polygonMap.clear();
        this.activePolygon = undefined;
      }
    } else {
      this.updateMetric(metric);
    }

    const showDistricts = this.layerVisibilityMap.districts;
    this.setLayerOnMap(this.districtLayer, showDistricts);
    this.setLayerOnMap(this.geoJsonLayer, showDistricts);
    if (showDistricts) {
      this.bringCentroidsToFront();
    }
  }

  private renderCentroids(districts: District[]): void {
    this.districtLayer.clearLayers();

    for (const district of districts) {
      const isSensor = district.has_fixed_sensor;
      const marker = L.circleMarker([district.centroid.latitude, district.centroid.longitude], {
        renderer: this.svgRenderer,
        radius: isSensor ? 9 : 6,
        fillColor: isSensor ? '#10b981' : '#6366f1',
        color: '#ffffff',
        weight: 2,
        fillOpacity: 0.9,
      });

      const tooltipContent = isSensor
        ? `<strong>Estación Red MÓNICA</strong><br>${district.station_name}<br><span style="color:#71717a">${district.name} (${district.zone})</span>`
        : `<strong>${district.name}</strong><br><span style="color:#71717a">${district.zone}</span>`;

      marker.bindTooltip(tooltipContent, {
        direction: 'top',
        offset: [0, -6],
      });

      marker.on('click', () => {
        this.districtClickCallback?.(district.id);
      });

      marker.addTo(this.districtLayer);
    }
  }

  private renderGeoJson(geoData: DistrictGeoJSONCollection): void {
    if (!this.map) {
      return;
    }

    if (this.geoJsonLayer) {
      this.map.removeLayer(this.geoJsonLayer);
      this.polygonMap.clear();
      this.activePolygon = undefined;
    }

    const zoom = this.map.getZoom();

    this.geoJsonLayer = L.geoJSON(geoData as GeoJSON.GeoJsonObject, {
      style: (feature) => {
        const props = feature?.properties as DistrictGeoJSONProperties | undefined;
        const fillColor = getFillColorForDistrictProps(props, this.currentMetric);
        const fillOpacity = this.getDynamicFillOpacity(zoom, false);
        return {
          ...DEFAULT_DISTRICT_BORDER,
          renderer: this.svgRenderer,
          fillColor,
          fillOpacity,
        };
      },
      onEachFeature: (feature, layer) => {
        const props = (feature.properties ?? {}) as Partial<DistrictGeoJSONProperties>;
        const districtId = Number(props.id);
        const pathLayer = layer as FeaturePathLayer;

        this.polygonMap.set(districtId, pathLayer);

        // Permanent district number label
        pathLayer.bindTooltip(String(districtId), {
          permanent: true,
          direction: 'center',
          className: 'district-number-label',
        });

        const sensorText = props.has_fixed_sensor
          ? `<br><span style="color:#059669;font-weight:600">Sensor MÓNICA: ${props.station_name}</span>`
          : '<br><span style="color:#71717a;font-style:italic">Sensado Virtual</span>';

        const areaText = props.area_km2
          ? `<br>Superficie: <strong>${Number(props.area_km2).toFixed(2)} km²</strong>`
          : '';

        pathLayer.bindPopup(
          `<strong>${props.name ?? `Distrito ${districtId}`}</strong><br><span style="color:#71717a">${props.zone ?? ''}</span>${areaText}${sensorText}`,
        );

        pathLayer.on('mouseover', () => {
          if (this.activePolygon !== pathLayer) {
            const currentZoom = this.map?.getZoom() ?? DEFAULT_ZOOM;
            const baseOpacity = this.getDynamicFillOpacity(currentZoom, false);
            pathLayer.setStyle({
              weight: 2.5,
              color: '#09090b',
              fillOpacity: Math.min(0.65, baseOpacity + 0.15),
            });
            pathLayer.bringToFront();
            this.bringCentroidsToFront();
          }
        });

        pathLayer.on('mouseout', () => {
          if (this.activePolygon !== pathLayer) {
            const fillColor = getFillColorForDistrictProps(props, this.currentMetric);
            const currentZoom = this.map?.getZoom() ?? DEFAULT_ZOOM;
            const baseOpacity = this.getDynamicFillOpacity(currentZoom, false);
            pathLayer.setStyle({
              ...DEFAULT_DISTRICT_BORDER,
              fillColor,
              fillOpacity: baseOpacity,
            });
            this.activePolygon?.bringToFront();
            this.bringCentroidsToFront();
          }
        });

        pathLayer.on('click', () => {
          this.districtClickCallback?.(districtId);
        });
      },
    });

    this.setLayerOnMap(this.geoJsonLayer, this.layerVisibilityMap.districts);

    if (this.activeDistrictId !== null) {
      const activePoly = this.polygonMap.get(this.activeDistrictId);
      if (activePoly) {
        const fill = getFillColorForDistrictProps(
          activePoly.feature?.properties,
          this.currentMetric,
        );
        activePoly.setStyle({
          ...this.selectedPolygonStyle,
          fillColor: fill,
          fillOpacity: this.getDynamicFillOpacity(zoom, true),
        });
        this.activePolygon = activePoly;
        activePoly.bringToFront();
      }
    } else if (!this.hasFittedInitialBounds) {
      const bounds = this.geoJsonLayer.getBounds();
      if (bounds.isValid()) {
        this.map.fitBounds(bounds, { padding: [20, 20] });
        this.hasFittedInitialBounds = true;
      }
    }

    this.bringCentroidsToFront();
  }

  setCota2750(geojson: Cota2750Feature | null): void {
    this.cachedCota2750 = geojson;

    if (this.cota2750Line && this.map?.hasLayer(this.cota2750Line)) {
      this.map.removeLayer(this.cota2750Line);
    }

    if (!geojson) {
      this.cota2750Line = undefined;
      return;
    }

    this.cota2750Line = L.geoJSON(geojson as GeoJSON.GeoJsonObject, {
      style: {
        renderer: this.svgRenderer,
        color: '#dc2626',
        weight: 3,
        dashArray: '8, 6',
        opacity: 0.9,
      },
      onEachFeature: (feature, layer) => {
        const props = (feature.properties ?? {}) as Partial<Cota2750Feature['properties']>;
        layer.bindTooltip(
          `<strong>${props.name || 'Línea Cota 2750 m.s.n.m.'}</strong><br>${props.description || 'Límite ecológico y legal del Parque Nacional Tunari (Ley 1262)'}<br><small>Hacia el norte: área de conservación</small>`,
          { sticky: true },
        );
      },
    });

    this.setLayerOnMap(this.cota2750Line, this.layerVisibilityMap.cota2750);
  }

  setPois(poisByType: Record<POIType, POI[]>): void {
    this.cachedPois = poisByType;

    const layerByType: Record<POIType, L.LayerGroup> = {
      school: this.schoolsLayer,
      hospital: this.hospitalsLayer,
      park: this.parksLayer,
      green_area: this.greenAreasLayer,
    };

    for (const type of POI_TYPES) {
      const targetLayer = layerByType[type];
      const style = POI_STYLES[type];
      const pois = poisByType[type] ?? [];

      targetLayer.clearLayers();

      for (const poi of pois) {
        const lat = poi.latitude ?? poi.lat;
        const lng = poi.longitude ?? poi.lng;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          continue;
        }

        const marker = L.circleMarker([lat, lng], {
          renderer: this.poiRenderer,
          radius: style.radius,
          fillColor: style.fillColor,
          color: '#ffffff',
          weight: style.weight,
          fillOpacity: style.fillOpacity,
        });

        marker.bindTooltip(this.formatPoiTooltip(type, poi), {
          direction: 'top',
          offset: [0, -6],
        });

        marker.addTo(targetLayer);
      }
    }

    if (this.map) {
      this.setLayerOnMap(this.greenAreasLayer, this.layerVisibilityMap.greenAreas);
      this.setLayerOnMap(this.parksLayer, this.layerVisibilityMap.greenAreas);
      this.syncZoomDependentPoiLayers(this.map.getZoom());
    }
  }

  private formatPoiTooltip(type: POIType, poi: POI): string {
    if (type === 'school') {
      return `<strong>${poi.name || 'Unidad Educativa'}</strong><br><span style="color:#2563eb;font-weight:600">Escuela / Colegio</span>`;
    }
    if (type === 'hospital') {
      return `<strong>${poi.name || 'Centro de Salud'}</strong><br><span style="color:#dc2626;font-weight:600">Hospital / Centro de Salud</span>`;
    }
    const typeLabel = poi.sub_type || (type === 'green_area' ? 'Área Protegida' : 'Parque Urbano');
    const descLabel = poi.description ? `<br><small>${poi.description}</small>` : '';
    return `<strong>${poi.name}</strong><br><span style="color:#059669;font-weight:600">${typeLabel}</span>${descLabel}`;
  }

  setInterventions(points: InterventionPoint[]): void {
    this.cachedInterventions = points;
    this.interventionsLayer.clearLayers();

    if (points.length === 0) {
      return;
    }

    for (const item of points) {
      const visual = INTERVENTION_VISUALS[item.type] ?? INTERVENTION_VISUALS.pocket_park;
      const svgIcon = `
        <div class="intervention-marker ${visual.iconClass}" title="${item.title}">
          <div class="pulse-ring ${visual.ringClass}"></div>
          ${visual.svgInner}
        </div>
      `;

      const icon = L.divIcon({
        html: svgIcon,
        className: 'intervention-div-icon',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });

      const marker = L.marker([item.latitude, item.longitude], { icon });

      const popupHtml = `
        <div class="intervention-popup-box">
          <div class="popup-header">
            <span class="popup-tag ${item.type}">${visual.badgeLabel}</span>
            <span class="popup-prio">${item.priority}</span>
          </div>
          <h4>${item.title}</h4>
          <div class="popup-metrics">
            <div class="metric-row">
              <span class="m-label">Pendiente (NASA SRTM):</span>
              <span class="m-val ${item.slope_pct > 15 ? 'steep' : 'flat'}">${item.slope_pct}% ${item.slope_pct > 15 ? '(Ladera)' : '(Planicie)'}</span>
            </div>
            <div class="metric-row">
              <span class="m-label">Elevación:</span>
              <span class="m-val">${item.elevation_m} m s.n.m.</span>
            </div>
            <div class="metric-row">
              <span class="m-label">Isla de Calor:</span>
              <span class="m-val">${item.heat_risk}</span>
            </div>
          </div>
          <p class="popup-reason">${item.reason}</p>
        </div>
      `;

      marker.bindPopup(popupHtml, { maxWidth: 300 });
      marker.bindTooltip(
        `<strong>${item.title}</strong><br><small>Pendiente: ${item.slope_pct}% · Click para ver diagnóstico</small>`,
        { direction: 'top', offset: [0, -18] },
      );

      marker.addTo(this.interventionsLayer);
    }

    if (this.map) {
      this.setLayerOnMap(this.interventionsLayer, this.layerVisibilityMap.interventions);
    }
  }

  updateMetric(metric: MetricType): void {
    this.currentMetric = metric;
    if (!this.geoJsonLayer) {
      return;
    }

    const zoom = this.map?.getZoom() ?? DEFAULT_ZOOM;

    this.geoJsonLayer.eachLayer((layer) => {
      const pathLayer = layer as FeaturePathLayer;
      const props = pathLayer.feature?.properties;
      const fillColor = getFillColorForDistrictProps(props, this.currentMetric);
      const isSelected = this.activePolygon === pathLayer;
      const fillOpacity = this.getDynamicFillOpacity(zoom, isSelected);

      if (isSelected) {
        pathLayer.setStyle({ ...this.selectedPolygonStyle, fillColor, fillOpacity });
      } else {
        pathLayer.setStyle({ ...DEFAULT_DISTRICT_BORDER, fillColor, fillOpacity });
      }
    });
  }

  setLayersVisibility(layers: Record<MapLayerKey, boolean>): void {
    this.layerVisibilityMap = { ...layers };
    if (!this.map) {
      return;
    }

    const zoom = this.map.getZoom();

    this.setLayerOnMap(this.interventionsLayer, layers.interventions);
    this.setLayerOnMap(this.greenAreasLayer, layers.greenAreas);
    this.setLayerOnMap(this.parksLayer, layers.greenAreas);
    this.syncZoomDependentPoiLayers(zoom);

    this.setLayerOnMap(this.districtLayer, layers.districts);
    this.setLayerOnMap(this.geoJsonLayer, layers.districts);
    if (layers.districts) {
      this.bringCentroidsToFront();
    }

    this.setLayerOnMap(this.cota2750Line, layers.cota2750);
    this.setLayerOnMap(this.radioUrbanoGamcWms, layers.radioUrbano);

    for (const key of RASTER_LAYER_KEYS) {
      this.setLayerOnMap(this.rasterLayers[key], layers[key]);
    }
  }

  highlightAndFocusDistrict(district: District | null): void {
    if (!this.map) {
      return;
    }

    this.map.stop();
    this.map.closePopup();

    const zoom = this.map.getZoom();

    if (this.activePolygon) {
      const prevFill = getFillColorForDistrictProps(
        this.activePolygon.feature?.properties,
        this.currentMetric,
      );
      this.activePolygon.setStyle({
        ...DEFAULT_DISTRICT_BORDER,
        fillColor: prevFill,
        fillOpacity: this.getDynamicFillOpacity(zoom, false),
      });
      this.activePolygon = undefined;
    }

    if (!district) {
      this.activeDistrictId = null;
      if (this.geoJsonLayer) {
        const bounds = this.geoJsonLayer.getBounds();
        if (bounds.isValid()) {
          this.map.flyToBounds(bounds, {
            padding: [30, 30],
            duration: 0.55,
            easeLinearity: 0.25,
          });
        }
      }
      return;
    }

    this.activeDistrictId = district.id;
    const poly = this.polygonMap.get(district.id);

    if (poly) {
      const fillColor = getFillColorForDistrictProps(poly.feature?.properties, this.currentMetric);
      poly.setStyle({
        ...this.selectedPolygonStyle,
        fillColor,
        fillOpacity: this.getDynamicFillOpacity(zoom, true),
      });
      this.activePolygon = poly;
      poly.bringToFront();
      this.bringCentroidsToFront();

      const bounds = poly.getBounds?.();
      if (bounds?.isValid()) {
        this.map.flyToBounds(bounds, {
          paddingTopLeft: [40, 40],
          paddingBottomRight: [430, 40],
          maxZoom: 14,
          duration: 0.55,
          easeLinearity: 0.25,
        });
      } else {
        this.map.flyTo([district.centroid.latitude, district.centroid.longitude], 13.5, {
          duration: 0.55,
          easeLinearity: 0.25,
        });
      }
    } else {
      this.map.flyTo([district.centroid.latitude, district.centroid.longitude], 14, {
        duration: 0.55,
        easeLinearity: 0.25,
      });
    }
  }

  invalidateSize(): void {
    this.map?.invalidateSize();
  }

  getViewport(): { center: [number, number]; zoom: number } | null {
    if (!this.map) {
      return null;
    }
    const c = this.map.getCenter();
    return {
      center: [c.lat, c.lng],
      zoom: this.map.getZoom(),
    };
  }

  onDistrictClick(callback: (districtId: number) => void): void {
    this.districtClickCallback = callback;
  }

  destroy(): void {
    if (this.map) {
      if (this.zoomEndHandler) {
        this.map.off('zoomend', this.zoomEndHandler);
        this.zoomEndHandler = undefined;
      }
      this.map.stop();
      this.map.remove();
      this.map = undefined;
    }

    this.districtLayer.clearLayers();
    this.schoolsLayer.clearLayers();
    this.hospitalsLayer.clearLayers();
    this.parksLayer.clearLayers();
    this.greenAreasLayer.clearLayers();
    this.interventionsLayer.clearLayers();

    this.polygonMap.clear();
    this.activePolygon = undefined;
    this.activeDistrictId = null;
    this.cachedDistricts = [];
    this.renderedDistricts = undefined;
    this.cachedGeoJson = null;
    this.renderedGeoJson = null;
    this.cachedCota2750 = null;
    this.cachedPois = {};
    this.cachedInterventions = [];
    this.hasFittedInitialBounds = false;
    this.districtClickCallback = undefined;
    this.rasterLayers = {};
    this.radioUrbanoGamcWms = undefined;
    this.cota2750Line = undefined;
    this.geoJsonLayer = undefined;
    this.osmBaseTile = undefined;
    this.esriTopoTile = undefined;
    this.openTopoTile = undefined;
  }

  private setLayerOnMap(layer: L.Layer | undefined, shouldShow: boolean): void {
    if (!this.map || !layer) {
      return;
    }
    const isPresent = this.map.hasLayer(layer);
    if (shouldShow && !isPresent) {
      layer.addTo(this.map);
    } else if (!shouldShow && isPresent) {
      this.map.removeLayer(layer);
    }
  }

  private bringCentroidsToFront(): void {
    this.districtLayer.eachLayer((layer) => {
      (layer as L.Path).bringToFront?.();
    });
  }

  private getDynamicFillOpacity(zoom: number, isSelected = false): number {
    if (zoom <= 12) return isSelected ? 0.35 : 0.45;
    if (zoom === 13) return isSelected ? 0.22 : 0.32;
    if (zoom === 14) return isSelected ? 0.12 : 0.18;
    if (zoom === 15) return isSelected ? 0.06 : 0.1;
    return isSelected ? 0.03 : 0.05;
  }

  private updatePolygonOpacities(zoom: number): void {
    if (!this.geoJsonLayer) {
      return;
    }

    this.geoJsonLayer.eachLayer((layer) => {
      const pathLayer = layer as FeaturePathLayer;
      const isSelected = this.activePolygon === pathLayer;
      pathLayer.setStyle({ fillOpacity: this.getDynamicFillOpacity(zoom, isSelected) });
    });
  }

  private syncZoomDependentPoiLayers(zoom: number): void {
    if (!this.map) {
      return;
    }
    const showDetailed = zoom >= POI_DETAIL_MIN_ZOOM;
    this.setLayerOnMap(this.schoolsLayer, this.layerVisibilityMap.schools && showDetailed);
    this.setLayerOnMap(this.hospitalsLayer, this.layerVisibilityMap.hospitals && showDetailed);
  }

  private updateZoomState(): void {
    if (!this.map) {
      return;
    }

    const zoom = this.map.getZoom();

    // Executed strictly on zoomend (never on 60fps zoom frames)
    this.updatePolygonOpacities(zoom);
    this.syncZoomDependentPoiLayers(zoom);

    const container = this.map.getContainer();
    if (container) {
      if (zoom >= POI_DETAIL_MIN_ZOOM) {
        container.classList.remove('map-macro-view');
        container.classList.add('map-detailed-view');
      } else {
        container.classList.remove('map-detailed-view');
        container.classList.add('map-macro-view');
      }
    }
  }
}
