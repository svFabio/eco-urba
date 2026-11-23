import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { EcoUrbaStore } from '../../../../core/state/ecourba.store';

@Component({
  selector: 'app-map-legend',
  standalone: true,
  templateUrl: './map-legend.component.html',
  styleUrls: ['./map-legend.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapLegendComponent {
  readonly store = inject(EcoUrbaStore);

  toggleLegend(): void {
    this.store.toggleLegend();
  }
}
