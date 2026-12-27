// Las casillas de un tilemap: un recurso TileSet, en su propio archivo .tres para que lo compartan varios niveles.
// Cada imagen cortada en cuadros es una fuente (TileSetAtlasSource) y tiene un número, que es con el que la nombran los
// niveles. Un nivel es un TileMapLayer, con sus casillas pintadas en `tile_map_data`.
import { ordenar } from "./propiedades.js";
import { escribirTres, leerTres } from "./tscn.js";
import { leerValor, T } from "./valores.js";

const NITIDO = "1"; // texture_filter: sin suavizar, para que los dibujos pequeños no se vean borrosos.

export const casillasDe = (archivos) =>
  Object.keys(archivos).filter((r) => r.endsWith(".tres") && /^\[gd_resource type="TileSet"/.test(archivos[r])).sort();

const par = (texto, defecto) => (texto ? leerValor(T.VECTOR2I, texto) : defecto);
const enPar = ([x, y]) => `Vector2i(${x}, ${y})`;

/** Las fuentes de un TileSet que son imágenes del proyecto:
 *  [{ id, ruta, casillas: [{ x, y, zona: [x, y, ancho, alto] en píxeles }] }] */
export function fuentesDe(recurso) {
  const fuentes = [];
  for (const [clave, valor] of Object.entries(recurso.props)) {
    const id = clave.match(/^sources\/(\d+)$/)?.[1];
    if (!id || valor.tipo !== "TileSetAtlasSource" || !valor.props.texture?.ruta) continue;
    const { props } = valor;
    const [region, margen, hueco] = [par(props.texture_region_size, [16, 16]), par(props.margins, [0, 0]), par(props.separation, [0, 0])];
    const casillas = Object.keys(props).map((c) => c.match(/^(\d+):(\d+)\/0$/)).filter(Boolean).map(([, ...lugar]) => {
      const celda = lugar.map(Number);
      const cuantas = par(props[`${celda.join(":")}/size_in_atlas`], [1, 1]); // Una casilla puede ocupar varios cuadros.
      return { x: celda[0], y: celda[1], zona: [
        ...celda.map((n, i) => margen[i] + n * (region[i] + hueco[i])),
        ...cuantas.map((n, i) => n * region[i] + (n - 1) * hueco[i])] };
    });
    fuentes.push({ id: Number(id), ruta: props.texture.ruta, casillas });
  }
  return fuentes;
}

export const ladoDe = (recurso) => par(recurso.props.tile_size, [16, 16]);

/** El TileSet que usa un nodo, esté donde esté, o null. */
export function casillasDelNodo(archivos, nodo) {
  const valor = nodo.props.tile_set ?? nodo.base?.tile_set;
  if (!valor) return null;
  return valor.ruta ? leerTres(archivos[valor.ruta]) : valor;
}

/** Cuántos cuadros caben en una imagen: [columnas, filas]. */
export const cuantosCaben = (medidas, { lado, margen, hueco }) =>
  medidas.map((total, i) => Math.max(0, Math.floor((total - margen + hueco) / (lado[i] + hueco))));

/** Cómo parece estar cortada una imagen. */
export function proponerCorte([ancho, alto], lado) {
  const exacto = (l, hueco) => [ancho, alto].every((total) => (total + hueco) % (l + hueco) === 0);
  const lados = [16, 32, 64, 128, 8, 24, 48];
  if (lado) return { lado, margen: 0, hueco: exacto(lado[0], 1) && !exacto(lado[0], 0) ? 1 : 0 };
  const caben = (l) => ancho / l <= 40 && alto / l <= 40;
  for (const hueco of [0, 1, 2]) {
    const l = lados.find((n) => exacto(n, hueco) && caben(n)) ?? lados.find((n) => exacto(n, hueco));
    if (l) return { lado: [l, l], margen: 0, hueco };
  }
  return { lado: [16, 16], margen: 0, hueco: 0 };
}

/** Los cuadros de una imagen en los que hay algo dibujado: [[columna, fila], …]. */
export function llenas(img, corte) {
  const [columnas, filas] = cuantosCaben([img.naturalWidth, img.naturalHeight], corte);
  const { lado: [w, h], margen, hueco } = corte;
  const canvas = Object.assign(document.createElement("canvas"), { width: img.naturalWidth, height: h });
  const c = canvas.getContext("2d", { willReadFrequently: true });
  const lista = [];
  for (let y = 0; y < filas; y++) { // Fila a fila: Safari limita el tamaño de un canvas.
    c.clearRect(0, 0, canvas.width, h);
    c.drawImage(img, 0, -(margen + y * (h + hueco)));
    const { data } = c.getImageData(0, 0, canvas.width, h);
    for (let x = 0; x < columnas; x++) {
      const desde = margen + x * (w + hueco);
      const pintada = () => {
        for (let j = 0; j < h; j++) for (let i = desde; i < desde + w; i++) if (data[(j * canvas.width + i) * 4 + 3]) return true;
        return false;
      };
      if (pintada()) lista.push([x, y]);
    }
  }
  canvas.width = canvas.height = 0;
  return lista;
}

/** Añade a un TileSet una imagen cortada en cuadros. Las propiedades, en el orden de Godot: las casillas, al final. */
export function anadirFuente(recurso, ruta, { lado, margen, hueco }, casillas) {
  const props = { texture: { tipo: "Texture2D", ruta } };
  if (margen) props.margins = enPar([margen, margen]);
  if (hueco) props.separation = enPar([hueco, hueco]);
  props.texture_region_size = enPar(lado);
  for (const [x, y] of casillas) props[`${x}:${y}/0`] = "0";
  const usados = Object.keys(recurso.props).map((c) => Number(c.match(/^sources\/(\d+)$/)?.[1] ?? -1));
  const id = Math.max(-1, ...usados) + 1;
  recurso.props[`sources/${id}`] = { tipo: "TileSetAtlasSource", props };
  return id;
}

export function crearCasillas(ruta, corte, casillas) {
  const recurso = { tipo: "TileSet", props: { tile_size: enPar(corte.lado) } };
  anadirFuente(recurso, ruta, corte, casillas);
  return escribirTres(recurso);
}

/** Quita de un TileSet las fuentes que usan una imagen. */
export function quitarFuentes(recurso, ruta) {
  for (const { id } of fuentesDe(recurso).filter((f) => f.ruta === ruta)) delete recurso.props[`sources/${id}`];
}

// ---------- Colisiones ----------

/** Las formas de colisión que se pueden poner, con el ancho y el alto de la casilla en 1 y el centro en 0. */
const [A, B] = [-0.5, 0.5];
export const FORMAS = {
  Nada: null,
  Entera: [[A, A], [B, A], [B, B], [A, B]],
  Media: [[A, 0], [B, 0], [B, B], [A, B]],
  Rampa: [[A, B], [B, A], [B, B]],
  Plataforma: [[A, A], [B, A], [B, -0.25], [A, -0.25]], // Se atraviesa desde abajo.
};
const DE_UN_SENTIDO = "Plataforma";
const SE_GIRAN = ["Media", "Rampa"];

const girar = (puntos) => puntos.map(([x, y]) => [-y || 0, x]);
const enPixeles = (puntos, [w, h]) => puntos.map(([x, y]) => [x * w, y * h]);
const iguales = (a, b) => a.length === b.length && a.every((p) => b.some((q) => p[0] === q[0] && p[1] === q[1]));
const deColision = (casilla) => `${casilla.x}:${casilla.y}/0/physics_layer_0/polygon_`;

/** Las formas de una casilla: [{ puntos: en píxeles desde su centro, unSentido }] */
export function colisionesDe({ props }, casilla) {
  return Object.keys(props).filter((c) => c.startsWith(deColision(casilla)) && c.endsWith("/points")).map((clave) => {
    const numeros = props[clave].match(/\((.*)\)/s)[1].split(",").filter((n) => n.trim()).map(Number);
    return { unSentido: props[clave.replace(/points$/, "one_way")] === "true",
      puntos: numeros.flatMap((n, i) => (i % 2 ? [] : [[n, numeros[i + 1]]])) };
  });
}

/** Pone una forma en unas casillas de una fuente y quita la que tuvieran.
 *  @param {boolean} girando si una casilla que ya la tiene la gira un cuarto de vuelta */
export function ponerColision(recurso, id, casillas, forma, girando) {
  const fuente = recurso.props[`sources/${id}`];
  if (FORMAS[forma] && !Object.keys(recurso.props).some((c) => c.startsWith("physics_layer_0/"))) {
    // La capa va antes que las fuentes: si no, Godot descarta sus formas al cargarlas.
    recurso.props = Object.fromEntries(Object.entries(recurso.props).flatMap(([clave, valor], i, todas) =>
      (clave.startsWith("sources/") && !todas.slice(0, i).some(([c]) => c.startsWith("sources/"))
        ? [["physics_layer_0/collision_layer", "1"], [clave, valor]] : [[clave, valor]])));
  }
  const nuevas = new Map(); // "x:y/0" → propiedades de su forma
  const fuera = [];
  for (const casilla of casillas) {
    const medidas = casilla.zona.slice(2);
    let puntos = FORMAS[forma];
    const [antes, ...mas] = colisionesDe(fuente, casilla);
    if (girando && SE_GIRAN.includes(forma) && antes && !mas.length && !antes.unSentido) {
      for (let i = 0, g = puntos; i < 4; i++, g = girar(g)) if (iguales(enPixeles(g, medidas), antes.puntos)) puntos = girar(g);
    }
    fuera.push(deColision(casilla));
    if (!puntos) continue;
    const clave = `${deColision(casilla)}0/`;
    nuevas.set(`${casilla.x}:${casilla.y}/0`, [
      [`${clave}points`, `PackedVector2Array(${enPixeles(puntos, medidas).flat().join(", ")})`],
      ...(forma === DE_UN_SENTIDO ? [[`${clave}one_way`, "true"]] : [])]);
  }
  const sobran = new Set(fuera.map((c) => c.split("/")[0]));
  fuente.props = Object.fromEntries(Object.entries(fuente.props)
    .filter(([c]) => !(/^\d+:\d+\/0\/physics_layer_0\/polygon_/.test(c) && sobran.has(c.split("/")[0])))
    .flatMap(([c, valor]) => [[c, valor], ...(nuevas.get(c) ?? [])]));
}

// ---------- Girar y voltear ----------

// Cómo está puesta una casilla va en los bits de su «alternativa»: primero se trasponen los ejes y luego se voltea.
const [VOLTEAR_H, VOLTEAR_V, TRASPONER] = [4096, 8192, 16384];
export const voltear = (postura) => postura ^ VOLTEAR_H;
export const girarCasilla = (postura) => (postura & VOLTEAR_V ? 0 : VOLTEAR_H) | (postura & VOLTEAR_H ? VOLTEAR_V : 0) | (~postura & TRASPONER);

/** La postura como transformación de CSS. */
export function enCss(postura) {
  const [h, v] = [postura & VOLTEAR_H ? -1 : 1, postura & VOLTEAR_V ? -1 : 1];
  return `matrix(${postura & TRASPONER ? [0, v, h, 0] : [h, 0, 0, v]}, 0, 0)`;
}

// ---------- En un nivel ----------

/** Pone unas casillas en un TileMapLayer. */
export function ponerCasillas(nodo, ruta) {
  nodo.props.tile_set = { tipo: "TileSet", ruta };
  if (!nodo.props.texture_filter && !nodo.base?.texture_filter) nodo.props.texture_filter = NITIDO;
  ordenar(nodo);
}

/** Guarda en un TileMapLayer lo que se ha pintado. @param {string} datos en base64, o "" si no queda nada */
export function guardarPintado(nodo, datos) {
  if (datos) nodo.props.tile_map_data = `PackedByteArray("${datos}")`;
  else if (nodo.base?.tile_map_data) nodo.props.tile_map_data = "PackedByteArray()";
  else delete nodo.props.tile_map_data;
  ordenar(nodo);
}
