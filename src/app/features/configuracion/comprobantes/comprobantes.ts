import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { Comprobante, ComprobanteSerie, ComprobanteSerieService, ComprobanteService } from '../../../core/comprobante.service';
import { ComprobanteForm } from './comprobante-form/comprobante-form';
import { SerieForm } from './serie-form/serie-form';

@Component({
  selector: 'app-comprobantes',
  imports: [RouterLink, ComprobanteForm, SerieForm],
  templateUrl: './comprobantes.html',
  styleUrl: './comprobantes.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Comprobantes {
  private readonly comprobanteService = inject(ComprobanteService);
  private readonly serieService = inject(ComprobanteSerieService);
  private readonly auth = inject(AuthService);

  // ---------- panel 1: comprobantes ----------
  protected readonly comprobantes = signal<Comprobante[]>([]);
  protected readonly cargandoComprobantes = signal(true);
  /** Popup de éxito tras habilitar / deshabilitar: texto del mensaje (vacío = oculto). */
  protected readonly exitoComprobante = signal('');

  protected readonly formComprobanteAbierto = signal(false);

  /** Comprobante para el que se pide confirmar el cambio de estado (null = sin popup). */
  protected readonly cambiandoComprobante = signal<Comprobante | null>(null);

  // ---------- panel 2: series ----------
  protected readonly series = signal<ComprobanteSerie[]>([]);
  protected readonly cargandoSeries = signal(true);
  /** Popup de éxito tras habilitar / deshabilitar: texto del mensaje (vacío = oculto). */
  protected readonly exitoSerie = signal('');

  protected readonly formSerieAbierto = signal(false);
  protected readonly serieEditando = signal<ComprobanteSerie | null>(null);

  /** Serie para la que se pide confirmar el cambio de estado (null = sin popup). */
  protected readonly cambiandoSerie = signal<ComprobanteSerie | null>(null);

  // ---------- popup Sí/No de habilitar / deshabilitar (compartido por los dos paneles) ----------
  protected readonly errorEstado = signal('');
  protected readonly procesandoEstado = signal(false);

  /** Solo los comprobantes habilitados se pueden elegir para una serie nueva. */
  protected readonly comprobantesHabilitados = computed(() => this.comprobantes().filter((c) => c.estado === '1'));

  constructor() {
    void this.cargarComprobantes();
    void this.cargarSeries();
  }

  protected habilitado(estado: string): boolean {
    return estado === '1';
  }

  protected textoEstado(estado: string): string {
    return this.habilitado(estado) ? 'Habilitado' : 'Deshabilitado';
  }

  private async cargarComprobantes(): Promise<void> {
    this.cargandoComprobantes.set(true);
    try {
      this.comprobantes.set(await this.comprobanteService.listar());
    } catch {
      this.comprobantes.set([]);
    } finally {
      this.cargandoComprobantes.set(false);
    }
  }

  private async cargarSeries(): Promise<void> {
    this.cargandoSeries.set(true);
    try {
      this.series.set(await this.serieService.listar());
    } catch {
      this.series.set([]);
    } finally {
      this.cargandoSeries.set(false);
    }
  }

  // ---------- panel 1: registrar / editar ----------

  protected nuevoComprobante(): void {
    this.formComprobanteAbierto.set(true);
  }

  /** El popup guardó: se recargan las dos tablas (las series muestran la descripción del comprobante). */
  protected async comprobanteGuardado(): Promise<void> {
    await Promise.all([this.cargarComprobantes(), this.cargarSeries()]);
  }

  // ---------- panel 2: registrar ----------

  protected nuevaSerie(): void {
    this.serieEditando.set(null);
    this.formSerieAbierto.set(true);
  }

  protected editarSerie(s: ComprobanteSerie): void {
    this.serieEditando.set(s);
    this.formSerieAbierto.set(true);
  }

  protected async serieGuardada(): Promise<void> {
    await this.cargarSeries();
  }

  // ---------- habilitar / deshabilitar ----------

  protected pedirCambioComprobante(c: Comprobante): void {
    this.errorEstado.set('');
    this.cambiandoComprobante.set(c);
  }

  protected pedirCambioSerie(s: ComprobanteSerie): void {
    this.errorEstado.set('');
    this.cambiandoSerie.set(s);
  }

  protected cancelarCambioEstado(): void {
    this.cambiandoComprobante.set(null);
    this.cambiandoSerie.set(null);
  }

  protected async confirmarCambioComprobante(): Promise<void> {
    const c = this.cambiandoComprobante();
    if (!c) return;

    const nuevo: '0' | '1' = this.habilitado(c.estado) ? '0' : '1';
    await this.cambiarEstado(
      () => this.comprobanteService.cambiarEstado(c.codigo, nuevo, this.auth.usuario()?.dni ?? null),
      () => {
        this.cambiandoComprobante.set(null);
        this.exitoComprobante.set(nuevo === '1' ? 'El comprobante se habilitó correctamente.' : 'El comprobante se deshabilitó correctamente.');
      },
    );
  }

  protected async confirmarCambioSerie(): Promise<void> {
    const s = this.cambiandoSerie();
    if (!s) return;

    const nuevo: '0' | '1' = this.habilitado(s.estado) ? '0' : '1';
    await this.cambiarEstado(
      () => this.serieService.cambiarEstado(s.codigo, s.serie, nuevo, this.auth.usuario()?.dni ?? null),
      () => {
        this.cambiandoSerie.set(null);
        this.exitoSerie.set(nuevo === '1' ? 'La serie se habilitó correctamente.' : 'La serie se deshabilitó correctamente.');
      },
    );
  }

  protected aceptarExitoComprobante(): void {
    this.exitoComprobante.set('');
  }

  protected aceptarExitoSerie(): void {
    this.exitoSerie.set('');
  }

  /** Ejecuta el cambio de estado; si sale bien muestra el popup de éxito y recarga las dos tablas. */
  private async cambiarEstado(llamada: () => Promise<unknown>, alExito: () => void): Promise<void> {
    this.procesandoEstado.set(true);
    this.errorEstado.set('');
    try {
      await llamada();
      alExito();
      await Promise.all([this.cargarComprobantes(), this.cargarSeries()]);
    } catch (e) {
      const mensaje = e instanceof HttpErrorResponse ? e.error?.mensaje : null;
      this.errorEstado.set(mensaje ?? 'No se pudo cambiar el estado. Intente nuevamente.');
    } finally {
      this.procesandoEstado.set(false);
    }
  }
}
