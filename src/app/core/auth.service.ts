import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface LoginRequest {
  dni: string;
  clave: string;
}

export interface LoginResponse {
  idUsuario: number;
  nombreCompleto: string;
  nombre: string;
  dni: string;
}
const STORAGE_KEY = 'usuario';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);

  readonly usuario = signal<LoginResponse | null>(this.leerDeStorage());

  async login(dni: string, clave: string, remember: boolean): Promise<LoginResponse> {
    const body: LoginRequest = { dni, clave };
    const respuesta = await firstValueFrom(
      this.http.post<LoginResponse>(`${environment.apiUrl}/usuarios/login`, body)
    );

    this.usuario.set(respuesta);
    const storage = remember ? localStorage : sessionStorage;
    storage.setItem(STORAGE_KEY, JSON.stringify(respuesta));

    return respuesta;
  }
  logout(): void {
    this.usuario.set(null);
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
  }

  private leerDeStorage(): LoginResponse | null {
    const raw = localStorage.getItem(STORAGE_KEY) ?? sessionStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  }
}