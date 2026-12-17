import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { Empresa, EmpresaService } from '../../core/empresa.service';
import { ReporteTabla, esNumerica, formatearCelda } from '../../core/reporte.service';

/**
 * Vista previa de un reporte (la "hoja" blanca, igual que el PDF): encabezado de la empresa, resumen,
 * tabla, totales y nota. Carga sola los datos de la empresa; si fallan, la hoja sale sin encabezado de empresa.
 */
@Component({
  selector: 'app-hoja-reporte',
  templateUrl: './hoja-reporte.html',
  styleUrl: './hoja-reporte.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HojaReporte implements OnInit, OnDestroy {
  private readonly empresaServicio = inject(EmpresaService);

  readonly tabla = input.required<ReporteTabla>();
  readonly emitidoPor = input('');
  readonly emision = input('');

  protected readonly esNumerica = esNumerica;
  protected readonly formatear = formatearCelda;

  protected readonly empresa = signal<Empresa | null>(null);
  protected readonly logoUrl = signal<string | null>(null);
  protected readonly nombreEmpresa = computed(() => {
    const e = this.empresa();
    return e ? (e.nombreComercial?.trim() || e.razonSocial) : '';
  });

  async ngOnInit(): Promise<void> {
    try {
      this.empresa.set(await this.empresaServicio.obtener());
      const logo = await this.empresaServicio.obtenerLogo();
      if (logo) this.logoUrl.set(URL.createObjectURL(logo));
    } catch {
      /* sin encabezado de empresa */
    }
  }

  ngOnDestroy(): void {
    const url = this.logoUrl();
    if (url) URL.revokeObjectURL(url);
  }
}
