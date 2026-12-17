import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

/** P pendiente · T en un resumen en proceso · E aceptada · R rechazada · X error de envío. */
export type EstadoSunat = 'P' | 'T' | 'E' | 'R' | 'X';

/** Una boleta con su estado frente a SUNAT (espejo de BoletaSunatDto). */
export interface BoletaSunat {
  idVenta: number;
  codigo: string;
  serie: string;
  numero: number;
  /** AAAA-MM-DD. */
  fechaEmision: string;
  clienteNombre: string;
  clienteTipoDoc: string;
  clienteNumDoc: string;
  total: number;
  /** Venta anulada: no se envía a SUNAT. */
  anulada: boolean;
  estado: EstadoSunat;
  idResumen: number | null;
  /** Id del RC dentro del archivo, por ejemplo RC-20261023-3. */
  resumen: string | null;
  ticket: string | null;
  codigoRespuesta: string | null;
  mensajeRespuesta: string | null;
  fechaEnvio: string | null;
  /** Baja ante SUNAT: null sin baja · T en proceso · E aceptada · R rechazada. */
  bajaEstado: 'T' | 'E' | 'R' | null;
  idResumenBaja: number | null;
  /** Id del RC de la baja, por ejemplo RC-20261027-1. */
  resumenBaja: string | null;
  ticketBaja: string | null;
  bajaMensaje: string | null;
}

/** Respuesta de enviar / consultar un resumen (espejo de ResumenSunatDto). */
export interface ResumenSunat {
  idResumen: number;
  ruc: string;
  nombreArchivo: string;
  cantidad: number;
  ticket: string | null;
  estado: 'T' | 'E' | 'R' | 'X';
  codigoRespuesta: string | null;
  mensajeRespuesta: string | null;
  /** A informa boletas · B da de baja una boleta ya aceptada. */
  tipo: 'A' | 'B';
}

@Injectable({ providedIn: 'root' })
export class SunatService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/sunat`;

  /** GET /api/sunat/boletas?desde&hasta (fechas AAAA-MM-DD). */
  listar(desde: string, hasta: string): Promise<BoletaSunat[]> {
    const params = new HttpParams().set('desde', desde).set('hasta', hasta);
    return firstValueFrom(this.http.get<BoletaSunat[]>(`${this.url}/boletas`, { params }));
  }

  /** POST /api/sunat/resumen/{fecha}/enviar: firma y envía a SUNAT las boletas pendientes de ese día (o solo las ventas dadas). */
  enviarResumen(fecha: string, idVentas?: number[]): Promise<ResumenSunat> {
    let params = new HttpParams();
    for (const id of idVentas ?? []) params = params.append('idVentas', id);
    return firstValueFrom(this.http.post<ResumenSunat>(`${this.url}/resumen/${fecha}/enviar`, null, { params }));
  }

  /** POST /api/sunat/boleta/{id}/baja: envía a SUNAT la baja de una boleta aceptada; la venta se anula cuando SUNAT acepte la baja. */
  darBaja(idVenta: number, motivo: string, codUsuario: string | null): Promise<ResumenSunat> {
    return firstValueFrom(this.http.post<ResumenSunat>(`${this.url}/boleta/${idVenta}/baja`, { motivo, codUsuario }));
  }

  /** POST /api/sunat/resumen/{id}/consultar: pregunta a SUNAT por el ticket y guarda el CDR. */
  consultarResumen(idResumen: number): Promise<ResumenSunat> {
    return firstValueFrom(this.http.post<ResumenSunat>(`${this.url}/resumen/${idResumen}/consultar`, null));
  }

  /** Enlaces de descarga (GET directo: el navegador baja el archivo). */
  urlXmlResumen(idResumen: number): string {
    return `${this.url}/resumen/${idResumen}/xml`;
  }

  urlCdrResumen(idResumen: number): string {
    return `${this.url}/resumen/${idResumen}/cdr`;
  }

  urlCdrBoleta(idVenta: number): string {
    return `${this.url}/boleta/${idVenta}/cdr`;
  }

  /** GET /api/sunat/boleta/{idVenta}/impresion: datos de la boleta impresa, con el texto del QR y el hash (se firma la primera vez). */
  obtenerImpresion(idVenta: number): Promise<ImpresionBoleta> {
    return firstValueFrom(this.http.get<ImpresionBoleta>(`${this.url}/boleta/${idVenta}/impresion`));
  }
}

/** Espejo de ImpresionBoletaDto. */
export interface ImpresionBoleta {
  ruc: string;
  razonSocial: string;
  nombreComercial: string | null;
  direccion: string;
  ubicacion: string;
  telefono: string | null;
  /** B001-00000003. */
  numero: string;
  /** AAAA-MM-DD. */
  fechaEmision: string;
  horaEmision: string;
  clienteNombre: string;
  /** "DNI 12345678"; vacío si es CLIENTES VARIOS. */
  clienteDocumento: string;
  moneda: string;
  items: { cantidad: number; descripcion: string; precioUnitario: number; importe: number }[];
  opGravadas: number;
  opInafectas: number;
  igv: number;
  total: number;
  totalEnLetras: string;
  esNuevoRus: boolean;
  qrTexto: string;
  hash: string;
}
