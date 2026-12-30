// Propiedades de cada clase, tal como las describe el motor (datos/propiedades.json).
import { hereda, leerDatos } from "./clases.js";
import { esDeEspacio } from "./espacio.js";
import { T } from "./valores.js";

const PROPIEDADES = await leerDatos("datos/propiedades.json");
const clases = await leerDatos("datos/clases.json");

// Tipos de pista (PropertyHint) que cambian cómo se edita un valor.
export const PISTA = {
  RANGO: 1, OPCIONES: 2, CASILLAS: 6, CAPAS: [7, 8, 9, 10, 11, 12, 37], RECURSO: 17, VARIAS_LINEAS: 18, SIN_ALFA: 21, ACCION: 43, BUS: 45,
};

const padreDe = (clase) => clases[clase]?.[0] ?? PROPIEDADES[clase]?.padre;

export function* antepasados(clase) {
  for (let c = clase; PROPIEDADES[c]; c = padreDe(c)) yield c;
}

/** "flip_h" → "Flip H", como los muestra Godot. */
export const etiquetar = (nombre) => nombre.replace(/_/g, " ").trim()
  .replace(/(^|[ /])(\w)/g, (_, antes, letra) => antes + letra.toUpperCase())
  .replace(/\b([23])d\b/gi, "$1D");

export function porDefecto(clase, nombre) {
  if (nombre.startsWith("theme_override_")) {
    const [grupo, dato] = nombre.slice("theme_override_".length).split("/");
    for (const c of antepasados(clase)) {
      const valor = PROPIEDADES[c].tema?.[grupo]?.[dato];
      if (valor != null) return valor;
    }
    return undefined;
  }
  for (const c of antepasados(clase)) {
    const valor = PROPIEDADES[c].valores?.[nombre]
      ?? PROPIEDADES[c].props.find((p) => p[0] === nombre)?.[4];
    if (valor !== undefined && valor !== "null") return valor;
  }
  return undefined;
}

/** De qué clase es un dato del aspecto de un nodo. */
export const claseDelTema = (clase, grupo, dato) => [...antepasados(clase)].find((c) => PROPIEDADES[c].tema?.[grupo]?.[dato] !== undefined);

/** Valor de una propiedad que no está guardada: en una copia, el de su escena original. */
export const heredado = (objeto, nombre) => objeto.base?.[nombre] ?? porDefecto(objeto.tipo, nombre);

/** Las clases que tienen algo propio que cambiar en un tema. */
export const CON_TEMA = Object.keys(PROPIEDADES).filter((c) => Object.values(PROPIEDADES[c].tema ?? {}).some((grupo) => Object.keys(grupo).length)).sort();

/** Lo que se puede cambiar del aspecto de un nodo de esa clase. */
export function propiedadesDeTema(clase) {
  const grupos = [["colors", "Colors", T.COLOR], ["constants", "Constants", T.INT], ["fonts", "Fonts", T.OBJECT, "Font"],
    ["font_sizes", "Font Sizes", T.INT], ["styles", "Styles", T.OBJECT, "StyleBox"]];
  return grupos.flatMap(([clave, grupo, tipo, texto = ""]) => {
    const nombres = new Set([...antepasados(clase)].flatMap((c) => Object.keys(PROPIEDADES[c].tema?.[clave] ?? {})));
    return [...nombres].sort((a, b) => (b === "normal") - (a === "normal") || (a < b ? -1 : 1)).map((n) => ({
      nombre: `theme_override_${clave}/${n}`, etiqueta: etiquetar(n), tipo, pista: texto ? PISTA.RECURSO : 0, texto, grupo,
    }));
  });
}

/** Secciones del inspector, de la clase concreta a la más general:
 *  [{ titulo, icono, props: [{ nombre, etiqueta, tipo, pista, texto, grupo }] }] */
export function seccionesDe(clase) {
  const secciones = [];
  // HBoxContainer, VSplitContainer...: su dirección es fija.
  const direccionFija = [...antepasados(clase)].some((c) => /^[HV][A-Z]/.test(c));
  for (const c of antepasados(clase)) {
    let grupo = null, subgrupo = null;
    const props = [];
    for (const p of PROPIEDADES[c].props) {
      if (p[0] === "#" || p[0] === "##") {
        const marca = p[1] ? { titulo: p[1], prefijo: p[2].split(",")[0] } : null;
        if (p[0] === "#") [grupo, subgrupo] = [marca, null];
        else subgrupo = marca;
        continue;
      }
      const [nombre, tipo, pista, texto, , seGuarda] = p;
      // Un grupo con prefijo termina en la primera propiedad que no lo lleva.
      if (subgrupo && !nombre.startsWith(subgrupo.prefijo)) subgrupo = null;
      if (grupo && !subgrupo && !nombre.startsWith(grupo.prefijo)) grupo = null;
      const esDeControl = c === "Control" && (nombre === "size" || nombre === "position");
      const esDe3D = c === "Node3D" && esDeEspacio(nombre);
      if ((!seGuarda && !esDeControl && !esDe3D) || nombre === "editor_description") continue;
      if (nombre === "vertical" && direccionFija) continue;
      const prefijo = subgrupo?.prefijo || grupo?.prefijo || "";
      props.push({
        nombre, tipo, pista, texto,
        etiqueta: etiquetar(nombre.slice(prefijo.length) || nombre),
        grupo: [grupo?.titulo, subgrupo?.titulo].filter(Boolean).join(" / ") || null,
      });
    }
    if (props.length) secciones.push({ titulo: c, icono: c, props });
    if (c === clase && hereda(clase, "Control")) {
      const tema = propiedadesDeTema(clase);
      if (tema.length) secciones.push({ titulo: "Theme Overrides", icono: "Control", props: tema });
    }
  }
  return secciones;
}

/** La descripción de una sola propiedad, o undefined. */
export const propiedadPorNombre = (clase, nombre) =>
  seccionesDe(clase).flatMap((s) => s.props).find((p) => p.nombre === nombre);

/** Ordena las propiedades guardadas como lo hace Godot, de la clase general a la concreta.
 *  Al cargar se asignan en ese orden, e importa: "value" se recorta si aún no hay "max_value". */
export function ordenar(objeto) {
  const orden = [...antepasados(objeto.tipo)].reverse().flatMap((c) => PROPIEDADES[c].props.map((p) => p[0]));
  const puesto = (nombre) => (orden.indexOf(nombre) + orden.length + 1) % (orden.length + 1); // Las demás, al final.
  objeto.props = Object.fromEntries(Object.entries(objeto.props).sort(([a], [b]) => puesto(a) - puesto(b)));
}

/** Recursos que se pueden crear para una pista como "Shape2D" o "Texture2D,-Atlas". */
export function recursosPara(texto) {
  const pedidas = texto.split(",");
  return Object.keys(PROPIEDADES).filter((c) =>
    // Los de cielo, partículas y 2D solo valen en su sitio, aunque para Godot sean materiales como los demás.
    PROPIEDADES[c].crear && (!/(Sky|Process|Item)Material$/.test(c) || pedidas.includes(c)) && [...antepasados(c)].some((a) => pedidas.includes(a)));
}
