import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  OnInit,
  inject,
} from '@angular/core';
import { EcoUrbaStore } from './core/state/ecourba.store';
import { MapContainerComponent } from './features/map/components/map-container/map-container.component';
import {
  NavbarComponent,
  DistrictSidebarComponent,
  DistrictDrawerComponent,
  MapLegendComponent,
  ComparatorModalComponent,
} from './features/dashboard/components';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    NavbarComponent,
    DistrictSidebarComponent,
    DistrictDrawerComponent,
    MapLegendComponent,
    ComparatorModalComponent,
    MapContainerComponent,
  ],
  templateUrl: './app.html',
  styleUrls: ['./app.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App implements OnInit {
  public readonly store = inject(EcoUrbaStore);

  ngOnInit(): void {
    this.store.init();
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' && event.key !== 'Esc') {
      return;
    }

    if (this.store.showComparator()) {
      event.preventDefault();
      event.stopPropagation();
      this.store.closeComparator();
      return;
    }

    if (this.store.selectedDistrictId() !== null) {
      event.preventDefault();
      event.stopPropagation();
      this.store.clearSelection();
    }
  }
}
