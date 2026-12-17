import { ChangeDetectionStrategy, Component, effect, model, signal, untracked } from '@angular/core';
import { BASE_COLORES, HEX_RE, hexAHsv, hsvAHex } from '../../../../core/color-util';

declare const EyeDropper: (new () => { open(): Promise<{ sRGBHex: string }> }) | undefined;

/**
 * Selector de color: cuadro de saturación/brillo, barra de tono, código hex, gotero y base de colores comunes.
 * El valor (#RRGGBB) se enlaza con [(hex)].
 */
@Component({
  selector: 'app-selector-color',
  templateUrl: './selector-color.html',
  styleUrl: './selector-color.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectorColor {
  readonly hex = model.required<string>();

  protected readonly base = BASE_COLORES;
  protected readonly h = signal(0);
  protected readonly s = signal(1);
  protected readonly v = signal(1);

  /** El gotero solo existe en Chrome y Edge. */
  protected readonly hayGotero = typeof EyeDropper !== 'undefined';

  constructor() {
    // Si el hex cambia desde afuera (caja de texto, base, gotero), mueve el cuadro y la barra.
    effect(() => {
      const hex = this.hex();
      if (!HEX_RE.test(hex)) return;
      untracked(() => {
        if (hsvAHex(this.h(), this.s(), this.v()) === hex.toUpperCase()) return;
        const [h, s, v] = hexAHsv(hex);
        if (s > 0 && v > 0) this.h.set(h); // en grises el tono no importa: se conserva el anterior
        this.s.set(s);
        this.v.set(v);
      });
    });
  }

  protected fondoCuadro(): string {
    return `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${this.h()}, 100%, 50%))`;
  }

  protected iniciarCuadro(e: PointerEvent): void {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.moverCuadro(e);
  }

  protected moverCuadro(e: PointerEvent): void {
    if (!(e.buttons & 1)) return;
    const [x, y] = this.posicion(e);
    this.s.set(x);
    this.v.set(1 - y);
    this.hex.set(hsvAHex(this.h(), this.s(), this.v()));
  }

  protected iniciarTono(e: PointerEvent): void {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.moverTono(e);
  }

  protected moverTono(e: PointerEvent): void {
    if (!(e.buttons & 1)) return;
    this.h.set(this.posicion(e)[0] * 360);
    this.hex.set(hsvAHex(this.h(), this.s(), this.v()));
  }

  /** Posición del puntero dentro del elemento, de 0 a 1. */
  private posicion(e: PointerEvent): [number, number] {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const limitar = (n: number) => Math.min(1, Math.max(0, n));
    return [limitar((e.clientX - r.left) / r.width), limitar((e.clientY - r.top) / r.height)];
  }

  protected escribirHex(texto: string): void {
    let t = texto.trim().toUpperCase();
    if (t && !t.startsWith('#')) t = '#' + t;
    this.hex.set(t.slice(0, 7));
  }

  protected elegirBase(color: string): void {
    this.hex.set(color);
  }

  protected async gotero(): Promise<void> {
    if (typeof EyeDropper === 'undefined') return;
    try {
      const r = await new EyeDropper().open();
      this.hex.set(r.sRGBHex.toUpperCase());
    } catch {
      // el usuario canceló con Esc
    }
  }
}
