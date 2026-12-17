import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SidebarStateService } from '../../core/sidebar-state.service';
import { AuthService } from '../../core/auth.service';
import { ThemeService } from '../../core/theme.service';

@Component({
  selector: 'app-header',
  imports: [RouterLink],
  templateUrl: './header.html',
  styleUrl: './header.scss',
})
export class Header {
  protected readonly sidebarState = inject(SidebarStateService);
  protected readonly auth = inject(AuthService);
  protected readonly tema = inject(ThemeService);
  private readonly router = inject(Router);

  protected alternarTema(): void {
    this.tema.setTheme(this.tema.resolvedTheme() === 'dark' ? 'light' : 'dark');
  }

  protected async cerrarSesion(event: Event): Promise<void> {
    event.preventDefault();
    await this.auth.logout();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
