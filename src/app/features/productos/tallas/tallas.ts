import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { normalizar } from '../../../core/texto';
import { Talla, TallaService } from '../../../core/talla.service';

@Component({
  selector: 'app-tallas',
  imports: [RouterLink],
  templateUrl: './tallas.html',
  styleUrl: './tallas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Tallas {
  private readonly tallaService = inject(TallaService);

  protected readonly tallas = signal<Talla[]>([]);
  protected readonly cargando = signal(true);
  protected readonly filasPorPagina = signal(10);

  /** Texto escrito en "Buscar" (filtra por id o descripción). */
  protected readonly filtro = signal('');

  /** Tallas que coinciden con el filtro (sin distinguir mayúsculas ni tildes). */
  private readonly filtradas = computed(() => {
    const texto = normalizar(this.filtro());
    if (!texto) return this.tallas();
    return this.tallas().filter((t) =>
      [t.idTalla, t.descripcion].some((campo) => normalizar(campo).includes(texto)),
    );
  });

  /** Primero se filtra y después se recorta a las filas elegidas. */
  protected readonly visibles = computed(() => this.filtradas().slice(0, this.filasPorPagina()));

  constructor() {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.tallas.set(await this.tallaService.listar());
    } catch {
      this.tallas.set([]);
    } finally {
      this.cargando.set(false);
    }
  }

  protected cambiarFilas(valor: string): void {
    this.filasPorPagina.set(Number(valor));
  }
}
