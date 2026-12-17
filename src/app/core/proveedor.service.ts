import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Proveedor {
  /** Código automático: PRV0000001. */
  codProveedor: string;
  ruc: string;
  razonSocial: string;
  direccion: string | null;
  telefono: string | null;
  correo: string | null;
  /** '1' = habilitado, '0' = deshabilitado. */
  estado: string;
}

/** Datos que se envían al registrar o actualizar (el RUC no se puede cambiar después). */
export interface DatosProveedor {
  razonSocial: string;
  direccion: string | null;
  telefono: string | null;
  correo: string | null;
}

/** RUC del proveedor genérico "PROVEEDORES VARIOS": no se edita ni se deshabilita. */
export const RUC_GENERICO = '00000000000';

@Injectable({ providedIn: 'root' })
export class ProveedorService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/proveedores`;

  /** GET /api/proveedores: todos (habilitados y deshabilitados). */
  listar(): Promise<Proveedor[]> {
    return firstValueFrom(this.http.get<Proveedor[]>(this.url));
  }

  /** POST /api/proveedores: el código lo genera la base. */
  registrar(ruc: string, datos: DatosProveedor, codUsuario: string | null): Promise<{ codProveedor: string }> {
    return firstValueFrom(this.http.post<{ codProveedor: string }>(this.url, { ruc, ...datos, codUsuario }));
  }

  /** PUT /api/proveedores/{codigo}: edita razón social y contacto (no el RUC). */
  actualizar(codProveedor: string, datos: DatosProveedor, codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(this.http.put<{ mensaje: string }>(`${this.url}/${codProveedor}`, { ...datos, codUsuario }));
  }

  /** PUT /api/proveedores/{codigo}/estado: '1' habilita, '0' deshabilita. */
  cambiarEstado(codProveedor: string, estado: '0' | '1', codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(this.http.put<{ mensaje: string }>(`${this.url}/${codProveedor}/estado`, { estado, codUsuario }));
  }
}
