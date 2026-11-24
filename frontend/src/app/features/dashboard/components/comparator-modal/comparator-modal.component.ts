import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import type { ComparatorMode, ComparatorVariable } from '../../../../core/models';
import { EcoUrbaStore } from '../../../../core/state/ecourba.store';
import { SplitComparatorMapsComponent } from '../../../map/components/split-comparator-maps/split-comparator-maps.component';

@Component({
  selector: 'app-comparator-modal',
  standalone: true,
  imports: [SplitComparatorMapsComponent],
  templateUrl: './comparator-modal.component.html',
  styleUrls: ['./comparator-modal.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparatorModalComponent {
  readonly store = inject(EcoUrbaStore);

  readonly seriesStartYear = computed<number>(() => {
    const series = this.store.comparatorSeries();
    return series[0]?.year ?? 2016;
  });

  readonly seriesEndYear = computed<number>(() => {
    const series = this.store.comparatorSeries();
    return series[series.length - 1]?.year ?? 2025;
  });

  setComparatorVariable(variable: ComparatorVariable): void {
    this.store.setComparatorVariable(variable);
  }

  setComparatorMode(mode: ComparatorMode): void {
    this.store.setComparatorMode(mode);
  }

  setComparatorYearA(year: number): void {
    this.store.setComparatorYearA(year);
  }

  setComparatorYearB(year: number): void {
    this.store.setComparatorYearB(year);
  }

  onOpacityChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input) {
      this.store.setComparatorOpacity(Number(input.value));
    }
  }

  toggleComparatorChart(): void {
    this.store.toggleComparatorChart();
  }

  close(): void {
    this.store.closeComparator();
  }
}
