// Un modelo (.glb) abierto por dentro, como los «hijos editables» del editor: se ven sus nodos, se cambian sus propiedades y se
// les pueden meter otros, por ejemplo en un hueso.
//
// Lo que lleva un modelo lo dice el conversor (`arbol`, en datos/conversor.gd). Al abrirlo, el nodo que es su copia lleva `abierto`, y
// entre sus hijos están los del modelo, con `dentro` (la ruta del .glb) y `base`, lo que valen allí. No son de la escena: no se
// pueden renombrar, mover ni borrar, y en el archivo solo está lo que se les cambia (js/tscn.js).
import { conRutas } from "./animaciones.js";
import { contiene, quitar, recorrer } from "./escena.js";
import { PISTA } from "./propiedades.js";
import { T } from "./valores.js";
import { abrirModelo } from "./tscn.js";

/** ¿Se puede cambiar de nombre, de sitio o borrar? */
export const esFijo = (nodo) => Boolean(nodo.dentro && !nodo.falta);

const cambiado = (nodo) => Boolean(nodo.script || Object.keys(nodo.props).length || Object.keys(nodo.otros ?? {}).length || nodo.conexiones?.length);

export function abrir(raiz, nodo, arbol) {
  conRutas(raiz, () => abrirModelo(nodo, arbol));
}

/** Lo que se perdería al cerrarlo: los nombres de los nodos cambiados o añadidos. */
export function cambiosDe(raiz, nodo) {
  const suyos = nodo.hijos.filter((h) => h.dentro).flatMap((h) => [...recorrer(h)].map((r) => r.nodo));
  const reciben = new Set([...recorrer(raiz)].filter((r) => !suyos.includes(r.nodo)).flatMap((r) => r.nodo.conexiones ?? []).map((c) => c.hacia));
  return suyos.filter((n) => !n.dentro || cambiado(n) || reciben.has(n)).map((n) => n.nombre);
}

export function cerrar(raiz, nodo) {
  const deLaEscena = nodo.hijos.filter((h) => h.dentro).flatMap((h) => [...recorrer(h)].map((r) => r.nodo)).filter((n) => !n.dentro);
  conRutas(raiz, () => { for (const n of deLaEscena) if (contiene(raiz, n)) quitar(raiz, n); }); // Lo que apuntaba a ellos queda vacío.
  nodo.hijos = nodo.hijos.filter((h) => !h.dentro);
  delete nodo.abierto;
}

/** Las secciones del Inspector, con lo que solo se sabe mirando el modelo: sus materiales, sus deformaciones y sus animaciones. */
export function conLoSuyo(nodo, secciones) {
  if (!nodo.dentro) return secciones;
  const suyas = [
    ...(nodo.animaciones ? [{ nombre: "autoplay", etiqueta: "Autoplay", tipo: T.STRING_NAME, pista: PISTA.OPCIONES, texto: ["", ...nodo.animaciones].join(","), defecto: '&""' }] : []),
    ...(nodo.superficies ?? []).map((material, i) => ({
      nombre: `surface_material_override/${i}`, etiqueta: material ? `${i}: ${material}` : String(i), tipo: T.OBJECT, pista: PISTA.RECURSO,
      texto: "BaseMaterial3D,ShaderMaterial", grupo: "Surface Material Override",
    })),
    ...Object.keys(nodo.base).filter((n) => n.startsWith("blend_shapes/")).map((nombre) => ({
      nombre, etiqueta: nombre.slice("blend_shapes/".length), tipo: T.FLOAT, pista: PISTA.RANGO, texto: "-1,1,0.001", grupo: "Blend Shapes",
    })),
  ];
  return secciones.map((s) => (s.titulo === nodo.tipo ? { ...s, props: [...suyas, ...s.props] } : s));
}
