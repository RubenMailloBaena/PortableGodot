// Los puntos de un camino, una línea o un polígono: leerlos y escribirlos como Godot, y lo que se hace con ellos.
// Aquí un punto es { p, entra, sale, giro }: dónde está, sus asas (medidas desde él) y, en 3D, su inclinación.
import { partir } from "./valores.js";

/** Dónde los guarda cada nodo. Los que no dicen `cierra` ni `cerrado` se cierran volviendo a poner el primer punto. */
const NODOS = {
  Line2D: { propiedad: "points", cierra: "closed" },
  Polygon2D: { propiedad: "polygon", cerrado: true },
  CollisionPolygon2D: { propiedad: "polygon", cerrado: true },
  NavigationRegion2D: { propiedad: "navigation_polygon", recurso: "NavigationPolygon", cerrado: true },
  Path2D: { propiedad: "curve", recurso: "Curve2D" },
  Path3D: { propiedad: "curve", recurso: "Curve3D", cierra: "closed" },
};

export const llevaPuntos = (nodo) => nodo.tipo in NODOS;
export const esCurva = (nodo) => /^Path[23]D$/.test(nodo.tipo);
export const siempreCerrado = (nodo) => Boolean(NODOS[nodo.tipo].cerrado);
export const ejesDe = (nodo) => (nodo.tipo === "Path3D" ? 3 : 2);

const mas = (a, b) => a.map((v, i) => v + b[i]);
export const menos = (a, b) => a.map((v, i) => v - b[i]);
const por = (a, n) => a.map((v) => v * n);
const largo = (a) => Math.hypot(...a);
const entre = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export const crearPunto = (p) => ({ p, entra: p.map(() => 0), sale: p.map(() => 0), giro: 0 });

/** Un polígono que en el PC se ha repartido en trozos, o que tiene datos de cada punto: con más o menos puntos, no cuadrarían. */
export const soloMover = (nodo) => nodo.tipo === "Polygon2D" &&
  ["uv", "vertex_colors", "polygons", "internal_vertex_count"].some((n) => /[1-9]|\(.*\d.*\)/s.test(nodo.props[n] ?? nodo.base?.[n] ?? ""));

// ---------- Leer y escribir ----------

/** "PackedVector2Array(1, 2, 3, 4)" → [1, 2, 3, 4] */
const numeros = (texto) => (texto?.match(/^Packed\w+\(([^)]*)\)/)?.[1].match(/[^,\s]+/g) ?? []).map(Number);
const enGrupos = (lista, n) => Array.from({ length: Math.floor(lista.length / n) }, (_, i) => lista.slice(i * n, i * n + n));
const escribir = (tipo, lista) => `Packed${tipo}Array(${lista.map((n) => Number(n.toFixed(4)) || 0).join(", ")})`;
const parteDe = (texto, nombre) => texto?.match(new RegExp(`"${nombre}":\\s*(Packed\\w+\\([^)]*\\))`))?.[1];

const valorDe = (nodo, propiedad) => nodo.props[propiedad] ?? nodo.base?.[propiedad];

/** → { puntos, cerrado } */
export function leerPuntos(nodo) {
  const { propiedad, recurso, cierra, cerrado } = NODOS[nodo.tipo];
  const valor = valorDe(nodo, propiedad);
  if (!recurso) return { puntos: enGrupos(numeros(valor), 2).map(crearPunto), cerrado: cerrado ?? valorDe(nodo, cierra) === "true" };
  const props = valor?.props ?? {};
  if (recurso === "NavigationPolygon") return { puntos: enGrupos(numeros(contornos(props)[0]), 2).map(crearPunto), cerrado: true };
  const ejes = ejesDe(nodo);
  const giros = numeros(parteDe(props._data, "tilts"));
  const puntos = enGrupos(numeros(parteDe(props._data, "points")), ejes * 3).map((n, i) => {
    const [entra, sale, p] = enGrupos(n, ejes);
    return { p, entra, sale, giro: giros[i] ?? 0 };
  });
  if (cierra) return { puntos, cerrado: props[cierra] === "true" };
  const vuelve = puntos.length > 3 && puntos[0].p.join() === puntos.at(-1).p.join();
  if (vuelve) puntos[0].entra = puntos.pop().entra;
  return { puntos, cerrado: vuelve };
}

/** Los de un NavigationPolygon: cada uno, un texto. Aquí solo se edita el primero. */
const contornos = (props) => (props.outlines ? partir(props.outlines.replace(/^Array\[\w+\]\((.*)\)$/s, "$1")) : []);

/** El recurso de un nodo, para cambiarlo. En una copia de otra escena, uno suyo: el original no se toca. */
export function recursoPropio(nodo, propiedad, tipo) {
  const base = nodo.base?.[propiedad];
  nodo.props[propiedad] ??= { tipo, props: { ...base?.props } };
  return nodo.props[propiedad];
}

export function escribirPuntos(nodo, { puntos, cerrado }) {
  const { propiedad, recurso, cierra } = NODOS[nodo.tipo];
  if (!recurso) {
    nodo.props[propiedad] = escribir("Vector2", puntos.flatMap((q) => q.p));
    if (cierra) delete nodo.props[cierra];
    if (cierra && cerrado !== (valorDe(nodo, cierra) === "true")) nodo.props[cierra] = String(cerrado);
    return;
  }
  const { props } = recursoPropio(nodo, propiedad, recurso);
  if (recurso === "NavigationPolygon") {
    props.outlines = `Array[PackedVector2Array]([${[escribir("Vector2", puntos.flatMap((q) => q.p)), ...contornos(props).slice(1)].join(", ")}])`;
    return;
  }
  const todos = puntos.map((q) => ({ ...q }));
  if (cierra && cerrado) props[cierra] = "true";
  else if (cierra) delete props[cierra];
  else if (cerrado && todos.length > 2) {
    todos.push({ ...todos[0], sale: todos[0].sale.map(() => 0) });
    todos[0].entra = todos[0].entra.map(() => 0);
  }
  const datos = [`"points": ${escribir(`Vector${ejesDe(nodo)}`, todos.flatMap((q) => [...q.entra, ...q.sale, ...q.p]))}`];
  if (recurso === "Curve3D") datos.push(`"tilts": ${escribir("Float32", todos.map((q) => q.giro))}`);
  props._data = `{\n${datos.join(",\n")}\n}`;
  props.point_count = String(todos.length);
}

/** Lo que hay que darle al visor para que lo dibuje: { propiedad: texto o recurso }. */
export function valoresPara(nodo) {
  const { propiedad, cierra, recurso } = NODOS[nodo.tipo];
  const nombres = cierra && !recurso ? [propiedad, cierra] : [propiedad];
  return Object.fromEntries(nombres.map((n) => [n, valorDe(nodo, n)]).filter(([, valor]) => valor !== undefined));
}

// ---------- Cambiar ----------

/** Pone un punto en medio de un lado, sin cambiar su forma. Devuelve qué número tiene. */
export function insertar(puntos, lado, t, lugar) {
  const [a, b] = [puntos[lado], puntos[(lado + 1) % puntos.length]];
  const nuevo = { ...crearPunto(lugar), giro: a.giro + (b.giro - a.giro) * t };
  if (largo(a.sale) || largo(b.entra)) { // De Casteljau.
    const [c1, c2] = [mas(a.p, a.sale), mas(b.p, b.entra)];
    const [x, y, z] = [entre(a.p, c1, t), entre(c1, c2, t), entre(c2, b.p, t)];
    const [u, v] = [entre(x, y, t), entre(y, z, t)];
    nuevo.p = entre(u, v, t);
    nuevo.entra = menos(u, nuevo.p);
    nuevo.sale = menos(v, nuevo.p);
    a.sale = menos(x, a.p);
    b.entra = menos(z, b.p);
  }
  puntos.splice(lado + 1, 0, nuevo);
  return lado + 1;
}

/** Curva un punto recto, siguiendo la dirección de sus vecinos, o vuelve recto uno curvo. */
export function curvar({ puntos, cerrado }, i) {
  const punto = puntos[i];
  if (largo(punto.entra) || largo(punto.sale)) {
    punto.entra = punto.entra.map(() => 0);
    punto.sale = punto.sale.map(() => 0);
    return;
  }
  const vecino = (j) => (cerrado ? puntos.at(j % puntos.length) : puntos[j]);
  const [antes, despues] = [vecino(i - 1), vecino(i + 1)];
  if (!antes && !despues) return;
  punto.sale = por(menos((despues ?? punto).p, (antes ?? punto).p), antes && despues ? 1 / 4 : 1 / 3);
  punto.entra = por(punto.sale, -1);
}

/** Mueve un asa. Si la otra estaba enfrente, la sigue: así la curva no hace un pico. */
export function moverAsa(punto, cual, valor) {
  const otra = cual === "sale" ? "entra" : "sale";
  const [una, dos] = [largo(punto[cual]), largo(punto[otra])];
  const enfrente = una && dos && largo(mas(por(punto[cual], 1 / una), por(punto[otra], 1 / dos))) < 0.01;
  punto[cual] = valor;
  if (enfrente && largo(valor)) punto[otra] = por(valor, Math.abs(una - dos) < una * 0.001 ? -1 : -dos / largo(valor));
}

/** Si algún lado de un polígono cruza otro: Godot no sabe rellenarlo. */
export function seCruza(puntos) {
  const p = puntos.map((q) => q.p);
  const n = p.length;
  const lado = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // Son vecinos.
      const [a, b, c, d] = [p[i], p[i + 1], p[j], p[(j + 1) % n]];
      if (lado(a, b, c) * lado(a, b, d) < 0 && lado(c, d, a) * lado(c, d, b) < 0) return true;
    }
  }
  return false;
}
