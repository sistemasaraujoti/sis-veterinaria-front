import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { normalizar } from '../../../../core/texto';
import { CampoFecha } from '../../../../shared/campo-fecha/campo-fecha';
import { MovimientoDetalle, ProductoService, ResumenMovimiento } from '../../../../core/producto.service';

@Component({
  selector: 'app-movimientos-producto',
  imports: [DatePipe, CampoFecha],
  templateUrl: './movimientos-producto.html',
  styleUrl: './movimientos-producto.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MovimientosProducto {
  /** Controla si el modal está visible. El padre lo enlaza con [(abierto)]. */
  readonly abierto = model(false);

  /** Fila del listado a la que se le ven los movimientos. */
  readonly producto = input<ResumenMovimiento | null>(null);

  /** Rango de fechas (AAAA-MM-DD) que está filtrando la página: es el rango inicial del popup. */
  readonly desde = input('');
  readonly hasta = input('');

  private readonly productoService = inject(ProductoService);

  /** Rango propio del popup: arranca igual que el de la página, pero se cambia sin afectarla. */
  protected readonly desdeSel = signal('');
  protected readonly hastaSel = signal('');

  protected readonly movimientos = signal<MovimientoDetalle[]>([]);
  protected readonly cargando = signal(false);
  protected readonly error = signal('');
  protected readonly filasPorPagina = signal(20);

  /** Texto escrito en "Buscar" (filtra por categoría, producto, material, talla, comprobante o concepto). */
  protected readonly filtro = signal('');

  private readonly filtrados = computed(() => {
    const texto = normalizar(this.filtro());
    if (!texto) return this.movimientos();
    return this.movimientos().filter((m) =>
      [m.categoria, this.producto()?.descripcion, m.material, m.talla, m.comprobante, m.concepto].some((campo) => normalizar(campo).includes(texto)),
    );
  });

  protected readonly visibles = computed(() => this.filtrados().slice(0, this.filasPorPagina()));

  /** Totales de lo que se está viendo (después del filtro). */
  protected readonly totalIngresos = computed(() => this.filtrados().reduce((suma, m) => suma + m.ingresos, 0));
  protected readonly totalSalidas = computed(() => this.filtrados().reduce((suma, m) => suma + m.salidas, 0));

  /** Evita que una respuesta lenta pise a una más reciente al cambiar las fechas rápido. */
  private peticion = 0;

  constructor() {
    // Al abrir el popup (o cambiar el producto o el rango de la página) el rango propio vuelve al de la página.
    effect(() => {
      const p = this.producto();
      const abierto = this.abierto();
      const desde = this.desde();
      const hasta = this.hasta();
      // untracked: el reinicio escribe signals propios; sin esto el effect se re-ejecutaría solo.
      untracked(() => {
        this.filtro.set('');
        this.desdeSel.set(desde);
        this.hastaSel.set(hasta);
        if (!abierto || !p) this.movimientos.set([]);
      });
    });

    // Se cargan los movimientos al abrir y cada vez que cambia una de las fechas del popup.
    effect(() => {
      const p = this.producto();
      const abierto = this.abierto();
      const desde = this.desdeSel();
      const hasta = this.hastaSel();
      untracked(() => {
        if (abierto && p) void this.cargar(p.idProducto, p.idMaterial, desde, hasta);
      });
    });
  }

  private async cargar(idProducto: string, idMaterial: string, desde: string, hasta: string): Promise<void> {
    if (!desde || !hasta) return;

    const numero = ++this.peticion;
    if (desde > hasta) {
      this.movimientos.set([]);
      this.cargando.set(false);
      this.error.set('La fecha "Desde" no puede ser mayor que "Hasta".');
      return;
    }
    this.error.set('');

    this.cargando.set(true);
    try {
      const datos = await this.productoService.listarMovimientosProducto(idProducto, desde, hasta, idMaterial);
      if (numero === this.peticion) this.movimientos.set(datos);
    } catch {
      if (numero === this.peticion) {
        this.movimientos.set([]);
        this.error.set('No se pudieron cargar los movimientos. Intente nuevamente.');
      }
    } finally {
      if (numero === this.peticion) this.cargando.set(false);
    }
  }

  protected cambiarFilas(valor: string): void {
    this.filasPorPagina.set(Number(valor));
  }

  protected cerrar(): void {
    this.abierto.set(false);
  }
}
