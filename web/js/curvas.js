// Curvas (Curve) y degradados (Gradient) de Godot: leerlos, escribirlos y saber cuánto valen en cada punto.
// No sabe nada de la interfaz: sus hojas están en js/vista_curvas.js.
import { escribirFloat, escribirValor, leerValor, partir, T } from "./valores.js";

const numero = (texto) => Number(texto) || 0; // "inf" y "nan" también existen.

// ---------- Curvas ----------

export const [LIBRE, RECTA] = [0, 1]; // Cómo sale la curva de un punto, por cada lado.

/** Entre qué valores empieza la curva de cada propiedad de las partículas, como en Godot. Las demás, de 0 a 1. */
const RANGOS = [[/^angular_velocity/, -360, 360], [/^(linear|radial|tangential)_accel/, -200, 200], [/^damping/, 0, 100],
  [/^(angle|hue_variation)_/, -1, 1], [/^anim_speed/, 0, 200], [/^scale_over_velocity/, 0, 3]];
export function rangoDe(clase, nombre) {
  if (nombre.startsWith("orbit_velocity")) return clase === "ParticleProcessMaterial" ? [-2, 2] : [-500, 500];
  return RANGOS.find(([patron]) => patron.test(nombre))?.slice(1) ?? [0, 1];
}

/** → { min, max, desde, hasta, puntos: [{ x, y, izq, der, modoIzq, modoDer }] }. `izq` y `der` son las pendientes. */
export function leerCurva({ props }) {
  const [min, max, desde, hasta] = props._limits ? partir(props._limits).map(numero)
    : [props.min_value ?? 0, props.max_value ?? 1, 0, 1].map(Number); // Así las guardaban las versiones anteriores.
  const datos = partir(props._data ?? "[]");
  const puntos = [];
  for (let i = 0; i + 4 < datos.length; i += 5) {
    const [x, y] = leerValor(T.VECTOR2, datos[i]) ?? [0, 0];
    const [izq, der, modoIzq, modoDer] = datos.slice(i + 1, i + 5).map(numero);
    puntos.push({ x, y, izq, der, modoIzq, modoDer });
  }
  return { min, max, desde, hasta, puntos };
}

export function escribirCurva(recurso, { min, max, desde, hasta, puntos }) {
  const { _limits, _data, point_count, min_value, max_value, ...otras } = recurso.props;
  const limites = [min, max, desde, hasta];
  recurso.props = {
    // Los límites, antes que los puntos: al cargar, Godot los recorta con ellos.
    ...(limites.join() === "0,1,0,1" ? {} : { _limits: `[${limites.map(escribirFloat).join(", ")}]` }),
    ...otras,
    _data: `[${puntos.flatMap((p) => [escribirValor(T.VECTOR2, [p.x, p.y]), escribirFloat(p.izq), escribirFloat(p.der), p.modoIzq, p.modoDer]).join(", ")}]`,
    point_count: String(puntos.length),
  };
}

export function nuevaCurva([min, max] = [0, 1]) {
  const recurso = { tipo: "Curve", props: {} };
  const punto = (x) => ({ x, y: 1, izq: 0, der: 0, modoIzq: LIBRE, modoDer: LIBRE });
  escribirCurva(recurso, { min, max, desde: 0, hasta: 1, puntos: [punto(0), punto(1)] });
  return recurso;
}

/** Los lados rectos apuntan siempre al punto vecino. */
export function enderezar({ puntos }) {
  puntos.forEach((p, i) => {
    const [antes, despues] = [puntos[i - 1], puntos[i + 1]];
    if (antes && p.modoIzq === RECTA) p.izq = (p.y - antes.y) / (p.x - antes.x);
    if (despues && p.modoDer === RECTA) p.der = (despues.y - p.y) / (despues.x - p.x);
  });
}

export function valorEn({ puntos }, x) {
  if (!puntos.length) return 0;
  const i = puntos.findLastIndex((p) => p.x <= x);
  if (i < 0) return puntos[0].y;
  const [a, b] = [puntos[i], puntos[i + 1]];
  if (!b) return a.y;
  const largo = b.x - a.x;
  const t = (x - a.x) / largo;
  const [ya, yb] = [a.y + a.der * largo / 3, b.y - b.izq * largo / 3];
  return a.y * (1 - t) ** 3 + 3 * ya * t * (1 - t) ** 2 + 3 * yb * t ** 2 * (1 - t) + b.y * t ** 3;
}

// ---------- Degradados ----------

const SEGUIDO = 0, A_SALTOS = 1, CUBICO = 2; // interpolation_mode

/** → { modo, puntos: [{ x, color: [r, g, b, a] }] }, en orden. */
export function leerDegradado({ props }) {
  const numeros = (texto, defecto) => (texto === undefined ? defecto : partir(texto).map(numero));
  const xs = numeros(props.offsets, [0, 1]);
  const colores = numeros(props.colors, [0, 0, 0, 1, 1, 1, 1, 1]);
  return {
    modo: Number(props.interpolation_mode ?? SEGUIDO),
    puntos: xs.map((x, i) => ({ x, color: [0, 1, 2, 3].map((c) => colores[i * 4 + c] ?? 1) })).sort((a, b) => a.x - b.x),
  };
}

export function escribirDegradado(recurso, { modo, puntos }) {
  const { offsets, colors, interpolation_mode, ...otras } = recurso.props;
  const orden = [...puntos].sort((a, b) => a.x - b.x);
  const lista = (numeros) => numeros.map((n) => Number(n.toFixed(6))).join(", ");
  recurso.props = {
    ...(modo === SEGUIDO ? {} : { interpolation_mode: String(modo) }),
    ...otras,
    offsets: `PackedFloat32Array(${lista(orden.map((p) => p.x))})`,
    colors: `PackedColorArray(${lista(orden.flatMap((p) => p.color))})`,
  };
}

export const nuevoDegradado = () => ({ tipo: "Gradient", props: {} }); // De negro a blanco, como en Godot.

export function colorEn({ modo, puntos }, x) {
  const i = puntos.findLastIndex((p) => p.x <= x);
  if (i < 0) return puntos[0].color;
  const [a, b] = [puntos[i], puntos[i + 1]];
  if (!b || modo === A_SALTOS) return a.color;
  const t = (x - a.x) / (b.x - a.x);
  if (modo !== CUBICO) return a.color.map((c, k) => c + (b.color[k] - c) * t);
  const [antes, despues] = [puntos[i - 1] ?? a, puntos[i + 2] ?? b];
  return a.color.map((c, k) => {
    const [p, q, r] = [antes.color[k], b.color[k], despues.color[k]];
    return 0.5 * (2 * c + (q - p) * t + (2 * p - 5 * c + 4 * q - r) * t ** 2 + (3 * c - p - 3 * q + r) * t ** 3);
  });
}
