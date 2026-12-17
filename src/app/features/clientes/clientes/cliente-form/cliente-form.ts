import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { AuthService } from '../../../../core/auth.service';
import { Cliente, ClienteService } from '../../../../core/cliente.service';

/** Tipos de documento que se pueden registrar (catálogo 06 de SUNAT). */
const TIPOS = [
  { codigo: '1', nombre: 'DNI', maximo: 8, soloNumeros: true },
  { codigo: '6', nombre: 'RUC', maximo: 11, soloNumeros: true },
  { codigo: '4', nombre: 'Carnet de extranjería', maximo: 15, soloNumeros: false },
  { codigo: '7', nombre: 'Pasaporte', maximo: 15, soloNumeros: false },
  { codigo: 'A', nombre: 'Cédula diplomática', maximo: 15, soloNumeros: false },
];

@Component({
  selector: 'app-cliente-form',
  imports: [],
  templateUrl: './cliente-form.html',
  styleUrl: './cliente-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClienteForm {
  /** Controla si el modal está visible. El padre lo enlaza con [(abierto)]. */
  readonly abierto = model(false);

  /** Cliente a editar; null = registrar uno nuevo. El padre lo fija antes de abrir el modal. */
  readonly cliente = input<Cliente | null>(null);

  /** Se emite cuando el cliente se registró o actualizó (y se aceptó el popup de éxito), para recargar la tabla. */
  readonly guardado = output<void>();

  private readonly clienteService = inject(ClienteService);
  private readonly auth = inject(AuthService);

  protected readonly tipos = TIPOS;

  // ---------- datos indispensables ----------
  protected readonly tipoDocumento = signal('1');
  protected readonly numeroDocumento = signal('');
  protected readonly nombres = signal('');
  protected readonly apellidoPaterno = signal('');
  protected readonly razonSocial = signal('');

  // ---------- datos secundarios (opcionales) ----------
  protected readonly apellidoMaterno = signal('');
  protected readonly nombreComercial = signal('');
  protected readonly direccion = signal('');
  protected readonly ubigeo = signal('');
  protected readonly email = signal('');
  protected readonly telefono = signal('');

  protected readonly error = signal('');
  protected readonly guardando = signal(false);

  /** Popup "¿Seguro que desea registrar?" (Sí / No). */
  protected readonly confirmando = signal(false);

  /** Popup de éxito: texto del mensaje (vacío = oculto). */
  protected readonly exito = signal('');

  /** Con RUC se pide razón social; con los demás documentos, nombres y apellidos. */
  protected readonly esEmpresa = computed(() => this.tipoDocumento() === '6');

  /** Reglas del tipo elegido (largo máximo y si admite solo números). */
  protected readonly tipoActual = computed(() => TIPOS.find((t) => t.codigo === this.tipoDocumento()) ?? TIPOS[0]);

  constructor() {
    // Al cerrarse el modal (X o botón Cerrar) todo vuelve al estado inicial.
    // Al abrirse para editar, se cargan los datos del cliente.
    effect(() => {
      if (!this.abierto()) {
        this.reiniciar();
        return;
      }
      const c = this.cliente();
      if (c) {
        untracked(() => this.cargar(c));
      }
    });
  }

  protected cambiarTipo(valor: string): void {
    this.tipoDocumento.set(valor);
    this.numeroDocumento.set('');
    this.error.set('');
  }

  /** Deja pasar solo los caracteres válidos del documento (números en DNI y RUC). */
  protected escribirDocumento(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const tipo = this.tipoActual();
    const limpio = tipo.soloNumeros ? campo.value.replace(/\D/g, '') : campo.value.replace(/[^A-Za-z0-9]/g, '');
    const valor = limpio.slice(0, tipo.maximo);
    campo.value = valor; // se corrige lo que se ve en el campo
    this.numeroDocumento.set(valor);
  }

  protected escribirTelefono(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const valor = campo.value.replace(/[^0-9+\- ]/g, '').slice(0, 20);
    campo.value = valor;
    this.telefono.set(valor);
  }

  protected escribirUbigeo(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const valor = campo.value.replace(/\D/g, '').slice(0, 6);
    campo.value = valor;
    this.ubigeo.set(valor);
  }

  /** Valida el formulario y, si está bien, pide confirmación antes de guardar. */
  protected registrar(): void {
    this.error.set('');

    const tipo = this.tipoActual();
    const numero = this.numeroDocumento().trim();
    if (!numero) {
      this.error.set('Ingrese el número de documento.');
      return;
    }
    if (tipo.codigo === '1' && numero.length !== 8) {
      this.error.set('El DNI debe tener 8 dígitos.');
      return;
    }
    if (tipo.codigo === '6' && numero.length !== 11) {
      this.error.set('El RUC debe tener 11 dígitos.');
      return;
    }
    if (this.esEmpresa()) {
      if (!this.razonSocial().trim()) {
        this.error.set('Ingrese la razón social.');
        return;
      }
    } else {
      if (!this.nombres().trim()) {
        this.error.set('Ingrese los nombres.');
        return;
      }
      if (!this.apellidoPaterno().trim()) {
        this.error.set('Ingrese el apellido paterno.');
        return;
      }
    }
    if (this.ubigeo() && this.ubigeo().length !== 6) {
      this.error.set('El ubigeo debe tener 6 dígitos.');
      return;
    }
    const correo = this.email().trim();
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
    const tipo = this.tipoActual();
    const numero = this.numeroDocumento().trim();
    const texto = (v: string): string | null => v.trim() || null;
    const datos = {
      nombres: this.esEmpresa() ? null : texto(this.nombres()),
      apellidoPaterno: this.esEmpresa() ? null : texto(this.apellidoPaterno()),
      apellidoMaterno: this.esEmpresa() ? null : texto(this.apellidoMaterno()),
      razonSocial: this.esEmpresa() ? texto(this.razonSocial()) : null,
      nombreComercial: this.esEmpresa() ? texto(this.nombreComercial()) : null,
      direccion: texto(this.direccion()),
      ubigeo: texto(this.ubigeo()),
      email: texto(this.email()),
      telefono: texto(this.telefono()),
    };
    const codUsuario = this.auth.usuario()?.dni ?? null;
    const enEdicion = this.cliente();

    this.guardando.set(true);
    try {
      if (enEdicion) {
        await this.clienteService.actualizar(enEdicion.idCliente, datos, codUsuario);
        this.exito.set('El cliente se actualizó correctamente.');
      } else {
        const nuevo = await this.clienteService.registrar(tipo.codigo, numero, datos, codUsuario);
        this.exito.set(`El cliente se registró con el código ${nuevo.codigo}.`);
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

  /** Carga en el formulario los datos del cliente que se edita. */
  private cargar(c: Cliente): void {
    this.tipoDocumento.set(c.tipoDocumento);
    this.numeroDocumento.set(c.numeroDocumento);
    this.nombres.set(c.nombres ?? '');
    this.apellidoPaterno.set(c.apellidoPaterno ?? '');
    this.apellidoMaterno.set(c.apellidoMaterno ?? '');
    this.razonSocial.set(c.razonSocial ?? '');
    this.nombreComercial.set(c.nombreComercial ?? '');
    this.direccion.set(c.direccion ?? '');
    this.ubigeo.set(c.ubigeo ?? '');
    this.email.set(c.email ?? '');
    this.telefono.set(c.telefono ?? '');
    this.error.set('');
  }

  private reiniciar(): void {
    this.tipoDocumento.set('1');
    this.numeroDocumento.set('');
    this.nombres.set('');
    this.apellidoPaterno.set('');
    this.razonSocial.set('');
    this.apellidoMaterno.set('');
    this.nombreComercial.set('');
    this.direccion.set('');
    this.ubigeo.set('');
    this.email.set('');
    this.telefono.set('');
    this.error.set('');
    this.confirmando.set(false);
    this.exito.set('');
  }
}
