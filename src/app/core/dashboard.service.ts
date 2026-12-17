import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

/** Tope mensual del Nuevo RUS (solo administrador). */
export interface DashboardTope {
  aplica: boolean;
  categoria: number;
  tope: number;
  acumulado: number;
}

/** Caja abierta (solo administrador). */
export interface DashboardCaja {
  abierta: boolean;
  fechaApertura: string | null;
  efectivoEsperado: number;
}

export interface DashboardPrenda {
  nombre: string;
  unidades: number;
}

export interface DashboardUsuario {
  codUsuario: string;
  nombre: string;
  total: number;
}

/** Espejo de DashboardDto del backend. */
export interface Dashboard {
  /** true = el usuario no es administrador: solo ve sus ventas. */
  soloPropio: boolean;
  fecha: string;
  anio: number;
  ventasHoy: number;
  boletasHoy: number;
  ventasAyer: number;
  ventasMes: number;
  boletasMes: number;
  unidadesHoy: number;
  unidadesAyer: number;
  ticketPromedioHoy: number;
  tope: DashboardTope | null;
  caja: DashboardCaja | null;
  ventasPorMes: number[];
  ventasPorMesAnterior: number[];
  ventasPorDia: number[];
  /** AAAA-MM del gráfico por día. */
  mesDias: string;
  prendas: DashboardPrenda[];
  porUsuario: DashboardUsuario[] | null;
  /** M este mes, H hoy, A mes anterior. */
  periodoUsuario: 'M' | 'H' | 'A';
  totalPorUsuario: number;
}

export interface DashboardFiltros {
  anio?: number;
  periodoUsuario?: 'M' | 'H' | 'A';
  /** 0 este mes, -1 mes anterior (gráfico por día). */
  mesOffset?: 0 | -1;
}

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly http = inject(HttpClient);

  /** GET /api/dashboard: cifras y gráficos. El backend decide el alcance según el perfil del usuario. */
  obtener(codUsuario: string, filtros: DashboardFiltros = {}): Promise<Dashboard> {
    let params = new HttpParams().set('codUsuario', codUsuario);
    if (filtros.anio) params = params.set('anio', filtros.anio);
    if (filtros.periodoUsuario) params = params.set('periodoUsuario', filtros.periodoUsuario);
    if (filtros.mesOffset) params = params.set('mesOffset', filtros.mesOffset);
    return firstValueFrom(this.http.get<Dashboard>(`${environment.apiUrl}/dashboard`, { params }));
  }
}
