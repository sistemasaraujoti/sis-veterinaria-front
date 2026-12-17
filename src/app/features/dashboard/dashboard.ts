import { DecimalPipe } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { Dashboard as DashboardDatos, DashboardFiltros, DashboardService } from '../../core/dashboard.service';
import { ThemeService } from '../../core/theme.service';

// Chart.js se carga global desde angular.json (assets/js/Chart.min.js)
declare const Chart: any;

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const NOMBRES_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Paleta de los circulares: tonos medios que se leen bien con fondo claro y oscuro. */
const PALETA = ['#5b7bff', '#14b8a6', '#f59e0b', '#ec4899', '#a78bfa', '#94a3b8'];

/** Colores de los gráficos según el tema de la aplicación (mismos de styles-dark.scss). */
const TEMAS = {
  light: {
    primario: '#365CF5', anterior: '#cbd5e1', texto: '#8F92A1', rejilla: 'rgba(143, 146, 161, .12)',
    tooltipFondo: '#f3f6f8', tooltipTitulo: '#8F92A1', tooltipTexto: '#171717', borde: '#ffffff',
  },
  dark: {
    primario: '#5b7bff', anterior: '#4a5578', texto: '#97a1c2', rejilla: 'rgba(151, 161, 194, .14)',
    tooltipFondo: '#232a47', tooltipTitulo: '#97a1c2', tooltipTexto: '#f2f4fc', borde: '#151a2d',
  },
} as const;

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, DecimalPipe],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard implements AfterViewInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly servicio = inject(DashboardService);
  private readonly tema = inject(ThemeService);

  private readonly yearlyCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('yearlyChart');
  private readonly salesCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('salesChart');
  private readonly prendasCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('prendasChart');
  private readonly usuariosCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('usuariosChart');

  private yearly: any;
  private sales: any;
  private prendas: any;
  private usuarios: any;
  private listos = false;

  protected readonly datos = signal<DashboardDatos | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal('');

  // Filtros de los selectores
  protected readonly anio = signal<number | null>(null);
  protected readonly periodoUsuario = signal<'M' | 'H' | 'A'>('M');
  protected readonly mesOffset = signal<0 | -1>(0);
  protected readonly estiloPrendas = signal<'plana' | 'separada'>('plana');

  protected readonly esAdmin = computed(() => this.datos() !== null && !this.datos()!.soloPropio);

  /** Años que se pueden elegir: el actual y el anterior. */
  protected readonly anios = computed(() => {
    const a = this.datos()?.anio ?? new Date().getFullYear();
    return [a, a - 1];
  });

  protected readonly totalAnio = computed(() => (this.datos()?.ventasPorMes ?? []).reduce((s, v) => s + v, 0));

  protected readonly nombreMesDias = computed(() => {
    const m = this.datos()?.mesDias;
    if (!m) return '';
    const [y, mm] = m.split('-').map(Number);
    return `${NOMBRES_MES[mm - 1]} ${y}`;
  });

  /** Avance frente al tope del RUS (0 a 100+). */
  protected readonly pctTope = computed(() => {
    const t = this.datos()?.tope;
    return t && t.aplica && t.tope > 0 ? (t.acumulado / t.tope) * 100 : 0;
  });

  protected readonly totalPrendas = computed(() => (this.datos()?.prendas ?? []).reduce((s, p) => s + p.unidades, 0));

  protected readonly colores = PALETA;

  constructor() {
    // Los gráficos siguen el tema claro/oscuro de la aplicación y los datos que llegan.
    effect(() => {
      const d = this.datos();
      this.tema.resolvedTheme();
      this.estiloPrendas();
      if (this.listos) this.actualizarGraficos(d);
    });
  }

  ngAfterViewInit(): void {
    this.yearly = this.crearLineas();
    this.sales = this.crearBarras();
    this.prendas = this.crearCircular(this.prendasCanvas());
    this.usuarios = this.crearCircular(this.usuariosCanvas());
    this.listos = true;
    this.actualizarGraficos(this.datos());
    void this.cargar();
  }

  ngOnDestroy(): void {
    [this.yearly, this.sales, this.prendas, this.usuarios].forEach((c) => c?.destroy());
  }

  // ---------- carga ----------
  protected async cargar(): Promise<void> {
    const dni = this.auth.usuario()?.dni;
    if (!dni) {
      this.error.set('No se pudo identificar al usuario. Vuelva a iniciar sesión.');
      this.cargando.set(false);
      return;
    }
    this.cargando.set(true);
    this.error.set('');
    const filtros: DashboardFiltros = {
      anio: this.anio() ?? undefined,
      periodoUsuario: this.periodoUsuario(),
      mesOffset: this.mesOffset(),
    };
    try {
      const d = await this.servicio.obtener(dni, filtros);
      this.anio.set(d.anio);
      this.datos.set(d);
    } catch {
      this.error.set('No se pudo cargar el panel. Intente nuevamente.');
    } finally {
      this.cargando.set(false);
    }
  }

  protected elegirAnio(valor: string): void {
    this.anio.set(Number(valor));
    void this.cargar();
  }

  protected elegirMesDias(valor: string): void {
    this.mesOffset.set(valor === '-1' ? -1 : 0);
    void this.cargar();
  }

  protected elegirPeriodoUsuario(valor: string): void {
    this.periodoUsuario.set(valor === 'H' || valor === 'A' ? valor : 'M');
    void this.cargar();
  }

  protected elegirEstiloPrendas(valor: string): void {
    this.estiloPrendas.set(valor === 'separada' ? 'separada' : 'plana');
  }

  // ---------- textos de las tarjetas ----------
  protected pctDe(valor: number, total: number): number {
    return total > 0 ? Math.round((valor / total) * 100) : 0;
  }

  protected horaApertura(fecha: string | null | undefined): string {
    const m = fecha ? /T(\d{2}:\d{2})/.exec(fecha) : null;
    return m ? m[1] : '';
  }

  // ---------- gráficos ----------
  private get colorTema() {
    return TEMAS[this.tema.resolvedTheme()];
  }

  private opcionesTooltip() {
    const t = this.colorTema;
    return {
      backgroundColor: t.tooltipFondo,
      titleAlign: 'center',
      bodyAlign: 'center',
      titleColor: t.tooltipTitulo,
      bodyColor: t.tooltipTexto,
      titleFont: { size: 12, weight: 'bold' },
      bodyFont: { size: 14, weight: 'bold' },
      displayColors: false,
      padding: { x: 20, y: 10 },
    };
  }

  private crearLineas(): any {
    const t = this.colorTema;
    return new Chart(this.yearlyCanvas().nativeElement.getContext('2d'), {
      type: 'line',
      data: {
        labels: MESES,
        datasets: [
          {
            label: 'Este año',
            backgroundColor: 'transparent',
            borderColor: t.primario,
            data: [],
            pointBackgroundColor: 'transparent',
            pointHoverBackgroundColor: t.primario,
            pointBorderColor: 'transparent',
            pointHoverBorderColor: t.borde,
            pointHoverBorderWidth: 5,
            borderWidth: 5,
            pointRadius: 8,
            pointHoverRadius: 8,
            cubicInterpolationMode: 'monotone',
            order: 1,
          },
          {
            label: 'Año anterior',
            backgroundColor: 'transparent',
            borderColor: t.anterior,
            data: [],
            pointRadius: 0,
            pointHoverRadius: 0,
            borderWidth: 3,
            cubicInterpolationMode: 'monotone',
            order: 2,
          },
        ],
      },
      options: {
        plugins: {
          tooltip: { ...this.opcionesTooltip(), intersect: false, callbacks: { label: (c: any) => `${c.dataset.label}: S/ ${this.fmt(c.parsed.y)}` } },
          legend: { display: false },
        },
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { beginAtZero: true, grid: { display: false, drawTicks: false }, border: { display: false }, ticks: { padding: 12, color: t.texto } },
          x: { grid: { color: t.rejilla }, border: { display: false }, ticks: { padding: 12, color: t.texto } },
        },
      },
    });
  }

  private crearBarras(): any {
    const t = this.colorTema;
    return new Chart(this.salesCanvas().nativeElement.getContext('2d'), {
      type: 'bar',
      data: {
        labels: [],
        datasets: [{ label: 'Ventas', backgroundColor: t.primario, borderRadius: 30, barThickness: 6, maxBarThickness: 8, data: [] }],
      },
      options: {
        plugins: {
          tooltip: { ...this.opcionesTooltip(), callbacks: { title: (c: any) => `Día ${c[0].label}`, label: (c: any) => `S/ ${this.fmt(c.parsed.y)}` } },
          legend: { display: false },
          title: { display: false },
        },
        layout: { padding: { top: 15, right: 15, bottom: 15, left: 15 } },
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { beginAtZero: true, grid: { display: false, drawTicks: false }, border: { display: false }, ticks: { padding: 12, color: t.texto } },
          x: { grid: { display: false, drawTicks: false }, border: { display: false }, ticks: { padding: 12, color: t.texto } },
        },
      },
    });
  }

  private crearCircular(canvas: ElementRef<HTMLCanvasElement>): any {
    const t = this.colorTema;
    return new Chart(canvas.nativeElement.getContext('2d'), {
      type: 'pie',
      data: { labels: [], datasets: [{ data: [], backgroundColor: PALETA, borderColor: t.borde, borderWidth: 2, hoverOffset: 10 }] },
      options: {
        plugins: { legend: { display: false }, tooltip: this.opcionesTooltip() },
        responsive: true,
        maintainAspectRatio: false,
      },
    });
  }

  private actualizarGraficos(d: DashboardDatos | null): void {
    const t = this.colorTema;

    // Líneas: año elegido y año anterior
    const l = this.yearly.data;
    l.datasets[0].data = d ? this.mesesHastaHoy(d) : [];
    l.datasets[0].borderColor = t.primario;
    l.datasets[0].pointHoverBackgroundColor = t.primario;
    l.datasets[0].pointHoverBorderColor = t.borde;
    l.datasets[1].data = d ? d.ventasPorMesAnterior : [];
    l.datasets[1].borderColor = t.anterior;
    this.tintar(this.yearly, t);
    this.yearly.update();

    // Barras: por día
    const b = this.sales.data;
    b.labels = d ? d.ventasPorDia.map((_, i) => String(i + 1)) : [];
    b.datasets[0].data = d ? d.ventasPorDia : [];
    b.datasets[0].backgroundColor = t.primario;
    this.tintar(this.sales, t);
    this.sales.update();

    // Circular: prendas más vendidas
    const p = this.prendas.data;
    p.labels = d ? d.prendas.map((x) => x.nombre) : [];
    p.datasets[0].data = d ? d.prendas.map((x) => x.unidades) : [];
    p.datasets[0].borderColor = t.borde;
    p.datasets[0].offset = this.estiloPrendas() === 'separada' ? d?.prendas.map((_, i) => (i === 0 ? 18 : 0)) ?? 0 : 0;
    this.prendas.options.plugins.tooltip = this.opcionesTooltip();
    this.prendas.update();

    // Circular: ventas por usuario (solo administrador)
    const u = this.usuarios.data;
    const lista = d?.porUsuario ?? [];
    u.labels = lista.map((x) => x.nombre);
    u.datasets[0].data = lista.map((x) => x.total);
    u.datasets[0].borderColor = t.borde;
    this.usuarios.options.plugins.tooltip = this.opcionesTooltip();
    this.usuarios.update();
  }

  /** Meses sin ventas del año en curso, a partir del mes siguiente al actual, se dejan vacíos (sin línea que baje a 0). */
  private mesesHastaHoy(d: DashboardDatos): (number | null)[] {
    const hoy = new Date(d.fecha + 'T00:00:00');
    if (d.anio !== hoy.getFullYear()) return d.ventasPorMes;
    return d.ventasPorMes.map((v, i) => (i > hoy.getMonth() ? null : v));
  }

  private tintar(grafico: any, t: (typeof TEMAS)[keyof typeof TEMAS]): void {
    const s = grafico.options.scales;
    s.x.ticks.color = t.texto;
    s.y.ticks.color = t.texto;
    if (s.x.grid?.color !== undefined) s.x.grid.color = t.rejilla;
    grafico.options.plugins.tooltip = { ...grafico.options.plugins.tooltip, ...this.opcionesTooltip() };
  }

  private fmt(n: number): string {
    return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
}
