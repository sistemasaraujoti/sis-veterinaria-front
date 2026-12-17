import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, effect, inject, model, signal, untracked } from '@angular/core';
import { AuthService } from '../../../../core/auth.service';
import { EmpresaService } from '../../../../core/empresa.service';

/** Medidas máximas (en píxeles) del logo: se reduce sin deformarlo ni recortarlo y se conserva la transparencia. */
const ANCHO_MAX = 600;
const ALTO_MAX = 300;

@Component({
  selector: 'app-empresa-logo',
  imports: [],
  templateUrl: './empresa-logo.html',
  styleUrl: './empresa-logo.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmpresaLogo {
  /** Controla si el modal está visible. El padre lo enlaza con [(abierto)]. */
  readonly abierto = model(false);

  private readonly empresaService = inject(EmpresaService);
  private readonly auth = inject(AuthService);

  /** URL temporal de la imagen que se muestra en el recuadro (null = sin logo). */
  protected readonly vistaPrevia = signal<string | null>(null);

  /** Logo nuevo elegido (ya reducido), pendiente de subir. */
  protected readonly nuevoLogo = signal<Blob | null>(null);

  protected readonly cargando = signal(false);
  protected readonly guardando = signal(false);
  protected readonly error = signal('');
  /** Qué popup de éxito mostrar tras guardar o quitar el logo (null = ninguno). */
  protected readonly exito = signal<'guardado' | 'eliminado' | null>(null);

  /** true si la empresa ya tiene un logo guardado en la base (habilita "Quitar logo"). */
  protected readonly tieneLogo = signal(false);

  /** Popup "¿Quitar el logo?" abierto, y estado mientras se elimina. */
  protected readonly confirmandoQuitar = signal(false);
  protected readonly quitando = signal(false);

  constructor() {
    // Cada vez que el popup se abre, se limpia todo y se carga el logo actual.
    effect(() => {
      const abierto = this.abierto();
      // untracked: reiniciar() lee vistaPrevia; sin esto el effect se volvería a ejecutar
      // al elegir un logo y borraría la vista previa recién mostrada.
      untracked(() => {
        this.reiniciar();
        if (abierto) {
          void this.cargarLogoActual();
        }
      });
    });
  }

  private async cargarLogoActual(): Promise<void> {
    this.cargando.set(true);
    try {
      const logo = await this.empresaService.obtenerLogo();
      if (logo) {
        this.tieneLogo.set(true);
        // Si el usuario ya eligió uno nuevo mientras cargaba, no se pisa.
        if (!this.nuevoLogo()) {
          this.mostrar(logo);
        }
      }
    } catch {
      // Sin conexión o error del servidor: se deja el recuadro "Sin logo".
    } finally {
      this.cargando.set(false);
    }
  }

  /** Reduce la imagen elegida a un máximo de 600 x 300 y la muestra en el recuadro. */
  protected async seleccionarArchivo(evento: Event): Promise<void> {
    this.error.set('');
    const campo = evento.target as HTMLInputElement;
    const archivo = campo.files?.[0];
    campo.value = ''; // permite volver a elegir el mismo archivo
    if (!archivo) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type)) {
      this.error.set('La imagen debe ser JPG, PNG o WEBP.');
      return;
    }

    try {
      const logo = await this.redimensionar(archivo);
      this.nuevoLogo.set(logo);
      this.mostrar(logo);
    } catch {
      this.error.set('No se pudo leer la imagen. Pruebe con otra.');
    }
  }

  /** Sube el logo nuevo; si sale bien muestra el popup de éxito. */
  protected async guardar(): Promise<void> {
    this.error.set('');
    const logo = this.nuevoLogo();
    if (!logo) {
      this.error.set('Seleccione una imagen.');
      return;
    }

    this.guardando.set(true);
    try {
      await this.empresaService.guardarLogo(logo, this.auth.usuario()?.dni ?? null);
      this.exito.set('guardado');
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.error.set(mensaje ?? 'No se pudo guardar el logo. Intente nuevamente.');
    } finally {
      this.guardando.set(false);
    }
  }

  protected pedirQuitar(): void {
    this.error.set('');
    this.confirmandoQuitar.set(true);
  }

  protected cancelarQuitar(): void {
    this.confirmandoQuitar.set(false);
  }

  /** Quita el logo guardado. */
  protected async confirmarQuitar(): Promise<void> {
    this.quitando.set(true);
    try {
      await this.empresaService.eliminarLogo(this.auth.usuario()?.dni ?? null);
      this.confirmandoQuitar.set(false);
      // El popup principal sigue abierto: el recuadro vuelve a "Sin logo".
      this.liberarVistaPrevia();
      this.vistaPrevia.set(null);
      this.tieneLogo.set(false);
      this.exito.set('eliminado');
    } catch (e) {
      this.confirmandoQuitar.set(false);
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.error.set(mensaje ?? 'No se pudo quitar el logo. Intente nuevamente.');
    } finally {
      this.quitando.set(false);
    }
  }

  protected aceptarExito(): void {
    const tipo = this.exito();
    this.exito.set(null);
    // Al guardar un logo nuevo se cierra el popup; al quitarlo se queda abierto.
    if (tipo === 'guardado') {
      this.cerrar();
    }
  }

  protected cerrar(): void {
    this.abierto.set(false);
  }

  /** Reduce la imagen para que quepa en 600 x 300 (sin ampliarla ni deformarla) y la deja en PNG con transparencia. */
  private async redimensionar(archivo: File): Promise<Blob> {
    const imagen = await createImageBitmap(archivo);
    const escala = Math.min(1, ANCHO_MAX / imagen.width, ALTO_MAX / imagen.height);
    const ancho = Math.max(1, Math.round(imagen.width * escala));
    const alto = Math.max(1, Math.round(imagen.height * escala));

    const lienzo = document.createElement('canvas');
    lienzo.width = ancho;
    lienzo.height = alto;
    const ctx = lienzo.getContext('2d');
    if (!ctx) throw new Error('Canvas no disponible');

    ctx.drawImage(imagen, 0, 0, ancho, alto);
    imagen.close();

    return new Promise<Blob>((resolver, rechazar) => {
      lienzo.toBlob((blob) => (blob ? resolver(blob) : rechazar(new Error('No se pudo generar la imagen'))), 'image/png');
    });
  }

  private mostrar(logo: Blob): void {
    this.liberarVistaPrevia();
    this.vistaPrevia.set(URL.createObjectURL(logo));
  }

  private reiniciar(): void {
    this.liberarVistaPrevia();
    this.vistaPrevia.set(null);
    this.nuevoLogo.set(null);
    this.error.set('');
    this.exito.set(null);
    this.tieneLogo.set(false);
    this.confirmandoQuitar.set(false);
  }

  private liberarVistaPrevia(): void {
    const url = this.vistaPrevia();
    if (url) {
      URL.revokeObjectURL(url);
    }
  }
}
