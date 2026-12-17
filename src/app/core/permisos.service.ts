import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

/** Usuario de la pantalla Permisos (la clave nunca viaja al front). */
export interface UsuarioLista {
  idUsuario: number;
  dni: string;
  nombreCompleto: string;
  nombre: string;
  paterno: string;
  materno: string | null;
  genero: string | null;
  /** '1' = habilitado, '0' = deshabilitado. */
  estado: string;
  codPerfil: string | null;
  perfil: string | null;
}

export interface UsuarioForm {
  dni: string;
  nombre: string;
  paterno: string;
  materno: string;
  genero: string;
  /** Al editar, vacía = no se cambia. */
  clave: string;
  codPerfil: string;
}

export interface Perfil {
  codPerfil: string;
  nombre: string;
  estado: string;
  menus: number;
  usuarios: number;
}

/** Un menú del árbol: nivel '1' = principal, '2' = opción. */
export interface PermisoMenu {
  codMenu: string;
  nombreMenu: string | null;
  nivel: string | null;
  url: string | null;
}

@Injectable({ providedIn: 'root' })
export class PermisosService {
  private readonly http = inject(HttpClient);
  private readonly urlUsuarios = `${environment.apiUrl}/usuarios`;
  private readonly urlPerfiles = `${environment.apiUrl}/perfiles`;

  // ---------- usuarios ----------
  listarUsuarios(): Promise<UsuarioLista[]> {
    return firstValueFrom(this.http.get<UsuarioLista[]>(this.urlUsuarios));
  }

  registrarUsuario(f: UsuarioForm, codUsuario: string | null): Promise<{ idUsuario: number; dni: string }> {
    return firstValueFrom(this.http.post<{ idUsuario: number; dni: string }>(this.urlUsuarios, { ...this.cuerpo(f), codUsuario }));
  }

  actualizarUsuario(f: UsuarioForm, codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(
      this.http.put<{ mensaje: string }>(`${this.urlUsuarios}/${encodeURIComponent(f.dni)}`, { ...this.cuerpo(f), codUsuario }),
    );
  }

  /** `codUsuario` = DNI de quien lo pide (nadie puede deshabilitarse a sí mismo). */
  cambiarEstadoUsuario(dni: string, estado: '0' | '1', codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(
      this.http.put<{ mensaje: string }>(`${this.urlUsuarios}/${encodeURIComponent(dni)}/estado`, { estado, codUsuario }),
    );
  }

  private cuerpo(f: UsuarioForm) {
    return {
      dni: f.dni.trim(),
      nombre: f.nombre.trim(),
      paterno: f.paterno.trim(),
      materno: f.materno.trim() || null,
      genero: f.genero || null,
      clave: f.clave,
      codPerfil: f.codPerfil || null,
    };
  }

  // ---------- perfiles ----------
  listarPerfiles(): Promise<Perfil[]> {
    return firstValueFrom(this.http.get<Perfil[]>(this.urlPerfiles));
  }

  registrarPerfil(nombre: string, codUsuario: string | null): Promise<{ codPerfil: string; nombre: string }> {
    return firstValueFrom(this.http.post<{ codPerfil: string; nombre: string }>(this.urlPerfiles, { nombre, codUsuario }));
  }

  actualizarPerfil(codPerfil: string, nombre: string, estado: '0' | '1', codUsuario: string | null): Promise<{ mensaje: string }> {
    return firstValueFrom(
      this.http.put<{ mensaje: string }>(`${this.urlPerfiles}/${encodeURIComponent(codPerfil)}`, { nombre, estado, codUsuario }),
    );
  }

  // ---------- menús por perfil ----------
  listarMenus(): Promise<PermisoMenu[]> {
    return firstValueFrom(this.http.get<PermisoMenu[]>(`${this.urlPerfiles}/menus`));
  }

  menusDePerfil(codPerfil: string): Promise<string[]> {
    return firstValueFrom(this.http.get<string[]>(`${this.urlPerfiles}/${encodeURIComponent(codPerfil)}/menus`));
  }

  /** Reemplaza los menús del perfil y actualiza a sus usuarios. */
  guardarMenusDePerfil(codPerfil: string, codMenus: string[], codUsuario: string | null): Promise<{ usuariosActualizados: number }> {
    return firstValueFrom(
      this.http.put<{ usuariosActualizados: number }>(`${this.urlPerfiles}/${encodeURIComponent(codPerfil)}/menus`, {
        codMenus,
        codUsuario,
      }),
    );
  }
}
