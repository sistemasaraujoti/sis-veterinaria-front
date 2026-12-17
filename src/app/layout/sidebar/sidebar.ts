import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { Menu, MenuService } from '../../core/menu.service';
import { AuthService } from '../../core/auth.service';
import { SidebarStateService } from '../../core/sidebar-state.service';

@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
})
export class Sidebar {
  protected readonly sidebarState = inject(SidebarStateService);

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected async cerrarSesion(event: Event): Promise<void> {
    event.preventDefault();
    this.sidebarState.close();
    await this.auth.logout();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }

  private readonly menuService = inject(MenuService);
  protected readonly menus = this.menuService.menus;
  protected readonly hijosPorPadre = this.menuService.hijosPorPadre;

  protected hijosDe(codMenu: string): Menu[] {
    return this.hijosPorPadre().get(codMenu.charAt(0)) ?? [];
  }
}
