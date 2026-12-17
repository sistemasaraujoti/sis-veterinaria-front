import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { catchError, firstValueFrom, of } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Categoria {
  idCategoria: string;
  descripcion: string | null;
  /** '1' = habilitada, '0' = deshabilitada. */
  estado: string;
}

@Injectable({ providedIn: 'root' })
export class CategoriaService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/categorias`;

  private readonly habilitadas = signal<Categoria[]>([]);

  /** Categorías habilitadas para los combos de productos. Se piden al iniciar y al llamar a recargarCombos(). */
  readonly categorias = this.habilitadas.asReadonly();

  constructor() {
    this.recargarCombos();
  }

  /** Vuelve a pedir las categorías habilitadas (tras registrar, editar o deshabilitar en la página de Categorías). */
  recargarCombos(): void {
    this.http
      .get<Categoria[]>(this.url, { params: { soloHabilitadas: true } })
      .pipe(catchError(() => of([] as Categoria[])))
      .subscribe((lista) => this.habilitadas.set(lista));
  }

  /** GET /api/categorias: todas (habilitadas y deshabilitadas) para la página de Categorías. */
  listar(): Promise<Categoria[]> {
    return firstValueFrom(this.http.get<Categoria[]>(this.url));
  }

  /** POST /api/categorias: el id lo genera la base. */
  registrar(descripcion: string, codUsuario: string | null): Promise<Categoria> {
    return firstValueFrom(this.http.post<Categoria>(this.url, { descripcion, codUsuario }));
  }

  /** PUT /api/categorias/{id}: cambia el nombre. */
  actualizar(idCategoria: string, descripcion: string, codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(
      this.http.put<{ mensaje: string }>(`${this.url}/${encodeURIComponent(idCategoria)}`, { descripcion, codUsuario })
    );
  }

  /** PUT /api/categorias/{id}/estado: '1' habilita, '0' deshabilita (409 si tiene productos). */
  cambiarEstado(idCategoria: string, estado: '0' | '1', codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(
      this.http.put<{ mensaje: string }>(`${this.url}/${encodeURIComponent(idCategoria)}/estado`, { estado, codUsuario })
    );
  }
}
