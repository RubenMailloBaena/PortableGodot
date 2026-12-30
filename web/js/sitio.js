// Cambiar un nodo de padre sin que cambie de sitio en la escena, como hace el editor de Godot.
//
// Una transformación es { m, p }: la matriz, por filas (2 × 2 o 3 × 3), y la posición.
import { hereda } from "./clases.js";
import { anclas, escribirRect, leerRect, tienePosicion } from "./control.js";
import { padreDe } from "./escena.js";
import { matrizDe, ponerMatriz } from "./espacio.js";
import { heredado, ordenar } from "./propiedades.js";
import { escribirValor, leerValor, sonIguales, T } from "./valores.js";

// Los coloca otro nodo cuando el juego está en marcha: aquí no se sabe dónde están.
const LOS_LLEVA_OTRO = ["PathFollow2D", "PathFollow3D", "BoneAttachment3D"];

const leer = (nodo, clave, tipo) => leerValor(tipo, nodo.props[clave] ?? heredado(nodo, clave));
const aparte = (nodo) => (nodo.props.top_level ?? nodo.base?.top_level) === "true";

// ---------- Cuentas ----------

const aplicar = ({ m, p }, v) => m.map((fila, i) => fila.reduce((s, n, j) => s + n * v[j], p[i]));
const juntar = (a, b) => ({ m: a.m.map((fila) => b.m[0].map((_, c) => fila.reduce((s, n, j) => s + n * b.m[j][c], 0))), p: aplicar(a, b.p) });
const identidad = (n) => ({ m: Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => Number(i === j))), p: Array(n).fill(0) });

function invertir({ m, p }) {
  const n = m.length;
  const menor = (i, j) => { // Sin la fila i ni la columna j.
    const [a, b = []] = m.filter((_, f) => f !== i).map((fila) => fila.filter((_, c) => c !== j));
    return b.length ? a[0] * b[1] - a[1] * b[0] : a[0];
  };
  const adjunto = (i, j) => ((i + j) % 2 ? -1 : 1) * menor(i, j);
  const determinante = m[0].reduce((s, v, j) => s + v * adjunto(0, j), 0);
  if (Math.abs(determinante) < 1e-12) return null; // Aplastado a escala 0: no hay forma de volver.
  const inversa = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => adjunto(j, i) / determinante));
  return { m: inversa, p: aplicar({ m: inversa, p: Array(n).fill(0) }, p.map((v) => -v)) };
}

// ---------- Nodos ----------

function de2D(nodo) {
  const giro = leer(nodo, "rotation", T.FLOAT);
  const [x, y] = leer(nodo, "scale", T.VECTOR2);
  const torcido = giro + leer(nodo, "skew", T.FLOAT);
  return { m: [[Math.cos(giro) * x, -Math.sin(torcido) * y], [Math.sin(giro) * x, Math.cos(torcido) * y]], p: leer(nodo, "position", T.VECTOR2) };
}

/** @param {boolean} esquina basta con saber dónde está su esquina, porque no se va a mover él */
function deControl(nodo, padre, esquina) {
  const seSabe = tienePosicion(nodo) || (esquina && !anclas(nodo)[0] && !anclas(nodo)[1]);
  if (!seSabe || (padre && hereda(padre.tipo, "Container"))) return null; // Depende del tamaño de su padre.
  const p = leerValor(T.VECTOR2, leerRect(nodo, "position"));
  const giro = leer(nodo, "rotation", T.FLOAT);
  const [x, y] = leer(nodo, "scale", T.VECTOR2);
  if (!giro && x === 1 && y === 1) return { ...identidad(2), p };
  if (!tienePosicion(nodo) || leer(nodo, "pivot_offset_ratio", T.VECTOR2)?.some(Boolean)) return null;
  const eje = leer(nodo, "pivot_offset", T.VECTOR2);
  const m = [[Math.cos(giro) * x, -Math.sin(giro) * y], [Math.sin(giro) * x, Math.cos(giro) * y]];
  return { m, p: aplicar({ m, p: eje.map((v, i) => v + p[i]) }, eje.map((v) => -v)) };
}

/** La transformación de un nodo respecto a su padre, o null si no se puede saber. */
const suya = (raiz, nodo, esquina) => (LOS_LLEVA_OTRO.includes(nodo.tipo) ? null
  : hereda(nodo.tipo, "Node3D") ? matrizDe(nodo) : hereda(nodo.tipo, "Node2D") ? de2D(nodo) : deControl(nodo, padreDe(raiz, nodo), esquina));

const familiaDe = ({ tipo }) => ["CanvasItem", "Node3D"].find((c) => hereda(tipo, c));

/** Los nodos que lo mueven a él, del más cercano al más lejano. */
function queLoMueven(raiz, nodo) {
  const familia = familiaDe(nodo);
  const lista = [];
  for (let n = nodo; !aparte(n);) {
    n = padreDe(raiz, n);
    if (!n || !hereda(n.tipo, familia)) break;
    lista.push(n);
  }
  return lista;
}

function guardar(nodo, clave, tipo, valor) {
  const texto = escribirValor(tipo, valor);
  if (sonIguales(tipo, texto, heredado(nodo, clave))) delete nodo.props[clave];
  else nodo.props[clave] = texto;
}

function poner2D(nodo, { m, p }, soloLugar) {
  const limpio = (n, cifras) => Number(n.toFixed(cifras)) || 0;
  guardar(nodo, "position", T.VECTOR2, p.map((v) => limpio(v, 3)));
  if (soloLugar) return;
  const [x, y] = [0, 1].map((c) => Math.hypot(m[0][c], m[1][c]));
  if (!x || !y) return;
  const signo = m[0][0] * m[1][1] - m[0][1] * m[1][0] < 0 ? -1 : 1;
  const coseno = signo * (m[0][0] * m[0][1] + m[1][0] * m[1][1]) / (x * y);
  guardar(nodo, "rotation", T.FLOAT, limpio(Math.atan2(m[1][0], m[0][0]), 6));
  guardar(nodo, "scale", T.VECTOR2, [limpio(x, 5), limpio(signo * y, 5)]);
  guardar(nodo, "skew", T.FLOAT, limpio(Math.acos(Math.max(-1, Math.min(1, coseno))) - Math.PI / 2, 6));
}

/** Lleva un nodo sin girar ni escalar al centro de los que tiene dentro, sin que ellos se muevan: así se gira y se escala desde ahí. */
export function centrar(grupo) {
  const en3D = hereda(grupo.tipo, "Node3D");
  const suyos = grupo.hijos.filter((n) => hereda(n.tipo, en3D ? "Node3D" : "Node2D") && !aparte(n) && !LOS_LLEVA_OTRO.includes(n.tipo));
  // Si uno no se puede mover, el grupo tampoco.
  if (!suyos.length || suyos.length < grupo.hijos.filter(familiaDe).length) return;
  const tipo = en3D ? T.VECTOR3 : T.VECTOR2;
  if (en3D && suyos.some((n) => !matrizDe(n))) return;
  const lugares = suyos.map((n) => (en3D ? matrizDe(n).p : leer(n, "position", tipo)));
  const centro = lugares[0].map((_, i) => Number((lugares.reduce((s, p) => s + p[i], 0) / suyos.length).toFixed(en3D ? 2 : 0)) || 0);
  const poner = (n, p) => {
    const valor = p.map((v) => Number(v.toFixed(en3D ? 5 : 3)) || 0);
    if (en3D) ponerMatriz(n, { m: matrizDe(n).m, p: valor });
    else guardar(n, "position", tipo, valor);
    ordenar(n);
  };
  poner(grupo, centro);
  suyos.forEach((n, i) => poner(n, lugares[i].map((v, j) => v - centro[j])));
}

/** Hace un cambio en el árbol que mueve unos nodos de padre, y los deja donde estaban. Los que no se puede, conservan sus números. */
export function conSuSitio(raiz, nodos, cambiar) {
  const antes = nodos.map((n) => {
    if (!familiaDe(n)) return null;
    const cadena = queLoMueven(raiz, n);
    return { cadena, cada: new Map(cadena.map((m) => [m, suya(raiz, m, true)])), local: suya(raiz, n) };
  });
  cambiar();
  for (const [i, nodo] of nodos.entries()) {
    const { cadena, cada, local } = antes[i] ?? {};
    if (!local || aparte(nodo)) continue;
    const ahora = queLoMueven(raiz, nodo);
    // Lo que sigue teniendo por encima no cuenta, y así tampoco importa si no se sabe dónde está.
    while (cadena.length && cadena.at(-1) === ahora.at(-1)) { cadena.pop(); ahora.pop(); }
    const total = (lista, de) => lista.reduceRight((t, n) => { const l = t && de(n); return l && juntar(t, l); }, identidad(local.p.length));
    const [viejo, nuevo] = [total(cadena, (n) => cada.get(n)), total(ahora, (n) => suya(raiz, n, true))];
    const vuelta = nuevo && invertir(nuevo);
    if (!viejo || !vuelta) continue;
    const paso = juntar(vuelta, viejo);
    const soloLugar = paso.m.every((fila, f) => fila.every((v, c) => Math.abs(v - Number(f === c)) < 1e-9));
    if (soloLugar && paso.p.every((v) => Math.abs(v) < 1e-9)) continue;
    if (hereda(nodo.tipo, "Node3D")) ponerMatriz(nodo, juntar(paso, local));
    else if (hereda(nodo.tipo, "Node2D")) poner2D(nodo, juntar(paso, local), soloLugar);
    else if (!hereda(padreDe(raiz, nodo).tipo, "Container")) { // De un Control, como Godot, solo la posición.
      const va = aplicar(paso, local.p); // Con giro, su esquina no está en su posición.
      escribirRect(nodo, "position", leerValor(T.VECTOR2, leerRect(nodo, "position")).map((v, i) => Number((v + va[i] - local.p[i]).toFixed(3))));
    }
    ordenar(nodo);
  }
}
