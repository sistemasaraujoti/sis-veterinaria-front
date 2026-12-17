import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { CajaHistorial, CajaService } from '../../../core/caja.service';
import { PermisosService, UsuarioLista } from '../../../core/permisos.service';
import {
  FormatoReporte,
  ParamsReporte,
  ReporteService,
  ReporteTabla,
  hoyLima,
  inicioDeMes,
} from '../../../core/reporte.service';
import { TipoPago, TipoPagoService } from '../../../core/tipo-pago.service';
import { FiltrosReporte } from '../../../shared/filtros-reporte/filtros-reporte';
import { HojaReporte } from '../../../shared/hoja-reporte/hoja-reporte';

type FiltroExtra = 'usuario' | 'soloDiferencias' | 'tipo' | 'medio' | 'caja';

/** Un reporte del grupo Caja (el nombre es el que entiende el backend). */
interface DefReporte {
  nombre: string;
  etiqueta: string;
  extras: FiltroExtra[];
}

const REPORTES: DefReporte[] = [
  { nombre: 'caja-cierres', etiqueta: 'Cierres de caja y diferencias', extras: ['usuario', 'soloDiferencias'] },
  { nombre: 'caja-por-medio', etiqueta: 'Caja por medio de pago', extras: [] },
  { nombre: 'caja-movimientos', etiqueta: 'Ingresos y egresos de caja', extras: ['tipo', 'medio'] },
  { nombre: 'caja-mensual', etiqueta: 'Resumen mensual de caja', extras: [] },
  { nombre: 'caja-detalle', etiqueta: 'Detalle de una caja (imprimible)', extras: ['caja'] },
  { nombre: 'cambios-prenda', etiqueta: 'Cambios de prenda', extras: [] },
];

/**
 * Reportes de Caja (menú J04). Una sola pantalla: se elige el reporte, el rango y los filtros propios, y se ve
 * la hoja tal como saldrá en el PDF. Excel y PDF los genera el backend con la MISMA consulta.
 * La fecha de cada caja es la de su apertura.
 */
@Component({
  selector: 'app-reportes-caja',
  imports: [RouterLink, FiltrosReporte, HojaReporte],
  templateUrl: './reportes-caja.html',
  styleUrl: './reportes-caja.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportesCaja implements OnInit {
  private readonly servicio = inject(ReporteService);
  private readonly auth = inject(AuthService);
  private readonly permisosServicio = inject(PermisosService);
  private readonly tipoPagoServicio = inject(TipoPagoService);
  private readonly cajaServicio = inject(CajaService);

  protected readonly reportes = REPORTES;

  /** Cajas del rango de fechas, para elegir una en el detalle. */
  protected readonly cajas = signal<CajaHistorial[]>([]);
  protected readonly idCaja = signal('');
  private peticionCajas = 0;

  constructor() {
    // El detalle se pide por caja: las fechas solo sirven para listar las cajas entre las que elegir.
    effect(() => {
      const d = this.desde();
      const h = this.hasta();
      if (this.reporte() !== 'caja-detalle') return;
      untracked(() => void this.cargarCajas(d, h));
    });
  }

  private async cargarCajas(desde: string, hasta: string): Promise<void> {
    const numero = ++this.peticionCajas;
    try {
      const lista = await this.cajaServicio.historial(desde, hasta);
      if (numero !== this.peticionCajas) return;
      this.cajas.set(lista);
      // Si la caja elegida ya no está en el rango, se limpia la elección.
      if (!lista.some((c) => String(c.idCaja) === this.idCaja())) this.idCaja.set('');
    } catch {
      if (numero === this.peticionCajas) this.cajas.set([]);
    }
  }

  /** "N° 12 · 05/11/2026 09:00 · Cerrada · Juan Araujo". */
  protected etiquetaCaja(c: CajaHistorial): string {
    const f = c.fechaApertura; // AAAA-MM-DDTHH:mm...
    const fecha = f.length >= 16 ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)} ${f.slice(11, 16)}` : f;
    return `N° ${c.idCaja} · ${fecha} · ${c.estado === 'A' ? 'Abierta' : 'Cerrada'} · ${c.usuarioApertura}`;
  }

  // ---- Filtros ----
  protected readonly reporte = signal(REPORTES[0].nombre);
  protected readonly desde = signal(inicioDeMes(hoyLima()));
  protected readonly hasta = signal(hoyLima());
  protected readonly codUsuario = signal('');
  protected readonly soloDiferencias = signal(false);
  protected readonly tipo = signal<'' | 'I' | 'E'>('');
  protected readonly codTipoPago = signal('');

  protected readonly usuarios = signal<UsuarioLista[]>([]);
  protected readonly medios = signal<TipoPago[]>([]);

  // ---- Estado ----
  protected readonly cargando = signal(false);
  protected readonly error = signal('');
  protected readonly tabla = signal<ReporteTabla | null>(null);

  /** Parámetros de la última consulta: Excel y PDF descargan exactamente lo que se ve, no lo que se está editando. */
  private ultimaConsulta: ParamsReporte | null = null;

  protected readonly emision = signal('');

  protected readonly def = computed(() => REPORTES.find((r) => r.nombre === this.reporte()) ?? REPORTES[0]);
  protected readonly emitidoPor = computed(() => this.auth.usuario()?.nombre ?? '');

  ngOnInit(): void {
    // Los combos son un lujo: si alguno falla, el reporte igual funciona.
    void this.permisosServicio.listarUsuarios().then((u) => this.usuarios.set(u)).catch(() => undefined);
    void this.tipoPagoServicio.listarHabilitados().then((m) => this.medios.set(m)).catch(() => undefined);
  }

  protected elegirReporte(nombre: string): void {
    this.reporte.set(nombre);
    this.tabla.set(null);
    this.error.set('');
    this.ultimaConsulta = null;
  }

  protected tiene(extra: FiltroExtra): boolean {
    return this.def().extras.includes(extra);
  }

  /** Parámetros de la pantalla tal como están ahora (solo los que aplican al reporte elegido). */
  private parametros(): ParamsReporte {
    // El detalle es de UNA caja y no usa fechas.
    if (this.tiene('caja')) return { idCaja: this.idCaja() };
    const p: ParamsReporte = { desde: this.desde(), hasta: this.hasta() };
    if (this.tiene('usuario')) p['codUsuario'] = this.codUsuario();
    if (this.tiene('soloDiferencias') && this.soloDiferencias()) p['soloDiferencias'] = true;
    if (this.tiene('tipo')) p['tipo'] = this.tipo();
    if (this.tiene('medio')) p['codTipoPago'] = this.codTipoPago();
    return p;
  }

  protected async consultar(): Promise<void> {
    if (this.cargando()) return;
    if (this.tiene('caja') && !this.idCaja()) {
      this.error.set('Seleccione la caja del reporte (si no aparece, amplíe el rango de fechas).');
      return;
    }
    const params = this.parametros();
    this.cargando.set(true);
    this.error.set('');
    try {
      this.tabla.set(await this.servicio.consultar(this.reporte(), params));
      this.ultimaConsulta = params;
      this.emision.set(this.ahoraLima());
    } catch (e) {
      this.tabla.set(null);
      this.ultimaConsulta = null;
      this.error.set(this.mensajeDe(e, 'No se pudo generar el reporte. Intente nuevamente.'));
    } finally {
      this.cargando.set(false);
    }
  }

  protected async exportar(formato: FormatoReporte): Promise<void> {
    const t = this.tabla();
    if (!t || !this.ultimaConsulta || this.cargando()) return;
    this.cargando.set(true);
    this.error.set('');
    try {
      const params: ParamsReporte = { ...this.ultimaConsulta, emitidoPor: this.auth.usuario()?.dni };
      const base = this.ultimaConsulta['idCaja']
        ? `${t.nombre}_${this.ultimaConsulta['idCaja']}`
        : `${t.nombre}_${String(this.ultimaConsulta['desde']).replaceAll('-', '')}_${String(this.ultimaConsulta['hasta']).replaceAll('-', '')}`;
      await this.servicio.descargar(this.reporte(), params, formato, base);
    } catch (e) {
      this.error.set(this.mensajeDe(e, 'No se pudo descargar el archivo. Intente nuevamente.'));
    } finally {
      this.cargando.set(false);
    }
  }

  /** dd/MM/yyyy HH:mm en hora de Lima. */
  private ahoraLima(): string {
    const f = new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
    return f.replace(',', '');
  }

  private mensajeDe(e: unknown, porDefecto: string): string {
    return (e instanceof HttpErrorResponse ? e.error?.mensaje : null) ?? porDefecto;
  }
}
