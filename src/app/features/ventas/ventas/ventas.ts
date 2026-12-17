import { HttpErrorResponse } from '@angular/common/http';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { CajaService, fechaCajaVencida } from '../../../core/caja.service';
import { Cliente, ClienteService } from '../../../core/cliente.service';
import { Comprobante, ComprobanteSerie, ComprobanteSerieService, ComprobanteService } from '../../../core/comprobante.service';
import { ProductoLista, ProductoService } from '../../../core/producto.service';
import { TIPO_PAGO_EFECTIVO, TipoPago, TipoPagoService } from '../../../core/tipo-pago.service';
import { TopeRus, VentaService } from '../../../core/venta.service';
import { CampoFecha } from '../../../shared/campo-fecha/campo-fecha';
import { ItemVenta, VentaTalla } from './venta-talla/venta-talla';

/** Tipos de comprobante que se emiten en una venta: nota de venta, factura y boleta (no las notas de crédito/débito). */
const DOCUMENTOS_VENTA = ['00', '01', '03'];

/** Boleta: el documento con el que arranca la pantalla. */
const DOCUMENTO_INICIAL = '03';

/** Fecha de hoy (hora local) como AAAA-MM-DD. */
function hoy(): string {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

/** Plazo de SUNAT para informar una boleta: hasta el 7.º día calendario desde el día siguiente a la emisión. */
const DIAS_PLAZO_SUNAT = 7;

/** Fecha de hace `dias` días (hora local) como AAAA-MM-DD. */
function haceDias(dias: number): string {
  const d = new Date();
  d.setDate(d.getDate() - dias);
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

/** Espera tras dejar de escribir antes de consultar al servidor. */
const ESPERA_BUSQUEDA_MS = 300;
/** Mínimo de caracteres para buscar (el servidor aplica el mismo mínimo). */
const MIN_PRODUCTO = 2;
const MIN_CLIENTE = 3;
/** Documento del cliente genérico "CLIENTES VARIOS" (tipo 0). */
const DOCUMENTO_CLIENTES_VARIOS = '00000000';

const redondear = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

@Component({
  selector: 'app-ventas',
  imports: [RouterLink, DecimalPipe, CampoFecha, VentaTalla],
  templateUrl: './ventas.html',
  styleUrl: './ventas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Ventas {
  private readonly productoService = inject(ProductoService);
  protected readonly clienteService = inject(ClienteService);
  private readonly comprobanteService = inject(ComprobanteService);
  private readonly serieService = inject(ComprobanteSerieService);
  private readonly tipoPagoService = inject(TipoPagoService);
  private readonly ventaService = inject(VentaService);
  private readonly cajaService = inject(CajaService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly efectivo = TIPO_PAGO_EFECTIVO;
  protected readonly minProducto = MIN_PRODUCTO;
  protected readonly minCliente = MIN_CLIENTE;

  // ---------- datos que llenan los combos ----------

  protected readonly comprobantes = signal<Comprobante[]>([]);
  private readonly series = signal<ComprobanteSerie[]>([]);
  protected readonly tiposPago = signal<TipoPago[]>([]);
  protected readonly cargando = signal(true);

  // ---------- panel derecho ----------

  protected readonly documento = signal(DOCUMENTO_INICIAL);
  private readonly serieElegida = signal('');
  protected readonly tipoPago = signal(TIPO_PAGO_EFECTIVO);
  protected readonly fecha = signal(hoy());
  protected readonly montoRecibido = signal<number | null>(null);

  protected readonly comprobante = computed(() => this.comprobantes().find((c) => c.codigo === this.documento()) ?? null);

  /** Series habilitadas del documento elegido. */
  protected readonly seriesDocumento = computed(() =>
    this.series().filter((s) => s.codigo === this.documento() && s.estado === '1'),
  );

  /** Serie en uso: la elegida o, si no hay, la primera del documento. */
  protected readonly serieActual = computed<ComprobanteSerie | null>(
    () => this.seriesDocumento().find((s) => s.serie === this.serieElegida()) ?? this.seriesDocumento()[0] ?? null,
  );

  /** Número que se emitirá (correlativo + 1, 8 dígitos). Lo asigna de verdad la base al guardar. */
  protected readonly numero = computed(() => {
    const s = this.serieActual();
    return s ? String(s.siguiente).padStart(8, '0') : '';
  });

  // ---------- cliente ----------

  /** Cliente de la venta (por defecto "CLIENTES VARIOS", que es el de tipo de documento 0). */
  protected readonly cliente = signal<Cliente | null>(null);
  protected readonly buscandoCliente = signal(false);
  protected readonly textoCliente = signal('');

  /** Resultado de la última búsqueda de clientes (el servidor devuelve pocas filas, solo habilitados). */
  protected readonly resultadosCliente = signal<Cliente[]>([]);
  protected readonly consultandoCliente = signal(false);
  private clienteVarios: Cliente | null = null;

  /** La factura exige un cliente con RUC. */
  protected readonly faltaRuc = computed(() => !!this.comprobante()?.requiereRuc && this.cliente()?.tipoDocumento !== '6');

  // ---------- buscador de productos ----------

  protected readonly busqueda = signal('');
  protected readonly buscadorEnfocado = signal(false);

  /** Resultado de la última búsqueda de productos (el servidor devuelve pocas filas). */
  protected readonly resultados = signal<ProductoLista[]>([]);
  protected readonly consultandoProducto = signal(false);
  protected readonly errorBusqueda = signal('');

  /** Producto elegido para escoger su talla (popup). */
  protected readonly productoElegido = signal<ProductoLista | null>(null);
  protected readonly tallaAbierta = signal(false);

  // ---------- carrito ----------

  protected readonly items = signal<ItemVenta[]>([]);
  protected readonly total = computed(() => redondear(this.items().reduce((suma, i) => suma + i.cantidad * i.precio, 0)));
  protected readonly unidades = computed(() => this.items().reduce((suma, i) => suma + i.cantidad, 0));

  /** Cantidad en el carrito por clave, para que el popup de tallas no deje pasar del stock. */
  protected readonly enCarrito = computed(() => {
    const mapa: Record<string, number> = {};
    for (const i of this.items()) mapa[i.clave] = i.cantidad;
    return mapa;
  });

  /** Vuelto (solo efectivo, con monto recibido) o lo que falta para cubrir el total. */
  protected readonly vuelto = computed(() => {
    const recibido = this.montoRecibido();
    return recibido === null ? null : redondear(recibido - this.total());
  });

  protected readonly confirmandoVaciar = signal(false);
  protected readonly errores = signal<string[]>([]);
  protected readonly mensajeOk = signal('');
  protected readonly guardando = signal(false);
  /** Popup "¿Seguro que desea registrar la venta?". */
  protected readonly confirmandoGuardar = signal(false);

  // Temporizadores y números de secuencia: una respuesta vieja nunca pisa a una más nueva.
  private temporizadorProducto: ReturnType<typeof setTimeout> | undefined;
  private secuenciaProducto = 0;
  private temporizadorCliente: ReturnType<typeof setTimeout> | undefined;
  private secuenciaCliente = 0;

  /** Ventas del mes frente al tope del Nuevo RUS (null = no se pudo consultar; solo es un aviso). */
  protected readonly tope = signal<TopeRus | null>(null);

  /** Aviso del tope: null si la empresa no está en el Nuevo RUS. `excede` = con esta venta el mes pasa el tope. */
  protected readonly avisoTope = computed(() => {
    const t = this.tope();
    if (!t || !t.aplica) return null;
    const conEstaVenta = t.acumulado + this.total();
    return {
      acumulado: t.acumulado,
      tope: t.tope,
      conEstaVenta,
      excede: conEstaVenta > t.tope,
      cerca: conEstaVenta >= t.tope * 0.8,
    };
  });

  /** false = no hay caja abierta (solo aviso, no bloquea la venta); null = no se pudo consultar. */
  protected readonly cajaAbierta = signal<boolean | null>(null);

  /** Fecha (dd/MM/yyyy) de la caja abierta si es de un día anterior a hoy: se olvidó cerrarla. */
  protected readonly cajaVencida = signal<string | null>(null);

  constructor() {
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.temporizadorProducto);
      clearTimeout(this.temporizadorCliente);
    });
    void this.cargar();
    void this.cargarCaja();

    // El tope es mensual: se vuelve a consultar al cambiar de mes la fecha de venta.
    effect(() => {
      const f = this.fecha();
      untracked(() => void this.cargarTope(f));
    });
  }

  private mesTope = '';

  private async cargarCaja(): Promise<void> {
    const c = await this.cajaService.actual().catch(() => null);
    this.cajaAbierta.set(c ? c.abierta : null);
    this.cajaVencida.set(c?.abierta ? fechaCajaVencida(c.resumen?.fechaApertura) : null);
  }

  private async cargarTope(fecha: string, forzar = false): Promise<void> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return;
    const mes = fecha.slice(0, 7);
    if (!forzar && mes === this.mesTope) return;
    this.mesTope = mes;
    this.tope.set(await this.ventaService.topeRus(fecha).catch(() => null));
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    const [comprobantes, series, tiposPago, clienteVarios] = await Promise.all([
      this.comprobanteService.listar().catch(() => []),
      this.serieService.listar().catch(() => []),
      this.tipoPagoService.listarHabilitados().catch(() => []),
      this.clienteService.buscarPorDocumento('0', DOCUMENTO_CLIENTES_VARIOS).catch(() => null),
    ]);

    const documentos = comprobantes.filter((c) => c.estado === '1' && DOCUMENTOS_VENTA.includes(c.codigo));
    this.comprobantes.set(documentos);
    if (!documentos.some((c) => c.codigo === DOCUMENTO_INICIAL) && documentos.length > 0) {
      this.documento.set(documentos[0].codigo);
    }
    this.series.set(series);
    this.tiposPago.set(tiposPago);
    if (!tiposPago.some((t) => t.codigo === TIPO_PAGO_EFECTIVO) && tiposPago.length > 0) {
      this.tipoPago.set(tiposPago[0].codigo);
    }
    this.clienteVarios = clienteVarios;
    this.cliente.set(clienteVarios);
    this.cargando.set(false);
  }

  // ---------- panel derecho: eventos ----------

  protected cambiarDocumento(codigo: string): void {
    this.documento.set(codigo);
    this.serieElegida.set('');
  }

  protected cambiarTipoPago(codigo: string): void {
    this.tipoPago.set(codigo);
    if (codigo !== TIPO_PAGO_EFECTIVO) this.montoRecibido.set(null);
  }

  protected leerNumero(evento: Event): number | null {
    const campo = evento.target as HTMLInputElement;
    return campo.value === '' ? null : campo.valueAsNumber;
  }

  // ---------- cliente: eventos ----------

  protected abrirClientes(): void {
    this.textoCliente.set('');
    this.resultadosCliente.set([]);
    this.buscandoCliente.set(true);
  }

  /** Cada tecla reinicia la espera; solo se consulta al dejar de escribir y con el mínimo de caracteres. */
  protected escribirCliente(texto: string): void {
    this.textoCliente.set(texto);
    clearTimeout(this.temporizadorCliente);
    const t = texto.trim();
    const secuencia = ++this.secuenciaCliente;
    if (t.length < MIN_CLIENTE) {
      this.resultadosCliente.set([]);
      this.consultandoCliente.set(false);
      return;
    }
    this.consultandoCliente.set(true);
    this.temporizadorCliente = setTimeout(() => void this.consultarClientes(t, secuencia), ESPERA_BUSQUEDA_MS);
  }

  private async consultarClientes(texto: string, secuencia: number): Promise<void> {
    try {
      const lista = await this.clienteService.buscar(texto);
      if (secuencia === this.secuenciaCliente) this.resultadosCliente.set(lista);
    } catch {
      if (secuencia === this.secuenciaCliente) this.resultadosCliente.set([]);
    } finally {
      if (secuencia === this.secuenciaCliente) this.consultandoCliente.set(false);
    }
  }

  protected elegirCliente(c: Cliente): void {
    this.cliente.set(c);
    this.buscandoCliente.set(false);
  }

  protected usarClientesVarios(): void {
    this.cliente.set(this.clienteVarios);
    this.buscandoCliente.set(false);
  }

  // ---------- buscador: eventos ----------

  /** Cada tecla reinicia la espera; solo se consulta al dejar de escribir y con el mínimo de caracteres. */
  protected escribirBusqueda(texto: string): void {
    this.busqueda.set(texto);
    clearTimeout(this.temporizadorProducto);
    const t = texto.trim();
    const secuencia = ++this.secuenciaProducto;
    this.errorBusqueda.set('');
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
        this.errorBusqueda.set('No se pudo buscar. Intente nuevamente.');
      }
    } finally {
      if (secuencia === this.secuenciaProducto) this.consultandoProducto.set(false);
    }
  }

  /** Enter o "Buscar": consulta sin esperar y, si hay un solo resultado (o el código es exacto), abre sus tallas. */
  protected async buscar(): Promise<void> {
    const texto = this.busqueda().trim();
    if (texto.length < MIN_PRODUCTO) return;
    clearTimeout(this.temporizadorProducto);
    const secuencia = ++this.secuenciaProducto;
    this.consultandoProducto.set(true);
    await this.consultarProductos(texto, secuencia);
    if (secuencia !== this.secuenciaProducto) return;

    const lista = this.resultados();
    const exactos = lista.filter((p) => p.idProducto.toLowerCase() === texto.toLowerCase());
    const elegido = exactos.length === 1 ? exactos[0] : lista.length === 1 ? lista[0] : null;
    if (elegido) this.elegirProducto(elegido);
  }

  protected elegirProducto(p: ProductoLista): void {
    this.productoElegido.set(p);
    this.tallaAbierta.set(true);
    this.busqueda.set('');
    this.resultados.set([]);
    this.buscadorEnfocado.set(false);
  }

  // ---------- carrito: eventos ----------

  /** El popup de tallas agrega una unidad; si ya estaba en el carrito, suma. */
  protected agregarItem(nuevo: ItemVenta): void {
    this.mensajeOk.set('');
    this.items.update((lista) => {
      const existe = lista.find((i) => i.clave === nuevo.clave);
      if (!existe) return [...lista, nuevo];
      return lista.map((i) => (i.clave === nuevo.clave ? { ...i, cantidad: Math.min(i.cantidad + 1, i.stock) } : i));
    });
  }

  protected cambiarCantidad(item: ItemVenta, valor: number | null): void {
    const cantidad = valor === null || !Number.isFinite(valor) ? 1 : Math.min(Math.max(Math.trunc(valor), 1), item.stock);
    this.items.update((lista) => lista.map((i) => (i.clave === item.clave ? { ...i, cantidad } : i)));
  }

  /** Cantidad escrita a mano: se limita al stock y se corrige también lo que muestra el campo. */
  protected editarCantidad(item: ItemVenta, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    this.cambiarCantidad(item, campo.value === '' ? null : campo.valueAsNumber);
    // Si el valor limitado coincide con el que ya había, la señal no cambia y el campo seguiría
    // mostrando lo escrito (ej. 50 con stock 5): se reescribe a la fuerza.
    const actual = this.items().find((i) => i.clave === item.clave);
    if (actual) campo.value = String(actual.cantidad);
  }

  protected cambiarPrecio(item: ItemVenta, valor: number | null): void {
    const precio = valor === null || !Number.isFinite(valor) || valor < 0 ? 0 : redondear(valor);
    this.items.update((lista) => lista.map((i) => (i.clave === item.clave ? { ...i, precio } : i)));
  }

  protected importe(item: ItemVenta): number {
    return redondear(item.cantidad * item.precio);
  }

  protected quitar(item: ItemVenta): void {
    this.items.update((lista) => lista.filter((i) => i.clave !== item.clave));
  }

  protected pedirVaciar(): void {
    if (this.items().length > 0) this.confirmandoVaciar.set(true);
  }

  protected confirmarVaciar(): void {
    this.items.set([]);
    this.montoRecibido.set(null);
    this.errores.set([]);
    this.confirmandoVaciar.set(false);
  }

  // ---------- guardar ----------

  /** Valida la venta y, si está bien, pide confirmación antes de registrarla. */
  protected guardar(): void {
    if (this.guardando()) return;
    this.mensajeOk.set('');
    const errores: string[] = [];

    // Regla: no se puede vender sin una caja abierta (el servidor también lo valida).
    if (this.cajaAbierta() === false) errores.push('No hay una caja abierta. Abra la caja del día antes de generar una venta.');
    if (this.items().length === 0) errores.push('Agregue al menos un producto al carrito.');
    if (this.items().some((i) => i.precio <= 0)) errores.push('Todos los productos deben tener un precio mayor a 0.');
    if (!this.serieActual()) errores.push('El documento elegido no tiene una serie habilitada.');
    if (!this.tipoPago()) errores.push('Seleccione el tipo de pago.');
    if (!this.fecha()) errores.push('Ingrese una fecha válida.');
    // Las boletas y facturas van a SUNAT: sin fecha futura y dentro del plazo para informarlas.
    if (this.fecha() && this.documento() !== '00') {
      if (this.fecha() > hoy()) errores.push('La fecha de venta no puede ser posterior a hoy.');
      else if (this.fecha() < haceDias(DIAS_PLAZO_SUNAT)) {
        errores.push(`La fecha de venta no puede ser anterior a ${DIAS_PLAZO_SUNAT} días: SUNAT ya no recibiría la boleta a tiempo.`);
      }
    }
    if (!this.cliente()) errores.push('No hay un cliente seleccionado (falta registrar "CLIENTES VARIOS").');
    if (this.faltaRuc()) errores.push('La factura requiere un cliente con RUC.');
    if (this.tipoPago() === TIPO_PAGO_EFECTIVO && this.vuelto() !== null && this.vuelto()! < 0) {
      errores.push('El monto recibido no cubre el total.');
    }

    this.errores.set(errores);
    if (errores.length > 0) return;

    this.confirmandoGuardar.set(true);
  }

  /** Respondió "Sí" en la confirmación: registra la venta en el servidor. */
  protected async confirmarGuardar(): Promise<void> {
    this.confirmandoGuardar.set(false);
    const serie = this.serieActual()!;
    this.guardando.set(true);
    try {
      const venta = await this.ventaService.registrar(
        {
          codigo: this.documento(),
          serie: serie.serie,
          fechaEmision: this.fecha(),
          idCliente: this.cliente()!.idCliente,
          codTipoPago: this.tipoPago(),
          montoRecibido: this.tipoPago() === TIPO_PAGO_EFECTIVO ? this.montoRecibido() : null,
          items: this.items().map((i) => ({
            idProducto: i.idProducto,
            idMaterial: i.idMaterial,
            idTalla: i.idTalla,
            cantidad: i.cantidad,
            precio: i.precio,
          })),
        },
        this.auth.usuario()?.dni ?? null,
      );

      const numero = `${venta.serie}-${String(venta.numero).padStart(8, '0')}`;
      const vuelto = venta.vuelto !== null ? ` Vuelto: S/ ${venta.vuelto.toFixed(2)}.` : '';
      this.mensajeOk.set(`N° ${numero} por S/ ${venta.total.toFixed(2)}.${vuelto}`);
      this.items.set([]);
      this.montoRecibido.set(null);
      this.cliente.set(this.clienteVarios);
      // El "siguiente" número cambió: se vuelven a pedir las series.
      this.series.set(await this.serieService.listar().catch(() => this.series()));
      await this.cargarTope(this.fecha(), true);
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.errores.set([mensaje ?? 'No se pudo registrar la venta. Intente nuevamente.']);
    } finally {
      this.guardando.set(false);
    }
  }
}
