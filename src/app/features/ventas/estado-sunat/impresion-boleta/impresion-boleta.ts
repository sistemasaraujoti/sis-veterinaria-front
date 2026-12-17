import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, effect, inject, input, model, signal, untracked } from '@angular/core';
import { ImpresionBoleta, SunatService } from '../../../../core/sunat.service';

/** Representación impresa de una boleta (ticket de 80 mm o A4), con su QR y su hash. */
@Component({
  selector: 'app-impresion-boleta',
  templateUrl: './impresion-boleta.html',
  styleUrl: './impresion-boleta.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImpresionBoletaPopup {
  /** Controla si el modal está visible. El padre lo enlaza con [(abierto)]. */
  readonly abierto = model(false);

  /** Venta (boleta) que se imprime. */
  readonly idVenta = input<number | null>(null);

  /** Estado SUNAT de la boleta (P, T, E, R, X): si aún no está aceptada, el papel lo avisa. */
  readonly estadoSunat = input('');

  private readonly sunat = inject(SunatService);

  protected readonly datos = signal<ImpresionBoleta | null>(null);
  protected readonly qr = signal('');
  protected readonly cargando = signal(false);
  protected readonly error = signal('');
  protected readonly formato = signal<'ticket' | 'a4'>('ticket');

  /** Evita que una respuesta lenta pise a una más reciente. */
  private peticion = 0;

  constructor() {
    effect(() => {
      const abierto = this.abierto();
      const id = this.idVenta();
      untracked(() => {
        if (abierto && id !== null) {
          void this.cargar(id);
        } else {
          this.datos.set(null);
          this.qr.set('');
          this.error.set('');
        }
      });
    });
  }

  private async cargar(id: number): Promise<void> {
    const numero = ++this.peticion;
    this.cargando.set(true);
    this.error.set('');
    this.datos.set(null);
    this.qr.set('');
    try {
      const d = await this.sunat.obtenerImpresion(id);
      // La librería del QR se baja solo al imprimir, para no engordar la carga inicial.
      const { default: QRCode } = await import('qrcode');
      const imagen = await QRCode.toDataURL(d.qrTexto, { errorCorrectionLevel: 'M', margin: 0, width: 240 });
      if (numero === this.peticion) {
        this.datos.set(d);
        this.qr.set(imagen);
      }
    } catch (e) {
      if (numero === this.peticion) {
        this.error.set((e instanceof HttpErrorResponse ? e.error?.mensaje : null) ?? 'No se pudo preparar la boleta. Intente nuevamente.');
      }
    } finally {
      if (numero === this.peticion) this.cargando.set(false);
    }
  }

  protected get noInformada(): boolean {
    return ['P', 'R', 'X'].includes(this.estadoSunat());
  }

  protected fechaCorta(iso: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
  }

  protected dinero(n: number): string {
    return n.toFixed(2);
  }

  protected cerrar(): void {
    this.abierto.set(false);
  }

  /** Imprime solo el papel: el estilo global `body.imprimiendo` oculta el resto de la pantalla. */
  protected imprimir(): void {
    const quitar = () => {
      document.body.classList.remove('imprimiendo');
      window.removeEventListener('afterprint', quitar);
    };
    document.body.classList.add('imprimiendo');
    window.addEventListener('afterprint', quitar);
    window.print();
  }
}
