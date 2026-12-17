import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

/** Totales de una caja (espejo de CajaResumenDto). Esperado = inicial + ventas en efectivo + ingresos - egresos. */
export interface CajaResumen {
  idCaja: number;
  /** A abierta, C cerrada. */
  estado: string;
  fechaApertura: string;
  usuarioApertura: string;
  montoInicial: number;
  ventasEfectivo: number;
  totalVentas: number;
  cantidadVentas: number;
  ingresos: number;
  egresos: number;
  efectivoEsperado: number;
  anuladasCantidad: number;
  anuladasMonto: number;
  /** Ventas de la caja anuladas dentro de la misma caja (devolución de dinero + anulación). */
  devolucionesCantidad: number;
  devolucionesMonto: number;
  devolucionesEfectivo: number;
  /** Diferencias cobradas por cambios de prenda (ya incluidas en las ventas). */
  cambiosCantidad: number;
  cambiosMonto: number;
  /** Ingresos y egresos en medios digitales: no están en el cajón y no afectan el efectivo esperado.
   *  `ingresos` y `egresos` de arriba son solo en efectivo. */
  ingresosDigital: number;
  egresosDigital: number;
}

/**
 * Si la caja abierta se abrió en un día anterior a hoy (hora de Perú), devuelve su fecha (dd/MM/yyyy);
 * si es de hoy o no hay fecha, devuelve null. Sirve para avisar que se olvidó cerrar la caja.
 */
export function fechaCajaVencida(fechaApertura: string | null | undefined): string | null {
  const m = fechaApertura ? /^(\d{4})-(\d{2})-(\d{2})/.exec(fechaApertura) : null;
  if (!m) return null;
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
  return `${m[1]}-${m[2]}-${m[3]}` < hoy ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

export interface CajaVentaMedioPago {
  codTipoPago: string;
  descripcion: string;
  cantidad: number;
  total: number;
  /** Ingresos y egresos manuales vigentes en ese medio. */
  ingresos: number;
  egresos: number;
}

export interface CajaMovimiento {
  idMovimiento: number;
  /** I ingreso, E egreso. */
  tipo: string;
  monto: number;
  concepto: string;
  fecha: string;
  codUsuario: string;
  /** E vigente, A anulado. */
  estado: string;
  motivoAnulacion: string | null;
  /** Medio de pago del movimiento (01 efectivo, 02 yape, ...). */
  codTipoPago: string;
  medioDescripcion: string;
  /** true si el medio se cambió después de registrarlo. */
  medioCorregido: boolean;
}

/** La caja abierta con todo lo que muestra la pantalla; abierta = false si no hay ninguna. */
export interface CajaActual {
  abierta: boolean;
  resumen: CajaResumen | null;
  ventasPorMedio: CajaVentaMedioPago[];
  movimientos: CajaMovimiento[];
  devoluciones: CajaDevolucion[];
}

/** Venta de la caja que se anuló: dentro de la caja es una devolución; después del cierre, una observación. */
export interface CajaDevolucion {
  idVenta: number;
  comprobante: string;
  clienteNombre: string;
  codTipoPago: string;
  descripcion: string;
  total: number;
  fechaRegistro: string;
  fechaAnulacion: string;
  usuarioAnulacion: string | null;
  motivoAnulacion: string | null;
  /** true = se anuló después de cerrar la caja (el cierre no se corrigió). */
  despuesCierre: boolean;
}

/** Detalle de una caja (abierta o cerrada) para el historial. */
export interface CajaDetalle {
  ventasPorMedio: CajaVentaMedioPago[];
  movimientos: CajaMovimiento[];
  devoluciones: CajaDevolucion[];
}

/** Foto del cierre: diferencia = contado - esperado. */
export interface CajaCierre {
  efectivoEsperado: number;
  efectivoContado: number;
  diferencia: number;
}

/** Fila del historial de cajas (espejo de CajaHistorialDto). */
export interface CajaHistorial {
  idCaja: number;
  estado: string;
  fechaApertura: string;
  usuarioApertura: string;
  montoInicial: number;
  fechaCierre: string | null;
  usuarioCierre: string | null;
  totalVentas: number;
  ventasEfectivo: number;
  ingresos: number;
  egresos: number;
  efectivoEsperado: number;
  efectivoContado: number | null;
  diferencia: number | null;
  observacionCierre: string | null;
  /** Ventas anuladas después del cierre (el cierre no se corrige). */
  anuladasCantidad: number;
  anuladasMonto: number;
  devolucionesCantidad: number;
  devolucionesMonto: number;
}

@Injectable({ providedIn: 'root' })
export class CajaService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/caja`;

  /** GET /api/caja/actual: la caja abierta con su resumen (abierta = false si no hay). */
  actual(): Promise<CajaActual> {
    return firstValueFrom(this.http.get<CajaActual>(`${this.url}/actual`));
  }

  /** POST /api/caja/abrir */
  abrir(montoInicial: number, codUsuario: string | null): Promise<{ idCaja: number }> {
    return firstValueFrom(this.http.post<{ idCaja: number }>(`${this.url}/abrir`, { montoInicial, codUsuario }));
  }

  /** POST /api/caja/movimientos: ingreso ('I') o egreso ('E') en la caja abierta. */
  registrarMovimiento(
    tipo: 'I' | 'E',
    monto: number,
    concepto: string,
    codUsuario: string | null,
    codTipoPago: string,
  ): Promise<{ idMovimiento: number }> {
    return firstValueFrom(
      this.http.post<{ idMovimiento: number }>(`${this.url}/movimientos`, { tipo, monto, concepto, codUsuario, codTipoPago }),
    );
  }

  /** POST /api/caja/movimientos/{id}/medio: corrige el medio de pago (solo mientras la caja sigue abierta). */
  cambiarMedioMovimiento(idMovimiento: number, codTipoPago: string, codUsuario: string | null): Promise<void> {
    return firstValueFrom(this.http.post<void>(`${this.url}/movimientos/${idMovimiento}/medio`, { codTipoPago, codUsuario }));
  }

  /** POST /api/caja/movimientos/{id}/anular: solo mientras la caja sigue abierta. */
  anularMovimiento(idMovimiento: number, motivo: string, codUsuario: string | null): Promise<void> {
    return firstValueFrom(this.http.post<void>(`${this.url}/movimientos/${idMovimiento}/anular`, { motivo, codUsuario }));
  }

  /** POST /api/caja/{id}/cerrar: la observación es obligatoria si hay diferencia. */
  cerrar(idCaja: number, efectivoContado: number, observacion: string, codUsuario: string | null): Promise<CajaCierre> {
    return firstValueFrom(
      this.http.post<CajaCierre>(`${this.url}/${idCaja}/cerrar`, { efectivoContado, observacion, codUsuario }),
    );
  }

  /** GET /api/caja/historial?desde&hasta (AAAA-MM-DD, por fecha de apertura). */
  historial(desde: string, hasta: string): Promise<CajaHistorial[]> {
    return firstValueFrom(this.http.get<CajaHistorial[]>(`${this.url}/historial`, { params: { desde, hasta } }));
  }

  /** GET /api/caja/{idCaja}/medios: ventas de esa caja (abierta o cerrada) por medio de pago. */
  ventasPorMedio(idCaja: number): Promise<CajaVentaMedioPago[]> {
    return firstValueFrom(this.http.get<CajaVentaMedioPago[]>(`${this.url}/${idCaja}/medios`));
  }

  /** GET /api/caja/{idCaja}/movimientos: ingresos y egresos de esa caja, incluidos los anulados. */
  movimientos(idCaja: number): Promise<CajaMovimiento[]> {
    return firstValueFrom(this.http.get<CajaMovimiento[]>(`${this.url}/${idCaja}/movimientos`));
  }

  /** GET /api/caja/{idCaja}/detalle: ventas por medio, movimientos y devoluciones de esa caja. */
  detalle(idCaja: number): Promise<CajaDetalle> {
    return firstValueFrom(this.http.get<CajaDetalle>(`${this.url}/${idCaja}/detalle`));
  }
}
