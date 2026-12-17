import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { AuthService } from '../../../../core/auth.service';
import { Proveedor, ProveedorService } from '../../../../core/proveedor.service';

@Component({
  selector: 'app-proveedor-form',
  imports: [],
  templateUrl: './proveedor-form.html',
  styleUrl: './proveedor-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProveedorForm {
  /** Controla si el modal está visible. El padre lo enlaza con [(abierto)]. */
  readonly abierto = model(false);

  /** Proveedor a editar; null = registrar uno nuevo. El padre lo fija antes de abrir el modal. */
  readonly proveedor = input<Proveedor | null>(null);

  /** Se emite cuando el proveedor se registró o actualizó (y se aceptó el popup de éxito), para recargar la tabla. */
  readonly guardado = output<void>();

  private readonly proveedorService = inject(ProveedorService);
  private readonly auth = inject(AuthService);

  // ---------- datos indispensables ----------
  protected readonly ruc = signal('');
  protected readonly razonSocial = signal('');

  // ---------- datos adicionales (opcionales) ----------
  protected readonly direccion = signal('');
  protected readonly telefono = signal('');
  protected readonly correo = signal('');

  protected readonly error = signal('');
  protected readonly guardando = signal(false);

  /** Popup "¿Seguro que desea registrar?" (Sí / No). */
  protected readonly confirmando = signal(false);

  /** Popup de éxito: texto del mensaje (vacío = oculto). */
  protected readonly exito = signal('');

  constructor() {
    // Al cerrarse el modal (X o botón Cerrar) todo vuelve al estado inicial.
    // Al abrirse para editar, se cargan los datos del proveedor.
    effect(() => {
      if (!this.abierto()) {
        this.reiniciar();
        return;
      }
      const p = this.proveedor();
      if (p) {
        untracked(() => this.cargar(p));
      }
    });
  }

  /** El RUC solo admite números (11 dígitos). */
  protected escribirRuc(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const valor = campo.value.replace(/\D/g, '').slice(0, 11);
    campo.value = valor; // se corrige lo que se ve en el campo
    this.ruc.set(valor);
  }

  protected escribirTelefono(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const valor = campo.value.replace(/[^0-9+\- ]/g, '').slice(0, 10);
    campo.value = valor;
    this.telefono.set(valor);
  }

  /** Valida el formulario y, si está bien, pide confirmación antes de guardar. */
  protected registrar(): void {
    this.error.set('');

    if (!this.ruc().trim()) {
      this.error.set('Ingrese el RUC.');
      return;
    }
    if (this.ruc().length !== 11) {
      this.error.set('El RUC debe tener 11 dígitos.');
      return;
    }
    if (!this.razonSocial().trim()) {
      this.error.set('Ingrese la razón social.');
      return;
    }
    const correo = this.correo().trim();
    if (correo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) {
      this.error.set('El correo no es válido.');
      return;
    }

    this.confirmando.set(true);
  }

  protected cancelarConfirmacion(): void {
    this.confirmando.set(false);
  }

  /** El usuario dijo "Sí": se envía al backend. */
  protected async confirmarGuardar(): Promise<void> {
    const texto = (v: string): string | null => v.trim() || null;
    const datos = {
      razonSocial: this.razonSocial().trim(),
      direccion: texto(this.direccion()),
      telefono: texto(this.telefono()),
      correo: texto(this.correo()),
    };
    const codUsuario = this.auth.usuario()?.dni ?? null;
    const enEdicion = this.proveedor();

    this.guardando.set(true);
    try {
      if (enEdicion) {
        await this.proveedorService.actualizar(enEdicion.codProveedor, datos, codUsuario);
        this.exito.set('El proveedor se actualizó correctamente.');
      } else {
        const nuevo = await this.proveedorService.registrar(this.ruc().trim(), datos, codUsuario);
        this.exito.set(`El proveedor se registró con el código ${nuevo.codProveedor}.`);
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

  /** Carga en el formulario los datos del proveedor que se edita. */
  private cargar(p: Proveedor): void {
    this.ruc.set(p.ruc);
    this.razonSocial.set(p.razonSocial);
    this.direccion.set(p.direccion ?? '');
    this.telefono.set(p.telefono ?? '');
    this.correo.set(p.correo ?? '');
    this.error.set('');
  }

  private reiniciar(): void {
    this.ruc.set('');
    this.razonSocial.set('');
    this.direccion.set('');
    this.telefono.set('');
    this.correo.set('');
    this.error.set('');
    this.confirmando.set(false);
    this.exito.set('');
  }
}
