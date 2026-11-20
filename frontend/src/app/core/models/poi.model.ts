export type POIType = 'school' | 'hospital' | 'park' | 'green_area';

export interface POI {
  id: string;
  name: string;
  type: POIType;
  lat: number;
  lng: number;
  latitude: number;
  longitude: number;
  district_id: number;
  description?: string | null;
  sub_type?: string | null;
}

export type InterventionType = 'tree_planting' | 'health_center' | 'pocket_park';
export type InterventionPriority = 'Alta' | 'Media' | 'Baja';

export interface InterventionPoint {
  id: string;
  title: string;
  type: InterventionType;
  latitude: number;
  longitude: number;
  reason: string;
  slope_pct: number;
  elevation_m: number;
  heat_risk: string;
  priority: InterventionPriority;
  buffer_distance_m: number;
}

export interface SuggestionResult {
  district_id: number;
  district_name: string;
  meets_goal: boolean;
  tree_canopy_pct: number;
  suggestion_text: string;
  available_areas_hint: string;
  candidate_interventions: InterventionPoint[];
}
