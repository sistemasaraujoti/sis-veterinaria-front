/*import { Routes } from '@angular/router';
import { Login } from './features/auth/login/login';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  { path: 'login', component: Login, title: 'Iniciar sesión · Sistema Comercial' },
  { path: '**', redirectTo: 'login' },
];*/
import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';
import { MainLayoutComponent } from './layout/main-layout/main-layout';
import { Login } from './features/auth/login/login';
import { Dashboard } from './features/dashboard/dashboard';
import { Articulos } from './features/productos/articulos/articulos';
import { Categorias } from './features/productos/categorias/categorias';
import { Tallas } from './features/productos/tallas/tallas';
import { Materiales } from './features/productos/materiales/materiales';
import { Clientes } from './features/clientes/clientes/clientes';
import { Proveedores } from './features/proveedores/proveedores/proveedores';
import { Comprobantes } from './features/configuracion/comprobantes/comprobantes';
import { Empresa } from './features/configuracion/empresa/empresa';
import { Ventas } from './features/ventas/ventas/ventas';
import { EntradasSalidas } from './features/inventario/entradas-salidas/entradas-salidas';

export const routes: Routes = [
  // Login como página de inicio
  { 
    path: 'login', 
    component: Login,
    title: 'Iniciar sesión · Sistema Comercial'
  },
  
  // Ruta protegida con el layout principal
  {
    path: '',
    redirectTo: 'login',
    pathMatch: 'full'
  },
  {
    path: 'app', // O 'dashboard', 'home', etc.
    component: MainLayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', component: Dashboard, title: 'Dashboard · Sistema Comercial' },
      { path: 'articulos', component: Articulos, title: 'Artículos · Sistema Comercial' },
      { path: 'categorias', component: Categorias, title: 'Categorías · Sistema Comercial' },
      { path: 'tallas', component: Tallas, title: 'Tallas · Sistema Comercial' },
      { path: 'materiales', component: Materiales, title: 'Materiales · Sistema Comercial' },
      { path: 'colores', loadComponent: () => import('./features/mantenimiento/colores/colores').then((m) => m.Colores), title: 'Paleta de colores · Sistema Comercial' },
      { path: 'permisos', loadComponent: () => import('./features/mantenimiento/permisos/permisos').then((m) => m.Permisos), title: 'Permisos · Sistema Comercial' },
      { path: 'clientes', component: Clientes, title: 'Clientes · Sistema Comercial' },
      { path: 'proveedores', component: Proveedores, title: 'Proveedores · Sistema Comercial' },
      { path: 'configuracion/empresa', component: Empresa, title: 'Empresa · Sistema Comercial' },
      { path: 'configuracion/comprobantes', component: Comprobantes, title: 'Comprobantes · Sistema Comercial' },
      { path: 'ventas', component: Ventas, title: 'Ventas · Sistema Comercial' },
      { path: 'ventas/sunat', loadComponent: () => import('./features/ventas/estado-sunat/estado-sunat').then((m) => m.EstadoSunat), title: 'Estado SUNAT · Sistema Comercial' },
      { path: 'ventas/cambios', loadComponent: () => import('./features/ventas/cambios/cambios').then((m) => m.Cambios), title: 'Cambios de prenda · Sistema Comercial' },
      { path: 'caja', loadComponent: () => import('./features/caja/caja-dia/caja-dia').then((m) => m.CajaDia), title: 'Caja del día · Sistema Comercial' },
      { path: 'caja/historial', loadComponent: () => import('./features/caja/historial-cajas/historial-cajas').then((m) => m.HistorialCajas), title: 'Historial de cajas · Sistema Comercial' },
      { path: 'entradasalida', component: EntradasSalidas, title: 'Entradas/Salidas · Sistema Comercial' },
      { path: 'reportes/ventas', loadComponent: () => import('./features/reportes/reportes-ventas/reportes-ventas').then((m) => m.ReportesVentas), title: 'Reportes de Ventas · Sistema Comercial' },
      { path: 'reportes/inventario', loadComponent: () => import('./features/reportes/reportes-inventario/reportes-inventario').then((m) => m.ReportesInventario), title: 'Reportes de Inventario · Sistema Comercial' },
      // Reportes aún sin construir (Fases 3 y 4): pantalla temporal para que el menú no mande al login
      { path: 'reportes/caja', loadComponent: () => import('./features/reportes/reportes-caja/reportes-caja').then((m) => m.ReportesCaja), title: 'Reportes de Caja · Sistema Comercial' },
      { path: 'reportes/sunat', loadComponent: () => import('./features/reportes/en-construccion/en-construccion').then((m) => m.EnConstruccion), data: { titulo: 'Reportes SUNAT' }, title: 'Reportes SUNAT · Sistema Comercial' },
      // Aquí irán las demás vistas (Pacientes, Citas, etc.)
    ]
  },
  {
    path: '**',
    redirectTo: 'login'
  }
];
