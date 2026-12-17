import { ChangeDetectionStrategy, Component, effect, inject, input, model, output, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ProductoDetalle, ProductoLista, ProductoService } from '../../../../core/producto.service';

/** Línea del carrito: un código + material + talla. */
export interface ItemVenta {
  clave: string;
  idProducto: string;
  idMaterial: string;
  idTalla: string;
  descripcion: string;
  /** Solo para mostrar en el carrito; NO se envia en la venta (la linea guarda la descripcion original). */
  categoria: string;
  material: string;
  talla: string;
  cantidad: number;
  precio: number;
  /** Stock de la talla al momento de agregarla: tope de la cantidad. */
  stock: number;
}

export function claveItem(idProducto: string, idMaterial: string, idTalla: string): string {
  return `${idProducto}|${idMaterial}|${idTalla}`;
}

/**
 * Popup que aparece al elegir un producto en el buscador de ventas: lista las tallas de ese
 * código y material con su stock y precio, y agrega la que se elija al carrito (de a una unidad).
 */
@Component({
  selector: 'app-venta-talla',
  imports: [DecimalPipe],
  templateUrl: './venta-talla.html',
  styleUrl: './venta-talla.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VentaTalla {
  /** Controla si el popup está visible. El padre lo enlaza con [(abierto)]. */
  readonly abierto = model(false);

  /** Producto (código + material) elegido en el buscador. */
  readonly producto = input<ProductoLista | null>(null);

  /** Cantidad que ya hay en el carrito por clave (código|material|talla), para no pasar del stock. */
  readonly enCarrito = input<Record<string, number>>({});

  /** Se agrega una unidad de la talla elegida. */
  readonly agregar = output<ItemVenta>();

  private readonly productoService = inject(ProductoService);

  protected readonly tallas = signal<ProductoDetalle[]>([]);
  protected readonly cargando = signal(false);
  protected readonly error = signal('');

  constructor() {
    // Cada vez que el popup se abre con un producto se cargan sus tallas.
    effect(() => {
      const p = this.producto();
      this.error.set('');
      if (this.abierto() && p) {
        void this.cargar(p);
      } else {
        this.tallas.set([]);
      }
    });
  }

  private async cargar(p: ProductoLista): Promise<void> {
    this.cargando.set(true);
    try {
      const detalle = await this.productoService.listarDetalle(p.idProducto);
      this.tallas.set(detalle.filter((t) => t.idMaterial === p.idMaterial));
    } catch {
      this.tallas.set([]);
      this.error.set('No se pudieron cargar las tallas. Intente nuevamente.');
    } finally {
      this.cargando.set(false);
    }
  }

  /** Unidades de esa talla que todavía se pueden agregar. */
  protected disponibles(t: ProductoDetalle): number {
    return t.stock - (this.enCarrito()[claveItem(t.idProducto, t.idMaterial, t.idTalla)] ?? 0);
  }

  protected enCarritoDe(t: ProductoDetalle): number {
    return this.enCarrito()[claveItem(t.idProducto, t.idMaterial, t.idTalla)] ?? 0;
  }

  protected elegir(t: ProductoDetalle): void {
    if (this.disponibles(t) <= 0) return;
    this.agregar.emit({
      clave: claveItem(t.idProducto, t.idMaterial, t.idTalla),
      idProducto: t.idProducto,
      idMaterial: t.idMaterial,
      idTalla: t.idTalla,
      descripcion: t.descripcion ?? '',
      categoria: this.producto()?.categoria ?? '',
      material: t.material ?? '',
      talla: t.talla ?? '',
      cantidad: 1,
      precio: t.precioVenta,
      stock: t.stock,
    });
  }

  protected cerrar(): void {
    this.abierto.set(false);
  }
}
