import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, effect, inject, input, model, signal, untracked } from '@angular/core';
import { AuthService } from '../../../../core/auth.service';
import { ProductoLista, ProductoService } from '../../../../core/producto.service';

/** Lado (en píxeles) de la foto del producto: 250 x 250. */
const LADO = 250;

@Component({
  selector: 'app-articulo-foto',
  imports: [],
  templateUrl: './articulo-foto.html',
  styleUrl: './articulo-foto.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArticuloFoto {
  /** Controla si el modal está visible. El padre lo enlaza con [(abierto)]. */
  readonly abierto = model(false);

  /** Fila de la tabla a la que se le cambia la foto. */
  readonly producto = input<ProductoLista | null>(null);

  private readonly productoService = inject(ProductoService);
  private readonly auth = inject(AuthService);

  /** URL temporal de la imagen que se muestra en el recuadro (null = producto sin foto). */
  protected readonly vistaPrevia = signal<string | null>(null);

  /** Foto nueva elegida (ya en 250 x 250), pendiente de subir. */
  protected readonly nuevaFoto = signal<Blob | null>(null);

  protected readonly cargando = signal(false);
  protected readonly guardando = signal(false);
  protected readonly error = signal('');
  /** Qué popup de éxito mostrar tras guardar o quitar la foto (null = ninguno). */
  protected readonly exito = signal<'guardada' | 'eliminada' | null>(null);

  /** true si el producto ya tiene una foto guardada en la base (habilita "Quitar foto"). */
  protected readonly tieneFoto = signal(false);

  /** Popup "¿Quitar la foto?" abierto, y estado mientras se elimina. */
  protected readonly confirmandoQuitar = signal(false);
  protected readonly quitando = signal(false);

  constructor() {
    // Cada vez que el popup se abre o cambia de producto, se limpia todo y se carga la foto actual.
    effect(() => {
      const p = this.producto();
      const abierto = this.abierto();
      // untracked: reiniciar() lee vistaPrevia; sin esto el effect se volvería a ejecutar
      // al elegir una foto y borraría la vista previa recién mostrada.
      untracked(() => {
        this.reiniciar();
        if (abierto && p) {
          void this.cargarFotoActual(p.idProducto);
        }
      });
    });
  }

  private async cargarFotoActual(idProducto: string): Promise<void> {
    this.cargando.set(true);
    try {
      const foto = await this.productoService.obtenerFoto(idProducto);
      // Si el usuario ya eligió una foto nueva mientras cargaba, no se pisa.
      if (foto) {
        this.tieneFoto.set(true);
        if (!this.nuevaFoto()) {
          this.mostrar(foto);
        }
      }
    } catch {
      // Sin conexión o error del servidor: se deja el recuadro "Producto sin foto".
    } finally {
      this.cargando.set(false);
    }
  }

  /** Redimensiona la imagen elegida a 250 x 250 y la muestra en el recuadro. */
  protected async seleccionarArchivo(evento: Event): Promise<void> {
    this.error.set('');
    const archivo = (evento.target as HTMLInputElement).files?.[0];
    if (!archivo) return;

    if (!archivo.type.startsWith('image/')) {
      this.error.set('Seleccione un archivo de imagen válido.');
      return;
    }

    try {
      const foto = await this.redimensionar(archivo);
      this.nuevaFoto.set(foto);
      this.mostrar(foto);
    } catch {
      this.error.set('No se pudo leer la imagen. Pruebe con otra.');
    }
  }

  /** Sube la foto nueva; si sale bien muestra el popup de éxito. */
  protected async guardar(): Promise<void> {
    this.error.set('');
    const producto = this.producto();
    const foto = this.nuevaFoto();
    if (!producto) return;
    if (!foto) {
      this.error.set('Seleccione una imagen.');
      return;
    }

    this.guardando.set(true);
    try {
      await this.productoService.guardarFoto(producto.idProducto, foto, this.auth.usuario()?.dni ?? null);
      this.exito.set('guardada');
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.error.set(mensaje ?? 'No se pudo guardar la foto. Intente nuevamente.');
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

  /** Quita la foto guardada del producto. */
  protected async confirmarQuitar(): Promise<void> {
    const producto = this.producto();
    if (!producto) return;

    this.quitando.set(true);
    try {
      await this.productoService.eliminarFoto(producto.idProducto);
      this.confirmandoQuitar.set(false);
      // El popup principal sigue abierto: el recuadro vuelve a "Producto sin foto".
      this.liberarVistaPrevia();
      this.vistaPrevia.set(null);
      this.tieneFoto.set(false);
      this.exito.set('eliminada');
    } catch (e) {
      this.confirmandoQuitar.set(false);
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.error.set(mensaje ?? 'No se pudo quitar la foto. Intente nuevamente.');
    } finally {
      this.quitando.set(false);
    }
  }

  protected aceptarExito(): void {
    const tipo = this.exito();
    this.exito.set(null);
    // Al guardar una foto nueva se cierra el popup; al quitarla se queda abierto.
    if (tipo === 'guardada') {
      this.cerrar();
    }
  }

  protected cerrar(): void {
    this.abierto.set(false);
  }

  /** Recorta la imagen al centro (sin deformarla) y la deja de 250 x 250 en JPEG. */
  private async redimensionar(archivo: File): Promise<Blob> {
    const imagen = await createImageBitmap(archivo);
    const lienzo = document.createElement('canvas');
    lienzo.width = LADO;
    lienzo.height = LADO;
    const ctx = lienzo.getContext('2d');
    if (!ctx) throw new Error('Canvas no disponible');

    // Fondo blanco (el JPEG no tiene transparencia).
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, LADO, LADO);

    // "cover": se escala hasta cubrir el cuadrado y se recorta lo que sobra, centrado.
    const escala = Math.max(LADO / imagen.width, LADO / imagen.height);
    const ancho = LADO / escala;
    const alto = LADO / escala;
    const x = (imagen.width - ancho) / 2;
    const y = (imagen.height - alto) / 2;
    ctx.drawImage(imagen, x, y, ancho, alto, 0, 0, LADO, LADO);
    imagen.close();

    return new Promise<Blob>((resolver, rechazar) => {
      lienzo.toBlob(
        (blob) => (blob ? resolver(blob) : rechazar(new Error('No se pudo generar la imagen'))),
        'image/jpeg',
        0.9,
      );
    });
  }

  private mostrar(foto: Blob): void {
    this.liberarVistaPrevia();
    this.vistaPrevia.set(URL.createObjectURL(foto));
  }

  private reiniciar(): void {
    this.liberarVistaPrevia();
    this.vistaPrevia.set(null);
    this.nuevaFoto.set(null);
    this.error.set('');
    this.exito.set(null);
    this.tieneFoto.set(false);
    this.confirmandoQuitar.set(false);
  }

  private liberarVistaPrevia(): void {
    const url = this.vistaPrevia();
    if (url) {
      URL.revokeObjectURL(url);
    }
  }
}
