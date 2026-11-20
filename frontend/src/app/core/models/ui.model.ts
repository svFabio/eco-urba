export type MapMode = '2d' | '3d';

export type MetricType = 'risk' | 'vegetation' | 'goal';

export type BasemapType = 'osm' | 'topo' | 'opentopo' | 'clean';

export type MapLayerKey =
  | 'interventions'
  | 'greenAreas'
  | 'schools'
  | 'hospitals'
  | 'districts'
  | 'cota2750'
  | 'radioUrbano'
  | 'lst2025'
  | 'ndvi2025'
  | 'hotspots'
  | 'deltaLst'
  | 'deltaNdvi';

export type ComparatorVariable = 'lst' | 'ndvi';

export type ComparatorMode = 'dual' | 'delta';

export interface HealthResponse {
  status: string;
  service?: string;
}
