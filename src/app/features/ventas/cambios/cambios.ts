import { HttpErrorResponse } from '@angular/common/http';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { ProductoLista, ProductoService } from '../../../core/producto.service';
import { TIPO_PAGO_EFECTIVO, TipoPago, TipoPagoService } from '../../../core/tipo-pago.service';
import { CambioComprobante, CambioLinea, CambioListado, CambioVenta, VentaService } from '../../../core/venta.service';
import { CampoFecha } from '../../../shared/campo-fecha/campo-fecha';
import { ItemVenta, VentaTalla } from '../ventas/venta-talla/venta-talla';

/** Máximo que acepta el backend para el motivo. */
const MAX_MOTIVO = 250;
/** Espera tras dejar de escribir antes de consultar al servidor y mínimo de caracteres (igual que en Ventas). */
const ESPERA_BUSQUEDA_MS = 300;
const MIN_PRODUCTO = 2;
/** Días máximos por consulta de comprobantes (el backend y la base aplican el mismo tope). */
const MAX_DIAS_COMPROBANTES = 31;

/** Fecha local en formato AAAA-MM-DD (el que usa el backend). */
function aTexto(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

const redondear = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

/** Convierte lo escrito en un campo de monto (admite coma); null si está vacío o no es número. */
function aMonto(texto: string): number | null {
  const limpio = texto.trim().replace(',', '.');
  if (limpio === '') return null;
  const n = Number(limpio);
  return Number.isFinite(n) ? redondear(n) : null;
}

@Component({
  selector: 'app-cambios',
  imports: [RouterLink, DecimalPipe, CampoFecha, VentaTalla],
  templateUrl: './cambios.html',
  styleUrl: './cambios.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Cambios {
  private readonly ventaService = inject(VentaService);
  private readonly productoService = inject(ProductoService);
  private readonly tipoPagoService = inject(TipoPagoService);
  private readonly auth = inject(AuthService);

  protected readonly maxMotivo = MAX_MOTIVO;

  // ---------- buscar la venta ----------
  protected readonly serie = signal('');
  protected readonly numero = signal('');
  protected readonly buscando = signal(false);
  protected readonly errorBusqueda = signal('');
  protected readonly venta = signal<CambioVenta | null>(null);
  /** true cuando se buscó y no existe ese comprobante. */
  protected readonly noEncontrada = signal(false);
  /** Mensaje de lo último que se hizo (resultado del cambio). */
  protected readonly mensajeOk = signal('');

  // ---------- popup del cambio ----------
  protected readonly lineaCambio = signal<CambioLinea | null>(null);
  protected readonly cantidad = signal('1');
  protected readonly busqueda = signal('');
  protected readonly resultados = signal<ProductoLista[]>([]);
  protected readonly consultandoProducto = signal(false);
  protected readonly errorProducto = signal('');
  protected readonly productoElegido = signal<ProductoLista | null>(null);
  protected readonly tallaAbierta = signal(false);
  /** Prenda nueva elegida en el popup de tallas. */
  protected readonly nueva = signal<ItemVenta | null>(null);
  protected readonly precio = signal('');
  protected readonly tiposPago = signal<TipoPago[]>([]);
  protected readonly tipoPago = signal(TIPO_PAGO_EFECTIVO);
  protected readonly motivo = signal('');
  protected readonly procesando = signal(false);
  protected readonly errorVentana = signal('');
  private temporizadorProducto: ReturnType<typeof setTimeout> | undefined;
  private secuenciaProducto = 0;

  /** Unidades de la línea que todavía se pueden cambiar. */
  protected readonly maxCantidad = computed(() => {
    const l = this.lineaCambio();
    return l ? l.cantidad - l.cantidadCambiada : 0;
  });

  protected readonly cantidadNum = computed(() => {
    const n = aMonto(this.cantidad());
    return n !== null && Number.isInteger(n) && n >= 1 ? n : null;
  });

  protected readonly precioNum = computed(() => aMonto(this.precio()));

  /** Lo que paga el cliente: cantidad x (precio nuevo - precio cobrado); null si falta algún dato. */
  protected readonly diferencia = computed(() => {
    const l = this.lineaCambio();
    const cant = this.cantidadNum();
    const precio = this.precioNum();
    if (!l || cant === null || precio === null) return null;
    return redondear(cant * (precio - l.precioUnitario));
  });

  // ---------- listado de comprobantes (por defecto, los de hoy) ----------
  protected readonly compDesde = signal(aTexto(new Date()));
  protected readonly compHasta = signal(aTexto(new Date()));
  protected readonly comprobantes = signal<CambioComprobante[]>([]);
  protected readonly cargandoComp = signal(true);
  protected readonly errorComp = signal('');
  private peticionComp = 0;

  // ---------- listado de cambios ----------
  protected readonly desde = signal(aTexto(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  protected readonly hasta = signal(aTexto(new Date()));
  protected readonly cambios = signal<CambioListado[]>([]);
  protected readonly cargando = signal(true);
  protected readonly error = signal('');
  private peticion = 0;

  protected readonly totalDiferencias = computed(() => this.cambios().reduce((suma, c) => suma + c.diferencia, 0));

  constructor() {
    void this.cargarComprobantes();
    void this.cargarListado();
    void this.tipoPagoService
      .listarHabilitados()
      .then((lista) => {
        this.tiposPago.set(lista);
        if (!lista.some((t) => t.codigo === TIPO_PAGO_EFECTIVO) && lista.length > 0) this.tipoPago.set(lista[0].codigo);
      })
      .catch(() => this.tiposPago.set([]));
  }

  // ---------- helpers de la vista ----------

  protected fechaCorta(iso: string | null): string {
    const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
  }

  protected hora(iso: string | null): string {
    return (iso && /T(\d{2}:\d{2})/.exec(iso)?.[1]) || '—';
  }

  protected fechaHora(iso: string | null): string {
    return iso ? `${this.fechaCorta(iso)} ${this.hora(iso)}` : '—';
  }

  /** "Polo · Algodón · M" a partir de las partes que existan. */
  protected prenda(descripcion: string, material: string | null, talla: string | null): string {
    return [descripcion, material, talla].filter((p) => !!p).join(' · ');
  }

  protected disponible(l: CambioLinea): number {
    return l.cantidad - l.cantidadCambiada;
  }

  private mensajeDe(e: unknown, respaldo: string): string {
    return (e instanceof HttpErrorResponse ? e.error?.mensaje : null) ?? respaldo;
  }

  // ---------- buscar la venta ----------

  protected async buscar(): Promise<void> {
    const serie = this.serie().trim().toUpperCase();
    const numero = Number(this.numero().trim());
    this.errorBusqueda.set('');
    this.noEncontrada.set(false);
    if (serie.length === 0 || serie.length > 4) {
      this.errorBusqueda.set('Escriba la serie del comprobante (por ejemplo B001).');
      return;
    }
    if (!Number.isInteger(numero) || numero <= 0) {
      this.errorBusqueda.set('Escriba el número del comprobante.');
      return;
    }

    this.buscando.set(true);
    try {
      const v = await this.ventaService.buscarParaCambio(serie, numero);
      this.venta.set(v);
      this.noEncontrada.set(v === null);
    } catch (e) {
      this.venta.set(null);
      this.errorBusqueda.set(this.mensajeDe(e, 'No se pudo buscar el comprobante. Intente nuevamente.'));
    } finally {
      this.buscando.set(false);
    }
  }

  protected limpiarBusqueda(): void {
    this.venta.set(null);
    this.noEncontrada.set(false);
    this.errorBusqueda.set('');
  }

  // ---------- popup del cambio ----------

  protected abrirCambio(l: CambioLinea): void {
    this.mensajeOk.set('');
    this.lineaCambio.set(l);
    this.cantidad.set('1');
    this.busqueda.set('');
    this.resultados.set([]);
    this.nueva.set(null);
    this.precio.set('');
    this.motivo.set('');
    this.errorVentana.set('');
    this.errorProducto.set('');
    if (!this.tiposPago().some((t) => t.codigo === this.tipoPago())) {
      this.tipoPago.set(this.tiposPago()[0]?.codigo ?? TIPO_PAGO_EFECTIVO);
    }
  }

  protected cerrarCambio(): void {
    clearTimeout(this.temporizadorProducto);
    this.secuenciaProducto++;
    this.lineaCambio.set(null);
    this.tallaAbierta.set(false);
  }

  /** Cada tecla reinicia la espera; solo se consulta al dejar de escribir y con el mínimo de caracteres. */
  protected escribirBusqueda(texto: string): void {
    this.busqueda.set(texto);
    clearTimeout(this.temporizadorProducto);
    const t = texto.trim();
    const secuencia = ++this.secuenciaProducto;
    this.errorProducto.set('');
    if (t.length < MIN_PRODUCTO) {
      this.resultados.set([]);
      this.consultandoProducto.set(false);
      return;
    }
    this.consultandoProducto.set(true);
    this.temporizadorProducto = setTimeout(() => void this.consultarProductos(t, secuencia), ESPERA_BUSQUEDA_MS);
  }

  private async consultarProductos(texto: string, secuencia: number): Promise<void> {
    try {
      const lista = await this.productoService.buscar(texto);
      if (secuencia === this.secuenciaProducto) this.resultados.set(lista);
    } catch {
      if (secuencia === this.secuenciaProducto) {
        this.resultados.set([]);
        this.errorProducto.set('No se pudo buscar. Intente nuevamente.');
      }
    } finally {
      if (secuencia === this.secuenciaProducto) this.consultandoProducto.set(false);
    }
  }

  protected elegirProducto(p: ProductoLista): void {
    this.productoElegido.set(p);
    this.tallaAbierta.set(true);
    this.busqueda.set('');
    this.resultados.set([]);
  }

  /** El popup de tallas entrega la prenda elegida: se cierra y se propone su precio de venta. */
  protected elegirPrenda(item: ItemVenta): void {
    this.nueva.set(item);
    this.precio.set(String(item.precio));
    this.tallaAbierta.set(false);
    this.errorVentana.set('');
  }

  protected quitarPrenda(): void {
    this.nueva.set(null);
    this.precio.set('');
  }

  /** Mensaje de lo que falta o está mal; vacío si ya se puede confirmar. */
  protected readonly problema = computed(() => {
    const l = this.lineaCambio();
    if (!l) return '';
    const cant = this.cantidadNum();
    if (cant === null) return 'Escriba una cantidad entera mayor a cero.';
    if (cant > this.maxCantidad()) return `Solo se pueden cambiar ${this.maxCantidad()} unidad(es) de esta línea.`;
    const n = this.nueva();
    if (!n) return 'Elija la prenda nueva.';
    if (cant > n.stock) return `Solo hay ${n.stock} unidad(es) de la prenda nueva.`;
    const precio = this.precioNum();
    if (precio === null || precio <= 0) return 'Escriba el precio de la prenda nueva.';
    if (precio < l.precioUnitario) return `La prenda nueva no puede costar menos que la devuelta (S/ ${l.precioUnitario.toFixed(2)}).`;
    if (this.motivo().trim() === '') return 'Escriba el motivo del cambio.';
    return '';
  });

  protected async confirmarCambio(): Promise<void> {
    const v = this.venta();
    const l = this.lineaCambio();
    const n = this.nueva();
    const cant = this.cantidadNum();
    const precio = this.precioNum();
    const dif = this.diferencia();
    if (!v || !l || !n || cant === null || precio === null || dif === null || this.procesando()) return;
    if (this.problema()) {
      this.errorVentana.set(this.problema());
      return;
    }

    this.errorVentana.set('');
    this.procesando.set(true);
    try {
      const r = await this.ventaService.registrarCambio(
        v.idVenta,
        {
          item: l.item,
          cantidad: cant,
          idProducto: n.idProducto,
          idMaterial: n.idMaterial,
          idTalla: n.idTalla,
          precioNuevo: precio,
          codTipoPago: dif > 0 ? this.tipoPago() : null,
          motivo: this.motivo().trim(),
        },
        this.auth.usuario()?.dni ?? null,
      );
      this.cerrarCambio();
      this.mensajeOk.set(
        r.diferencia > 0
          ? `Cambio registrado. El cliente pagó S/ ${r.diferencia.toFixed(2)} de diferencia y entró a la caja abierta.`
          : 'Cambio registrado. Sin diferencia de precio.',
      );
      await Promise.all([this.refrescarVenta(), this.cargarListado(), this.cargarComprobantes()]);
    } catch (e) {
      this.errorVentana.set(this.mensajeDe(e, 'No se pudo registrar el cambio. Intente nuevamente.'));
    } finally {
      this.procesando.set(false);
    }
  }

  /** Vuelve a leer la venta para ver lo ya cambiado de cada línea. */
  private async refrescarVenta(): Promise<void> {
    const v = this.venta();
    if (!v) return;
    try {
      this.venta.set(await this.ventaService.buscarParaCambio(v.serie, v.numero));
    } catch {
      // se queda con lo que tenía; el listado de abajo ya muestra el cambio
    }
  }

  // ---------- comprobantes ----------

  protected cambiarCompDesde(valor: string): void {
    this.compDesde.set(valor);
    void this.cargarComprobantes();
  }

  protected cambiarCompHasta(valor: string): void {
    this.compHasta.set(valor);
    void this.cargarComprobantes();
  }

  protected refrescarComprobantes(): void {
    void this.cargarComprobantes();
  }

  /** Abre el comprobante del listado en el panel de arriba (misma búsqueda que por serie y número). */
  protected async elegirComprobante(c: CambioComprobante): Promise<void> {
    this.serie.set(c.serie);
    this.numero.set(String(c.numero));
    this.mensajeOk.set('');
    await this.buscar();
    document.getElementById('cambioVenta')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  private async cargarComprobantes(): Promise<void> {
    const desde = this.compDesde();
    const hasta = this.compHasta();
    if (!desde || !hasta) return;

    if (desde > hasta) {
      this.errorComp.set('La fecha "Desde" no puede ser mayor que "Hasta".');
      return;
    }
    const dias = Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000) + 1;
    if (dias > MAX_DIAS_COMPROBANTES) {
      this.errorComp.set(`El rango no puede pasar de ${MAX_DIAS_COMPROBANTES} días.`);
      return;
    }
    this.errorComp.set('');

    const numero = ++this.peticionComp;
    this.cargandoComp.set(true);
    try {
      const datos = await this.ventaService.comprobantes(desde, hasta);
      if (numero === this.peticionComp) this.comprobantes.set(datos);
    } catch (e) {
      if (numero === this.peticionComp) {
        this.comprobantes.set([]);
        this.errorComp.set(this.mensajeDe(e, 'No se pudieron cargar los comprobantes. Intente nuevamente.'));
      }
    } finally {
      if (numero === this.peticionComp) this.cargandoComp.set(false);
    }
  }

  // ---------- listado ----------

  protected cambiarDesde(valor: string): void {
    this.desde.set(valor);
    void this.cargarListado();
  }

  protected cambiarHasta(valor: string): void {
    this.hasta.set(valor);
    void this.cargarListado();
  }

  protected refrescar(): void {
    void this.cargarListado();
  }

  private async cargarListado(): Promise<void> {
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
      const datos = await this.ventaService.cambios(desde, hasta);
      if (numero === this.peticion) this.cambios.set(datos);
    } catch (e) {
      if (numero === this.peticion) {
        this.cambios.set([]);
        this.error.set(this.mensajeDe(e, 'No se pudo cargar el listado. Intente nuevamente.'));
      }
    } finally {
      if (numero === this.peticion) this.cargando.set(false);
    }
  }
}
