import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, firstValueFrom, of } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Talla {
  idTalla: string;
  descripcion: string | null;
}

@Injectable({ providedIn: 'root' })
export class TallaService {
  private readonly http = inject(HttpClient);

  /** Se pide una sola vez por sesión de la app (el servicio es singleton). */
  readonly tallas = toSignal(
    this.http.get<Talla[]>(`${environment.apiUrl}/tallas`).pipe(catchError(() => of([]))),
    { initialValue: [] }
  );

  /** GET /api/tallas: listado fresco para la página de Tallas. */
  listar(): Promise<Talla[]> {
    return firstValueFrom(this.http.get<Talla[]>(`${environment.apiUrl}/tallas`));
  }
}