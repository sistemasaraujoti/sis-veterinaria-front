import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal } from '@angular/core';
import { AuthService } from '../../../../core/auth.service';
import { ProductoLista, ProductoService, TallaStock } from '../../../../core/producto.service';

@Component({
  selector: 'app-articulo-stock',
  imports: [],
  templateUrl: './articulo-stock.html',
  styleUrl: './articulo-stock.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArticuloStock {
  /** Controla si el modal está visible. El padre lo enlaza con [(abierto)]. */
  readonly abierto = model(false);

  /** Fila de la tabla a la que se le modifica el stock. */
  readonly producto = input<ProductoLista | null>(null);

  /** 'aumentar' suma la cantidad al stock; 'disminuir' la resta. */
  readonly modo = input<'aumentar' | 'disminuir'>('aumentar');

  private readonly productoService = inject(ProductoService);
  private readonly auth = inject(AuthService);

  /** Avisa al padre el código del producto modificado (para resaltar su fila). */
  readonly actualizado = output<string>();

  /** Estado del guardado. */
  protected readonly guardando = signal(false);
  protected readonly errorGuardar = signal('');
  protected readonly exito = signal(false);

  /** Tallas del producto (con su stock) que llenan el combo. */
  protected readonly tallas = signal<TallaStock[]>([]);
  protected readonly cargando = signal(false);

  /** idTalla elegido en el combo ('' = ninguna). */
  protected readonly tallaSel = signal('');

  /** Stock de la talla elegida (null = ninguna). */
  protected readonly stockTalla = computed(
    () => this.tallas().find((t) => t.idTalla === this.tallaSel())?.stock ?? null,
  );

  /** Cantidad escrita en "Agregar al Stock" (null = vacío). */
  protected readonly cantidad = signal<number | null>(null);

  /** Stock total del producto + la cantidad a agregar (solo cuenta si es un entero mayor que 0). */
  protected readonly nuevoStock = computed(() => (this.producto()?.stock ?? 0) + this.delta());

  /** Stock de la talla elegida + (o −) la cantidad (null si no hay talla elegida). */
  protected readonly stockTallaNuevo = computed(() => {
    const actual = this.stockTalla();
    return actual === null ? null : actual + this.delta();
  });

  /** Al disminuir, lo máximo que se puede quitar: el stock de la talla elegida (o el total si no hay talla). */
  protected readonly limiteQuitar = computed(() => this.stockTalla() ?? this.producto()?.stock ?? 0);

  /** true si se quiere quitar más de lo que hay (el stock no puede quedar negativo). */
  protected readonly excedeStock = computed(() => {
    const cant = this.cantidad();
    return this.modo() === 'disminuir' && cant !== null && cant > this.limiteQuitar();
  });

  /** Cambio de stock que produce la cantidad escrita: + al aumentar, − al disminuir (0 si no es válida). */
  private readonly delta = computed(() => {
    const cant = this.cantidad();
    if (cant === null || !Number.isInteger(cant) || cant <= 0) return 0;
    if (this.modo() === 'aumentar') return cant;
    return cant > this.limiteQuitar() ? 0 : -cant;
  });

  protected leerNumero(evento: Event): number | null {
    const input = evento.target as HTMLInputElement;
    return input.value === '' ? null : input.valueAsNumber;
  }

  constructor() {
    // Cada vez que el popup se abre con un producto, se cargan sus tallas y se limpia la selección.
    effect(() => {
      const p = this.producto();
      this.tallaSel.set('');
      this.cantidad.set(null);
      this.errorGuardar.set('');
      this.exito.set(false);
      if (this.abierto() && p) {
        void this.cargarTallas(p.idProducto, p.idMaterial);
      } else {
        this.tallas.set([]);
      }
    });
  }

  private async cargarTallas(idProducto: string, idMaterial: string): Promise<void> {
    this.cargando.set(true);
    try {
      this.tallas.set(await this.productoService.listarTallas(idProducto, idMaterial));
    } catch {
      this.tallas.set([]);
    } finally {
      this.cargando.set(false);
    }
  }

  /** Valida y manda el aumento o disminución de stock de la talla elegida. */
  protected async guardar(): Promise<void> {
    this.errorGuardar.set('');
    const producto = this.producto();
    if (!producto) return;

    if (!this.tallaSel()) {
      this.errorGuardar.set('Seleccione una talla.');
      return;
    }
    const cant = this.cantidad();
    if (cant === null || !Number.isInteger(cant) || cant <= 0) {
      this.errorGuardar.set('Ingrese una cantidad entera mayor que 0.');
      return;
    }
    if (this.excedeStock()) {
      this.errorGuardar.set(`La cantidad no puede ser mayor al stock disponible (${this.limiteQuitar()}).`);
      return;
    }

    this.guardando.set(true);
    try {
      await this.productoService.ajustarStock({
        codUsuario: this.auth.usuario()?.dni ?? null,
        idProducto: producto.idProducto,
        idMaterial: producto.idMaterial,
        idTalla: this.tallaSel(),
        cantidad: cant,
        operacion: this.modo() === 'aumentar' ? 'A' : 'D',
      });
      this.exito.set(true); // el popup de éxito cierra el modal al aceptar
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.errorGuardar.set(mensaje ?? 'No se pudo guardar. Intente nuevamente.');
    } finally {
      this.guardando.set(false);
    }
  }

  protected aceptarExito(): void {
    this.exito.set(false);
    const id = this.producto()?.idProducto;
    if (id) {
      this.actualizado.emit(id);
    }
    this.cerrar();
  }

  protected cerrar(): void {
    this.abierto.set(false);
  }
}
