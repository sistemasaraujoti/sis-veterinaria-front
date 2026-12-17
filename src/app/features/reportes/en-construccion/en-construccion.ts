import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

/**
 * Pantalla temporal de los reportes que aún no se construyen (Inventario, Caja y SUNAT).
 * Evita que el submenú del sidebar mande al login por una ruta inexistente.
 * El título llega por `data: { titulo }` en app.routes.ts.
 */
@Component({
  selector: 'app-en-construccion',
  imports: [RouterLink],
  templateUrl: './en-construccion.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnConstruccion {
  private readonly ruta = inject(ActivatedRoute);
  protected readonly titulo = computed(() => (this.ruta.snapshot.data['titulo'] as string | undefined) ?? 'Reportes');
}
