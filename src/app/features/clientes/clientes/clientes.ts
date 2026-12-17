import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { Cliente, ClienteService } from '../../../core/cliente.service';
import { normalizar } from '../../../core/texto';
import { ClienteForm } from './cliente-form/cliente-form';

@Component({
  selector: 'app-clientes',
  imports: [RouterLink, ClienteForm],
  templateUrl: './clientes.html',
  styleUrl: './clientes.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Clientes {
  protected readonly clienteService = inject(ClienteService);
  private readonly auth = inject(AuthService);

  protected readonly clientes = signal<Cliente[]>([]);
  protected readonly cargando = signal(true);
  protected readonly filasPorPagina = signal(15);
  protected readonly mensajeOk = signal('');

  /** Texto escrito en "Buscar" (código, tipo, documento, cliente, dirección o estado). */
  protected readonly filtro = signal('');

  private readonly filtrados = computed(() => {
    const texto = normalizar(this.filtro());
    if (!texto) return this.clientes();
    return this.clientes().filter((c) =>
      [c.codigo, this.clienteService.nombreTipo(c.tipoDocumento), c.numeroDocumento, c.nombreCompleto, c.direccion, this.textoEstado(c)].some(
        (campo) => normalizar(campo).includes(texto),
      ),
    );
  });

  protected readonly visibles = computed(() => this.filtrados().slice(0, this.filasPorPagina()));

  /** Popup "Registrar / Actualizar Cliente": abierto y cliente en edición (null = registro nuevo). */
  protected readonly formAbierto = signal(false);
  protected readonly editando = signal<Cliente | null>(null);

  /** Cliente para el que se pide confirmar el cambio de estado (null = sin popup). */
  protected readonly cambiando = signal<Cliente | null>(null);
  protected readonly errorEstado = signal('');
  protected readonly procesandoEstado = signal(false);

  constructor() {
    void this.cargar();
  }

  protected habilitado(c: Cliente): boolean {
    return c.estado === '1';
  }

  /** El cliente genérico "CLIENTES VARIOS" (tipo 0) no se edita ni se deshabilita. */
  protected esGenerico(c: Cliente): boolean {
    return c.tipoDocumento === '0';
  }

  protected textoEstado(c: Cliente): string {
    return this.habilitado(c) ? 'Habilitado' : 'Deshabilitado';
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.clientes.set(await this.clienteService.listar());
    } catch {
      this.clientes.set([]);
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

  protected editar(c: Cliente): void {
    this.mensajeOk.set('');
    this.editando.set(c);
    this.formAbierto.set(true);
  }

  /** El popup guardó (registró o actualizó): se recarga la tabla. */
  protected async guardado(): Promise<void> {
    await this.cargar();
  }

  // ---------- habilitar / deshabilitar ----------

  protected pedirCambioEstado(c: Cliente): void {
    this.errorEstado.set('');
    this.mensajeOk.set('');
    this.cambiando.set(c);
  }

  protected cancelarCambioEstado(): void {
    this.cambiando.set(null);
  }

  protected async confirmarCambioEstado(): Promise<void> {
    const c = this.cambiando();
    if (!c) return;

    const nuevo: '0' | '1' = this.habilitado(c) ? '0' : '1';
    this.procesandoEstado.set(true);
    this.errorEstado.set('');
    try {
      await this.clienteService.cambiarEstado(c.idCliente, nuevo, this.auth.usuario()?.dni ?? null);
      this.cambiando.set(null);
      this.mensajeOk.set(nuevo === '1' ? 'El cliente se habilitó correctamente.' : 'El cliente se deshabilitó correctamente.');
      await this.cargar();
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.errorEstado.set(mensaje ?? 'No se pudo cambiar el estado. Intente nuevamente.');
    } finally {
      this.procesandoEstado.set(false);
    }
  }
}
