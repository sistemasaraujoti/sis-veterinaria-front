import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ThemeService } from '../../../core/theme.service';
import { AuthService } from '../../../core/auth.service';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  templateUrl: './login.html',
  styleUrl: './login.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Login {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly tema = inject(ThemeService);

  protected alternarTema(): void {
    this.tema.setTheme(this.tema.resolvedTheme() === 'dark' ? 'light' : 'dark');
  }

  protected readonly submitting = signal(false);
  protected readonly submitted = signal(false);
  protected readonly loginError = signal<string | null>(null);

  protected readonly form = this.fb.group({
    dni: ['', [Validators.required, Validators.maxLength(20)]],
    password: ['', [Validators.required, Validators.minLength(6)]],
    remember: [false],
  });
   protected async onSubmit(): Promise<void> {
    this.submitted.set(true);
    this.loginError.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
     this.submitting.set(true);
    const { dni, password, remember } = this.form.getRawValue();

    try {
      await this.auth.login(dni, password, remember);
      this.router.navigateByUrl('/app/dashboard');
    } catch (err) {
      //aqui es donde muestra el mensaje de error desde el api
      if (err instanceof HttpErrorResponse && err.status === 401) {
        this.loginError.set(err.error?.mensaje ?? 'DNI o clave incorrectos.');
      } else {
        this.loginError.set('Ocurrió un error. Intentá nuevamente más tarde.');
      }
      // y este es el finañ
    } finally {
      this.submitting.set(false);
    }
  }
  protected invalid(control: 'dni' | 'password'): boolean {
    const c = this.form.controls[control];
    return c.invalid && (c.touched || this.submitted());
  }
}