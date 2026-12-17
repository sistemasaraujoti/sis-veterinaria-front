import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Comprobante {
  /** Catálogo 01 de SUNAT (01, 03, 07, 08) o 00 = nota de venta interna. */
  codigo: string;
  descripcion: string;
  /** Letra con la que empiezan las series (F, B, N...). Null si depende del documento que modifica. */
  prefijoSerie: string | null;
  /** true = comprobante electrónico que se envía a SUNAT; false = interno. */
  esSunat: boolean;
  /** true = el cliente debe tener RUC (factura). */
  requiereRuc: boolean;
  /** '1' = habilitado, '0' = deshabilitado. */
  estado: string;
}

/** Datos que se envían al registrar o actualizar (el código no se puede cambiar después). */
export interface DatosComprobante {
  descripcion: string;
  prefijoSerie: string | null;
  esSunat: boolean;
  requiereRuc: boolean;
}

@Injectable({ providedIn: 'root' })
export class ComprobanteService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/comprobantes`;

  /** GET /api/comprobantes: todos (habilitados y deshabilitados). */
  listar(): Promise<Comprobante[]> {
    return firstValueFrom(this.http.get<Comprobante[]>(this.url));
  }

  /** POST /api/comprobantes. */
  registrar(codigo: string, datos: DatosComprobante, codUsuario: string | null): Promise<{ codigo: string }> {
    return firstValueFrom(this.http.post<{ codigo: string }>(this.url, { codigo, ...datos, codUsuario }));
  }

  /** PUT /api/comprobantes/{codigo}: edita descripción, prefijo y marcas (no el código). */
  actualizar(codigo: string, datos: DatosComprobante, codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(this.http.put<{ mensaje: string }>(`${this.url}/${codigo}`, { ...datos, codUsuario }));
  }

  /** PUT /api/comprobantes/{codigo}/estado: '1' habilita, '0' deshabilita. */
  cambiarEstado(codigo: string, estado: '0' | '1', codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(this.http.put<{ mensaje: string }>(`${this.url}/${codigo}/estado`, { estado, codUsuario }));
  }
}

export interface ComprobanteSerie {
  /** Tipo de comprobante al que pertenece (01, 03...). */
  codigo: string;
  descripcion: string;
  /** Serie de 4 caracteres: F001, B001, N001... */
  serie: string;
  /** Último número emitido (0 = todavía no se emitió ninguno). */
  correlativo: number;
  /** Número que se emitirá a continuación. */
  siguiente: number;
  /** '1' = habilitada, '0' = deshabilitada. */
  estado: string;
}

@Injectable({ providedIn: 'root' })
export class ComprobanteSerieService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/comprobante-series`;

  /** GET /api/comprobante-series: todas las series. */
  listar(): Promise<ComprobanteSerie[]> {
    return firstValueFrom(this.http.get<ComprobanteSerie[]>(this.url));
  }

  /** POST /api/comprobante-series: correlativoInicial = último número ya usado (0 si es nueva). */
  registrar(codigo: string, serie: string, correlativoInicial: number, codUsuario: string | null): Promise<{ serie: string }> {
    return firstValueFrom(this.http.post<{ serie: string }>(this.url, { codigo, serie, correlativoInicial, codUsuario }));
  }

  /** PUT /api/comprobante-series/{codigo}/{serie}: cambia el nombre de la serie y/o el último correlativo (el siguiente = correlativo + 1). */
  actualizar(codigo: string, serie: string, serieNueva: string, correlativo: number, codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(this.http.put<{ mensaje: string }>(`${this.url}/${codigo}/${serie}`, { serieNueva, correlativo, codUsuario }));
  }

  /** PUT /api/comprobante-series/{codigo}/{serie}/estado: '1' habilita, '0' deshabilita. */
  cambiarEstado(codigo: string, serie: string, estado: '0' | '1', codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(this.http.put<{ mensaje: string }>(`${this.url}/${codigo}/${serie}/estado`, { estado, codUsuario }));
  }
}
