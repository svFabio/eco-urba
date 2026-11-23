import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { District } from '../../../../core/models';
import { EcoUrbaStore } from '../../../../core/state/ecourba.store';

@Component({
  selector: 'app-district-sidebar',
  standalone: true,
  templateUrl: './district-sidebar.component.html',
  styleUrls: ['./district-sidebar.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DistrictSidebarComponent {
  readonly store = inject(EcoUrbaStore);

  selectDistrict(d: District): void {
    this.store.selectDistrict(d.id);
  }

  getCanopyPct(d: District): number {
    return d.tree_canopy_pct ?? d.microclimate?.tree_canopy_pct ?? 0;
  }

  getTop5Value(d: District): string {
    const metric = this.store.activeMetric();
    if (metric === 'risk') {
      const temp = d.microclimate?.surface_temp_c;
      return temp != null ? `${temp.toFixed(1)} °C` : '--';
    }
    if (metric === 'vegetation') {
      const ndvi = d.microclimate?.ndvi_index;
      return ndvi != null ? `${ndvi.toFixed(2)} NDVI` : '--';
    }
    return `${this.getCanopyPct(d)}%`;
  }

  getTop5BadgeClass(d: District): string {
    const metric = this.store.activeMetric();
    if (metric === 'risk') {
      const risk = d.heat_island_risk || d.microclimate?.heat_island_risk;
      if (risk === 'Crítico') return 'ranking-badge-pill risk-critical';
      if (risk === 'Alto') return 'ranking-badge-pill risk-high';
      if (risk === 'Moderado') return 'ranking-badge-pill risk-medium';
      return 'ranking-badge-pill risk-low';
    }
    if (metric === 'vegetation') {
      return 'ranking-badge-pill vegetation-badge';
    }
    return 'canopy-badge';
  }
}
