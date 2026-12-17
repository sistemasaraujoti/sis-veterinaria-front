import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { AuthService } from '../../../../core/auth.service';
import { Comprobante, ComprobanteSerie, ComprobanteSerieService } from '../../../../core/comprobante.service';

@Component({
  selector: 'app-serie-form',
  imports: [],
  templateUrl: './serie-form.html',
  styleUrl: './serie-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SerieForm {
  /** Controla si el modal está visible. El padre lo enlaza con [(abierto)]. */
  readonly abierto = model(false);

  /** Tipos de comprobante habilitados (alimentan el combo). */
  readonly comprobantes = input<Comprobante[]>([]);

  /** Serie a editar; null = registrar una nueva. El padre la fija antes de abrir el modal. */
  readonly serieEditar = input<ComprobanteSerie | null>(null);

  /** Se emite cuando la serie se registró o actualizó (y se aceptó el popup de éxito), para recargar la tabla. */
  readonly guardado = output<void>();

  private readonly serieService = inject(ComprobanteSerieService);
  private readonly auth = inject(AuthService);

  protected readonly codigo = signal('');
  protected readonly serie = signal('');
  protected readonly correlativoInicial = signal('0');

  protected readonly error = signal('');
  protected readonly guardando = signal(false);
  protected readonly confirmando = signal(false);
  protected readonly exito = signal('');

  /** Ayuda según el tipo elegido: con cuál letra debe empezar la serie. */
  protected readonly ayudaSerie = computed(() => {
    const c = this.comprobantes().find((x) => x.codigo === this.codigo());
    if (!c) return 'La serie tiene 4 caracteres (letras mayúsculas o números).';
    if (c.prefijoSerie) return `La serie de este comprobante empieza con ${c.prefijoSerie} (ej. ${c.prefijoSerie}001).`;
    if (c.esSunat) return 'La serie de este comprobante empieza con F o B según el documento que modifica (ej. FC01, BC01).';
    return 'La serie tiene 4 caracteres (letras mayúsculas o números).';
  });

  constructor() {
    // Al cerrarse el modal todo vuelve al estado inicial; al abrirse para editar se cargan los datos de la serie.
    effect(() => {
      if (!this.abierto()) {
        this.reiniciar();
        return;
      }
      const s = this.serieEditar();
      if (s) {
        untracked(() => this.cargar(s));
      }
    });
  }

  /** La serie admite 4 caracteres (números o letras mayúsculas). */
  protected escribirSerie(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const valor = campo.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 4);
    campo.value = valor;
    this.serie.set(valor);
  }

  /** El correlativo solo admite números (hasta 8 dígitos). */
  protected escribirCorrelativo(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const valor = campo.value.replace(/\D/g, '').slice(0, 8);
    campo.value = valor;
    this.correlativoInicial.set(valor);
  }

  /** Valida el formulario y, si está bien, pide confirmación antes de guardar. */
  protected registrar(): void {
    this.error.set('');

    if (!this.codigo()) {
      this.error.set('Seleccione el comprobante.');
      return;
    }
    if (this.serie().length !== 4) {
      this.error.set('La serie debe tener 4 caracteres.');
      return;
    }
    if (this.correlativoInicial() === '') {
      this.error.set('Ingrese el último correlativo usado (0 si es una serie nueva).');
      return;
    }

    this.confirmando.set(true);
  }

  protected cancelarConfirmacion(): void {
    this.confirmando.set(false);
  }

  /** El usuario dijo "Sí": se envía al backend. */
  protected async confirmarGuardar(): Promise<void> {
    const codUsuario = this.auth.usuario()?.dni ?? null;
    const enEdicion = this.serieEditar();

    this.guardando.set(true);
    try {
      if (enEdicion) {
        await this.serieService.actualizar(enEdicion.codigo, enEdicion.serie, this.serie(), Number(this.correlativoInicial()), codUsuario);
        this.exito.set(`La serie ${this.serie()} se actualizó correctamente.`);
      } else {
        const nueva = await this.serieService.registrar(this.codigo(), this.serie(), Number(this.correlativoInicial()), codUsuario);
        this.exito.set(`La serie ${nueva.serie} se registró correctamente.`);
      }
      this.confirmando.set(false);
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.confirmando.set(false);
      this.error.set(mensaje ?? 'No se pudo guardar. Intente nuevamente.');
    } finally {
      this.guardando.set(false);
    }
  }

  /** Aceptar en el popup de éxito: se cierra el formulario y se recarga la tabla. */
  protected aceptarExito(): void {
    this.exito.set('');
    this.guardado.emit();
    this.cerrar();
  }

  protected cerrar(): void {
    this.abierto.set(false);
  }

  /** Siguiente número que se emitirá con el correlativo escrito (vista previa). */
  protected readonly siguiente = computed(() => {
    const n = this.correlativoInicial();
    return n === '' ? null : Number(n) + 1;
  });

  private cargar(s: ComprobanteSerie): void {
    this.codigo.set(s.codigo);
    this.serie.set(s.serie);
    this.correlativoInicial.set(String(s.correlativo));
    this.error.set('');
  }

  private reiniciar(): void {
    this.codigo.set('');
    this.serie.set('');
    this.correlativoInicial.set('0');
    this.error.set('');
    this.confirmando.set(false);
    this.exito.set('');
  }
}
