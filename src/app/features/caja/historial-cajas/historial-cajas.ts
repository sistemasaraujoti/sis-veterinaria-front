import { HttpErrorResponse } from '@angular/common/http';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CajaDetalle, CajaHistorial, CajaMovimiento, CajaService, CajaVentaMedioPago } from '../../../core/caja.service';
import { TIPO_PAGO_EFECTIVO } from '../../../core/tipo-pago.service';
import { CampoFecha } from '../../../shared/campo-fecha/campo-fecha';

/** Fecha local en formato AAAA-MM-DD (el que usa el backend). */
function aTexto(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

@Component({
  selector: 'app-historial-cajas',
  imports: [RouterLink, DecimalPipe, CampoFecha],
  templateUrl: './historial-cajas.html',
  styleUrl: './historial-cajas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistorialCajas {
  private readonly cajaService = inject(CajaService);

  /** Rango por defecto: del primer día del mes actual hasta hoy (se filtra siempre en la base de datos). */
  protected readonly desde = signal(aTexto(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  protected readonly hasta = signal(aTexto(new Date()));

  protected readonly cajas = signal<CajaHistorial[]>([]);
  /** Fila de totales del rango; esperado/contado/diferencia suman solo las cajas ya cerradas. */
  protected readonly totales = computed(() => {
    const t = { ventas: 0, efectivo: 0, otros: 0, ingresos: 0, egresos: 0, esperado: 0, contado: 0, diferencia: 0 };
    for (const c of this.cajas()) {
      t.ventas += c.totalVentas;
      t.efectivo += c.ventasEfectivo;      t.ingresos += c.ingresos;
      t.egresos += c.egresos;
      t.otros += c.totalVentas - c.ventasEfectivo;
      if (c.estado === 'C') {
        t.esperado += c.efectivoEsperado;
        t.contado += c.efectivoContado ?? 0;
        t.diferencia += c.diferencia ?? 0;
      }
    }
    return t;
  });
  protected readonly cargando = signal(true);

  // ---------- popup: ventas por medio de pago de una caja ----------
  protected readonly cajaDetalle = signal<CajaHistorial | null>(null);
  protected readonly medios = signal<CajaVentaMedioPago[]>([]);
  protected readonly cargandoMedios = signal(false);
  protected readonly errorMedios = signal('');
  private peticionMedios = 0;

  protected async verMedios(caja: CajaHistorial): Promise<void> {
    this.cajaDetalle.set(caja);
    this.medios.set([]);
    this.errorMedios.set('');
    this.cargandoMedios.set(true);
    const numero = ++this.peticionMedios;
    try {
      const datos = await this.cajaService.ventasPorMedio(caja.idCaja);
      if (numero === this.peticionMedios) this.medios.set(datos);
    } catch {
      if (numero === this.peticionMedios) this.errorMedios.set('No se pudo cargar el detalle. Intente nuevamente.');
    } finally {
      if (numero === this.peticionMedios) this.cargandoMedios.set(false);
    }
  }

  protected cerrarMedios(): void {
    this.peticionMedios++;
    this.cajaDetalle.set(null);
  }

  protected totalMedios(): number {
    return this.medios().reduce((suma, m) => suma + m.total, 0);
  }

  protected cantidadMedios(): number {
    return this.medios().reduce((suma, m) => suma + m.cantidad, 0);
  }

  protected ingresosMedios(): number {
    return this.medios().reduce((suma, m) => suma + m.ingresos, 0);
  }

  protected egresosMedios(): number {
    return this.medios().reduce((suma, m) => suma + m.egresos, 0);
  }

  // ---------- popup: ingresos o egresos de una caja (concepto y hora) ----------
  protected readonly cajaMovs = signal<{ caja: CajaHistorial; tipo: 'I' | 'E' } | null>(null);
  protected readonly movs = signal<CajaMovimiento[]>([]);
  protected readonly cargandoMovs = signal(false);
  protected readonly errorMovs = signal('');
  private peticionMovs = 0;

  protected async verMovimientos(caja: CajaHistorial, tipo: 'I' | 'E'): Promise<void> {
    this.cajaMovs.set({ caja, tipo });
    this.movs.set([]);
    this.errorMovs.set('');
    this.cargandoMovs.set(true);
    const numero = ++this.peticionMovs;
    try {
      const datos = await this.cajaService.movimientos(caja.idCaja);
      if (numero === this.peticionMovs) this.movs.set(datos.filter((m) => m.tipo === tipo));
    } catch {
      if (numero === this.peticionMovs) this.errorMovs.set('No se pudo cargar el detalle. Intente nuevamente.');
    } finally {
      if (numero === this.peticionMovs) this.cargandoMovs.set(false);
    }
  }

  protected cerrarMovs(): void {
    this.peticionMovs++;
    this.cajaMovs.set(null);
  }

  /** Suma en EFECTIVO de los movimientos vigentes del popup (coincide con la cifra de la tabla; los anulados no suman). */
  protected totalMovs(): number {
    return this.movs()
      .filter((m) => m.estado === 'E' && m.codTipoPago === TIPO_PAGO_EFECTIVO)
      .reduce((suma, m) => suma + m.monto, 0);
  }

  /** Suma en medios digitales de los movimientos vigentes del popup (no afectan el cajón). */
  protected totalMovsDigital(): number {
    return this.movs()
      .filter((m) => m.estado === 'E' && m.codTipoPago !== TIPO_PAGO_EFECTIVO)
      .reduce((suma, m) => suma + m.monto, 0);
  }

  // ---------- popup: detalle completo de una caja ----------
  protected readonly cajaVista = signal<CajaHistorial | null>(null);
  protected readonly detalle = signal<CajaDetalle | null>(null);
  protected readonly cargandoDetalle = signal(false);
  protected readonly errorDetalle = signal('');
  private peticionDetalle = 0;

  protected async verDetalle(caja: CajaHistorial): Promise<void> {
    this.cajaVista.set(caja);
    this.detalle.set(null);
    this.errorDetalle.set('');
    this.cargandoDetalle.set(true);
    const numero = ++this.peticionDetalle;
    try {
      const datos = await this.cajaService.detalle(caja.idCaja);
      if (numero === this.peticionDetalle) this.detalle.set(datos);
    } catch {
      if (numero === this.peticionDetalle) this.errorDetalle.set('No se pudo cargar el detalle. Intente nuevamente.');
    } finally {
      if (numero === this.peticionDetalle) this.cargandoDetalle.set(false);
    }
  }

  protected cerrarDetalle(): void {
    this.peticionDetalle++;
    this.cajaVista.set(null);
  }

  /** Devoluciones dentro de la caja (las anuladas después del cierre se muestran aparte). */
  protected devolucionesDentro(): CajaDetalle['devoluciones'] {
    return (this.detalle()?.devoluciones ?? []).filter((d) => !d.despuesCierre);
  }

  protected devolucionesDespues(): CajaDetalle['devoluciones'] {
    return (this.detalle()?.devoluciones ?? []).filter((d) => d.despuesCierre);
  }

  protected readonly error = signal('');

  /** Evita que una respuesta lenta pise a una más reciente al cambiar las fechas rápido. */
  private peticion = 0;

  constructor() {
    void this.cargar();
  }

  // ---------- helpers de la vista ----------

  protected fechaCorta(iso: string | null): string {
    const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
  }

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
    if (!iso) return '—';
    const hora = /T(\d{2}:\d{2})/.exec(iso)?.[1];
    return `${this.fechaCorta(iso)}${hora ? ' ' + hora : ''}`;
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

    const numero = ++this.peticion;
    this.cargando.set(true);
    try {
      const datos = await this.cajaService.historial(desde, hasta);
      if (numero === this.peticion) this.cajas.set(datos);
    } catch (e) {
      if (numero === this.peticion) {
        this.cajas.set([]);
        this.error.set(
          (e instanceof HttpErrorResponse ? e.error?.mensaje : null) ?? 'No se pudo cargar el historial. Intente nuevamente.',
        );
      }
    } finally {
      if (numero === this.peticion) this.cargando.set(false);
    }
  }
}
