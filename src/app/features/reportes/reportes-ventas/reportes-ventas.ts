import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { Categoria, CategoriaService } from '../../../core/categoria.service';
import { PermisosService, UsuarioLista } from '../../../core/permisos.service';
import {
  FormatoReporte,
  ParamsReporte,
  ReporteService,
  ReporteTabla,
  hoyLima,
  inicioDeMes,
} from '../../../core/reporte.service';
import { FiltrosReporte } from '../../../shared/filtros-reporte/filtros-reporte';
import { HojaReporte } from '../../../shared/hoja-reporte/hoja-reporte';

type FiltroExtra = 'categoria' | 'usuario' | 'agrupar' | 'nivel';

/** Un reporte del grupo Ventas y utilidad (el nombre es el que entiende el backend). */
interface DefReporte {
  nombre: string;
  etiqueta: string;
  extras: FiltroExtra[];
}

const REPORTES: DefReporte[] = [
  { nombre: 'ventas-por-producto', etiqueta: 'Ventas por producto y talla', extras: ['categoria', 'usuario'] },
  { nombre: 'ventas-por-medio-pago', etiqueta: 'Ventas por medio de pago', extras: [] },
  { nombre: 'ventas-por-periodo', etiqueta: 'Ventas por día o por mes', extras: ['agrupar'] },
  { nombre: 'ventas-por-usuario', etiqueta: 'Ventas por usuario', extras: [] },
  { nombre: 'ventas-por-cliente', etiqueta: 'Ventas por cliente', extras: [] },
  { nombre: 'ventas-por-categoria', etiqueta: 'Ventas por categoría y material', extras: [] },
  { nombre: 'ventas-anuladas', etiqueta: 'Ventas anuladas', extras: [] },
  { nombre: 'margen-utilidad', etiqueta: 'Margen y utilidad', extras: ['nivel'] },
];

/**
 * Reportes de Ventas y utilidad (menú J02). Una sola pantalla: se elige el reporte, el rango y los filtros
 * propios, y se ve la hoja tal como saldrá en el PDF. Excel y PDF los genera el backend con la MISMA consulta.
 */
@Component({
  selector: 'app-reportes-ventas',
  imports: [RouterLink, FiltrosReporte, HojaReporte],
  templateUrl: './reportes-ventas.html',
  styleUrl: './reportes-ventas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportesVentas implements OnInit {
  private readonly servicio = inject(ReporteService);
  private readonly auth = inject(AuthService);
  private readonly categoriaServicio = inject(CategoriaService);
  private readonly permisosServicio = inject(PermisosService);

  protected readonly reportes = REPORTES;

  // ---- Filtros ----
  protected readonly reporte = signal(REPORTES[0].nombre);
  protected readonly desde = signal(inicioDeMes(hoyLima()));
  protected readonly hasta = signal(hoyLima());
  protected readonly idCategoria = signal('');
  protected readonly codUsuario = signal('');
  protected readonly agrupar = signal<'D' | 'M'>('D');
  protected readonly nivel = signal<'P' | 'T'>('P');

  protected readonly categorias = signal<Categoria[]>([]);
  protected readonly usuarios = signal<UsuarioLista[]>([]);

  // ---- Estado ----
  protected readonly cargando = signal(false);
  protected readonly error = signal('');
  protected readonly tabla = signal<ReporteTabla | null>(null);

  /** Parámetros de la última consulta: Excel y PDF descargan exactamente lo que se ve, no lo que se está editando. */
  private ultimaConsulta: ParamsReporte | null = null;

  // ---- Encabezado de la hoja (la empresa la carga el componente de la hoja) ----
  protected readonly emision = signal('');

  protected readonly def = computed(() => REPORTES.find((r) => r.nombre === this.reporte()) ?? REPORTES[0]);
  protected readonly emitidoPor = computed(() => this.auth.usuario()?.nombre ?? '');

  ngOnInit(): void {
    // Los combos y el encabezado son un lujo: si alguno falla, el reporte igual funciona.
    void this.categoriaServicio.listar().then((c) => this.categorias.set(c.filter((x) => x.estado === '1'))).catch(() => undefined);
    void this.permisosServicio.listarUsuarios().then((u) => this.usuarios.set(u)).catch(() => undefined);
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

  /** Parámetros de la pantalla tal como están ahora. */
  private parametros(): ParamsReporte {
    const p: ParamsReporte = { desde: this.desde(), hasta: this.hasta() };
    if (this.tiene('categoria')) p['idCategoria'] = this.idCategoria();
    if (this.tiene('usuario')) p['codUsuario'] = this.codUsuario();
    if (this.tiene('agrupar')) p['agrupar'] = this.agrupar();
    if (this.tiene('nivel')) p['nivel'] = this.nivel();
    return p;
  }

  protected async consultar(): Promise<void> {
    if (this.cargando()) return;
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
      const base = `${t.nombre}_${String(this.ultimaConsulta['desde']).replaceAll('-', '')}_${String(this.ultimaConsulta['hasta']).replaceAll('-', '')}`;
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
