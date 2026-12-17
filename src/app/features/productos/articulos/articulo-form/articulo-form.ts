import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  model,
  signal,
} from '@angular/core';
import { AuthService } from '../../../../core/auth.service';
import { CategoriaService } from '../../../../core/categoria.service';
import { MaterialService } from '../../../../core/material.service';
import { ProductoService } from '../../../../core/producto.service';
import { TallaService } from '../../../../core/talla.service';
import { normalizar } from '../../../../core/texto';

/** Fila de la tabla de tallas agregadas (equivale a una fila de la tabla `productos`). */
interface FilaTalla {
  // visibles en la tabla
  id: string;
  descripcion: string;
  categoria: string;
  material: string;
  talla: string;
  stock: number;
  // ocultos: no se muestran, pero viajan al backend al presionar Registrar
  idTalla: string;
  idCategoria: string;
  idMaterial: string;
  precioCompra: number;
  precioVenta: number;
  precioVentaMayor: number;
  precioVentaOferta: number;
  stockMinimo: number;
}

const CARACTERES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/** Genera un código aleatorio corto (por defecto 8 caracteres, A-Z y 0-9). */
function generarCodigo(largo = 8): string {
  const bytes = crypto.getRandomValues(new Uint8Array(largo));
  return Array.from(bytes, (b) => CARACTERES[b % CARACTERES.length]).join('');
}

@Component({
  selector: 'app-articulo-form',
  imports: [],
  templateUrl: './articulo-form.html',
  styleUrl: './articulo-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArticuloForm {
  /** Controla si el modal está visible. El padre lo enlaza con [(abierto)]. */
  readonly abierto = model(false);

  private readonly productoService = inject(ProductoService);
  private readonly auth = inject(AuthService);

  /** Lista de categorías para el combo (viene de GET /api/categorias). */
  readonly categorias = inject(CategoriaService).categorias;

  /** Lista de tallas para el combo (viene de GET /api/tallas). */
  readonly tallas = inject(TallaService).tallas;

  /** Lista de materiales para el combo (viene de GET /api/materiales). */
  readonly materiales = inject(MaterialService).materiales;

  /** Código de barras del producto: se autogenera al abrir el modal, pero es editable. */
  readonly codigoBarras = signal('');

  /** Categoría elegida en el combo de la fila 1. */
  readonly categoriaSel = signal('');

  /** Material elegido en el combo de la fila 1 (forma parte de la clave del producto). */
  readonly materialSel = signal('');

  /** Descripción escrita en el input de la fila 2. */
  readonly descripcion = signal('');

  /** Talla elegida en el combo y stock escrito junto al botón Agregar. */
  readonly tallaSel = signal('');
  readonly stockAgregar = signal<number | null>(null);

  /** Precios y mínimo de stock (null = vacío). */
  readonly precioCompra = signal<number | null>(null);
  readonly precioVenta = signal<number | null>(null);
  readonly precioVentaMayor = signal<number | null>(null);
  readonly precioVentaOferta = signal<number | null>(null);
  readonly stockMinimo = signal<number | null>(null);

  /** Tras agregar una talla se bloquea la descripción y se pregunta si se agrega otra del mismo modelo. */
  readonly modeloBloqueado = signal(false);
  readonly preguntaOtraTalla = signal(false);

  /** Mensaje de validación del botón Agregar ('' = sin error). */
  readonly errorAgregar = signal('');

  /** true mientras se consulta a la base si el producto ya existe (el botón Agregar queda deshabilitado). */
  readonly comprobando = signal(false);

  /** Estado del botón Registrar. */
  readonly guardando = signal(false);
  readonly errorRegistro = signal('');
  readonly registroExitoso = signal(false);
  readonly filasRegistradas = signal(0);

  /** Filas de la tabla de tallas agregadas. */
  readonly filas = signal<FilaTalla[]>([]);
  /** Stock total del código actual: suma solo las filas de ese código (un código nuevo parte en 0). */
  readonly stockTotal = computed(() =>
    this.filas()
      .filter((f) => f.id === this.codigoBarras().trim())
      .reduce((suma, f) => suma + f.stock, 0),
  );

  constructor() {
    effect(() => {
      if (this.abierto() && this.codigoBarras() === '') {
        this.codigoBarras.set(generarCodigo());
      }
    });

    // Al cerrarse el modal (X o botón Cerrar) todo vuelve al estado inicial.
    effect(() => {
      if (!this.abierto()) {
        this.reiniciar();
      }
    });
  }

  /** Deja el formulario como la primera vez: sin selecciones, sin errores y con la tabla vacía. */
  private reiniciar(): void {
    this.codigoBarras.set(''); // se vuelve a autogenerar al abrir
    this.categoriaSel.set('');
    this.materialSel.set('');
    this.descripcion.set('');
    this.tallaSel.set('');
    this.stockAgregar.set(null);
    this.precioCompra.set(null);
    this.precioVenta.set(null);
    this.precioVentaMayor.set(null);
    this.precioVentaOferta.set(null);
    this.stockMinimo.set(null);
    this.errorAgregar.set('');
    this.errorRegistro.set('');
    this.guardando.set(false);
    this.registroExitoso.set(false);
    this.modeloBloqueado.set(false);
    this.preguntaOtraTalla.set(false);
    this.filas.set([]);
  }

  /** "Sí": sigue con el mismo modelo (la descripción queda bloqueada). */
  otraTallaMismoModelo(): void {
    this.preguntaOtraTalla.set(false);
  }

  /** "No": termina con este modelo; desbloquea todo y limpia los datos del producto para uno nuevo (la tabla se conserva). */
  terminarModelo(): void {
    this.preguntaOtraTalla.set(false);
    this.modeloBloqueado.set(false);
    this.codigoBarras.set(''); // el effect del constructor genera uno nuevo
    this.categoriaSel.set('');
    this.materialSel.set('');
    this.descripcion.set('');
    this.precioCompra.set(null);
    this.precioVenta.set(null);
    this.precioVentaMayor.set(null);
    this.precioVentaOferta.set(null);
    this.stockMinimo.set(null);
    this.errorAgregar.set('');
  }

  /** Lee un input numérico: null si está vacío, si no su valor. */
  leerNumero(evento: Event): number | null {
    const input = evento.target as HTMLInputElement;
    return input.value === '' ? null : input.valueAsNumber;
  }

  /** Reemplaza el código por uno nuevo (botón de regenerar). */
  regenerarCodigo(): void {
    this.codigoBarras.set(generarCodigo());
  }

  /** Valida todos los campos; si todo es válido agrega la fila (con todos sus datos) a la tabla. */
  async agregar(): Promise<void> {
    const id = this.codigoBarras().trim();
    const descripcion = this.descripcion().trim();
    const idTalla = this.tallaSel();
    const stock = this.stockAgregar();

    if (id === '') {
      this.errorAgregar.set('Ingrese el código de barras.');
      return;
    }
    const categoria = this.categorias().find((c) => c.idCategoria === this.categoriaSel());
    if (!categoria) {
      this.errorAgregar.set('Seleccione una categoría.');
      return;
    }
    const material = this.materiales().find((m) => m.idMaterial === this.materialSel());
    if (!material) {
      this.errorAgregar.set('Seleccione un material.');
      return;
    }
    if (descripcion === '') {
      this.errorAgregar.set('Ingrese la descripción.');
      return;
    }
    const talla = this.tallas().find((t) => t.idTalla === idTalla);
    if (!talla) {
      this.errorAgregar.set('Seleccione una talla.');
      return;
    }
    const precios: [string, number | null][] = [
      ['Precio Compra', this.precioCompra()],
      ['Precio Venta', this.precioVenta()],
      ['Precio Venta x Mayor', this.precioVentaMayor()],
      ['Precio Venta Oferta', this.precioVentaOferta()],
    ];
    for (const [nombre, valor] of precios) {
      if (valor === null || Number.isNaN(valor) || valor < 0) {
        this.errorAgregar.set(`Ingrese ${nombre} (0 o mayor).`);
        return;
      }
    }
    const minimo = this.stockMinimo();
    if (minimo === null || !Number.isInteger(minimo) || minimo < 0) {
      this.errorAgregar.set('Ingrese el Mínimo Stock (entero, 0 o mayor).');
      return;
    }
    if (stock === null || !Number.isInteger(stock) || stock <= 0) {
      this.errorAgregar.set('Ingrese un stock entero mayor a 0.');
      return;
    }
    if (this.filas().some((f) => f.id === id && f.idMaterial === material.idMaterial && f.idTalla === idTalla)) {
      this.errorAgregar.set('Esa talla ya fue agregada para este código y material.');
      return;
    }
    // Mismo producto con otro código (p. ej. tras "Terminar este modelo" por error): se bloquea.
    const repetida = this.filas().find(
      (f) =>
        f.id !== id &&
        f.idCategoria === this.categoriaSel() &&
        f.idMaterial === material.idMaterial &&
        f.idTalla === idTalla &&
        normalizar(f.descripcion) === normalizar(descripcion),
    );
    if (repetida) {
      this.errorAgregar.set(
        `Ya agregaste este producto con el código ${repetida.id} (misma categoría, material, descripción y talla).`,
      );
      return;
    }

    // Ya existe en la base el mismo producto con otro código: se bloquea (la base lo rechazaría igual al registrar).
    this.comprobando.set(true);
    try {
      const duplicado = await this.productoService.buscarDuplicado({
        idProducto: id,
        idCategoria: this.categoriaSel(),
        idMaterial: material.idMaterial,
        idTalla,
        descripcion,
      });
      if (duplicado.existe) {
        this.errorAgregar.set(
          `Este producto ya está registrado con el código ${duplicado.idProducto} (misma categoría, material, descripción y talla).`,
        );
        return;
      }
    } catch {
      // Si la consulta falla no se bloquea: la base de datos igual lo rechazará al presionar Registrar.
    } finally {
      this.comprobando.set(false);
    }

    this.filas.update((lista) => [
      ...lista,
      {
        id,
        descripcion,
        categoria: categoria.descripcion ?? '',
        material: material.descripcion ?? '',
        talla: talla.descripcion ?? '',
        stock,
        idTalla,
        idCategoria: this.categoriaSel(),
        idMaterial: material.idMaterial,
        precioCompra: this.precioCompra()!,
        precioVenta: this.precioVenta()!,
        precioVentaMayor: this.precioVentaMayor()!,
        precioVentaOferta: this.precioVentaOferta()!,
        stockMinimo: minimo,
      },
    ]);
    this.errorAgregar.set('');
    this.tallaSel.set('');
    this.stockAgregar.set(null);
    this.modeloBloqueado.set(true);
    this.preguntaOtraTalla.set(true);
  }

  quitar(fila: FilaTalla): void {
    this.filas.update((lista) => lista.filter((f) => f !== fila));
  }

  /** Envía todas las filas de la tabla en un solo POST; el backend las inserta en bucle y en una transacción. */
  async registrar(): Promise<void> {
    const filas = this.filas();
    if (filas.length === 0) {
      this.errorRegistro.set('Agregue al menos una talla a la tabla.');
      return;
    }

    this.guardando.set(true);
    this.errorRegistro.set('');
    try {
      const respuesta = await this.productoService.registrar({
        codUsuario: this.auth.usuario()?.dni ?? null,
        items: filas.map((f) => ({
          idProducto: f.id,
          idCategoria: f.idCategoria,
          idMaterial: f.idMaterial,
          idTalla: f.idTalla,
          descripcion: f.descripcion,
          precioCompra: f.precioCompra,
          precioVenta: f.precioVenta,
          precioVentaMayor: f.precioVentaMayor,
          precioVentaOferta: f.precioVentaOferta,
          stock: f.stock,
          stockMinimo: f.stockMinimo,
        })),
      });
      this.filasRegistradas.set(respuesta.filasInsertadas);
      this.registroExitoso.set(true); // el popup de éxito cierra el modal al aceptar
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.errorRegistro.set(mensaje ?? 'No se pudo registrar. Intente nuevamente.');
    } finally {
      this.guardando.set(false);
    }
  }

  /** Botón "Aceptar" del popup de éxito: cierra el modal y, con ello, deja todo como la primera vez. */
  aceptarRegistro(): void {
    this.registroExitoso.set(false);
    this.cerrar();
  }

  cerrar(): void {
    this.abierto.set(false);
  }
}
