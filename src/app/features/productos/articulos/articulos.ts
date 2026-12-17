import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ArticuloForm } from './articulo-form/articulo-form';
import { ArticuloEditar } from './articulo-editar/articulo-editar';
import { ArticuloStock } from './articulo-stock/articulo-stock';
import { ArticuloFoto } from './articulo-foto/articulo-foto';
import { ProductoLista, ProductoService } from '../../../core/producto.service';

/** Minúsculas y sin tildes, para comparar textos sin importar cómo se escribieron. */
function normalizar(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

@Component({
  selector: 'app-articulos',
  imports: [RouterLink, DecimalPipe, ArticuloForm, ArticuloEditar, ArticuloStock, ArticuloFoto],
  templateUrl: './articulos.html',
  styleUrl: './articulos.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Articulos {
  private readonly productoService = inject(ProductoService);

  protected readonly modalAbierto = signal(false);
  protected readonly editarAbierto = signal(false);
  protected readonly productoEditar = signal<ProductoLista | null>(null);
  protected readonly stockAbierto = signal(false);
  protected readonly disminuirAbierto = signal(false);
  protected readonly productoStock = signal<ProductoLista | null>(null);
  protected readonly fotoAbierto = signal(false);
  protected readonly productoFoto = signal<ProductoLista | null>(null);
  protected readonly productos = signal<ProductoLista[]>([]);
  protected readonly cargando = signal(true);
  /** Código de la fila que brilla un instante tras actualizarse. */
  protected readonly idResaltado = signal<string | null>(null);
  private idPorResaltar: string | null = null;
  protected readonly filasPorPagina = signal(10);
  /** Texto escrito en el buscador (filtra por código, categoría o producto). */
  protected readonly filtro = signal('');

  /** Productos que coinciden con el filtro (sin distinguir mayúsculas ni tildes). */
  private readonly filtrados = computed(() => {
    const texto = normalizar(this.filtro());
    if (!texto) return this.productos();
    return this.productos().filter((p) =>
      [p.idProducto, p.categoria, p.material, p.descripcion].some((campo) => normalizar(campo).includes(texto)),
    );
  });

  /** Primero se filtra y después se recorta a las filas por página elegidas. */
  protected readonly visibles = computed(() => this.filtrados().slice(0, this.filasPorPagina()));

  constructor() {
    // Corre al iniciar (modales cerrados) y cada vez que se cierra un modal, para refrescar tras registrar o actualizar.
    effect(() => {
      if (!this.modalAbierto() && !this.editarAbierto() && !this.stockAbierto() && !this.disminuirAbierto()) {
        void this.cargar();
      }
    });
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.productos.set(await this.productoService.listar());
    } catch {
      this.productos.set([]);
    } finally {
      this.cargando.set(false);
    }

    // Tras recargar, la fila actualizada brilla 5 s y vuelve a la normalidad.
    if (this.idPorResaltar) {
      this.idResaltado.set(this.idPorResaltar);
      this.idPorResaltar = null;
      setTimeout(() => this.idResaltado.set(null), 5200);
    }
  }

  protected productoActualizado(id: string): void {
    this.idPorResaltar = id;
  }

  protected aumentarStock(p: ProductoLista): void {
    this.productoStock.set(p);
    this.stockAbierto.set(true);
  }

  protected abrirFoto(p: ProductoLista): void {
    this.productoFoto.set(p);
    this.fotoAbierto.set(true);
  }

  protected disminuirStock(p: ProductoLista): void {
    this.productoStock.set(p);
    this.disminuirAbierto.set(true);
  }

  protected editar(p: ProductoLista): void {
    this.productoEditar.set(p);
    this.editarAbierto.set(true);
  }

  protected cambiarFilas(valor: string): void {
    this.filasPorPagina.set(Number(valor));
  }
}