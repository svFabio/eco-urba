import type { MetricType } from './models';

export const HEAT_RISK_COLORS: Record<string, string> = {
  Bajo: '#4caf50',
  Moderado: '#ffeb3b',
  Alto: '#ff9800',
  Crítico: '#f44336',
  Default: '#8b5cf6',
};

export const CANOPY_GOAL_PCT = 44.0;

export const CANOPY_COLOR_RAMP = [
  { minCanopy: 30, color: '#15803d' },
  { minCanopy: 20, color: '#22c55e' },
  { minCanopy: 15, color: '#84cc16' },
  { minCanopy: 10, color: '#eab308' },
  { minCanopy: 0, color: '#f97316' },
];

export const CANOPY_GOAL_COLORS = {
  met: '#16a34a',
  notMet: '#f43f5e',
};

/**
 * Pure map-engine-agnostic polygon border and fill styling tokens.
 */
export interface DistrictBorderStyle {
  color: string;
  weight: number;
  opacity: number;
  fillColor: string;
  fillOpacity: number;
}

export const DEFAULT_DISTRICT_BORDER: DistrictBorderStyle = {
  color: '#ffffff',
  weight: 1.5,
  opacity: 0.9,
  fillColor: '#94a3b8',
  fillOpacity: 0.45,
};

/** @deprecated Transitional alias until app.ts is refactored in Phase 2B */
export const DEFAULT_POLYGON_STYLE = DEFAULT_DISTRICT_BORDER;

export interface DistrictStyleProps {
  heat_island_risk?: string | null;
  tree_canopy_pct?: number | null;
  microclimate?: {
    heat_island_risk?: string | null;
    tree_canopy_pct?: number | null;
  } | null;
}

export function getHeatRiskColor(risk?: string | null): string {
  const defaultColor = HEAT_RISK_COLORS['Default'] ?? '#8b5cf6';
  if (!risk) {
    return defaultColor;
  }
  return HEAT_RISK_COLORS[risk] ?? defaultColor;
}

export function getFillColorForDistrictProps(
  props: DistrictStyleProps | null | undefined,
  metric: MetricType,
): string {
  const risk = props?.heat_island_risk || props?.microclimate?.heat_island_risk;
  const canopy = props?.tree_canopy_pct ?? props?.microclimate?.tree_canopy_pct ?? 0;

  if (metric === 'vegetation') {
    const match = CANOPY_COLOR_RAMP.find((ramp) => canopy >= ramp.minCanopy);
    return match ? match.color : '#f97316';
  }

  if (metric === 'goal') {
    return canopy >= CANOPY_GOAL_PCT ? CANOPY_GOAL_COLORS.met : CANOPY_GOAL_COLORS.notMet;
  }

  return risk ? getHeatRiskColor(risk) : DEFAULT_DISTRICT_BORDER.fillColor;
}
