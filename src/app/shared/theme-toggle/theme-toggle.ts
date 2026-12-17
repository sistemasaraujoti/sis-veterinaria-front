import { ChangeDetectionStrategy, Component, ElementRef, HostListener, inject, signal } from '@angular/core';
import { ThemeService, Theme } from '../../core/theme.service';

interface ThemeOption {
  value: Theme;
  label: string;
  icon: 'sun' | 'moon' | 'auto';
}

/**
 * Botón flotante de cambio de tema (claro / oscuro / auto).
 * Equivalente al dropdown `.bd-mode-toggle` de la plantilla Bootstrap,
 * pero sin depender del JS de Bootstrap: el desplegable se controla con una signal.
 */
@Component({
  selector: 'app-theme-toggle',
  templateUrl: './theme-toggle.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeToggle {
  private readonly host = inject(ElementRef<HTMLElement>);
  protected readonly themeService = inject(ThemeService);

  protected readonly open = signal(false);

  protected readonly options: ThemeOption[] = [
    { value: 'light', label: 'Claro', icon: 'sun' },
    { value: 'dark', label: 'Oscuro', icon: 'moon' },
    { value: 'auto', label: 'Auto', icon: 'auto' },
  ];

  protected toggle(): void {
    this.open.update((v) => !v);
  }

  protected select(theme: Theme): void {
    this.themeService.setTheme(theme);
    this.open.set(false);
  }

  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(event.target)) {
      this.open.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    this.open.set(false);
  }
}
