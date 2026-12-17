import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { Color, ColorService } from '../../../core/color.service';
import { FAMILIAS, HEX_RE, claveTono, familiaDe, hexARgb } from '../../../core/color-util';
import { normalizar } from '../../../core/texto';
import { SelectorColor } from './selector-color/selector-color';

type Vista = 'grid' | 'franjas' | 'tabla';
type FiltroEstado = 'act' | 'todos' | 'ina';
type Orden = 'tono' | 'nombre' | 'reciente';

@Component({
  selector: 'app-colores',
  imports: [RouterLink, SelectorColor],
  templateUrl: './colores.html',
  styleUrl: './colores.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Colores {
  private readonly colorService = inject(ColorService);
  private readonly auth = inject(AuthService);

  protected readonly familias = FAMILIAS;

  protected readonly colores = signal<Color[]>([]);
  protected readonly cargando = signal(true);

  // ---------- filtros ----------
  protected readonly filtro = signal('');
  protected readonly estadoFiltro = signal<FiltroEstado>('act');
  protected readonly orden = signal<Orden>('tono');
  protected readonly vista = signal<Vista>('grid');
  protected readonly familiaSel = signal<string | null>(null);

  protected readonly visibles = computed(() => {
    const texto = normalizar(this.filtro());
    const estado = this.estadoFiltro();
    const familia = this.familiaSel();
    const lista = this.colores().filter(
      (c) =>
        (!texto || normalizar(c.descripcion).includes(texto) || c.hex.toLowerCase().includes(texto)) &&
        (estado === 'todos' || (estado === 'act' ? this.habilitado(c) : !this.habilitado(c))) &&
        (!familia || c.familia === familia),
    );
    const orden = this.orden();
    return lista.sort((a, b) =>
      orden === 'nombre'
        ? a.descripcion.localeCompare(b.descripcion)
        : orden === 'reciente'
          ? b.idColor.localeCompare(a.idColor)
          : claveTono(a.hex) - claveTono(b.hex),
    );
  });

  // ---------- popup registrar / editar ----------
  protected readonly modalAbierto = signal(false);
  protected readonly editando = signal<Color | null>(null);
  protected readonly nombre = signal('');
  protected readonly hex = signal('#C41E3A');
  protected readonly familia = signal('Rojos');
  /** Mientras el usuario no toque la familia, se sigue sugiriendo según el color. */
  private familiaManual = false;
  protected readonly guardando = signal(false);
  protected readonly errorForm = signal('');

  // ---------- mensajes de la página ----------
  protected readonly mensajeOk = signal('');
  protected readonly avisoHex = signal('');
  protected readonly copiado = signal('');

  constructor() {
    void this.cargar();
  }

  protected habilitado(c: Color): boolean {
    return c.estado === '1';
  }

  protected textoEstado(c: Color): string {
    return this.habilitado(c) ? 'Habilitado' : 'Deshabilitado';
  }

  /** "R, G, B" de un código #RRGGBB, para mostrarlo en el recuadro. */
  protected rgb(hex: string): string {
    return hexARgb(hex).join(', ');
  }

  protected hexValido(): boolean {
    return HEX_RE.test(this.hex());
  }

  /** Color de vista previa: si el código escrito aún no es válido, se deja gris. */
  protected previa(): string {
    return this.hexValido() ? this.hex() : '#e5e7eb';
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.colores.set(await this.colorService.listar());
    } catch {
      this.colores.set([]);
    } finally {
      this.cargando.set(false);
    }
  }

  // ---------- filtros ----------
  protected elegirVista(v: Vista): void {
    this.vista.set(v);
  }

  protected elegirFamilia(f: string | null): void {
    this.familiaSel.set(f);
  }

  protected resumen(): string {
    const total = this.colores().length;
    return `${this.visibles().length} color(es) mostrados de ${total} en total.`;
  }

  // ---------- copiar ----------
  protected async copiar(c: Color, e?: Event): Promise<void> {
    e?.stopPropagation();
    try {
      await navigator.clipboard.writeText(c.hex);
      this.copiado.set(`${c.descripcion} · ${c.hex} copiado`);
    } catch {
      this.copiado.set(`${c.descripcion} · ${c.hex}`);
    }
    setTimeout(() => this.copiado.set(''), 1600);
  }

  // ---------- popup ----------
  protected abrirNuevo(): void {
    this.prepararModal(null);
  }

  protected abrirEditar(c: Color, e?: Event): void {
    e?.stopPropagation();
    this.prepararModal(c);
  }

  private prepararModal(c: Color | null): void {
    this.errorForm.set('');
    this.mensajeOk.set('');
    this.avisoHex.set('');
    this.editando.set(c);
    this.nombre.set(c?.descripcion ?? '');
    this.hex.set(c?.hex ?? '#C41E3A');
    this.familia.set(c?.familia ?? familiaDe('#C41E3A'));
    this.familiaManual = c !== null; // al editar se respeta la familia guardada
    this.modalAbierto.set(true);
  }

  protected cerrarModal(): void {
    if (this.guardando()) return;
    this.modalAbierto.set(false);
  }

  /** El selector cambió el color: la familia se sugiere sola mientras el usuario no la toque. */
  protected alCambiarHex(hex: string): void {
    this.hex.set(hex);
    if (!this.familiaManual && HEX_RE.test(hex)) this.familia.set(familiaDe(hex));
  }

  protected alCambiarFamilia(valor: string): void {
    this.familiaManual = true;
    this.familia.set(valor);
  }

  protected async guardar(): Promise<void> {
    this.errorForm.set('');

    const nombre = this.nombre().trim();
    if (!nombre) {
      this.errorForm.set('Ingrese el nombre del color.');
      return;
    }
    if (!this.hexValido()) {
      this.errorForm.set('El código del color debe tener el formato #RRGGBB.');
      return;
    }

    const codUsuario = this.auth.usuario()?.dni ?? null;
    const enEdicion = this.editando();

    this.guardando.set(true);
    try {
      const guardado = enEdicion
        ? await this.colorService.actualizar(enEdicion.idColor, nombre, this.hex(), this.familia(), codUsuario)
        : await this.colorService.registrar(nombre, this.hex(), this.familia(), codUsuario);

      this.modalAbierto.set(false);
      this.mensajeOk.set(enEdicion ? 'El color se actualizó correctamente.' : `El color se registró con el código ${guardado.idColor}.`);
      // Aviso (no bloquea): ya existe otro color con el mismo código.
      this.avisoHex.set(
        guardado.avisoHex ? `Ojo: el código ${guardado.hex} ya lo tiene el color "${guardado.avisoHex}". El color se guardó igual.` : '',
      );
      await this.cargar();
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.errorForm.set(mensaje ?? 'No se pudo guardar. Intente nuevamente.');
    } finally {
      this.guardando.set(false);
    }
  }

  protected async cambiarEstado(): Promise<void> {
    const c = this.editando();
    if (!c) return;
    const nuevo: '0' | '1' = this.habilitado(c) ? '0' : '1';

    this.guardando.set(true);
    this.errorForm.set('');
    try {
      await this.colorService.cambiarEstado(c.idColor, nuevo, this.auth.usuario()?.dni ?? null);
      this.modalAbierto.set(false);
      this.avisoHex.set('');
      this.mensajeOk.set(nuevo === '1' ? 'El color se habilitó correctamente.' : 'El color se deshabilitó correctamente.');
      await this.cargar();
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.errorForm.set(mensaje ?? 'No se pudo cambiar el estado. Intente nuevamente.');
    } finally {
      this.guardando.set(false);
    }
  }
}
