import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { CampoFecha } from '../campo-fecha/campo-fecha';
import { finDeMes, hoyLima, inicioDeMes, sumarDias } from '../../core/reporte.service';

type Atajo = 'hoy' | 'semana' | 'mes' | 'mesAnterior';

/**
 * Barra de filtros común de los reportes (menú J01): rango de fechas con atajos, botón Consultar
 * y botones de exportación. Los filtros propios de cada reporte (usuario, medio de pago, categoría...)
 * se colocan dentro de la etiqueta y se muestran junto a las fechas:
 *
 *   <app-filtros-reporte [(desde)]="desde" [(hasta)]="hasta" [cargando]="cargando()"
 *                        (consultar)="consultar()" (exportar)="exportar($event)">
 *     <select ...>...</select>
 *   </app-filtros-reporte>
 */
@Component({
  selector: 'app-filtros-reporte',
  imports: [CampoFecha],
  templateUrl: './filtros-reporte.html',
  styleUrl: './filtros-reporte.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FiltrosReporte {
  /** Fechas AAAA-MM-DD. Por defecto: del primer día del mes a hoy (hora de Lima). */
  readonly desde = model(inicioDeMes(hoyLima()));
  readonly hasta = model(hoyLima());

  /** Muestra las fechas (algunos reportes, como stock actual, no las usan). */
  readonly conFechas = input(true);

  /** Muestra el botón PDF (solo cierre de caja y stock valorizado). */
  readonly conPdf = input(false);

  /** Deshabilita los botones mientras se consulta o se descarga. */
  readonly cargando = input(false);

  /** Deshabilita la exportación cuando todavía no hay datos consultados. */
  readonly hayDatos = input(true);

  /** Rango máximo permitido en días (0 = sin límite). */
  readonly maxDias = input(0);

  readonly consultar = output<void>();
  readonly exportar = output<'xlsx' | 'pdf'>();

  /** Mensaje de error del rango, o '' si es válido. */
  protected readonly error = computed(() => {
    if (!this.conFechas()) return '';
    const d = this.desde();
    const h = this.hasta();
    if (!d || !h) return 'Indique las dos fechas.';
    if (d > h) return 'La fecha "Desde" no puede ser posterior a "Hasta".';
    const max = this.maxDias();
    if (max > 0) {
      const dias = Math.round((Date.parse(h) - Date.parse(d)) / 86_400_000) + 1;
      if (dias > max) return `El rango máximo es de ${max} días.`;
    }
    return '';
  });

  protected atajo(tipo: Atajo): void {
    const hoy = hoyLima();
    switch (tipo) {
      case 'hoy':
        this.desde.set(hoy);
        this.hasta.set(hoy);
        break;
      case 'semana': {
        // Lunes a hoy
        const dia = new Date(`${hoy}T12:00:00Z`).getUTCDay(); // 0 = domingo
        this.desde.set(sumarDias(hoy, -((dia + 6) % 7)));
        this.hasta.set(hoy);
        break;
      }
      case 'mes':
        this.desde.set(inicioDeMes(hoy));
        this.hasta.set(hoy);
        break;
      case 'mesAnterior': {
        const ultimoAnterior = sumarDias(inicioDeMes(hoy), -1);
        this.desde.set(inicioDeMes(ultimoAnterior));
        this.hasta.set(finDeMes(ultimoAnterior));
        break;
      }
    }
  }

  protected pulsarConsultar(): void {
    if (!this.error()) this.consultar.emit();
  }

  protected pulsarExportar(formato: 'xlsx' | 'pdf'): void {
    if (!this.error()) this.exportar.emit(formato);
  }
}
