import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Color {
  idColor: string;
  descripcion: string;
  /** Código #RRGGBB en mayúsculas. */
  hex: string;
  familia: string;
  /** '1' = habilitado, '0' = deshabilitado. */
  estado: string;
  /** Solo al registrar/editar: nombre de OTRO color con el mismo hex (es un aviso, no bloquea). */
  avisoHex?: string | null;
}

@Injectable({ providedIn: 'root' })
export class ColorService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/colores`;

  /** GET /api/colores: todos (habilitados y deshabilitados). */
  listar(): Promise<Color[]> {
    return firstValueFrom(this.http.get<Color[]>(this.url));
  }

  /** POST /api/colores: el id lo genera la base. */
  registrar(descripcion: string, hex: string, familia: string, codUsuario: string | null): Promise<Color> {
    return firstValueFrom(this.http.post<Color>(this.url, { descripcion, hex, familia, codUsuario }));
  }

  /** PUT /api/colores/{id}: cambia nombre, hex y familia. */
  actualizar(idColor: string, descripcion: string, hex: string, familia: string, codUsuario: string | null): Promise<Color> {
    return firstValueFrom(
      this.http.put<Color>(`${this.url}/${encodeURIComponent(idColor)}`, { descripcion, hex, familia, codUsuario }),
    );
  }

  /** PUT /api/colores/{id}/estado: '1' habilita, '0' deshabilita (siempre se puede). */
  cambiarEstado(idColor: string, estado: '0' | '1', codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(
      this.http.put<{ mensaje: string }>(`${this.url}/${encodeURIComponent(idColor)}/estado`, { estado, codUsuario }),
    );
  }
}
