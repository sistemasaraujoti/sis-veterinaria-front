import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Cliente {
  idCliente: number;
  codigo: string;
  /** Catálogo 06 de SUNAT: 0 sin documento, 1 DNI, 4 carnet, 6 RUC, 7 pasaporte, A cédula diplomática. */
  tipoDocumento: string;
  numeroDocumento: string;
  nombreCompleto: string;
  nombres: string | null;
  apellidoPaterno: string | null;
  apellidoMaterno: string | null;
  razonSocial: string | null;
  nombreComercial: string | null;
  direccion: string | null;
  ubigeo: string | null;
  email: string | null;
  telefono: string | null;
  /** '1' = habilitado, '0' = deshabilitado. */
  estado: string;
}

/** Datos que se envían al registrar (el documento no se puede cambiar después). */
export interface DatosCliente {
  nombres: string | null;
  apellidoPaterno: string | null;
  apellidoMaterno: string | null;
  razonSocial: string | null;
  nombreComercial: string | null;
  direccion: string | null;
  ubigeo: string | null;
  email: string | null;
  telefono: string | null;
}

const NOMBRES_TIPO: Record<string, string> = {
  '0': 'Sin documento',
  '1': 'DNI',
  '4': 'Carnet de extranjería',
  '6': 'RUC',
  '7': 'Pasaporte',
  A: 'Cédula diplomática',
};

@Injectable({ providedIn: 'root' })
export class ClienteService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/clientes`;

  /** Nombre legible del código de tipo de documento. */
  nombreTipo(codigo: string): string {
    return NOMBRES_TIPO[codigo] ?? codigo;
  }

  /** GET /api/clientes: todos (habilitados y deshabilitados). */
  listar(): Promise<Cliente[]> {
    return firstValueFrom(this.http.get<Cliente[]>(this.url));
  }

  /** GET /api/clientes/buscar: habilitados por documento (empieza con) o nombre (contiene). El servidor pide mínimo 3 caracteres y devuelve pocas filas. */
  buscar(texto: string, limite = 8): Promise<Cliente[]> {
    return firstValueFrom(this.http.get<Cliente[]>(`${this.url}/buscar`, { params: { texto, limite } }));
  }

  /** GET /api/clientes/documento/{tipo}/{numero}: búsqueda exacta; null si no existe (404). */
  async buscarPorDocumento(tipoDocumento: string, numeroDocumento: string): Promise<Cliente | null> {
    try {
      return await firstValueFrom(this.http.get<Cliente>(`${this.url}/documento/${tipoDocumento}/${numeroDocumento}`));
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 404) return null;
      throw e;
    }
  }

  /** POST /api/clientes: el id lo genera la base. */
  registrar(
    tipoDocumento: string,
    numeroDocumento: string,
    datos: DatosCliente,
    codUsuario: string | null,
  ): Promise<{ idCliente: number; codigo: string }> {
    return firstValueFrom(
      this.http.post<{ idCliente: number; codigo: string }>(this.url, { tipoDocumento, numeroDocumento, ...datos, codUsuario }),
    );
  }

  /** PUT /api/clientes/{id}: edita nombre y datos de contacto (no el documento). */
  actualizar(idCliente: number, datos: DatosCliente, codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(this.http.put<{ mensaje: string }>(`${this.url}/${idCliente}`, { ...datos, codUsuario }));
  }

  /** PUT /api/clientes/{id}/estado: '1' habilita, '0' deshabilita. */
  cambiarEstado(idCliente: number, estado: '0' | '1', codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(this.http.put<{ mensaje: string }>(`${this.url}/${idCliente}/estado`, { estado, codUsuario }));
  }
}
