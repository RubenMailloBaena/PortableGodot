// Ajustar los @export con el juego en marcha: de dónde viene cada valor y cómo se guarda. Lo que se ve, en vista_ajustes.js.
//
// Un valor se cambia donde está escrito. Si una copia tiene el suyo, en la escena que lleva la copia, y solo cambia ella; si
// no, en la escena de la que viene, y cambian todas. Es lo que pasaría al cambiarlo en el Inspector.
import { abrirEscena } from "./archivos.js";
import { buscarRuta } from "./escena.js";
import { esModelo } from "./modelos.js";
import { exportadas } from "./exportadas.js";
import { ordenar } from "./propiedades.js";
import { leerValor, sonIguales } from "./valores.js";

const partes = (ruta) => (ruta === "." ? [] : ruta.split("/"));

/** Lo que vale una variable si la escena no dice nada, o undefined si no se sabe leer (`= Color.RED`). */
function porDefecto(archivos, nodo, nombre) {
  const p = exportadas(archivos, nodo.script ?? nodo.guion).find((e) => e.nombre === nombre);
  const texto = nodo.base?.[nombre] ?? p?.defecto;
  return p && leerValor(p.tipo, texto) !== undefined ? texto : undefined;
}

/** @param {Record<string, string>} archivos no cambian mientras se juega
 *  @param nodos lo que responde `nodos` en datos/ajustes.gd
 *  Devuelve [{ clave, nombre, cuantos, propiedades: [{ nombre, tipo, pista, texto, clave, sitio, antes, ids }] }]. `sitio` es
 *  { escena, ruta }, o null si no se puede guardar, porque el nodo lo ha hecho el código. `antes`, el valor que tiene ahí, si se
 *  sabe. Los nodos que lo comparten todo salen una vez. */
export function agrupar(archivos, nodos) {
  const raices = new Map();
  const nodoDe = ([escena, ruta]) => {
    const archivo = escena.replace("res://", "");
    if (!raices.has(archivo)) raices.set(archivo, archivos[archivo] && !esModelo(archivo) ? abrirEscena(archivos, archivo) : null);
    const raiz = raices.get(archivo);
    return raiz && buscarRuta(raiz, partes(ruta));
  };
  const enSitio = new Map(); // "escena|ruta|propiedad" → ids
  const grupos = new Map();
  for (const n of nodos) {
    const lugares = n.cadena.map((c) => ({ escena: c[0], ruta: c[1], nodo: nodoDe(c) })).filter((l) => l.nodo);
    const deOrigen = lugares.find(({ nodo }) => `res://${nodo.script ?? nodo.guion}` === n.guion);
    const propiedades = n.propiedades.map((p) => {
      const lugar = deOrigen && (lugares.findLast(({ nodo }) => nodo.props[p.nombre] !== undefined) ?? deOrigen);
      const sitio = lugar ? { escena: lugar.escena, ruta: lugar.ruta } : null;
      const antes = lugar && (lugar.nodo.props[p.nombre] ?? porDefecto(archivos, lugar.nodo, p.nombre));
      const clave = `${sitio ? `${sitio.escena}|${sitio.ruta}` : n.id}|${p.nombre}`;
      if (!enSitio.has(clave)) enSitio.set(clave, []);
      enSitio.get(clave).push(n.id);
      return { ...p, clave, sitio, antes, ids: enSitio.get(clave) };
    });
    const clave = [n.guion, ...propiedades.map((p) => p.clave)].join("\n");
    const igual = grupos.get(clave);
    if (igual) Object.assign(igual, { cuantos: igual.cuantos + 1, nombre: deOrigen?.nodo.nombre ?? n.nombre });
    else grupos.set(clave, { clave, nombre: (deOrigen && lugares.at(-1).nodo.nombre) ?? n.nombre, cuantos: 1, propiedades });
  }
  return [...grupos.values()];
}

/** Escribe los valores nuevos en sus escenas. Cada una se puede deshacer, como un cambio del Inspector.
 *  @param {ReturnType<import("./documento.js").crearDocumento>} doc
 *  @param {{ nombre: string, tipo: number, sitio: { escena: string, ruta: string }, ahora: string }[]} cambios */
export function guardarAjustes(doc, archivos, cambios) {
  const donde = doc.ruta;
  for (const [escena, suyos] of Map.groupBy(cambios, (c) => c.sitio.escena.replace("res://", ""))) {
    if (doc.ruta !== escena) doc.abrir(escena);
    for (const { nombre, tipo, sitio, ahora } of suyos) {
      const nodo = buscarRuta(doc.raiz, partes(sitio.ruta));
      const defecto = porDefecto(archivos, nodo, nombre);
      if (defecto !== undefined && sonIguales(tipo, ahora, defecto)) delete nodo.props[nombre];
      else nodo.props[nombre] = ahora;
      ordenar(nodo);
    }
    doc.cambio();
  }
  if (doc.ruta !== donde) doc.abrir(donde);
}
