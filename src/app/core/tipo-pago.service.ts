import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface TipoPago {
  /** 01 efectivo, 02 yape, 03 plin, 04 tarjeta, 05 transferencia. */
  codigo: string;
  descripcion: string;
  /** '1' = habilitado, '0' = deshabilitado. */
  estado: string;
}

/** Código del tipo de pago "Efectivo": el único con monto recibido y vuelto. */
export const TIPO_PAGO_EFECTIVO = '01';

@Injectable({ providedIn: 'root' })
export class TipoPagoService {
  private readonly http = inject(HttpClient);

  /** GET /api/tipos-pago: solo los habilitados (combo de ventas). Se administran por SQL, no hay mantenimiento. */
  listarHabilitados(): Promise<TipoPago[]> {
    return firstValueFrom(this.http.get<TipoPago[]>(`${environment.apiUrl}/tipos-pago`, { params: { soloHabilitados: true } }));
  }
}
