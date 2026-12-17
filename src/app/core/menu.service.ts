import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, of, switchMap } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

export interface Menu {
  codMenu: string;
  nombreMenu: string | null;
  nivel: string | null;
  url: string | null;
}

@Injectable({ providedIn: 'root' })
export class MenuService {
  private readonly http = inject(HttpClient);

  /** Se pide una sola vez por sesión de la app (el servicio es singleton). */
  readonly menus = toSignal(
    this.http.get<Menu[]>(`${environment.apiUrl}/menus`).pipe(catchError(() => of([]))),
    { initialValue: [] }
  );

  private readonly auth = inject(AuthService);
  readonly hijos = toSignal(
  toObservable(this.auth.usuario).pipe(
    switchMap(u => u
      ? this.http.get<Menu[]>(`${environment.apiUrl}/menus/usuario/${u.dni}`)
          .pipe(catchError(() => of([])))
      : of([]))
  ),
  { initialValue: [] }
);

readonly hijosPorPadre = computed(() => {
  const mapa = new Map<string, Menu[]>();
  for (const m of this.hijos()) {
    if (m.nivel !== '2') continue;          // C01 viene en la lista, se descarta
    const letra = m.codMenu.charAt(0);      // 'C'
    const lista = mapa.get(letra) ?? [];
    lista.push(m);
    mapa.set(letra, lista);
  }
  return mapa;
});
  
}
