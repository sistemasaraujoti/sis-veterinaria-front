/** Utilidades de color para la Paleta de colores (hex, HSV y familias). */

export const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

/** Las 9 familias que acepta el backend (mismo orden y nombres que ColorReglas.Familias). */
export const FAMILIAS: { nombre: string; color: string }[] = [
  { nombre: 'Rojos', color: '#d32f2f' },
  { nombre: 'Naranjas', color: '#f57c00' },
  { nombre: 'Amarillos', color: '#fbc02d' },
  { nombre: 'Verdes', color: '#388e3c' },
  { nombre: 'Azules', color: '#1976d2' },
  { nombre: 'Morados', color: '#7b1fa2' },
  { nombre: 'Rosados', color: '#ec407a' },
  { nombre: 'Marrones', color: '#795548' },
  { nombre: 'Neutros', color: '#9e9e9e' },
];

/** Colores comunes para partir de uno al elegir. */
export const BASE_COLORES: string[] = [
  '#000000', '#FFFFFF', '#9E9E9E', '#D32F2F', '#F57C00', '#FBC02D', '#388E3C', '#1976D2',
  '#7B1FA2', '#EC407A', '#795548', '#00897B', '#1A237E', '#F5F5DC', '#800000', '#808000',
];

/** [r, g, b] de 0 a 255. */
export function hexARgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.substring(i, i + 2), 16)) as [number, number, number];
}

/** [h (0-360), s (0-1), v (0-1)]. */
export function hexAHsv(hex: string): [number, number, number] {
  const [r, g, b] = hexARgb(hex).map((x) => x / 255);
  const mx = Math.max(r, g, b);
  const d = mx - Math.min(r, g, b);
  let h = 0;
  if (d) {
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return [h, mx ? d / mx : 0, mx];
}

export function hsvAHex(h: number, s: number, v: number): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return (
    '#' +
    [f(5), f(3), f(1)]
      .map((x) => Math.round(x * 255).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/** [h (0-360), s (0-1), l (0-1)]. */
function hexAHsl(hex: string): [number, number, number] {
  const [r, g, b] = hexARgb(hex).map((x) => x / 255);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  let h = 0;
  let s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}

/** Familia sugerida para un color (el usuario puede cambiarla). */
export function familiaDe(hex: string): string {
  if (!HEX_RE.test(hex)) return 'Neutros';
  const [h, s, l] = hexAHsl(hex);
  if (s < 0.12 || l < 0.1 || l > 0.93) return 'Neutros';
  if (h >= 15 && h < 45 && l < 0.4) return 'Marrones';
  if (h < 15 || h >= 345) return l > 0.75 ? 'Rosados' : 'Rojos';
  if (h < 45) return 'Naranjas';
  if (h < 70) return 'Amarillos';
  if (h < 170) return 'Verdes';
  if (h < 260) return 'Azules';
  if (h < 300) return 'Morados';
  return 'Rosados';
}

/** Clave para ordenar "por tono": primero los colores, al final los grises (de oscuro a claro). */
export function claveTono(hex: string): number {
  const [h, s, l] = hexAHsl(hex);
  return s < 0.12 ? 1000 + l * 100 : h;
}
