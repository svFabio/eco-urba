import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { MapMode } from '../../../../core/models';
import { EcoUrbaStore } from '../../../../core/state/ecourba.store';

@Component({
  selector: 'app-navbar',
  standalone: true,
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NavbarComponent {
  readonly store = inject(EcoUrbaStore);

  setMapMode(mode: MapMode): void {
    this.store.setMapMode(mode);
  }
}
