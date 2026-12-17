import { HttpErrorResponse } from '@angular/common/http';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { CajaActual, CajaHistorial, CajaMovimiento, CajaService, CajaVentaMedioPago, fechaCajaVencida } from '../../../core/caja.service';
import { TIPO_PAGO_EFECTIVO, TipoPago, TipoPagoService } from '../../../core/tipo-pago.service';

/** Máximos que acepta el backend (los mismos de los casos de uso). */
const MAX_CONCEPTO = 150;
const MAX_MOTIVO = 250;
const MAX_OBSERVACION = 250;

/** Días hacia atrás para buscar el último cierre cuando no hay caja abierta. */
const DIAS_ULTIMO_CIERRE = 30;

type Ventana = 'abrir' | 'movimiento' | 'anular' | 'medio' | 'cerrar' | null;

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
  selector: 'app-caja-dia',
  imports: [RouterLink, DecimalPipe],
  templateUrl: './caja-dia.html',
  styleUrl: './caja-dia.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CajaDia {
  private readonly cajaService = inject(CajaService);
  private readonly auth = inject(AuthService);
  private readonly tipoPagoService = inject(TipoPagoService);

  /** Medios de pago habilitados (para el selector de ingresos y egresos). */
  protected readonly tiposPago = signal<TipoPago[]>([]);
  protected readonly efectivo = TIPO_PAGO_EFECTIVO;

  protected readonly maxConcepto = MAX_CONCEPTO;
  protected readonly maxMotivo = MAX_MOTIVO;
  protected readonly maxObservacion = MAX_OBSERVACION;

  protected readonly caja = signal<CajaActual | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal('');
  /** Último cierre (solo se muestra cuando no hay caja abierta). */
  protected readonly ultimoCierre = signal<CajaHistorial | null>(null);
  /** Mensaje de lo último que se hizo (por ejemplo, el resultado del cierre). */
  protected readonly mensajeOk = signal('');

  protected readonly resumen = computed(() => this.caja()?.resumen ?? null);

  /** Fecha (dd/MM/yyyy) de la caja abierta si es de un día anterior a hoy: se olvidó cerrarla. */
  protected readonly cajaVencida = computed(() => (this.caja()?.abierta ? fechaCajaVencida(this.resumen()?.fechaApertura) : null));

  // ---------- ventanas ----------
  protected readonly ventana = signal<Ventana>(null);
  protected readonly procesando = signal(false);
  protected readonly errorVentana = signal('');

  // abrir caja
  protected readonly montoInicial = signal('');

  // ingreso / egreso
  protected readonly movTipo = signal<'I' | 'E'>('E');
  protected readonly movMonto = signal('');
  protected readonly movConcepto = signal('');
  protected readonly movMedio = signal(TIPO_PAGO_EFECTIVO);

  // corregir el medio de un movimiento
  protected readonly movimientoMedio = signal<CajaMovimiento | null>(null);
  protected readonly medioNuevo = signal(TIPO_PAGO_EFECTIVO);

  // anular movimiento
  protected readonly movimientoAnular = signal<CajaMovimiento | null>(null);
  protected readonly motivoAnular = signal('');

  // cerrar caja
  protected readonly contado = signal('');
  protected readonly observacion = signal('');

  /** Diferencia entre lo contado y lo esperado (null mientras no se escriba el efectivo contado). */
  protected readonly diferencia = computed(() => {
    const contado = aMonto(this.contado());
    const r = this.resumen();
    return contado === null || !r ? null : redondear(contado - r.efectivoEsperado);
  });

  constructor() {
    void this.cargar();
    // Si falla, el selector queda solo con "Efectivo" (el backend asume efectivo si no llega medio).
    this.tipoPagoService
      .listarHabilitados()
      .then((lista) => this.tiposPago.set(lista))
      .catch(() => this.tiposPago.set([]));
  }

  // ---------- helpers de la vista ----------

  /** Neto de un medio de pago: ventas + ingresos − egresos. */
  protected neto(m: CajaVentaMedioPago): number {
    return m.total + m.ingresos - m.egresos;
  }

  protected netoTotal(lista: CajaVentaMedioPago[]): number {
    return lista.reduce((suma, m) => suma + this.neto(m), 0);
  }

  protected hora(iso: string | null): string {
    return (iso && /T(\d{2}:\d{2})/.exec(iso)?.[1]) || '—';
  }

  protected fechaHora(iso: string | null): string {
    const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
    return m ? `${m[3]}/${m[2]}/${m[1]} ${this.hora(iso)}` : '—';
  }

  // ---------- carga ----------

  protected refrescar(): void {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set('');
    try {
      const actual = await this.cajaService.actual();
      this.caja.set(actual);
      if (actual.abierta) {
        this.ultimoCierre.set(null);
      } else {
        await this.cargarUltimoCierre();
      }
    } catch (e) {
      this.caja.set(null);
      this.error.set(this.mensajeDe(e, 'No se pudo cargar la caja. Intente nuevamente.'));
    } finally {
      this.cargando.set(false);
    }
  }

  /** Último cierre de los últimos días; si falla, simplemente no se muestra. */
  private async cargarUltimoCierre(): Promise<void> {
    const antes = new Date();
    antes.setDate(antes.getDate() - DIAS_ULTIMO_CIERRE);
    try {
      const lista = await this.cajaService.historial(aTexto(antes), aTexto(new Date()));
      this.ultimoCierre.set(lista.find((c) => c.estado === 'C') ?? null);
    } catch {
      this.ultimoCierre.set(null);
    }
  }

  // ---------- abrir ----------

  protected pedirApertura(): void {
    this.montoInicial.set('');
    this.errorVentana.set('');
    this.ventana.set('abrir');
  }

  protected async confirmarApertura(): Promise<void> {
    const monto = aMonto(this.montoInicial());
    if (monto === null || monto < 0) {
      this.errorVentana.set('Ingrese el monto inicial (0 o más).');
      return;
    }
    await this.ejecutar(async () => {
      await this.cajaService.abrir(monto, this.auth.usuario()?.dni ?? null);
      this.mensajeOk.set('');
    });
  }

  // ---------- ingreso / egreso ----------

  protected pedirMovimiento(tipo: 'I' | 'E'): void {
    this.movTipo.set(tipo);
    this.movMonto.set('');
    this.movConcepto.set('');
    this.movMedio.set(TIPO_PAGO_EFECTIVO);
    this.errorVentana.set('');
    this.ventana.set('movimiento');
  }

  protected async confirmarMovimiento(): Promise<void> {
    const monto = aMonto(this.movMonto());
    const concepto = this.movConcepto().trim();
    if (monto === null || monto <= 0) {
      this.errorVentana.set('El monto debe ser mayor a cero.');
      return;
    }
    if (!concepto) {
      this.errorVentana.set('Escriba el concepto.');
      return;
    }
    await this.ejecutar(async () => {
      await this.cajaService.registrarMovimiento(this.movTipo(), monto, concepto, this.auth.usuario()?.dni ?? null, this.movMedio());
      this.mensajeOk.set('');
    });
  }

  // ---------- corregir el medio de un movimiento ----------

  protected pedirCambiarMedio(m: CajaMovimiento): void {
    this.movimientoMedio.set(m);
    // Propone otro medio distinto del actual (el primero habilitado que no sea el que ya tiene).
    const otro = this.tiposPago().find((t) => t.codigo !== m.codTipoPago);
    this.medioNuevo.set(otro?.codigo ?? m.codTipoPago);
    this.errorVentana.set('');
    this.ventana.set('medio');
  }

  protected async confirmarCambiarMedio(): Promise<void> {
    const m = this.movimientoMedio();
    if (!m) return;
    if (this.medioNuevo() === m.codTipoPago) {
      this.errorVentana.set('Elija un medio distinto del actual.');
      return;
    }
    await this.ejecutar(async () => {
      await this.cajaService.cambiarMedioMovimiento(m.idMovimiento, this.medioNuevo(), this.auth.usuario()?.dni ?? null);
      this.mensajeOk.set('');
    });
  }

  // ---------- anular movimiento ----------

  protected pedirAnularMovimiento(m: CajaMovimiento): void {
    this.movimientoAnular.set(m);
    this.motivoAnular.set('');
    this.errorVentana.set('');
    this.ventana.set('anular');
  }

  protected async confirmarAnularMovimiento(): Promise<void> {
    const m = this.movimientoAnular();
    const motivo = this.motivoAnular().trim();
    if (!m) return;
    if (!motivo) {
      this.errorVentana.set('Escriba el motivo de la anulación.');
      return;
    }
    await this.ejecutar(async () => {
      await this.cajaService.anularMovimiento(m.idMovimiento, motivo, this.auth.usuario()?.dni ?? null);
      this.mensajeOk.set('');
    });
  }

  // ---------- cerrar ----------

  protected pedirCierre(): void {
    this.contado.set('');
    this.observacion.set('');
    this.errorVentana.set('');
    this.ventana.set('cerrar');
  }

  protected async confirmarCierre(): Promise<void> {
    const r = this.resumen();
    const contado = aMonto(this.contado());
    const dif = this.diferencia();
    if (!r) return;
    if (contado === null || contado < 0) {
      this.errorVentana.set('Ingrese el efectivo contado (0 o más).');
      return;
    }
    if (dif !== null && dif !== 0 && !this.observacion().trim()) {
      this.errorVentana.set('Hay una diferencia: escriba el motivo en la observación.');
      return;
    }
    await this.ejecutar(async () => {
      const c = await this.cajaService.cerrar(r.idCaja, contado, this.observacion().trim(), this.auth.usuario()?.dni ?? null);
      this.mensajeOk.set(
        c.diferencia === 0
          ? 'Caja cerrada: el efectivo cuadra.'
          : `Caja cerrada con una diferencia de S/ ${c.diferencia.toFixed(2)} (${c.diferencia < 0 ? 'falta' : 'sobra'} efectivo).`,
      );
    });
  }

  // ---------- comunes ----------

  protected cerrarVentana(): void {
    if (!this.procesando()) this.ventana.set(null);
  }

  /** Ejecuta la acción de la ventana abierta; si sale bien la cierra y recarga, si no deja el mensaje del servidor. */
  private async ejecutar(accion: () => Promise<void>): Promise<void> {
    this.errorVentana.set('');
    this.procesando.set(true);
    try {
      await accion();
      this.ventana.set(null);
      await this.cargar();
    } catch (e) {
      this.errorVentana.set(this.mensajeDe(e, 'No se pudo completar la operación. Intente nuevamente.'));
    } finally {
      this.procesando.set(false);
    }
  }

  private mensajeDe(e: unknown, porDefecto: string): string {
    return (e instanceof HttpErrorResponse ? e.error?.mensaje : null) ?? porDefecto;
  }
}
