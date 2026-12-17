import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { Categoria, CategoriaService } from '../../../core/categoria.service';
import { normalizar } from '../../../core/texto';

@Component({
  selector: 'app-categorias',
  imports: [RouterLink],
  templateUrl: './categorias.html',
  styleUrl: './categorias.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Categorias {
  private readonly categoriaService = inject(CategoriaService);
  private readonly auth = inject(AuthService);

  protected readonly categorias = signal<Categoria[]>([]);
  protected readonly cargando = signal(true);
  protected readonly filasPorPagina = signal(15);

  /** Texto escrito en "Buscar" (filtra por id, categoría o estado). */
  protected readonly filtro = signal('');

  /** Categorías que coinciden con el filtro (sin distinguir mayúsculas ni tildes). */
  private readonly filtradas = computed(() => {
    const texto = normalizar(this.filtro());
    if (!texto) return this.categorias();
    return this.categorias().filter((c) =>
      [c.idCategoria, c.descripcion, this.textoEstado(c)].some((campo) => normalizar(campo).includes(texto)),
    );
  });

  /** Primero se filtra y después se recorta a las filas elegidas. */
  protected readonly visibles = computed(() => this.filtradas().slice(0, this.filasPorPagina()));

  /** Formulario de la derecha: nombre escrito y categoría que se está editando (null = registro nuevo). */
  protected readonly nombre = signal('');
  protected readonly editando = signal<Categoria | null>(null);
  protected readonly guardando = signal(false);
  protected readonly errorForm = signal('');
  protected readonly mensajeOk = signal('');

  /** Categoría para la que se pide confirmar el cambio de estado (null = sin popup). */
  protected readonly cambiando = signal<Categoria | null>(null);
  protected readonly errorEstado = signal('');
  protected readonly procesandoEstado = signal(false);

  constructor() {
    void this.cargar();
  }

  protected habilitada(c: Categoria): boolean {
    return c.estado === '1';
  }

  protected textoEstado(c: Categoria): string {
    return this.habilitada(c) ? 'Habilitada' : 'Deshabilitada';
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.categorias.set(await this.categoriaService.listar());
    } catch {
      this.categorias.set([]);
    } finally {
      this.cargando.set(false);
    }
  }

  protected cambiarFilas(valor: string): void {
    this.filasPorPagina.set(Number(valor));
  }

  // ---------- registrar / editar ----------

  /** El lápiz carga la categoría en el formulario de la derecha. */
  protected editar(c: Categoria): void {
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
      this.errorForm.set('Ingrese el nombre de la categoría.');
      return;
    }

    const codUsuario = this.auth.usuario()?.dni ?? null;
    const enEdicion = this.editando();

    this.guardando.set(true);
    try {
      if (enEdicion) {
        await this.categoriaService.actualizar(enEdicion.idCategoria, nombre, codUsuario);
        this.mensajeOk.set('La categoría se actualizó correctamente.');
      } else {
        const nueva = await this.categoriaService.registrar(nombre, codUsuario);
        this.mensajeOk.set(`La categoría se registró con el código ${nueva.idCategoria}.`);
      }
      this.editando.set(null);
      this.nombre.set('');
      await this.cargar();
      this.categoriaService.recargarCombos();
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.errorForm.set(mensaje ?? 'No se pudo guardar. Intente nuevamente.');
    } finally {
      this.guardando.set(false);
    }
  }

  // ---------- habilitar / deshabilitar ----------

  /** La papelera (o el ícono de habilitar) abre el popup de confirmación. */
  protected pedirCambioEstado(c: Categoria): void {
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

    const nuevo: '0' | '1' = this.habilitada(c) ? '0' : '1';
    this.procesandoEstado.set(true);
    this.errorEstado.set('');
    try {
      await this.categoriaService.cambiarEstado(c.idCategoria, nuevo, this.auth.usuario()?.dni ?? null);
      this.cambiando.set(null);
      this.mensajeOk.set(nuevo === '1' ? 'La categoría se habilitó correctamente.' : 'La categoría se deshabilitó correctamente.');
      // Si justo se estaba editando esa categoría, se sale de la edición.
      if (this.editando()?.idCategoria === c.idCategoria) this.cancelarEdicion();
      await this.cargar();
      this.categoriaService.recargarCombos();
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.errorEstado.set(mensaje ?? 'No se pudo cambiar el estado. Intente nuevamente.');
    } finally {
      this.procesandoEstado.set(false);
    }
  }
}
