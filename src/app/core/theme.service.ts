import { Injectable, signal, effect, computed } from '@angular/core';

export type Theme = 'light' | 'dark' | 'auto';

const STORAGE_KEY = 'theme';

/**
 * Puerto Angular de `color-modes.js` de Bootstrap.
 * Gestiona el modo claro/oscuro con signals y lo persiste en localStorage,
 * aplicando `data-bs-theme` sobre <html> igual que la plantilla original.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  /** Preferencia elegida por el usuario ('light' | 'dark' | 'auto'). Por defecto: oscuro. */
  readonly theme = signal<Theme>(this.readStoredTheme() ?? 'dark');

  /** Tema realmente aplicado ('light' | 'dark'), resolviendo 'auto'. */
  readonly resolvedTheme = computed<'light' | 'dark'>(() => {
    const theme = this.theme();
    if (theme === 'auto') {
      return this.systemPrefersDark() ? 'dark' : 'light';
    }
    return theme;
  });

  private readonly systemPrefersDark = signal(this.matchDark()?.matches ?? false);

  constructor() {
    this.matchDark()?.addEventListener('change', (e) => this.systemPrefersDark.set(e.matches));

    // Aplica el atributo cada vez que cambia el tema resuelto.
    effect(() => {
      const resolved = this.resolvedTheme();
      if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-bs-theme', resolved);
      }
    });
  }

  setTheme(theme: Theme): void {
    this.theme.set(theme);
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      /* localStorage no disponible: se ignora */
    }
  }

  private matchDark(): MediaQueryList | null {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return null;
    }
    return window.matchMedia('(prefers-color-scheme: dark)');
  }

  private readStoredTheme(): Theme | null {
    try {
      const value = localStorage.getItem(STORAGE_KEY);
      return value === 'light' || value === 'dark' || value === 'auto' ? value : null;
    } catch {
      return null;
    }
  }
}
