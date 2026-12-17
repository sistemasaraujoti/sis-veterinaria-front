import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { Proveedor, ProveedorService, RUC_GENERICO } from '../../../core/proveedor.service';
import { normalizar } from '../../../core/texto';
import { ProveedorForm } from './proveedor-form/proveedor-form';

@Component({
  selector: 'app-proveedores',
  imports: [RouterLink, ProveedorForm],
  templateUrl: './proveedores.html',
  styleUrl: './proveedores.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Proveedores {
  private readonly proveedorService = inject(ProveedorService);
  private readonly auth = inject(AuthService);

  protected readonly proveedores = signal<Proveedor[]>([]);
  protected readonly cargando = signal(true);
  protected readonly filasPorPagina = signal(15);
  protected readonly mensajeOk = signal('');

  /** Texto escrito en "Buscar" (código, RUC, razón social, dirección, teléfono, correo o estado). */
  protected readonly filtro = signal('');

  private readonly filtrados = computed(() => {
    const texto = normalizar(this.filtro());
    if (!texto) return this.proveedores();
    return this.proveedores().filter((p) =>
      [p.codProveedor, p.ruc, p.razonSocial, p.direccion, p.telefono, p.correo, this.textoEstado(p)].some((campo) =>
        normalizar(campo).includes(texto),
      ),
    );
  });

  protected readonly visibles = computed(() => this.filtrados().slice(0, this.filasPorPagina()));

  /** Popup "Registrar / Actualizar Proveedor": abierto y proveedor en edición (null = registro nuevo). */
  protected readonly formAbierto = signal(false);
  protected readonly editando = signal<Proveedor | null>(null);

  /** Proveedor para el que se pide confirmar el cambio de estado (null = sin popup). */
  protected readonly cambiando = signal<Proveedor | null>(null);
  protected readonly errorEstado = signal('');
  protected readonly procesandoEstado = signal(false);

  constructor() {
    void this.cargar();
  }

  protected habilitado(p: Proveedor): boolean {
    return p.estado === '1';
  }

  /** El proveedor genérico "PROVEEDORES VARIOS" no se edita ni se deshabilita. */
  protected esGenerico(p: Proveedor): boolean {
    return p.ruc === RUC_GENERICO;
  }

  protected textoEstado(p: Proveedor): string {
    return this.habilitado(p) ? 'Habilitado' : 'Deshabilitado';
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.proveedores.set(await this.proveedorService.listar());
    } catch {
      this.proveedores.set([]);
    } finally {
      this.cargando.set(false);
    }
  }

  protected cambiarFilas(valor: string): void {
    this.filasPorPagina.set(Number(valor));
  }

  // ---------- registrar / editar ----------

  protected nuevo(): void {
    this.mensajeOk.set('');
    this.editando.set(null);
    this.formAbierto.set(true);
  }

  protected editar(p: Proveedor): void {
    this.mensajeOk.set('');
    this.editando.set(p);
    this.formAbierto.set(true);
  }

  /** El popup guardó (registró o actualizó): se recarga la tabla. */
  protected async guardado(): Promise<void> {
    await this.cargar();
  }

  // ---------- habilitar / deshabilitar ----------

  protected pedirCambioEstado(p: Proveedor): void {
    this.errorEstado.set('');
    this.mensajeOk.set('');
    this.cambiando.set(p);
  }

  protected cancelarCambioEstado(): void {
    this.cambiando.set(null);
  }

  protected async confirmarCambioEstado(): Promise<void> {
    const p = this.cambiando();
    if (!p) return;

    const nuevo: '0' | '1' = this.habilitado(p) ? '0' : '1';
    this.procesandoEstado.set(true);
    this.errorEstado.set('');
    try {
      await this.proveedorService.cambiarEstado(p.codProveedor, nuevo, this.auth.usuario()?.dni ?? null);
      this.cambiando.set(null);
      this.mensajeOk.set(nuevo === '1' ? 'El proveedor se habilitó correctamente.' : 'El proveedor se deshabilitó correctamente.');
      await this.cargar();
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.errorEstado.set(mensaje ?? 'No se pudo cambiar el estado. Intente nuevamente.');
    } finally {
      this.procesandoEstado.set(false);
    }
  }
}
