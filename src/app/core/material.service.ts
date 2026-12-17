import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { catchError, firstValueFrom, of } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Material {
  idMaterial: string;
  descripcion: string | null;
  /** '1' = habilitado, '0' = deshabilitado. */
  estado: string;
}

@Injectable({ providedIn: 'root' })
export class MaterialService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/materiales`;

  private readonly habilitados = signal<Material[]>([]);

  /** Materiales habilitados para el combo de Registrar productos. Se piden al iniciar y al llamar a recargarCombos(). */
  readonly materiales = this.habilitados.asReadonly();

  constructor() {
    this.recargarCombos();
  }

  /** Vuelve a pedir los materiales habilitados (tras registrar, editar o deshabilitar en la página de Materiales). */
  recargarCombos(): void {
    this.http
      .get<Material[]>(this.url, { params: { soloHabilitados: true } })
      .pipe(catchError(() => of([] as Material[])))
      .subscribe((lista) => this.habilitados.set(lista));
  }

  /** GET /api/materiales: todos (habilitados y deshabilitados) para la página de Materiales. */
  listar(): Promise<Material[]> {
    return firstValueFrom(this.http.get<Material[]>(this.url));
  }

  /** POST /api/materiales: el id lo genera la base. */
  registrar(descripcion: string, codUsuario: string | null): Promise<Material> {
    return firstValueFrom(this.http.post<Material>(this.url, { descripcion, codUsuario }));
  }

  /** PUT /api/materiales/{id}: cambia el nombre. */
  actualizar(idMaterial: string, descripcion: string, codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(
      this.http.put<{ mensaje: string }>(`${this.url}/${encodeURIComponent(idMaterial)}`, { descripcion, codUsuario })
    );
  }

  /** PUT /api/materiales/{id}/estado: '1' habilita, '0' deshabilita (409 si tiene productos). */
  cambiarEstado(idMaterial: string, estado: '0' | '1', codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(
      this.http.put<{ mensaje: string }>(`${this.url}/${encodeURIComponent(idMaterial)}/estado`, { estado, codUsuario })
    );
  }
}
