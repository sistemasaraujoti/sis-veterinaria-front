import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ProductoService, ResumenMovimiento } from '../../../core/producto.service';
import { normalizar } from '../../../core/texto';
import { CampoFecha } from '../../../shared/campo-fecha/campo-fecha';
import { MovimientosProducto } from './movimientos-producto/movimientos-producto';

/** Fecha local en formato AAAA-MM-DD (el que usa <input type="date"> y el backend). */
function aTexto(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

@Component({
  selector: 'app-entradas-salidas',
  imports: [RouterLink, MovimientosProducto, CampoFecha],
  templateUrl: './entradas-salidas.html',
  styleUrl: './entradas-salidas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EntradasSalidas {
  private readonly productoService = inject(ProductoService);

  /** Rango de fechas: por defecto, del primer día del mes actual hasta hoy. */
  protected readonly desde = signal(aTexto(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  protected readonly hasta = signal(aTexto(new Date()));

  protected readonly resumen = signal<ResumenMovimiento[]>([]);
  protected readonly cargando = signal(true);
  protected readonly error = signal('');
  protected readonly filasPorPagina = signal(10);

  /** Popup "Movimientos por Producto" (el ojito de cada fila). */
  protected readonly movimientosAbierto = signal(false);
  protected readonly productoMovimientos = signal<ResumenMovimiento | null>(null);

  /** Texto escrito en "Buscar" (filtra por código, categoría o descripción). */
  protected readonly filtro = signal('');

  private readonly filtrados = computed(() => {
    const texto = normalizar(this.filtro());
    if (!texto) return this.resumen();
    return this.resumen().filter((r) =>
      [r.idProducto, r.categoria, r.material, r.descripcion].some((campo) => normalizar(campo).includes(texto)),
    );
  });

  /** Primero se filtra y después se recorta a las filas elegidas. */
  protected readonly visibles = computed(() => this.filtrados().slice(0, this.filasPorPagina()));

  /** Evita que una respuesta lenta pise a una más reciente al cambiar las fechas rápido. */
  private peticion = 0;

  constructor() {
    void this.cargar();
  }

  protected cambiarDesde(valor: string): void {
    this.desde.set(valor);
    void this.cargar();
  }

  protected cambiarHasta(valor: string): void {
    this.hasta.set(valor);
    void this.cargar();
  }

  protected verMovimientos(r: ResumenMovimiento): void {
    this.productoMovimientos.set(r);
    this.movimientosAbierto.set(true);
  }

  /** Vuelve a pedir el listado (por ejemplo, tras usar los botones + / − en Artículos). */
  protected refrescar(): void {
    void this.cargar();
  }

  protected cambiarFilas(valor: string): void {
    this.filasPorPagina.set(Number(valor));
  }

  private async cargar(): Promise<void> {
    const desde = this.desde();
    const hasta = this.hasta();
    if (!desde || !hasta) return;

    if (desde > hasta) {
      this.error.set('La fecha "Desde" no puede ser mayor que "Hasta".');
      return;
    }
    this.error.set('');

    const numero = ++this.peticion;
    this.cargando.set(true);
    try {
      const datos = await this.productoService.listarMovimientos(desde, hasta);
      if (numero === this.peticion) this.resumen.set(datos);
    } catch {
      if (numero === this.peticion) {
        this.resumen.set([]);
        this.error.set('No se pudo cargar el listado. Intente nuevamente.');
      }
    } finally {
      if (numero === this.peticion) this.cargando.set(false);
    }
  }
}
