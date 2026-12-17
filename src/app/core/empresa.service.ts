import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Empresa {
  razonSocial: string;
  nombreComercial: string | null;
  ruc: string;
  direccion: string;
  ubigeo: string | null;
  departamento: string | null;
  provincia: string | null;
  distrito: string | null;
  telefono: string | null;
  correo: string;
  /** Símbolo de la moneda, por ejemplo S/. */
  moneda: string;
  /** Código ISO de la moneda, por ejemplo PEN. */
  codMoneda: string;
  /** Fracción: 0.18 = 18 %. */
  igv: number;
  tieneLogo: boolean;
  /** R Nuevo RUS · E RER · M RMT · G Régimen General. */
  regimen: Regimen;
}

export type Regimen = 'R' | 'E' | 'M' | 'G';

/** Regímenes tributarios que acepta el sistema, con el nombre que ve el usuario. */
export const REGIMENES: { codigo: Regimen; nombre: string }[] = [
  { codigo: 'R', nombre: 'Nuevo RUS' },
  { codigo: 'E', nombre: 'Régimen Especial (RER)' },
  { codigo: 'M', nombre: 'Régimen MYPE Tributario (RMT)' },
  { codigo: 'G', nombre: 'Régimen General' },
];

/** Lo que se envía al guardar (el logo se sube aparte). */
export type DatosEmpresa = Omit<Empresa, 'tieneLogo'>;

@Injectable({ providedIn: 'root' })
export class EmpresaService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/empresa`;

  /** GET /api/empresa: los datos de la empresa, o null si todavía no se guardaron (404). */
  async obtener(): Promise<Empresa | null> {
    try {
      return await firstValueFrom(this.http.get<Empresa>(this.url));
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 404) {
        return null;
      }
      throw e;
    }
  }

  /** PUT /api/empresa: crea los datos la primera vez y los actualiza después. */
  guardar(datos: DatosEmpresa, codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(this.http.put<{ mensaje: string }>(this.url, { ...datos, codUsuario }));
  }

  /** GET /api/empresa/logo: el logo, o null si todavía no tiene (404). */
  async obtenerLogo(): Promise<Blob | null> {
    try {
      return await firstValueFrom(this.http.get(`${this.url}/logo`, { responseType: 'blob' }));
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 404) {
        return null;
      }
      throw e;
    }
  }

  /** PUT /api/empresa/logo (multipart): guarda o reemplaza el logo. */
  guardarLogo(logo: Blob, codUsuario: string | null): Promise<{ mensaje: string }> {
    const datos = new FormData();
    datos.append('archivo', logo, 'logo.png');
    if (codUsuario) {
      datos.append('codUsuario', codUsuario);
    }
    return firstValueFrom(this.http.put<{ mensaje: string }>(`${this.url}/logo`, datos));
  }

  /** DELETE /api/empresa/logo: quita el logo. */
  eliminarLogo(codUsuario: string | null): Promise<{ mensaje: string }> {
    const params = codUsuario ? { codUsuario } : undefined;
    return firstValueFrom(this.http.delete<{ mensaje: string }>(`${this.url}/logo`, { params }));
  }
}
