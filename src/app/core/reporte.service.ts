import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

/** Parámetros de consulta de un reporte (los vacíos no se envían). */
export type ParamsReporte = Record<string, string | number | boolean | null | undefined>;

export type FormatoReporte = 'xlsx' | 'pdf';

/** Tipo de dato de una columna (el backend lo manda como texto). */
export type TipoColumna = 'Texto' | 'Entero' | 'Monto' | 'Fecha' | 'FechaHora' | 'Porcentaje';

export interface ColumnaReporte {
  titulo: string;
  tipo: TipoColumna;
}

export interface ResumenReporte {
  etiqueta: string;
  valor: string;
}

/** Lo que devuelve `GET /api/reportes/{nombre}` en JSON: el mismo contenido que sale en Excel y PDF. */
export interface ReporteTabla {
  nombre: string;
  titulo: string;
  filtros: string;
  columnas: ColumnaReporte[];
  filas: unknown[][];
  totales: unknown[] | null;
  resumen: ResumenReporte[];
  nota: string | null;
}

/** Hoy en AAAA-MM-DD, hora de Lima (misma referencia que usa el resto del sistema). */
export function hoyLima(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
}

/** Suma (o resta) días a una fecha AAAA-MM-DD sin depender de la zona horaria del navegador. */
export function sumarDias(iso: string, dias: number): string {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

/** Primer día del mes de una fecha AAAA-MM-DD. */
export function inicioDeMes(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

/** Último día del mes de una fecha AAAA-MM-DD. */
export function finDeMes(iso: string): string {
  const [a, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

/** ¿La columna es numérica (se alinea a la derecha)? */
export function esNumerica(tipo: TipoColumna): boolean {
  return tipo === 'Entero' || tipo === 'Monto' || tipo === 'Porcentaje';
}

/** Texto de una celda, con el mismo formato que el Excel y el PDF (miles con coma, punto decimal). */
export function formatearCelda(tipo: TipoColumna, valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '';
  switch (tipo) {
    case 'Entero':
      return Number(valor).toLocaleString('en-US', { maximumFractionDigits: 0 });
    case 'Monto':
      return Number(valor).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case 'Porcentaje':
      return `${Number(valor).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
    case 'Fecha':
    case 'FechaHora': {
      // El backend manda AAAA-MM-DDTHH:mm:ss; se lee tal cual, sin pasar por zonas horarias.
      const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(valor));
      if (!m) return String(valor);
      const fecha = `${m[3]}/${m[2]}/${m[1]}`;
      return tipo === 'FechaHora' && m[4] ? `${fecha} ${m[4]}:${m[5]}` : fecha;
    }
    default:
      return String(valor);
  }
}

/**
 * Servicio común de los reportes (menú J01): consulta JSON y descarga de archivos.
 * Cada reporte expone `GET /api/reportes/<nombre>?...&formato=json|xlsx|pdf`.
 */
@Injectable({ providedIn: 'root' })
export class ReporteService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/reportes`;

  /** Consulta un reporte en JSON para mostrarlo en pantalla. */
  consultar<T = ReporteTabla>(nombre: string, params: ParamsReporte = {}): Promise<T> {
    return firstValueFrom(this.http.get<T>(`${this.url}/${nombre}`, { params: this.armar(params) }));
  }

  /** Pide el mismo reporte como archivo y lo descarga en el navegador. */
  async descargar(nombre: string, params: ParamsReporte, formato: FormatoReporte, archivoBase: string): Promise<void> {
    let blob: Blob;
    try {
      blob = await firstValueFrom(
        this.http.get(`${this.url}/${nombre}`, {
          params: this.armar({ ...params, formato }),
          responseType: 'blob',
        }),
      );
    } catch (e) {
      throw await this.errorLegible(e);
    }
    const enlace = document.createElement('a');
    const objeto = URL.createObjectURL(blob);
    enlace.href = objeto;
    enlace.download = `${archivoBase}.${formato}`;
    enlace.click();
    URL.revokeObjectURL(objeto);
  }

  /** Con responseType 'blob' el mensaje de error llega dentro de un Blob: se lee y se devuelve como Error normal. */
  private async errorLegible(e: unknown): Promise<unknown> {
    if (e instanceof HttpErrorResponse && e.error instanceof Blob) {
      try {
        const cuerpo = JSON.parse(await e.error.text()) as { mensaje?: string };
        return new HttpErrorResponse({ status: e.status, error: cuerpo, url: e.url ?? undefined });
      } catch {
        return e;
      }
    }
    return e;
  }

  private armar(params: ParamsReporte): HttpParams {
    let p = new HttpParams();
    for (const [clave, valor] of Object.entries(params)) {
      if (valor !== null && valor !== undefined && valor !== '') p = p.set(clave, String(valor));
    }
    return p;
  }
}
