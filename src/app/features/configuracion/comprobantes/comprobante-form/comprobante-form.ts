import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { AuthService } from '../../../../core/auth.service';
import { Comprobante, ComprobanteService } from '../../../../core/comprobante.service';

@Component({
  selector: 'app-comprobante-form',
  imports: [],
  templateUrl: './comprobante-form.html',
  styleUrl: './comprobante-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComprobanteForm {
  /** Controla si el modal está visible. El padre lo enlaza con [(abierto)]. */
  readonly abierto = model(false);

  /** Comprobante a editar; null = registrar uno nuevo. El padre lo fija antes de abrir el modal. */
  readonly comprobante = input<Comprobante | null>(null);

  /** Se emite cuando se registró o actualizó (y se aceptó el popup de éxito), para recargar las tablas. */
  readonly guardado = output<void>();

  private readonly comprobanteService = inject(ComprobanteService);
  private readonly auth = inject(AuthService);

  protected readonly codigo = signal('');
  protected readonly descripcion = signal('');
  protected readonly prefijoSerie = signal('');
  protected readonly esSunat = signal(true);
  protected readonly requiereRuc = signal(false);

  protected readonly error = signal('');
  protected readonly guardando = signal(false);

  /** Popup "¿Seguro?" (Sí / No). */
  protected readonly confirmando = signal(false);

  /** Popup de éxito: texto del mensaje (vacío = oculto). */
  protected readonly exito = signal('');

  constructor() {
    // Al cerrarse el modal todo vuelve al estado inicial; al abrirse para editar se cargan los datos.
    effect(() => {
      if (!this.abierto()) {
        this.reiniciar();
        return;
      }
      const c = this.comprobante();
      if (c) {
        untracked(() => this.cargar(c));
      }
    });
  }

  /** El código admite 2 caracteres (números o letras mayúsculas). */
  protected escribirCodigo(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const valor = campo.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 2);
    campo.value = valor;
    this.codigo.set(valor);
  }

  /** El prefijo es una sola letra. */
  protected escribirPrefijo(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const valor = campo.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 1);
    campo.value = valor;
    this.prefijoSerie.set(valor);
  }

  /** Valida el formulario y, si está bien, pide confirmación antes de guardar. */
  protected registrar(): void {
    this.error.set('');

    if (this.codigo().length !== 2) {
      this.error.set('El código debe tener 2 caracteres.');
      return;
    }
    if (!this.descripcion().trim()) {
      this.error.set('Ingrese la descripción.');
      return;
    }

    this.confirmando.set(true);
  }

  protected cancelarConfirmacion(): void {
    this.confirmando.set(false);
  }

  /** El usuario dijo "Sí": se envía al backend. */
  protected async confirmarGuardar(): Promise<void> {
    const datos = {
      descripcion: this.descripcion().trim(),
      prefijoSerie: this.prefijoSerie() || null,
      esSunat: this.esSunat(),
      requiereRuc: this.requiereRuc(),
    };
    const codUsuario = this.auth.usuario()?.dni ?? null;
    const enEdicion = this.comprobante();

    this.guardando.set(true);
    try {
      if (enEdicion) {
        await this.comprobanteService.actualizar(enEdicion.codigo, datos, codUsuario);
        this.exito.set('El comprobante se actualizó correctamente.');
      } else {
        const nuevo = await this.comprobanteService.registrar(this.codigo(), datos, codUsuario);
        this.exito.set(`El comprobante se registró con el código ${nuevo.codigo}.`);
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

  /** Aceptar en el popup de éxito: se cierra el formulario y se recargan las tablas. */
  protected aceptarExito(): void {
    this.exito.set('');
    this.guardado.emit();
    this.cerrar();
  }

  protected cerrar(): void {
    this.abierto.set(false);
  }

  private cargar(c: Comprobante): void {
    this.codigo.set(c.codigo);
    this.descripcion.set(c.descripcion);
    this.prefijoSerie.set(c.prefijoSerie ?? '');
    this.esSunat.set(c.esSunat);
    this.requiereRuc.set(c.requiereRuc);
    this.error.set('');
  }

  private reiniciar(): void {
    this.codigo.set('');
    this.descripcion.set('');
    this.prefijoSerie.set('');
    this.esSunat.set(true);
    this.requiereRuc.set(false);
    this.error.set('');
    this.confirmando.set(false);
    this.exito.set('');
  }
}
