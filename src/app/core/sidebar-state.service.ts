import { Injectable, signal } from '@angular/core';

/**
 * Puerto Angular de la parte "sidebar toggle" de assets/js/main.js.
 * El script original consulta el DOM al cargar (antes de que Angular
 * termine de renderizar sidebar/header), por lo que sus listeners
 * nunca se llegan a enganchar dentro de la SPA.
 */
@Injectable({ providedIn: 'root' })
export class SidebarStateService {
  /** Refleja la clase CSS `.active` que el template aplica a sidebar/main-wrapper/overlay. */
  readonly active = signal(false);

  toggle(): void {
    this.active.update((value) => !value);
  }

  close(): void {
    this.active.set(false);
  }
}
