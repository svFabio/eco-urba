export type HeatIslandRisk = 'Crítico' | 'Alto' | 'Moderado' | 'Bajo';

export interface Centroid {
  latitude: number;
  longitude: number;
}

export interface MicroclimateProfile {
  ndvi_index: number;
  surface_temp_c: number;
  heat_island_risk: HeatIslandRisk;
  tree_canopy_pct: number;
  resilience_action: string;
  hotspot_2024_pct?: number | null;
  hotspot_2024_km2?: number | null;
}

export interface District {
  id: number;
  name: string;
  zone: string;
  has_fixed_sensor: boolean;
  station_name?: string | null;
  centroid: Centroid;
  bbox: [number, number, number, number];
  area_km2?: number | null;
  tree_canopy_pct?: number | null;
  heat_island_risk?: string | null;
  microclimate?: MicroclimateProfile | null;
}

export type GeoJSONGeometry =
  | { type: 'Polygon'; coordinates: number[][][] }
  | { type: 'MultiPolygon'; coordinates: number[][][][] }
  | { type: 'LineString'; coordinates: number[][] }
  | { type: 'MultiLineString'; coordinates: number[][][] };

export interface DistrictGeoJSONProperties {
  id: number;
  name: string;
  zone: string;
  has_fixed_sensor: boolean;
  station_name?: string | null;
  centroid: number[];
  area_km2: number;
  municipio?: string;
  heat_island_risk?: string | null;
  tree_canopy_pct?: number | null;
  hotspot_2024_pct?: number | null;
  hotspot_2024_km2?: number | null;
  microclimate?: MicroclimateProfile | null;
}

export interface DistrictGeoJSONFeature {
  type: 'Feature';
  geometry: GeoJSONGeometry;
  properties: DistrictGeoJSONProperties;
}

export interface DistrictGeoJSONCollection {
  type: 'FeatureCollection';
  features: DistrictGeoJSONFeature[];
}

export interface Cota2750Properties {
  name: string;
  description: string;
  elevation_m?: number;
}

export interface Cota2750Feature {
  type: 'Feature';
  geometry: GeoJSONGeometry;
  properties: Cota2750Properties;
}
