import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { Perfil, PermisoMenu, PermisosService, UsuarioForm, UsuarioLista } from '../../../core/permisos.service';
import { normalizar } from '../../../core/texto';

type Pestana = 'usuarios' | 'perfiles';

interface GrupoMenu {
  padre: PermisoMenu;
  hijos: PermisoMenu[];
}

/** Menús que el perfil Administrador (01) siempre conserva (la base los fuerza igual). */
const FIJOS_ADMIN = ['G01', 'G03'];

const FORM_VACIO: UsuarioForm = { dni: '', nombre: '', paterno: '', materno: '', genero: '', clave: '', codPerfil: '' };

@Component({
  selector: 'app-permisos',
  imports: [RouterLink],
  templateUrl: './permisos.html',
  styleUrl: './permisos.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Permisos {
  private readonly servicio = inject(PermisosService);
  private readonly auth = inject(AuthService);

  protected readonly pestana = signal<Pestana>('usuarios');
  protected readonly cargando = signal(true);
  protected readonly mensajeOk = signal('');
  protected readonly mensajeError = signal('');

  protected readonly usuarios = signal<UsuarioLista[]>([]);
  protected readonly perfiles = signal<Perfil[]>([]);
  protected readonly menus = signal<PermisoMenu[]>([]);

  /** DNI del usuario que tiene la sesión (para marcar "Tú" y bloquear su propio Deshabilitar). */
  protected readonly miDni = computed(() => this.auth.usuario()?.dni ?? '');

  // =============================== USUARIOS ===============================
  protected readonly filtro = signal('');
  protected readonly filtroEstado = signal<'todos' | '1' | '0'>('todos');
  /** '' = todos, 'none' = sin perfil, o el código del perfil. */
  protected readonly filtroPerfil = signal('');

  protected readonly usuariosVisibles = computed(() => {
    const texto = normalizar(this.filtro());
    const estado = this.filtroEstado();
    const perfil = this.filtroPerfil();
    return this.usuarios().filter(
      (u) =>
        (!texto || u.dni.includes(texto) || normalizar(u.nombreCompleto).includes(texto)) &&
        (estado === 'todos' || u.estado === estado) &&
        (!perfil || (perfil === 'none' ? !u.codPerfil : u.codPerfil === perfil)),
    );
  });

  protected readonly perfilesHabilitados = computed(() => this.perfiles().filter((p) => p.estado === '1'));

  protected readonly modalUsuario = signal(false);
  protected readonly editandoUsuario = signal<UsuarioLista | null>(null);
  protected readonly form = signal<UsuarioForm>({ ...FORM_VACIO });
  protected readonly clave2 = signal('');
  protected readonly guardando = signal(false);
  protected readonly errorForm = signal('');

  // =============================== PERFILES ===============================
  protected readonly perfilSel = signal<string | null>(null);
  /** Menús marcados en pantalla (aún sin guardar). */
  protected readonly marcados = signal<ReadonlySet<string>>(new Set());
  /** Menús guardados del perfil (para detectar cambios y descartar). */
  private readonly guardados = signal<ReadonlySet<string>>(new Set());

  protected readonly perfilActual = computed(() => this.perfiles().find((p) => p.codPerfil === this.perfilSel()) ?? null);
  protected readonly esAdmin = computed(() => this.perfilSel() === '01');

  protected readonly grupos = computed<GrupoMenu[]>(() => {
    const todos = this.menus();
    return todos
      .filter((m) => m.nivel === '1')
      .map((padre) => ({
        padre,
        hijos: todos.filter((m) => m.nivel === '2' && m.codMenu[0] === padre.codMenu[0]),
      }));
  });

  protected readonly hayCambios = computed(() => {
    const a = this.marcados();
    const b = this.guardados();
    return a.size !== b.size || [...a].some((c) => !b.has(c));
  });

  protected readonly modalPerfil = signal(false);
  protected readonly editandoPerfil = signal(false);
  protected readonly nombrePerfil = signal('');

  constructor() {
    void this.cargarTodo();
  }

  private async cargarTodo(): Promise<void> {
    this.cargando.set(true);
    try {
      const [usuarios, perfiles, menus] = await Promise.all([
        this.servicio.listarUsuarios(),
        this.servicio.listarPerfiles(),
        this.servicio.listarMenus(),
      ]);
      this.usuarios.set(usuarios);
      this.perfiles.set(perfiles);
      this.menus.set(menus);
      if (!this.perfilSel() && perfiles.length) await this.elegirPerfil(perfiles[0].codPerfil);
    } catch (e) {
      this.mensajeError.set(this.textoError(e, 'No se pudo cargar la información de permisos.'));
    } finally {
      this.cargando.set(false);
    }
  }

  private async recargarUsuariosYPerfiles(): Promise<void> {
    const [usuarios, perfiles] = await Promise.all([this.servicio.listarUsuarios(), this.servicio.listarPerfiles()]);
    this.usuarios.set(usuarios);
    this.perfiles.set(perfiles);
  }

  private textoError(e: unknown, porDefecto: string): string {
    return (e instanceof HttpErrorResponse ? e.error?.mensaje : null) ?? porDefecto;
  }

  private limpiarMensajes(): void {
    this.mensajeOk.set('');
    this.mensajeError.set('');
  }

  protected elegirPestana(p: Pestana): void {
    this.pestana.set(p);
    this.limpiarMensajes();
  }

  // ---------------------------------------------------------------- usuarios: popup
  protected abrirNuevoUsuario(): void {
    this.limpiarMensajes();
    this.errorForm.set('');
    this.editandoUsuario.set(null);
    this.form.set({ ...FORM_VACIO });
    this.clave2.set('');
    this.modalUsuario.set(true);
  }

  protected abrirEditarUsuario(u: UsuarioLista): void {
    this.limpiarMensajes();
    this.errorForm.set('');
    this.editandoUsuario.set(u);
    this.form.set({
      dni: u.dni,
      nombre: u.nombre,
      paterno: u.paterno,
      materno: u.materno ?? '',
      genero: u.genero ?? '',
      clave: '',
      codPerfil: u.codPerfil ?? '',
    });
    this.clave2.set('');
    this.modalUsuario.set(true);
  }

  protected cerrarModalUsuario(): void {
    if (this.guardando()) return;
    this.modalUsuario.set(false);
  }

  protected campo(nombre: keyof UsuarioForm, valor: string): void {
    this.form.update((f) => ({ ...f, [nombre]: valor }));
  }

  protected async guardarUsuario(): Promise<void> {
    this.errorForm.set('');
    const f = this.form();
    const nuevo = this.editandoUsuario() === null;

    if (nuevo && !/^[0-9A-Za-z]{8,20}$/.test(f.dni.trim())) {
      this.errorForm.set('El DNI debe tener entre 8 y 20 letras o números, sin espacios.');
      return;
    }
    if (!f.nombre.trim() || !f.paterno.trim()) {
      this.errorForm.set('Ingrese el nombre y el apellido paterno.');
      return;
    }
    if ((nuevo || f.clave) && f.clave.length < 6) {
      this.errorForm.set('La clave debe tener al menos 6 caracteres.');
      return;
    }
    if (f.clave !== this.clave2()) {
      this.errorForm.set('Las claves no coinciden.');
      return;
    }

    const actor = this.miDni() || null;
    this.guardando.set(true);
    try {
      if (nuevo) {
        await this.servicio.registrarUsuario(f, actor);
      } else {
        await this.servicio.actualizarUsuario(f, actor);
      }
      this.modalUsuario.set(false);
      this.mensajeOk.set(nuevo ? 'El usuario se registró correctamente.' : 'El usuario se actualizó correctamente.');
      await this.recargarUsuariosYPerfiles();
    } catch (e) {
      this.errorForm.set(this.textoError(e, 'No se pudo guardar. Intente nuevamente.'));
    } finally {
      this.guardando.set(false);
    }
  }

  protected async cambiarEstadoUsuario(u: UsuarioLista): Promise<void> {
    this.limpiarMensajes();
    const nuevo: '0' | '1' = u.estado === '1' ? '0' : '1';
    try {
      await this.servicio.cambiarEstadoUsuario(u.dni, nuevo, this.miDni() || null);
      this.mensajeOk.set(nuevo === '1' ? `Se habilitó a ${u.nombreCompleto}.` : `Se deshabilitó a ${u.nombreCompleto}.`);
      await this.recargarUsuariosYPerfiles();
    } catch (e) {
      this.mensajeError.set(this.textoError(e, 'No se pudo cambiar el estado.'));
    }
  }

  // ---------------------------------------------------------------- perfiles: árbol de menús
  protected async elegirPerfil(cod: string): Promise<void> {
    this.perfilSel.set(cod);
    try {
      const codigos = await this.servicio.menusDePerfil(cod);
      this.guardados.set(new Set(codigos));
      this.marcados.set(new Set(codigos));
    } catch (e) {
      this.mensajeError.set(this.textoError(e, 'No se pudieron cargar los menús del perfil.'));
    }
  }

  protected estaMarcado(cod: string): boolean {
    return this.marcados().has(cod);
  }

  /** Los menús fijos del Administrador no se pueden quitar. */
  protected fijo(cod: string): boolean {
    return this.esAdmin() && FIJOS_ADMIN.includes(cod);
  }

  protected alternarPadre(g: GrupoMenu): void {
    if (this.fijo(g.padre.codMenu)) return;
    const set = new Set(this.marcados());
    if (set.has(g.padre.codMenu)) {
      set.delete(g.padre.codMenu);
      g.hijos.filter((h) => !this.fijo(h.codMenu)).forEach((h) => set.delete(h.codMenu));
      // si quedó un hijo fijo, el padre se queda
      if (g.hijos.some((h) => this.fijo(h.codMenu))) set.add(g.padre.codMenu);
    } else {
      set.add(g.padre.codMenu);
      g.hijos.forEach((h) => set.add(h.codMenu));
    }
    this.marcados.set(set);
  }

  protected alternarHijo(g: GrupoMenu, h: PermisoMenu): void {
    if (this.fijo(h.codMenu)) return;
    const set = new Set(this.marcados());
    if (set.has(h.codMenu)) {
      set.delete(h.codMenu);
    } else {
      set.add(h.codMenu);
      set.add(g.padre.codMenu); // el menú principal se agrega solo
    }
    this.marcados.set(set);
  }

  protected marcarTodo(valor: boolean): void {
    const set = new Set<string>();
    if (valor) this.menus().forEach((m) => set.add(m.codMenu));
    if (this.esAdmin()) FIJOS_ADMIN.forEach((c) => set.add(c));
    this.marcados.set(set);
  }

  protected descartar(): void {
    this.marcados.set(new Set(this.guardados()));
  }

  protected async guardarMenus(): Promise<void> {
    const cod = this.perfilSel();
    if (!cod) return;
    this.limpiarMensajes();
    this.guardando.set(true);
    try {
      const r = await this.servicio.guardarMenusDePerfil(cod, [...this.marcados()], this.miDni() || null);
      this.mensajeOk.set(
        r.usuariosActualizados === 0
          ? 'Los menús del perfil se guardaron. Ningún usuario tiene este perfil todavía.'
          : `Los menús del perfil se guardaron y se actualizaron ${r.usuariosActualizados} usuario(s). Verán el cambio al volver a iniciar sesión.`,
      );
      await this.elegirPerfil(cod); // la base pudo agregar menús principales
      this.perfiles.set(await this.servicio.listarPerfiles());
    } catch (e) {
      this.mensajeError.set(this.textoError(e, 'No se pudieron guardar los menús.'));
    } finally {
      this.guardando.set(false);
    }
  }

  // ---------------------------------------------------------------- perfiles: popup nombre
  protected abrirNuevoPerfil(): void {
    this.limpiarMensajes();
    this.errorForm.set('');
    this.editandoPerfil.set(false);
    this.nombrePerfil.set('');
    this.modalPerfil.set(true);
  }

  protected abrirEditarPerfil(): void {
    const p = this.perfilActual();
    if (!p) return;
    this.limpiarMensajes();
    this.errorForm.set('');
    this.editandoPerfil.set(true);
    this.nombrePerfil.set(p.nombre);
    this.modalPerfil.set(true);
  }

  protected cerrarModalPerfil(): void {
    if (this.guardando()) return;
    this.modalPerfil.set(false);
  }

  protected async guardarPerfil(): Promise<void> {
    this.errorForm.set('');
    const nombre = this.nombrePerfil().trim();
    if (!nombre) {
      this.errorForm.set('Ingrese el nombre del perfil.');
      return;
    }
    const actor = this.miDni() || null;
    this.guardando.set(true);
    try {
      if (this.editandoPerfil()) {
        const p = this.perfilActual()!;
        await this.servicio.actualizarPerfil(p.codPerfil, nombre, p.estado === '0' ? '0' : '1', actor);
        this.mensajeOk.set('El perfil se renombró correctamente.');
        this.modalPerfil.set(false);
        await this.recargarUsuariosYPerfiles();
      } else {
        const nuevo = await this.servicio.registrarPerfil(nombre, actor);
        this.mensajeOk.set(`El perfil "${nuevo.nombre}" se creó. Marque sus menús y guarde.`);
        this.modalPerfil.set(false);
        await this.recargarUsuariosYPerfiles();
        await this.elegirPerfil(nuevo.codPerfil);
      }
    } catch (e) {
      this.errorForm.set(this.textoError(e, 'No se pudo guardar. Intente nuevamente.'));
    } finally {
      this.guardando.set(false);
    }
  }

  /** Habilita/deshabilita el perfil seleccionado (el Administrador no se deshabilita; la base valida los usuarios). */
  protected async cambiarEstadoPerfil(): Promise<void> {
    const p = this.perfilActual();
    if (!p) return;
    this.limpiarMensajes();
    const nuevo: '0' | '1' = p.estado === '1' ? '0' : '1';
    try {
      await this.servicio.actualizarPerfil(p.codPerfil, p.nombre, nuevo, this.miDni() || null);
      this.mensajeOk.set(nuevo === '1' ? 'El perfil se habilitó.' : 'El perfil se deshabilitó.');
      await this.recargarUsuariosYPerfiles();
    } catch (e) {
      this.mensajeError.set(this.textoError(e, 'No se pudo cambiar el estado del perfil.'));
    }
  }

  protected totalMarcados(): number {
    return this.marcados().size;
  }
}
