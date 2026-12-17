import { ChangeDetectionStrategy, Component, ElementRef, effect, input, model, signal, viewChild } from '@angular/core';

/** AAAA-MM-DD → dd/MM/yyyy ('' si no es una fecha completa). */
function aTexto(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** dd/MM/yyyy → AAAA-MM-DD, o null si no es una fecha real (por ejemplo 31/02/2026). */
function aIso(texto: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  const anio = Number(m[3]);
  if (anio < 1900 || anio > 2100) return null;
  const fecha = new Date(anio, mes - 1, dia);
  if (fecha.getFullYear() !== anio || fecha.getMonth() !== mes - 1 || fecha.getDate() !== dia) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** Pone las barras mientras se escribe: 14102026 → 14/10/2026. */
function conMascara(digitos: string): string {
  if (digitos.length <= 2) return digitos;
  if (digitos.length <= 4) return `${digitos.slice(0, 2)}/${digitos.slice(2)}`;
  return `${digitos.slice(0, 2)}/${digitos.slice(2, 4)}/${digitos.slice(4)}`;
}

/**
 * Campo de fecha que se ve siempre como dd/MM/yyyy, sin depender del idioma del navegador.
 * El valor que entrega y recibe es AAAA-MM-DD (el mismo que usa el backend); '' = sin fecha.
 * Se puede escribir (con máscara) o elegir en el calendario nativo con el botón.
 */
@Component({
  selector: 'app-campo-fecha',
  imports: [],
  templateUrl: './campo-fecha.html',
  styleUrl: './campo-fecha.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampoFecha {
  /** Fecha en formato AAAA-MM-DD. El padre la enlaza con [valor] y (valorChange). */
  readonly valor = model('');

  /** id del campo de texto, para el <label for="...">. */
  readonly inputId = input('');

  /** Lo que se ve en el campo (dd/MM/yyyy, o lo que se esté escribiendo). */
  protected readonly texto = signal('');

  /** true si lo escrito está completo pero no es una fecha real. */
  protected readonly invalida = signal(false);

  private readonly nativa = viewChild.required<ElementRef<HTMLInputElement>>('nativa');

  constructor() {
    // Cuando cambia la fecha (la elige el padre o el calendario) se actualiza el texto.
    effect(() => {
      this.texto.set(aTexto(this.valor()));
      this.invalida.set(false);
    });
  }

  protected escribir(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const digitos = campo.value.replace(/\D/g, '').slice(0, 8);
    const texto = conMascara(digitos);
    campo.value = texto; // se corrige lo que se ve en el campo
    this.texto.set(texto);

    if (digitos.length === 0) {
      this.invalida.set(false);
      this.valor.set('');
    } else if (digitos.length === 8) {
      const iso = aIso(texto);
      this.invalida.set(iso === null);
      if (iso !== null) this.valor.set(iso);
    } else {
      this.invalida.set(false);
    }
  }

  /** Si se deja a medias o inválida, vuelve a la última fecha buena. */
  protected alSalir(): void {
    if (aIso(this.texto()) === null && this.texto() !== '') {
      this.texto.set(aTexto(this.valor()));
      this.invalida.set(false);
    }
  }

  protected abrirCalendario(): void {
    const nativa = this.nativa().nativeElement;
    nativa.value = this.valor();
    try {
      nativa.showPicker();
    } catch {
      nativa.focus();
      nativa.click();
    }
  }

  protected alElegir(evento: Event): void {
    const elegida = (evento.target as HTMLInputElement).value;
    if (elegida) this.valor.set(elegida);
  }
}
