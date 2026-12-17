import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal } from '@angular/core';
import { AuthService } from '../../../../core/auth.service';
import { CategoriaService } from '../../../../core/categoria.service';
import { MaterialService } from '../../../../core/material.service';
import { ProductoDetalle, ProductoLista, ProductoService } from '../../../../core/producto.service';
import { TallaService } from '../../../../core/talla.service';

@Component({
  selector: 'app-articulo-editar',
  imports: [],
  templateUrl: './articulo-editar.html',
  styleUrl: './articulo-editar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArticuloEditar {
  /** Controla si el modal está visible. El padre lo enlaza con [(abierto)]. */
  readonly abierto = model(false);

  /** Fila de la tabla que se está editando. */
  readonly producto = input<ProductoLista | null>(null);

  /** Avisa al padre el código del producto recién actualizado (para resaltar su fila). */
  readonly actualizado = output<string>();

  protected readonly categorias = inject(CategoriaService).categorias;
  protected readonly tallas = inject(TallaService).tallas;
  protected readonly materiales = inject(MaterialService).materiales;
  private readonly productoService = inject(ProductoService);
  private readonly auth = inject(AuthService);

  /** Filas (una por talla) del producto que se está editando. */
  protected readonly detalle = signal<ProductoDetalle[]>([]);
  protected readonly cargando = signal(false);

  /** Fila de talla elegida en la tabla (null = ninguna). */
  protected readonly seleccionada = signal<ProductoDetalle | null>(null);

  /** true tras "Agregar otra talla": formulario limpio y editable para una talla nueva. */
  protected readonly agregandoTalla = signal(false);

  /** Campos del formulario: se llenan al hacer clic en una fila de la tabla. */
  protected readonly codigo = signal('');
  protected readonly categoriaSel = signal('');
  /** Material de la fila elegida (forma parte de la clave; no se edita en una fila existente). */
  protected readonly materialSel = signal('');
  protected readonly descripcion = signal('');
  protected readonly tallaSel = signal('');
  protected readonly precioCompra = signal<number | null>(null);
  protected readonly precioVenta = signal<number | null>(null);
  protected readonly precioVentaMayor = signal<number | null>(null);
  protected readonly precioVentaOferta = signal<number | null>(null);
  protected readonly stockMinimo = signal<number | null>(null);
  protected readonly stockTalla = signal<number | null>(null);

  /** Estado del guardado. */
  protected readonly guardando = signal(false);
  protected readonly errorActualizar = signal('');
  protected readonly confirmarDescripcion = signal(false);
  protected readonly actualizacionExitosa = signal(false);
  protected readonly registroExitoso = signal(false);

  /** La descripción se aplica a todas las tallas solo si el usuario la cambió. */
  protected readonly descripcionCambio = computed(() => {
    const fila = this.seleccionada();
    return !!fila && this.descripcion().trim() !== (fila.descripcion ?? '').trim();
  });

  constructor() {
    // Cada vez que el popup se abre con un producto, se carga su detalle.
    effect(() => {
      const p = this.producto();
      this.limpiar();
      if (this.abierto() && p) {
        void this.cargarDetalle(p.idProducto);
      } else {
        this.detalle.set([]);
      }
    });
  }

  /** Carga en el formulario los datos de la talla elegida. */
  protected seleccionar(d: ProductoDetalle): void {
    this.agregandoTalla.set(false);
    this.errorActualizar.set('');
    this.seleccionada.set(d);
    this.codigo.set(d.idProducto);
    this.categoriaSel.set(d.idCategoria);
    this.materialSel.set(d.idMaterial);
    this.descripcion.set(d.descripcion ?? '');
    this.tallaSel.set(d.idTalla);
    this.precioCompra.set(d.precioCompra);
    this.precioVenta.set(d.precioVenta);
    this.precioVentaMayor.set(d.precioVentaMayor);
    this.precioVentaOferta.set(d.precioVentaOferta);
    this.stockMinimo.set(d.stockMinimo);
    this.stockTalla.set(d.stock);
  }

  /** Deja el formulario limpio (menos Stock Total) y habilita los campos para una talla nueva. */
  protected agregarOtraTalla(): void {
    // Código, categoría y descripción se conservan: la nueva talla es del mismo producto.
    const base = this.seleccionada() ?? this.detalle()[0];
    const idCategoria = base?.idCategoria ?? '';
    const idMaterial = base?.idMaterial ?? this.producto()?.idMaterial ?? '';
    const descripcion = base?.descripcion ?? this.producto()?.descripcion ?? '';
    this.errorActualizar.set('');
    this.limpiarCampos();
    this.codigo.set(this.producto()?.idProducto ?? '');
    this.categoriaSel.set(idCategoria);
    this.materialSel.set(idMaterial);
    this.descripcion.set(descripcion);
    this.agregandoTalla.set(true);
  }

  private limpiar(): void {
    this.agregandoTalla.set(false);
    this.errorActualizar.set('');
    this.confirmarDescripcion.set(false);
    this.actualizacionExitosa.set(false);
    this.registroExitoso.set(false);
    this.limpiarCampos();
  }

  private limpiarCampos(): void {
    this.seleccionada.set(null);
    this.codigo.set('');
    this.categoriaSel.set('');
    this.materialSel.set('');
    this.descripcion.set('');
    this.tallaSel.set('');
    this.precioCompra.set(null);
    this.precioVenta.set(null);
    this.precioVentaMayor.set(null);
    this.precioVentaOferta.set(null);
    this.stockMinimo.set(null);
    this.stockTalla.set(null);
  }

  /** Valida el formulario; si la descripción cambió pide confirmación antes de guardar. */
  protected actualizar(): void {
    this.errorActualizar.set('');
    const fila = this.seleccionada();
    if (!fila) {
      this.errorActualizar.set('Seleccione una talla de la tabla para actualizar.');
      return;
    }
    if (!this.descripcion().trim()) {
      this.errorActualizar.set('Ingrese la descripción.');
      return;
    }
    const precios = [this.precioCompra(), this.precioVenta(), this.precioVentaMayor(), this.precioVentaOferta()];
    if (precios.some((p) => p === null || p < 0)) {
      this.errorActualizar.set('Los 4 precios son obligatorios y no pueden ser negativos.');
      return;
    }
    const minimo = this.stockMinimo();
    if (minimo === null || !Number.isInteger(minimo) || minimo < 0) {
      this.errorActualizar.set('El mínimo de stock debe ser un número entero mayor o igual a 0.');
      return;
    }
    const stock = this.stockTalla();
    if (stock === null || !Number.isInteger(stock) || stock < 0) {
      this.errorActualizar.set('El stock debe ser un número entero mayor o igual a 0.');
      return;
    }

    if (this.descripcionCambio()) {
      this.confirmarDescripcion.set(true);
    } else {
      void this.guardar();
    }
  }

  /** Modo "Agregar otra talla": registra una talla nueva del producto (mismo POST que el popup de registro). */
  protected async registrar(): Promise<void> {
    this.errorActualizar.set('');
    if (!this.codigo() || !this.categoriaSel()) {
      this.errorActualizar.set('No se pudo determinar el código o la categoría del producto.');
      return;
    }
    if (!this.tallaSel()) {
      this.errorActualizar.set('Seleccione una talla.');
      return;
    }
    if (!this.descripcion().trim()) {
      this.errorActualizar.set('Ingrese la descripción.');
      return;
    }
    const precios = [this.precioCompra(), this.precioVenta(), this.precioVentaMayor(), this.precioVentaOferta()];
    if (precios.some((p) => p === null || p < 0)) {
      this.errorActualizar.set('Los 4 precios son obligatorios y no pueden ser negativos.');
      return;
    }
    const minimo = this.stockMinimo();
    if (minimo === null || !Number.isInteger(minimo) || minimo < 0) {
      this.errorActualizar.set('El mínimo de stock debe ser un número entero mayor o igual a 0.');
      return;
    }
    const stock = this.stockTalla();
    if (stock === null || !Number.isInteger(stock) || stock <= 0) {
      this.errorActualizar.set('El stock debe ser un número entero mayor que 0.');
      return;
    }

    this.guardando.set(true);
    try {
      await this.productoService.registrar({
        codUsuario: this.auth.usuario()?.dni ?? null,
        items: [
          {
            idProducto: this.codigo(),
            idCategoria: this.categoriaSel(),
            idMaterial: this.materialSel(),
            idTalla: this.tallaSel(),
            descripcion: this.descripcion().trim(),
            precioCompra: this.precioCompra() ?? 0,
            precioVenta: this.precioVenta() ?? 0,
            precioVentaMayor: this.precioVentaMayor() ?? 0,
            precioVentaOferta: this.precioVentaOferta() ?? 0,
            stock,
            stockMinimo: minimo,
          },
        ],
      });
      this.registroExitoso.set(true); // el popup de éxito cierra el modal al aceptar
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.errorActualizar.set(mensaje ?? 'No se pudo registrar. Intente nuevamente.');
    } finally {
      this.guardando.set(false);
    }
  }

  protected aceptarRegistro(): void {
    this.registroExitoso.set(false);
    const id = this.codigo();
    if (id) {
      this.actualizado.emit(id);
    }
    this.cerrar();
  }

  protected confirmarGuardar(): void {
    this.confirmarDescripcion.set(false);
    void this.guardar();
  }

  protected cancelarConfirmacion(): void {
    this.confirmarDescripcion.set(false);
  }

  private async guardar(): Promise<void> {
    const fila = this.seleccionada();
    if (!fila) return;

    this.guardando.set(true);
    try {
      await this.productoService.actualizar({
        codUsuario: this.auth.usuario()?.dni ?? null,
        idProducto: fila.idProducto,
        idCategoria: fila.idCategoria,
        idMaterial: fila.idMaterial,
        idTalla: fila.idTalla,
        descripcion: this.descripcion().trim(),
        descripcionCambio: this.descripcionCambio(),
        precioCompra: this.precioCompra() ?? 0,
        precioVenta: this.precioVenta() ?? 0,
        precioVentaMayor: this.precioVentaMayor() ?? 0,
        precioVentaOferta: this.precioVentaOferta() ?? 0,
        stock: this.stockTalla() ?? 0,
        stockMinimo: this.stockMinimo() ?? 0,
      });
      this.actualizacionExitosa.set(true); // el popup de éxito cierra el modal al aceptar
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.errorActualizar.set(mensaje ?? 'No se pudo actualizar. Intente nuevamente.');
    } finally {
      this.guardando.set(false);
    }
  }

  protected aceptarActualizacion(): void {
    this.actualizacionExitosa.set(false);
    const id = this.seleccionada()?.idProducto;
    if (id) {
      this.actualizado.emit(id);
    }
    this.cerrar();
  }

  protected leerNumero(evento: Event): number | null {
    const input = evento.target as HTMLInputElement;
    return input.value === '' ? null : input.valueAsNumber;
  }
  private async cargarDetalle(idProducto: string): Promise<void> {
    this.cargando.set(true);
    try {
      this.detalle.set(await this.productoService.listarDetalle(idProducto));
    } catch {
      this.detalle.set([]);
    } finally {
      this.cargando.set(false);
    }
  }

  protected cerrar(): void {
    this.abierto.set(false);
  }
}
