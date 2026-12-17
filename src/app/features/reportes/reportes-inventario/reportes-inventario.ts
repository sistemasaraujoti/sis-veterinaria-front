import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { Categoria, CategoriaService } from '../../../core/categoria.service';
import { ProductoDetalle, ProductoLista, ProductoService } from '../../../core/producto.service';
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

type FiltroExtra = 'situacion' | 'categoria' | 'nivel' | 'dias' | 'producto';

/** Un reporte del grupo Inventario (el nombre es el que entiende el backend). */
interface DefReporte {
  nombre: string;
  etiqueta: string;
  /** Si lleva rango de fechas (los de stock son una foto de hoy). */
  fechas: boolean;
  extras: FiltroExtra[];
}

const REPORTES: DefReporte[] = [
  { nombre: 'stock-bajo', etiqueta: 'Stock bajo o agotado', fechas: false, extras: ['situacion', 'categoria'] },
  { nombre: 'stock-valorizado', etiqueta: 'Stock valorizado', fechas: false, extras: ['nivel', 'categoria'] },
  { nombre: 'sin-movimiento', etiqueta: 'Productos sin ventas (mercadería parada)', fechas: false, extras: ['dias'] },
  { nombre: 'movimientos-por-origen', etiqueta: 'Movimientos de stock por origen', fechas: true, extras: [] },
  { nombre: 'kardex', etiqueta: 'Kardex de un producto', fechas: true, extras: ['producto'] },
];

/**
 * Reportes de Inventario (menú J03). Misma mecánica que Reportes de Ventas: se elige el reporte y sus filtros,
 * se ve la hoja tal como saldrá en el PDF, y Excel/PDF los genera el backend con la MISMA consulta.
 */
@Component({
  selector: 'app-reportes-inventario',
  imports: [RouterLink, FiltrosReporte, HojaReporte],
  templateUrl: './reportes-inventario.html',
  styleUrl: './reportes-inventario.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportesInventario implements OnInit, OnDestroy {
  private readonly servicio = inject(ReporteService);
  private readonly auth = inject(AuthService);
  private readonly categoriaServicio = inject(CategoriaService);
  private readonly productoServicio = inject(ProductoService);

  protected readonly reportes = REPORTES;

  // ---- Filtros ----
  protected readonly reporte = signal(REPORTES[0].nombre);
  protected readonly desde = signal(inicioDeMes(hoyLima()));
  protected readonly hasta = signal(hoyLima());
  protected readonly idCategoria = signal('');
  protected readonly situacion = signal<'T' | 'A' | 'B'>('T');
  protected readonly nivel = signal<'P' | 'T'>('P');
  protected readonly dias = signal(60);
  protected readonly categorias = signal<Categoria[]>([]);

  // ---- Selector de producto (kardex) ----
  protected readonly textoProducto = signal('');
  protected readonly sugerencias = signal<ProductoLista[]>([]);
  protected readonly productoElegido = signal<{ id: string; nombre: string } | null>(null);
  protected readonly detalle = signal<ProductoDetalle[]>([]);
  protected readonly idMaterial = signal('');
  protected readonly idTalla = signal('');
  private temporizador: ReturnType<typeof setTimeout> | undefined;

  /** Materiales y tallas del producto elegido (sin repetir). */
  protected readonly materiales = computed(() => {
    const vistos = new Map<string, string>();
    for (const d of this.detalle()) vistos.set(d.idMaterial, d.material ?? d.idMaterial);
    return [...vistos].map(([id, nombre]) => ({ id, nombre }));
  });
  protected readonly tallas = computed(() => {
    const vistos = new Map<string, string>();
    for (const d of this.detalle()) {
      if (this.idMaterial() && d.idMaterial !== this.idMaterial()) continue;
      vistos.set(d.idTalla, d.talla ?? d.idTalla);
    }
    return [...vistos].map(([id, nombre]) => ({ id, nombre }));
  });

  // ---- Estado ----
  protected readonly cargando = signal(false);
  protected readonly error = signal('');
  protected readonly tabla = signal<ReporteTabla | null>(null);
  protected readonly emision = signal('');

  /** Parámetros de la última consulta: Excel y PDF descargan exactamente lo que se ve, no lo que se está editando. */
  private ultimaConsulta: ParamsReporte | null = null;

  protected readonly def = computed(() => REPORTES.find((r) => r.nombre === this.reporte()) ?? REPORTES[0]);
  protected readonly emitidoPor = computed(() => this.auth.usuario()?.nombre ?? '');

  ngOnInit(): void {
    void this.categoriaServicio.listar().then((c) => this.categorias.set(c.filter((x) => x.estado === '1'))).catch(() => undefined);
  }

  ngOnDestroy(): void {
    clearTimeout(this.temporizador);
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

  // ---- Selector de producto ----
  protected escribirProducto(texto: string): void {
    this.textoProducto.set(texto);
    // Si cambia el texto se descarta la elección anterior.
    if (this.productoElegido()) this.limpiarProducto(false);
    clearTimeout(this.temporizador);
    if (texto.trim().length < 2) {
      this.sugerencias.set([]);
      return;
    }
    this.temporizador = setTimeout(() => {
      void this.productoServicio
        .buscar(texto.trim(), 30)
        .then((lista) => {
          // El servidor puede devolver una fila por material: se deja una por código.
          const unicos = new Map<string, ProductoLista>();
          for (const p of lista) if (!unicos.has(p.idProducto)) unicos.set(p.idProducto, p);
          this.sugerencias.set([...unicos.values()].slice(0, 10));
        })
        .catch(() => this.sugerencias.set([]));
    }, 250);
  }

  protected async elegirProducto(p: ProductoLista): Promise<void> {
    const nombre = p.descripcion ?? p.idProducto;
    this.productoElegido.set({ id: p.idProducto, nombre });
    this.textoProducto.set(`${p.idProducto} · ${nombre}`);
    this.sugerencias.set([]);
    this.idMaterial.set('');
    this.idTalla.set('');
    try {
      this.detalle.set(await this.productoServicio.listarDetalle(p.idProducto));
    } catch {
      this.detalle.set([]); // sin combos de material/talla: el kardex sale de todo el producto
    }
  }

  protected limpiarProducto(borrarTexto = true): void {
    this.productoElegido.set(null);
    this.detalle.set([]);
    this.idMaterial.set('');
    this.idTalla.set('');
    this.sugerencias.set([]);
    if (borrarTexto) this.textoProducto.set('');
  }

  protected elegirMaterial(valor: string): void {
    this.idMaterial.set(valor);
    // La talla elegida puede no existir en el material nuevo.
    if (this.idTalla() && !this.tallas().some((t) => t.id === this.idTalla())) this.idTalla.set('');
  }

  protected cambiarDias(valor: string): void {
    const n = Math.trunc(Number(valor));
    this.dias.set(Number.isFinite(n) ? n : 0);
  }

  /** Parámetros de la pantalla tal como están ahora. */
  private parametros(): ParamsReporte {
    const p: ParamsReporte = {};
    if (this.def().fechas) {
      p['desde'] = this.desde();
      p['hasta'] = this.hasta();
    }
    if (this.tiene('situacion')) p['filtro'] = this.situacion();
    if (this.tiene('categoria')) p['idCategoria'] = this.idCategoria();
    if (this.tiene('nivel')) p['nivel'] = this.nivel();
    if (this.tiene('dias')) p['dias'] = this.dias();
    if (this.tiene('producto')) {
      p['idProducto'] = this.productoElegido()?.id;
      p['idMaterial'] = this.idMaterial();
      p['idTalla'] = this.idTalla();
    }
    return p;
  }

  protected async consultar(): Promise<void> {
    if (this.cargando()) return;
    if (this.tiene('producto') && !this.productoElegido()) {
      this.error.set('Busque y elija un producto para ver su kardex.');
      return;
    }
    if (this.tiene('dias') && (this.dias() < 1 || this.dias() > 3650)) {
      this.error.set('Los días sin ventas deben estar entre 1 y 3650.');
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
      const d = this.ultimaConsulta['desde'];
      const h = this.ultimaConsulta['hasta'];
      const sufijo = d && h ? `${String(d).replaceAll('-', '')}_${String(h).replaceAll('-', '')}` : hoyLima().replaceAll('-', '');
      await this.servicio.descargar(this.reporte(), params, formato, `${t.nombre}_${sufijo}`);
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
