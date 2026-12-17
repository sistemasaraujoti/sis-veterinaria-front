import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface ProductoItem {
  idProducto: string;
  idCategoria: string;
  idMaterial: string;
  idTalla: string;
  descripcion: string;
  precioCompra: number;
  precioVenta: number;
  precioVentaMayor: number;
  precioVentaOferta: number;
  stock: number;
  stockMinimo: number;
}

export interface RegistrarProductoRequest {
  codUsuario: string | null;
  items: ProductoItem[];
}

export interface ProductoLista {
  idProducto: string;
  categoria: string | null;
  idMaterial: string;
  material: string | null;
  descripcion: string | null;
  precioCompra: number;
  precioVenta: number;
  tallas: string | null;
  stock: number;
  stockMinimo: number;
}

export interface ActualizarProductoRequest {
  codUsuario: string | null;
  idProducto: string;
  idCategoria: string;
  idMaterial: string;
  idTalla: string;
  descripcion: string;
  /** true = la descripción se aplica a todas las filas del código (todos los materiales y tallas). */
  descripcionCambio: boolean;
  precioCompra: number;
  precioVenta: number;
  precioVentaMayor: number;
  precioVentaOferta: number;
  stock: number;
  stockMinimo: number;
}

export interface AjustarStockRequest {
  codUsuario: string | null;
  idProducto: string;
  idMaterial: string;
  idTalla: string;
  /** Siempre positiva; el signo lo define operacion. */
  cantidad: number;
  /** 'A' = aumentar, 'D' = disminuir. */
  operacion: 'A' | 'D';
}

/** Una fila del listado de Entradas y Salidas: un código y material con sus totales del rango. */
export interface ResumenMovimiento {
  idProducto: string;
  categoria: string | null;
  idMaterial: string;
  material: string | null;
  descripcion: string | null;
  ingresos: number;  salidas: number;
  stock: number;
}

/** Un movimiento de stock de un producto (detalle del ojito). */
export interface MovimientoDetalle {
  idProducto: string;
  categoria: string | null;
  idMaterial: string;
  material: string | null;
  talla: string | null;
  comprobante: string | null;
  concepto: string;
  fecha: string;
  ingresos: number;
  salidas: number;
}

export interface TallaStock {
  idProducto: string;
  idTalla: string;
  idMaterial: string;
  material: string | null;
  descripcion: string | null;
  stock: number;
}

export interface ProductoDetalle {
  idProducto: string;
  descripcion: string | null;
  idTalla: string;
  talla: string | null;
  stock: number;
  idCategoria: string;
  idMaterial: string;
  material: string | null;
  precioCompra: number;
  precioVenta: number;
  precioVentaMayor: number;
  precioVentaOferta: number;
  stockMinimo: number;
}

@Injectable({ providedIn: 'root' })
export class ProductoService {
  private readonly http = inject(HttpClient);

  /** POST /api/productos: el backend inserta todas las filas en una sola transacción. */
  registrar(body: RegistrarProductoRequest): Promise<{ filasInsertadas: number }> {
    return firstValueFrom(
      this.http.post<{ filasInsertadas: number }>(`${environment.apiUrl}/productos`, body)
    );
  };

  /** GET /api/productos: listado para la tabla de Artículos. */
listar(): Promise<ProductoLista[]> {
  return firstValueFrom(this.http.get<ProductoLista[]>(`${environment.apiUrl}/productos`));
}
/** GET /api/productos/buscar: por código (empieza con) o descripción, material o categoría (contiene). El servidor pide mínimo 2 caracteres y devuelve pocas filas. */
buscar(texto: string, limite = 8): Promise<ProductoLista[]> {
  return firstValueFrom(this.http.get<ProductoLista[]>(`${environment.apiUrl}/productos/buscar`, { params: { texto, limite } }));
}
/** PUT /api/productos: actualiza una talla (y la descripción de todo el código si descripcionCambio). */
  actualizar(body: ActualizarProductoRequest): Promise<{ mensaje: string }> {
    return firstValueFrom(this.http.put<{ mensaje: string }>(`${environment.apiUrl}/productos`, body));
  }

  /** GET /api/productos/{id}/foto: la foto del producto, o null si todavía no tiene (404). */
  async obtenerFoto(idProducto: string): Promise<Blob | null> {
    try {
      return await firstValueFrom(
        this.http.get(`${environment.apiUrl}/productos/${encodeURIComponent(idProducto)}/foto`, { responseType: 'blob' })
      );
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 404) {
        return null;
      }
      throw e;
    }
  }

  /** PUT /api/productos/{id}/foto (multipart): guarda o reemplaza la foto del producto. */
  guardarFoto(idProducto: string, foto: Blob, codUsuario: string | null): Promise<{ mensaje: string }> {
    const datos = new FormData();
    datos.append('archivo', foto, 'foto.jpg');
    if (codUsuario) {
      datos.append('codUsuario', codUsuario);
    }
    return firstValueFrom(
      this.http.put<{ mensaje: string }>(`${environment.apiUrl}/productos/${encodeURIComponent(idProducto)}/foto`, datos)
    );
  }

  /** DELETE /api/productos/{id}/foto: quita la foto del producto (una por código, compartida entre materiales). */
  eliminarFoto(idProducto: string): Promise<{ mensaje: string }> {
    return firstValueFrom(
      this.http.delete<{ mensaje: string }>(`${environment.apiUrl}/productos/${encodeURIComponent(idProducto)}/foto`)
    );
  }

  /** PUT /api/productos/stock: aumenta o disminuye el stock de una talla; devuelve el nuevo stock. */
  ajustarStock(body: AjustarStockRequest): Promise<{ nuevoStock: number }> {
    return firstValueFrom(this.http.put<{ nuevoStock: number }>(`${environment.apiUrl}/productos/stock`, body));
  }

  /** GET /api/productos/duplicado: ¿ya existe en la base el mismo producto (categoría + material + talla + descripción) con OTRO código? */
  buscarDuplicado(datos: {
    idProducto: string;
    idCategoria: string;
    idMaterial: string;
    idTalla: string;
    descripcion: string;
  }): Promise<{ existe: boolean; idProducto: string | null }> {
    return firstValueFrom(
      this.http.get<{ existe: boolean; idProducto: string | null }>(`${environment.apiUrl}/productos/duplicado`, {
        params: datos,
      })
    );
  }

  /** GET /api/productos/movimientos: una fila por código y material con ingresos y salidas del rango (AAAA-MM-DD) y stock actual. */
  listarMovimientos(desde: string, hasta: string): Promise<ResumenMovimiento[]> {
    return firstValueFrom(
      this.http.get<ResumenMovimiento[]>(`${environment.apiUrl}/productos/movimientos`, { params: { desde, hasta } })
    );
  }

  /** GET /api/productos/{id}/movimientos: movimientos del producto (todas sus tallas; de un material, si se indica) dentro del rango. */
  listarMovimientosProducto(idProducto: string, desde: string, hasta: string, idMaterial?: string): Promise<MovimientoDetalle[]> {
    return firstValueFrom(
      this.http.get<MovimientoDetalle[]>(
        `${environment.apiUrl}/productos/${encodeURIComponent(idProducto)}/movimientos`,
        { params: idMaterial ? { desde, hasta, idMaterial } : { desde, hasta } }
      )
    );
  }

  /** GET /api/productos/{id}/tallas: tallas que tiene el producto (de un material, si se indica), con su stock. */
  listarTallas(idProducto: string, idMaterial?: string): Promise<TallaStock[]> {
    return firstValueFrom(
      this.http.get<TallaStock[]>(`${environment.apiUrl}/productos/${encodeURIComponent(idProducto)}/tallas`, {
        params: idMaterial ? { idMaterial } : {},
      })
    );
  }

  /** GET /api/productos/{id}/detalle: una fila por talla del producto. */
  listarDetalle(idProducto: string): Promise<ProductoDetalle[]> {
    return firstValueFrom(
      this.http.get<ProductoDetalle[]>(`${environment.apiUrl}/productos/${encodeURIComponent(idProducto)}/detalle`)
    );
  }
}
