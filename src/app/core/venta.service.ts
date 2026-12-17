import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface VentaItemEnvio {
  idProducto: string;
  idMaterial: string;
  idTalla: string;
  cantidad: number;
  /** Precio unitario con IGV incluido. */
  precio: number;
}

export interface DatosVenta {
  codigo: string;
  serie: string;
  /** AAAA-MM-DD. */
  fechaEmision: string;
  idCliente: number;
  codTipoPago: string;
  /** Solo en efectivo; con otros medios va null. */
  montoRecibido: number | null;
  items: VentaItemEnvio[];
}

export interface VentaRegistrada {
  idVenta: number;
  codigo: string;
  serie: string;
  numero: number;
  total: number;
  vuelto: number | null;
}

/** Venta anulada (espejo de VentaAnuladaDto). */
export interface VentaAnulada {
  idVenta: number;
  codigo: string;
  serie: string;
  numero: number;
  total: number;
}

/** Ventas del mes frente al tope mensual del Nuevo RUS (espejo de TopeRusDto). Solo es un aviso. */
export interface TopeRus {
  /** false si la empresa no está en el Nuevo RUS. */
  aplica: boolean;
  categoria: number;
  tope: number;
  /** Suma de las ventas vigentes del mes. */
  acumulado: number;
  /** AAAA-MM. */
  mes: string;
}

/** Línea de una venta con lo que ya se cambió de ella (espejo de CambioLineaDto). */
export interface CambioLinea {
  item: number;
  idProducto: string;
  idMaterial: string;
  idTalla: string;
  descripcion: string;
  categoria: string | null;
  material: string | null;
  talla: string | null;
  cantidad: number;
  cantidadCambiada: number;
  /** Precio unitario cobrado en la venta. */
  precioUnitario: number;
}

/** La venta que se quiere cambiar (espejo de CambioVentaDto). */
export interface CambioVenta {
  idVenta: number;
  codigo: string;
  serie: string;
  numero: number;
  fechaRegistro: string;
  clienteNombre: string;
  total: number;
  /** E vigente, A anulada. */
  estado: string;
  /** Días que quedan para cambiar (0 = vence hoy). */
  diasRestantes: number;
  admiteCambio: boolean;
  motivoNoAdmite: string | null;
  lineas: CambioLinea[];
}

export interface DatosCambio {
  item: number;
  cantidad: number;
  idProducto: string;
  idMaterial: string;
  idTalla: string;
  /** Precio unitario de la prenda nueva: igual o mayor al cobrado en la venta. */
  precioNuevo: number;
  /** Medio con el que paga la diferencia; solo hace falta si la prenda nueva es más cara. */
  codTipoPago: string | null;
  motivo: string;
}

export interface CambioRegistrado {
  idCambio: number;
  diferencia: number;
  /** Caja abierta donde entró la diferencia (null si no hubo). */
  idCaja: number | null;
}

/** Fila del listado de cambios (espejo de CambioListadoDto). */
export interface CambioListado {
  idCambio: number;
  fecha: string;
  comprobante: string;
  clienteNombre: string;
  devCategoria: string | null;
  entCategoria: string | null;
  devDescripcion: string;
  devMaterial: string | null;
  devTalla: string | null;
  entDescripcion: string;
  entMaterial: string | null;
  entTalla: string | null;
  cantidad: number;
  devPrecio: number;
  entPrecio: number;
  diferencia: number;
  codTipoPago: string | null;
  medioPago: string | null;
  idCaja: number | null;
  motivo: string;
  codUsuario: string;
}

/** Comprobante del listado para elegir cuál cambiar (espejo de CambioComprobanteDto). */
export interface CambioComprobante {
  idVenta: number;
  codigo: string;
  serie: string;
  numero: number;
  fechaRegistro: string;
  clienteNombre: string;
  total: number;
  /** E vigente, A anulada. */
  estado: string;
  /** Cambios ya registrados sobre el comprobante. */
  cambios: number;
  diasRestantes: number;
  admiteCambio: boolean;
  motivoNoAdmite: string | null;
}

@Injectable({ providedIn: 'root' })
export class VentaService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/ventas`;

  /** POST /api/ventas: registra la venta completa (número, cabecera, detalle y salida de stock) en una transacción. */
  registrar(datos: DatosVenta, codUsuario: string | null): Promise<VentaRegistrada> {
    return firstValueFrom(this.http.post<VentaRegistrada>(this.url, { ...datos, codUsuario }));
  }

  /** GET /api/ventas/tope-rus?fecha: ventas vigentes del mes de esa fecha (AAAA-MM-DD) frente al tope del Nuevo RUS. */
  topeRus(fecha: string): Promise<TopeRus> {
    return firstValueFrom(this.http.get<TopeRus>(`${this.url}/tope-rus`, { params: { fecha } }));
  }

  /** GET /api/ventas/cambio/buscar?serie&numero: la venta con sus líneas; null si no existe ese comprobante. */
  async buscarParaCambio(serie: string, numero: number): Promise<CambioVenta | null> {
    try {
      return await firstValueFrom(this.http.get<CambioVenta>(`${this.url}/cambio/buscar`, { params: { serie, numero } }));
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 404) return null;
      throw e;
    }
  }

  /** GET /api/ventas/comprobantes?desde&hasta (AAAA-MM-DD, máximo 31 días): comprobantes del rango con su plazo de cambio. */
  comprobantes(desde: string, hasta: string): Promise<CambioComprobante[]> {
    return firstValueFrom(this.http.get<CambioComprobante[]>(`${this.url}/comprobantes`, { params: { desde, hasta } }));
  }

  /** POST /api/ventas/{id}/cambio: cambia una línea por otra prenda de igual o mayor precio (la diferencia entra a la caja abierta). */
  registrarCambio(idVenta: number, datos: DatosCambio, codUsuario: string | null): Promise<CambioRegistrado> {
    return firstValueFrom(this.http.post<CambioRegistrado>(`${this.url}/${idVenta}/cambio`, { ...datos, codUsuario }));
  }

  /** GET /api/ventas/cambios?desde&hasta (AAAA-MM-DD): cambios de prenda del rango. */
  cambios(desde: string, hasta: string): Promise<CambioListado[]> {
    return firstValueFrom(this.http.get<CambioListado[]>(`${this.url}/cambios`, { params: { desde, hasta } }));
  }

  /** POST /api/ventas/{id}/anular: anulación interna (devuelve el stock; no avisa a SUNAT). */
  anular(idVenta: number, motivo: string, codUsuario: string | null): Promise<VentaAnulada> {
    return firstValueFrom(this.http.post<VentaAnulada>(`${this.url}/${idVenta}/anular`, { motivo, codUsuario }));
  }
}
