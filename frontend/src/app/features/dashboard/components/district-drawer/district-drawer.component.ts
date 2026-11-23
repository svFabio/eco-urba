import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { BasemapType, MapLayerKey, TrendAnalysisResult } from '../../../../core/models';
import { EcoUrbaStore } from '../../../../core/state/ecourba.store';

@Component({
  selector: 'app-district-drawer',
  standalone: true,
  templateUrl: './district-drawer.component.html',
  styleUrls: ['./district-drawer.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DistrictDrawerComponent {
  readonly store = inject(EcoUrbaStore);

  closeDrawer(): void {
    this.store.toggleRightDrawer();
  }

  setBasemap(basemap: BasemapType): void {
    this.store.setBasemap(basemap);
  }

  toggleMapLayer(key: MapLayerKey): void {
    this.store.toggleLayer(key);
  }

  generateSuggestions(forceRefresh = false): void {
    this.store.loadSuggestions(forceRefresh);
  }

  clearInterventions(): void {
    this.store.clearInterventions();
  }

  clearSelection(): void {
    this.store.clearSelection();
  }

  getInitialYear(tr: TrendAnalysisResult): number {
    return tr.history?.[0]?.year ?? 2016;
  }

  getEndYear(tr: TrendAnalysisResult): number {
    return tr.history?.[tr.history.length - 1]?.year ?? 2025;
  }

  formatWarmingRate(rate: number): string {
    return `${rate > 0 ? '+' : ''}${rate}`;
  }

  getSparkHeightPct(temp: number): number {
    return Math.max(8, Math.min(100, ((temp - 18) / 18) * 100));
  }
}
