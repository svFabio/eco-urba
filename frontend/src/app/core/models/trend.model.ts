export type SensorFusionType =
  | 'Estación MÓNICA Calibrada'
  | 'Sensado Virtual de IA (NASA Earthdata)';

export interface TrendPoint {
  year: number;
  surface_temp_c: number;
  ndvi_index: number;
  canopy_pct: number;
}

export interface TrendAnalysisResult {
  district_id: number;
  district_name: string;
  sensor_fusion_type: SensorFusionType | (string & {});
  baseline_temp_c: number;
  current_temp_c: number;
  warming_rate_c_per_decade: number;
  ndvi_change_pct: number;
  p_value: number;
  is_significant: boolean;
  divergence_classification: string;
  earth_system_diagnosis: string;
  history: TrendPoint[];
}

export interface ComparatorSeriesPoint {
  year: number;
  lst: number;
  ndvi: number;
}

export interface ComparatorChartPoint {
  year: number;
  val: number;
  x: number;
  y: number;
  isYearA: boolean;
  isYearB: boolean;
}

export interface ComparatorChartTick {
  y: number;
  val: number;
}

export interface ComparatorChartData {
  points: ComparatorChartPoint[];
  polyline: string;
  area: string;
  min: number;
  max: number;
  ticks: ComparatorChartTick[];
}

export interface ComparatorDelta {
  aVal: string;
  bVal: string;
  diff: string;
  isReduction: boolean;
}
