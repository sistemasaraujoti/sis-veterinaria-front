import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { EmpresaService, REGIMENES, Regimen } from '../../../core/empresa.service';
import { EmpresaLogo } from './empresa-logo/empresa-logo';

@Component({
  selector: 'app-empresa',
  imports: [RouterLink, EmpresaLogo],
  templateUrl: './empresa.html',
  styleUrl: './empresa.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Empresa {
  private readonly empresaService = inject(EmpresaService);
  private readonly auth = inject(AuthService);

  // ---------- datos obligatorios ----------
  protected readonly razonSocial = signal('');
  protected readonly ruc = signal('');
  protected readonly direccion = signal('');
  protected readonly telefono = signal('');
  protected readonly moneda = signal('S/');
  protected readonly igv = signal('0.18');
  protected readonly correo = signal('');
  protected readonly regimen = signal<Regimen>('R');
  protected readonly regimenes = REGIMENES;

  // ---------- datos para comprobantes (opcionales) ----------
  protected readonly nombreComercial = signal('');
  protected readonly codMoneda = signal('PEN');
  protected readonly ubigeo = signal('');
  protected readonly departamento = signal('');
  protected readonly provincia = signal('');
  protected readonly distrito = signal('');

  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  protected readonly error = signal('');

  /** true cuando los datos ya existen en la base (el logo solo se puede subir después de guardarlos). */
  protected readonly existe = signal(false);

  /** Popup del logo. */
  protected readonly logoAbierto = signal(false);

  /** Popup "¿Seguro que desea guardar?" (Sí / No) y popup de éxito. */
  protected readonly confirmando = signal(false);
  protected readonly exito = signal(false);

  constructor() {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      const e = await this.empresaService.obtener();
      this.existe.set(!!e);
      if (e) {
        this.razonSocial.set(e.razonSocial);
        this.ruc.set(e.ruc);
        this.direccion.set(e.direccion);
        this.telefono.set(e.telefono ?? '');
        this.moneda.set(e.moneda);
        this.igv.set(String(e.igv));
        this.correo.set(e.correo);
        this.regimen.set(e.regimen);
        this.nombreComercial.set(e.nombreComercial ?? '');
        this.codMoneda.set(e.codMoneda);
        this.ubigeo.set(e.ubigeo ?? '');
        this.departamento.set(e.departamento ?? '');
        this.provincia.set(e.provincia ?? '');
        this.distrito.set(e.distrito ?? '');
      }
    } catch {
      this.error.set('No se pudieron cargar los datos de la empresa.');
    } finally {
      this.cargando.set(false);
    }
  }

  protected escribirRuc(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const valor = campo.value.replace(/\D/g, '').slice(0, 11);
    campo.value = valor;
    this.ruc.set(valor);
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

  protected escribirCodMoneda(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const valor = campo.value.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3);
    campo.value = valor;
    this.codMoneda.set(valor);
  }

  /** Deja solo números y un punto o coma decimal (0.18). */
  protected escribirIgv(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const valor = campo.value.replace(/[^0-9.,]/g, '').slice(0, 6);
    campo.value = valor;
    this.igv.set(valor);
  }

  /** El IGV escrito como número (acepta coma o punto); NaN si no es un número. */
  private igvNumero(): number {
    return Number(this.igv().replace(',', '.'));
  }

  /** Valida el formulario y, si está bien, pide confirmación antes de guardar. */
  protected guardar(): void {
    this.error.set('');

    if (!this.razonSocial().trim()) {
      this.error.set('Ingrese la razón social.');
      return;
    }
    if (this.ruc().length !== 11) {
      this.error.set('El RUC debe tener 11 dígitos.');
      return;
    }
    if (!this.direccion().trim()) {
      this.error.set('Ingrese la dirección.');
      return;
    }
    if (!this.moneda().trim()) {
      this.error.set('Ingrese el símbolo de la moneda.');
      return;
    }
    if (this.codMoneda().length !== 3) {
      this.error.set('El código de moneda debe tener 3 letras (por ejemplo PEN).');
      return;
    }
    const igv = this.igvNumero();
    if (!this.igv().trim() || Number.isNaN(igv) || igv < 0 || igv > 1) {
      this.error.set('El IGV debe estar entre 0 y 1 (por ejemplo 0.18).');
      return;
    }
    if (this.ubigeo() && this.ubigeo().length !== 6) {
      this.error.set('El ubigeo debe tener 6 dígitos.');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(this.correo().trim())) {
      this.error.set('Ingrese un correo válido.');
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
    this.guardando.set(true);
    try {
      await this.empresaService.guardar(
        {
          razonSocial: this.razonSocial().trim(),
          nombreComercial: texto(this.nombreComercial()),
          ruc: this.ruc(),
          direccion: this.direccion().trim(),
          ubigeo: texto(this.ubigeo()),
          departamento: texto(this.departamento()),
          provincia: texto(this.provincia()),
          distrito: texto(this.distrito()),
          telefono: texto(this.telefono()),
          correo: this.correo().trim(),
          moneda: this.moneda().trim(),
          codMoneda: this.codMoneda(),
          igv: this.igvNumero(),
          regimen: this.regimen(),
        },
        this.auth.usuario()?.dni ?? null,
      );
      this.confirmando.set(false);
      this.exito.set(true);
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.confirmando.set(false);
      this.error.set(mensaje ?? 'No se pudo guardar. Intente nuevamente.');
    } finally {
      this.guardando.set(false);
    }
  }

  /** Aceptar en el popup de éxito: se recargan los datos (quedan como los dejó la base, con mayúsculas y minúsculas). */
  protected async aceptarExito(): Promise<void> {
    this.exito.set(false);
    await this.cargar();
  }

  protected abrirLogo(): void {
    this.logoAbierto.set(true);
  }
}
