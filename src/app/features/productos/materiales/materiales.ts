import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { Material, MaterialService } from '../../../core/material.service';
import { normalizar } from '../../../core/texto';

@Component({
  selector: 'app-materiales',
  imports: [RouterLink],
  templateUrl: './materiales.html',
  styleUrl: './materiales.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Materiales {
  private readonly materialService = inject(MaterialService);
  private readonly auth = inject(AuthService);

  protected readonly materiales = signal<Material[]>([]);
  protected readonly cargando = signal(true);
  protected readonly filasPorPagina = signal(15);

  /** Texto escrito en "Buscar" (filtra por id, material o estado). */
  protected readonly filtro = signal('');

  /** Materiales que coinciden con el filtro (sin distinguir mayúsculas ni tildes). */
  private readonly filtradas = computed(() => {
    const texto = normalizar(this.filtro());
    if (!texto) return this.materiales();
    return this.materiales().filter((c) =>
      [c.idMaterial, c.descripcion, this.textoEstado(c)].some((campo) => normalizar(campo).includes(texto)),
    );
  });

  /** Primero se filtra y después se recorta a las filas elegidas. */
  protected readonly visibles = computed(() => this.filtradas().slice(0, this.filasPorPagina()));

  /** Formulario de la derecha: nombre escrito y material que se está editando (null = registro nuevo). */
  protected readonly nombre = signal('');
  protected readonly editando = signal<Material | null>(null);
  protected readonly guardando = signal(false);
  protected readonly errorForm = signal('');
  protected readonly mensajeOk = signal('');

  /** Material para el que se pide confirmar el cambio de estado (null = sin popup). */
  protected readonly cambiando = signal<Material | null>(null);
  protected readonly errorEstado = signal('');
  protected readonly procesandoEstado = signal(false);

  constructor() {
    void this.cargar();
  }

  protected habilitado(c: Material): boolean {
    return c.estado === '1';
  }

  protected textoEstado(c: Material): string {
    return this.habilitado(c) ? 'Habilitado' : 'Deshabilitado';
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.materiales.set(await this.materialService.listar());
    } catch {
      this.materiales.set([]);
    } finally {
      this.cargando.set(false);
    }
  }

  protected cambiarFilas(valor: string): void {
    this.filasPorPagina.set(Number(valor));
  }

  // ---------- registrar / editar ----------

  /** El lápiz carga la material en el formulario de la derecha. */
  protected editar(c: Material): void {
    this.errorForm.set('');
    this.mensajeOk.set('');
    this.editando.set(c);
    this.nombre.set(c.descripcion ?? '');
  }

  protected cancelarEdicion(): void {
    this.errorForm.set('');
    this.editando.set(null);
    this.nombre.set('');
  }

  protected async guardar(): Promise<void> {
    this.errorForm.set('');
    this.mensajeOk.set('');

    const nombre = this.nombre().trim();
    if (!nombre) {
      this.errorForm.set('Ingrese el nombre del material.');
      return;
    }

    const codUsuario = this.auth.usuario()?.dni ?? null;
    const enEdicion = this.editando();

    this.guardando.set(true);
    try {
      if (enEdicion) {
        await this.materialService.actualizar(enEdicion.idMaterial, nombre, codUsuario);
        this.mensajeOk.set('El material se actualizó correctamente.');
      } else {
        const nueva = await this.materialService.registrar(nombre, codUsuario);
        this.mensajeOk.set(`El material se registró con el código ${nueva.idMaterial}.`);
      }
      this.editando.set(null);
      this.nombre.set('');
      await this.cargar();
      this.materialService.recargarCombos();
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.errorForm.set(mensaje ?? 'No se pudo guardar. Intente nuevamente.');
    } finally {
      this.guardando.set(false);
    }
  }

  // ---------- habilitar / deshabilitar ----------

  /** La papelera (o el ícono de habilitar) abre el popup de confirmación. */
  protected pedirCambioEstado(c: Material): void {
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
      await this.materialService.cambiarEstado(c.idMaterial, nuevo, this.auth.usuario()?.dni ?? null);
      this.cambiando.set(null);
      this.mensajeOk.set(nuevo === '1' ? 'El material se habilitó correctamente.' : 'El material se deshabilitó correctamente.');
      // Si justo se estaba editando esa material, se sale de la edición.
      if (this.editando()?.idMaterial === c.idMaterial) this.cancelarEdicion();
      await this.cargar();
      this.materialService.recargarCombos();
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.errorEstado.set(mensaje ?? 'No se pudo cambiar el estado. Intente nuevamente.');
    } finally {
      this.procesandoEstado.set(false);
    }
  }
}
