import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { BoletaSunat, SunatService } from '../../../core/sunat.service';
import { normalizar } from '../../../core/texto';
import { VentaService } from '../../../core/venta.service';
import { CampoFecha } from '../../../shared/campo-fecha/campo-fecha';
import { ImpresionBoletaPopup } from './impresion-boleta/impresion-boleta';

/** Fecha local en formato AAAA-MM-DD (el que usa el backend). */
function aTexto(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

/** Días que SUNAT da para informar una boleta, contados desde su fecha de emisión (guía del Resumen Diario). */
const DIAS_PLAZO_SUNAT = 7;
/** Desde que quedan estos días o menos, el plazo se muestra en ámbar. */
const DIAS_AVISO = 2;

/** Días completos transcurridos desde una fecha AAAA-MM-DD hasta hoy (hora local). */
function diasDesde(fecha: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha);
  if (!m) return 0;
  const hoy = new Date();
  return Math.round((Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 86400000);
}

/** Plazo restante de una boleta sin informar. */
interface Plazo {
  texto: string;
  /** ok = holgado, aviso = por vencer, vencido = hoy es el último día o ya pasó. */
  nivel: 'ok' | 'aviso' | 'vencido';
}

/** Filtro de estado de la pantalla: 'R' agrupa rechazadas y con error de envío; 'A' son las ventas anuladas. */
type FiltroEstado = '' | 'P' | 'T' | 'E' | 'R' | 'A';

/** Una boleta que se enviará en su propio resumen. */
interface GrupoEnvio {
  fecha: string;
  /** B001-3, para mostrarla en la confirmación y en el resultado. */
  numero: string;
  idVentas: number[];
  total: number;
}

/** Una línea del popup de resultado. */
interface LineaResultado {
  ok: boolean;
  texto: string;
}

@Component({
  selector: 'app-estado-sunat',
  imports: [RouterLink, CampoFecha, ImpresionBoletaPopup],
  templateUrl: './estado-sunat.html',
  styleUrl: './estado-sunat.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EstadoSunat {
  private readonly sunat = inject(SunatService);
  private readonly ventas = inject(VentaService);
  private readonly auth = inject(AuthService);

  /** Motivos de anulación; "Otro" pide un detalle escrito. */
  protected readonly motivos = [
    'Venta de prueba',
    'Error en productos o cantidades',
    'Error en el cliente',
    'El cliente desistió de la compra',
    'Otro',
  ];

  /** Rango de fechas: por defecto, del primer día del mes actual hasta hoy. */
  protected readonly desde = signal(aTexto(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  protected readonly hasta = signal(aTexto(new Date()));

  protected readonly boletas = signal<BoletaSunat[]>([]);
  protected readonly cargando = signal(true);
  protected readonly error = signal('');
  protected readonly filasPorPagina = signal(10);
  protected readonly filtro = signal('');
  protected readonly filtroEstado = signal<FiltroEstado>('');

  /** idVenta de la fila elegida (panel de detalle). */
  protected readonly seleccionId = signal<number | null>(null);

  // ---------- popups ----------
  /** Popup de la boleta impresa (QR + hash). */
  protected readonly impresionAbierta = signal(false);
  protected readonly impresionVenta = signal<BoletaSunat | null>(null);

  /** Boleta que se va a anular (null = sin popup). */
  protected readonly anulacion = signal<BoletaSunat | null>(null);
  protected readonly motivoElegido = signal('');
  protected readonly motivoDetalle = signal('');
  protected readonly errorAnulacion = signal('');
  protected readonly anulando = signal(false);

  /** Envío a confirmar con Sí / No (null = sin popup). */
  protected readonly envioPendiente = signal<GrupoEnvio[] | null>(null);
  protected readonly procesando = signal(false);
  /** Resultado de enviar / consultar (null = sin popup). */
  protected readonly resultado = signal<{ titulo: string; lineas: LineaResultado[] } | null>(null);

  /** Evita que una respuesta lenta pise a una más reciente al cambiar las fechas rápido. */
  private peticion = 0;

  protected readonly seleccion = computed(() => this.boletas().find((b) => b.idVenta === this.seleccionId()) ?? null);

  protected readonly conteo = computed(() => {
    const c = { total: 0, P: 0, T: 0, E: 0, R: 0, A: 0 };
    for (const b of this.boletas()) {
      c.total++;
      c[this.grupo(b)]++;
    }
    return c;
  });

  private readonly filtradas = computed(() => {
    const estado = this.filtroEstado();
    const texto = normalizar(this.filtro());
    return this.boletas().filter(
      (b) =>
        (!estado || this.grupo(b) === estado) &&
        (!texto || normalizar(`${b.serie}-${b.numero} ${b.clienteNombre} ${b.clienteNumDoc} ${b.resumen ?? ''}`).includes(texto)),
    );
  });

  protected readonly visibles = computed(() => this.filtradas().slice(0, this.filasPorPagina()));

  /** Boletas que se pueden (re)enviar: pendientes, rechazadas o con error, y no anuladas. */
  private readonly enviables = computed(() => this.boletas().filter((b) => this.sePuedeEnviar(b)));
  protected readonly cantidadEnviables = computed(() => this.enviables().length);

  /** Resúmenes distintos que están esperando respuesta de SUNAT. */
  private readonly resumenesEnProceso = computed(() => {
    const ids = new Set<number>();
    for (const b of this.boletas()) {
      if (b.estado === 'T' && b.idResumen !== null) ids.add(b.idResumen);
      if (this.bajaEnProceso(b) && b.idResumenBaja !== null) ids.add(b.idResumenBaja);
    }
    return [...ids];
  });
  protected readonly cantidadEnProceso = computed(() => this.resumenesEnProceso().length);

  /** Boletas de los últimos días (aparte del rango elegido) para el aviso de plazo. */
  private readonly recientes = signal<BoletaSunat[]>([]);

  /** Boletas sin informar cuyo plazo vence pronto o ya venció, de la más antigua a la más reciente. */
  protected readonly porVencer = computed(() =>
    this.recientes()
      .filter((b) => (this.plazo(b)?.nivel ?? 'ok') !== 'ok')
      .sort((a, b) => a.fechaEmision.localeCompare(b.fechaEmision) || a.numero - b.numero),
  );
  /** Popup con el detalle del aviso. */
  protected readonly avisoAbierto = signal(false);
  protected readonly hayVencidas =computed(() => this.porVencer().some((b) => this.plazo(b)?.nivel === 'vencido'));

  constructor() {
    void this.cargar();
  }

  // ---------- helpers de la vista ----------

  /** Estado que se muestra: X (error de envío) se junta con R; una venta anulada va aparte sea cual sea su estado ante SUNAT. */
  protected grupo(b: BoletaSunat): 'P' | 'T' | 'E' | 'R' | 'A' {
    if (b.anulada) return 'A';
    if (this.bajaEnProceso(b)) return 'T';
    return b.estado === 'X' ? 'R' : b.estado;
  }

  /** La baja ante SUNAT ya se envió y falta consultar el ticket. */
  protected bajaEnProceso(b: BoletaSunat): boolean {
    return !b.anulada && b.bajaEstado === 'T';
  }

  protected textoEstado(b: BoletaSunat): string {
    if (b.anulada) return 'Anulada';
    if (this.bajaEnProceso(b)) return 'Baja en proceso';
    switch (b.estado) {
      case 'P':
        return 'Pendiente';
      case 'T':
        return 'En proceso';
      case 'E':
        return 'Aceptada';
      case 'R':
        return 'Rechazada';
      default:
        return 'Error de envío';
    }
  }

  /** Clase del chip (colores definidos en el scss de la pantalla). */
  protected claseEstado(b: BoletaSunat): string {
    if (b.anulada) return 'chip-anul';
    if (this.bajaEnProceso(b)) return 'chip-proc';
    switch (b.estado) {
      case 'E':
        return 'chip-ok';
      case 'P':
        return 'chip-pend';
      case 'T':
        return 'chip-proc';
      default:
        return 'chip-rech';
    }
  }

  protected fechaCorta(iso: string | null): string {
    const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
  }

  protected fechaHora(iso: string | null): string {
    if (!iso) return '—';
    const hora = /T(\d{2}:\d{2})/.exec(iso)?.[1];
    return `${this.fechaCorta(iso)}${hora ? ' ' + hora : ''}`;
  }

  protected documento(b: BoletaSunat): string {
    if (b.clienteTipoDoc === '1') return `DNI ${b.clienteNumDoc}`;
    if (b.clienteTipoDoc === '6') return `RUC ${b.clienteNumDoc}`;
    return b.clienteNumDoc && b.clienteNumDoc !== '0' && b.clienteNumDoc !== '-' ? b.clienteNumDoc : '—';
  }

  protected sePuedeEnviar(b: BoletaSunat): boolean {
    return !b.anulada && b.codigo === '03' && (b.estado === 'P' || b.estado === 'R' || b.estado === 'X');
  }

  /** Plazo para informar la boleta a SUNAT; null si no hay nada que informar (aceptada, en proceso, anulada o no es boleta). */
  protected plazo(b: BoletaSunat): Plazo | null {
    if (!this.sePuedeEnviar(b)) return null;
    const quedan = DIAS_PLAZO_SUNAT - diasDesde(b.fechaEmision);
    if (quedan < 0) return { texto: `Vencido hace ${-quedan} ${quedan === -1 ? 'día' : 'días'}`, nivel: 'vencido' };
    if (quedan === 0) return { texto: 'Vence hoy', nivel: 'vencido' };
    return { texto: `Quedan ${quedan} ${quedan === 1 ? 'día' : 'días'}`, nivel: quedan <= DIAS_AVISO ? 'aviso' : 'ok' };
  }

  /** Plazo en minúscula para insertarlo en una frase del aviso. */
  protected textoPlazo(b: BoletaSunat): string {
    return this.plazo(b)?.texto.toLowerCase() ?? '';
  }

  /** Muestra en el listado desde la boleta más antigua del aviso, para poder enviarla. */
  protected verPorVencer(): void {
    const masAntigua = this.porVencer()[0]?.fechaEmision;
    this.avisoAbierto.set(false);
    this.filtroEstado.set('');
    if (masAntigua && masAntigua < this.desde()) this.cambiarDesde(masAntigua);
  }

  /** Boleta aceptada por SUNAT: anularla exige darla de baja en SUNAT (la venta se anula cuando SUNAT acepte). */
  protected requiereBaja(b: BoletaSunat): boolean {
    return !b.anulada && b.codigo === '03' && b.estado === 'E' && b.bajaEstado !== 'T';
  }

  /** Anulación interna (SUNAT nunca la aceptó) o baja ante SUNAT (ya la aceptó). */
  protected sePuedeAnular(b: BoletaSunat): boolean {
    return this.sePuedeEnviar(b) || this.requiereBaja(b);
  }

  /** Hay un ticket por consultar: del resumen de la boleta o de su baja. */
  protected sePuedeConsultar(b: BoletaSunat): boolean {
    return b.estado === 'T' || this.bajaEnProceso(b);
  }

  /** Solo las boletas (03) no anuladas tienen representación impresa. */
  protected sePuedeImprimir(b: BoletaSunat): boolean {
    return !b.anulada && b.codigo === '03';
  }

  protected imprimir(b: BoletaSunat): void {
    this.impresionVenta.set(b);
    this.impresionAbierta.set(true);
  }

  protected puedeBajarCdr(b: BoletaSunat): boolean {
    return b.estado === 'E' || b.estado === 'R';
  }

  protected urlXml(b: BoletaSunat): string | null {
    return b.idResumen === null ? null : this.sunat.urlXmlResumen(b.idResumen);
  }

  /** XML firmado del resumen de baja (existe desde que se envió la baja). */
  protected urlXmlBaja(b: BoletaSunat): string | null {
    return b.idResumenBaja === null ? null : this.sunat.urlXmlResumen(b.idResumenBaja);
  }

  /** CDR de la baja: solo cuando SUNAT ya respondió (aceptada o rechazada). */
  protected urlCdrBaja(b: BoletaSunat): string | null {
    return b.idResumenBaja !== null && (b.bajaEstado === 'E' || b.bajaEstado === 'R')
      ? this.sunat.urlCdrResumen(b.idResumenBaja)
      : null;
  }

  protected urlCdr(b: BoletaSunat): string {
    return this.sunat.urlCdrBoleta(b.idVenta);
  }

  protected textoAyuda(b: BoletaSunat): string {
    if (b.anulada) return 'La venta está anulada: no se envía a SUNAT.';
    if (this.bajaEnProceso(b)) return 'La baja ya se envió a SUNAT; falta consultar el ticket. La venta se anula y el stock vuelve cuando SUNAT la acepte.';
    if (b.estado === 'E' && b.bajaEstado === 'R') {
      return `SUNAT rechazó la baja (${b.bajaMensaje ?? 'sin detalle'}). La boleta sigue aceptada; puede pedir la baja de nuevo.`;
    }
    switch (b.estado) {
      case 'P':
        return 'Se enviará con el próximo envío a SUNAT.';
      case 'T':
        return 'SUNAT ya recibió el resumen; falta pedir el resultado.';
      case 'E':
        return 'Aceptada por SUNAT: para anularla se envía la baja a SUNAT; la venta se anula cuando SUNAT la acepte.';
      default:
        return 'Corrige la causa y vuelve a enviar: la boleta entra en un resumen nuevo.';
    }
  }

  protected total(grupos: GrupoEnvio[]): number {
    return grupos.reduce((s, g) => s + g.total, 0);
  }

  protected cantidad(grupos: GrupoEnvio[]): number {
    return grupos.reduce((s, g) => s + g.idVentas.length, 0);
  }

  // ---------- filtros ----------

  protected cambiarDesde(valor: string): void {
    this.desde.set(valor);
    void this.cargar();
  }

  protected cambiarHasta(valor: string): void {
    this.hasta.set(valor);
    void this.cargar();
  }

  protected cambiarFilas(valor: string): void {
    this.filasPorPagina.set(Number(valor));
  }

  protected elegirEstado(estado: FiltroEstado): void {
    this.filtroEstado.set(this.filtroEstado() === estado ? '' : estado);
  }

  protected seleccionar(b: BoletaSunat): void {
    this.seleccionId.set(this.seleccionId() === b.idVenta ? null : b.idVenta);
  }

  protected refrescar(): void {
    void this.cargar();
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

    void this.cargarRecientes();

    const numero = ++this.peticion;
    this.cargando.set(true);
    try {
      const datos = await this.sunat.listar(desde, hasta);
      if (numero === this.peticion) this.boletas.set(datos);
    } catch (e) {
      if (numero === this.peticion) {
        this.boletas.set([]);
        this.error.set(this.mensajeDe(e, 'No se pudo cargar el listado. Intente nuevamente.'));
      }
    } finally {
      if (numero === this.peticion) this.cargando.set(false);
    }
  }

  /** Boletas de los últimos días del plazo, sin importar el rango elegido. Si falla, el aviso simplemente no se muestra. */
  private async cargarRecientes(): Promise<void> {
    const antes = new Date();
    antes.setDate(antes.getDate() - DIAS_PLAZO_SUNAT - 1);
    try {
      this.recientes.set(await this.sunat.listar(aTexto(antes), aTexto(new Date())));
    } catch {
      this.recientes.set([]);
    }
  }

  // ---------- enviar ----------

  /** Un resumen por boleta (cada una con su propio XML, ticket y CDR), en orden de fecha y número. */
  private agrupar(lista: BoletaSunat[]): GrupoEnvio[] {
    return [...lista]
      .sort((a, b) => a.fechaEmision.localeCompare(b.fechaEmision) || a.serie.localeCompare(b.serie) || a.numero - b.numero)
      .map((b) => ({ fecha: b.fechaEmision, numero: `${b.serie}-${b.numero}`, idVentas: [b.idVenta], total: b.total }));
  }

  protected pedirEnvioTodas(): void {
    const grupos = this.agrupar(this.enviables());
    if (grupos.length) this.envioPendiente.set(grupos);
  }

  protected pedirEnvioUna(b: BoletaSunat): void {
    this.envioPendiente.set(this.agrupar([b]));
  }

  protected cancelarEnvio(): void {
    this.envioPendiente.set(null);
  }

  protected async confirmarEnvio(): Promise<void> {
    const grupos = this.envioPendiente();
    if (!grupos) return;

    this.procesando.set(true);
    const lineas: LineaResultado[] = [];
    for (const g of grupos) {
      try {
        const r = await this.sunat.enviarResumen(g.fecha, g.idVentas);
        lineas.push({ ok: true, texto: `${g.numero}: enviada (${r.nombreArchivo}, ticket ${r.ticket}). Falta consultar el resultado.` });
      } catch (e) {
        lineas.push({ ok: false, texto: `${g.numero}: ${this.mensajeDe(e, 'No se pudo enviar.')}` });
      }
    }
    this.procesando.set(false);
    this.envioPendiente.set(null);
    this.resultado.set({ titulo: 'Envío a SUNAT', lineas });
    await this.cargar();
  }

  // ---------- anular ----------

  protected pedirAnulacion(b: BoletaSunat): void {
    this.motivoElegido.set('');
    this.motivoDetalle.set('');
    this.errorAnulacion.set('');
    this.anulacion.set(b);
  }

  protected cancelarAnulacion(): void {
    if (!this.anulando()) this.anulacion.set(null);
  }

  protected textoStock(b: BoletaSunat): string {
    return this.requiereBaja(b)
      ? 'Se envía la baja a SUNAT. El stock se devuelve cuando SUNAT acepte la baja.'
      : 'Al anular se devuelve el stock de los productos de esta venta.';
  }

  protected avisoAnulacion(b: BoletaSunat): string {
    if (this.requiereBaja(b)) {
      return 'SUNAT ya aceptó esta boleta: se le comunicará la baja (ambiente BETA). Hasta que la acepte, la venta sigue vigente.';
    }
    return b.estado === 'R' || b.estado === 'X'
      ? 'SUNAT no aceptó esta boleta: no tiene validez, solo se anula en tu sistema.'
      : 'SUNAT nunca recibió esta boleta: solo se anula en tu sistema, no hay nada que informar.';
  }

  protected async confirmarAnulacion(): Promise<void> {
    const b = this.anulacion();
    if (!b) return;

    const elegido = this.motivoElegido();
    const detalle = this.motivoDetalle().trim();
    if (!elegido) {
      this.errorAnulacion.set('Seleccione el motivo de la anulación.');
      return;
    }
    if (elegido === 'Otro' && detalle.length < 5) {
      this.errorAnulacion.set('Escriba el detalle del motivo (mínimo 5 letras).');
      return;
    }

    this.errorAnulacion.set('');
    this.anulando.set(true);
    const numero = `${b.serie}-${b.numero}`;
    try {
      if (this.requiereBaja(b)) {
        const r = await this.sunat.darBaja(b.idVenta, elegido === 'Otro' ? detalle : elegido, this.auth.usuario()?.dni ?? null);
        this.anulacion.set(null);
        this.resultado.set({
          titulo: 'Baja en SUNAT',
          lineas: [{ ok: true, texto: `${numero}: baja enviada (${r.nombreArchivo}, ticket ${r.ticket}). Consulte el ticket: la venta se anula y el stock vuelve cuando SUNAT la acepte.` }],
        });
        await this.cargar();
        return;
      }
      await this.ventas.anular(b.idVenta, elegido === 'Otro' ? detalle : elegido, this.auth.usuario()?.dni ?? null);
      this.anulacion.set(null);
      this.resultado.set({
        titulo: 'Anular venta',
        lineas: [{ ok: true, texto: `${numero} anulada. El stock fue devuelto y la boleta ya no se enviará a SUNAT.` }],
      });
      await this.cargar();
    } catch (e) {
      this.errorAnulacion.set(this.mensajeDe(e, 'No se pudo anular la venta. Intente nuevamente.'));
    } finally {
      this.anulando.set(false);
    }
  }

  // ---------- consultar ----------

  protected consultarEnProceso(): Promise<void> {
    return this.consultar(this.resumenesEnProceso());
  }

  protected consultarUna(b: BoletaSunat): Promise<void> {
    const id = this.bajaEnProceso(b) ? b.idResumenBaja : b.idResumen;
    return id === null ? Promise.resolve() : this.consultar([id]);
  }

  private async consultar(ids: number[]): Promise<void> {
    if (!ids.length) return;

    this.procesando.set(true);
    const lineas: LineaResultado[] = [];
    for (const id of ids) {
      try {
        const r = await this.sunat.consultarResumen(id);
        const texto = r.estado === 'T' ? (r.mensajeRespuesta ?? 'Sigue en proceso.') : (r.mensajeRespuesta ?? '');
        const baja = r.tipo === 'B' ? (r.estado === 'E' ? ' La venta fue anulada y el stock devuelto.' : r.estado === 'R' ? ' La boleta sigue aceptada.' : '') : '';
        lineas.push({ ok: r.estado !== 'R' && r.estado !== 'X', texto: `${r.nombreArchivo}: ${baja && !/[.!]$/.test(texto) ? texto + '.' : texto}${baja}` });
      } catch (e) {
        lineas.push({ ok: false, texto: `Resumen ${id}: ${this.mensajeDe(e, 'No se pudo consultar.')}` });
      }
    }
    this.procesando.set(false);
    this.resultado.set({ titulo: 'Consulta a SUNAT', lineas });
    await this.cargar();
  }

  protected aceptarResultado(): void {
    this.resultado.set(null);
  }

  private mensajeDe(e: unknown, porDefecto: string): string {
    return (e instanceof HttpErrorResponse ? e.error?.mensaje : null) ?? porDefecto;
  }
}

