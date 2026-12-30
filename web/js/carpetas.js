// Las carpetas del proyecto y lo que pasa al mover o renombrar archivos: corregir su ruta en todo lo que los nombra. No sabe nada de la interfaz.
// Las rutas no llevan "res://", y las de las carpetas no acaban en "/": la principal es "".
import { nombreDeScript } from "./escena.js";

export const carpetaDe = (ruta) => ruta.slice(0, Math.max(0, ruta.lastIndexOf("/")));
export const nombreEn = (ruta) => ruta.slice(ruta.lastIndexOf("/") + 1);
export const unir = (carpeta, nombre) => (carpeta ? `${carpeta}/${nombre}` : nombre);
/** ¿Está dentro de esa carpeta, o es ella? */
export const estaEn = (ruta, carpeta) => ruta === carpeta || !carpeta || ruta.startsWith(`${carpeta}/`);

// Una carpeta no es un archivo: solo existe por lo que lleva dentro. De las vacías se acuerda la app (ver js/app.js).
let recordadas = () => [];
/** @param {() => string[]} leer las del proyecto abierto */
export const recordarCon = (leer) => { recordadas = leer; };

/** Todas las carpetas, sin la principal. */
export function carpetasDe(archivos) {
  const todas = new Set();
  const apuntar = (carpeta) => { for (let c = carpeta; c; c = carpetaDe(c)) todas.add(c); };
  for (const ruta of Object.keys(archivos)) apuntar(carpetaDe(ruta));
  recordadas().forEach(apuntar);
  return [...todas].sort((a, b) => a.localeCompare(b, "es"));
}

/** Una ruta escrita a mano, con los nombres que usa Godot: "Mis Enemigos/voladores" → "mis_enemigos/voladores". Las carpetas que ya existen se quedan como están. */
export function limpiarCarpeta(archivos, escrita) {
  const hay = new Map(carpetasDe(archivos).map((c) => [c.toLowerCase(), c]));
  return escrita.split("/").reduce((dentro, parte) => {
    const tal = unir(dentro, parte.trim()).toLowerCase();
    const limpia = nombreDeScript(parte, "");
    return hay.get(tal) ?? (limpia ? hay.get(unir(dentro, limpia).toLowerCase()) ?? unir(dentro, limpia) : dentro);
  }, "");
}

/** Lo que cambia al llevar unos archivos a otra carpeta: Map de la ruta de antes a la nueva. */
export const alLlevar = (rutas, carpeta) => new Map(rutas.map((r) => [r, unir(carpeta, nombreEn(r))]).filter(([a, b]) => a !== b));

/** Lo que cambia al dar otra ruta a una carpeta, con todo lo que lleva dentro. */
export const alLlevarCarpeta = (archivos, carpeta, nueva) => new Map(Object.keys(archivos)
  .filter((r) => r.startsWith(`${carpeta}/`) && !r.endsWith(".import")).map((r) => [r, nueva + r.slice(carpeta.length)]));

/** Las rutas nuevas en las que ya hay otro archivo, o a las que irían dos. */
export function ocupadas(archivos, nuevas) {
  const destinos = [...nuevas.values()];
  return [...new Set(destinos.filter((r, i) => (r in archivos && !nuevas.has(r)) || destinos.indexOf(r) !== i))];
}

/** "a/b", "../c.gd" → "a/c.gd". */
function resolver(carpeta, relativa) {
  const partes = carpeta ? carpeta.split("/") : [];
  for (const p of relativa.split("/")) {
    if (p === "..") partes.pop();
    else if (p && p !== ".") partes.push(p);
  }
  return partes.join("/");
}

// Una ruta entera entre comillas. Los Autoload llevan un * delante, y un recurso de dentro de una escena, ::su_id detrás.
const ENTERA = /(["'])(\*?res:\/\/)((?:(?!\1|::).)+)((?:::(?:(?!\1).)*)?)\1/g;
// Las que se escriben sin res://. `load` las busca desde la carpeta principal; las demás, desde la del archivo.
const RELATIVA = /((?<![\w.])(?:preload|load|extends)\b\s*\(?\s*|^[ \t]*#include\s+)(["'])(?!\w+:\/\/)((?:(?!\2).)+)\2/gm;
// En una escena, el uid de estos es el que les da el editor, que se guarda aparte: al cambiar de sitio, en el PC tendrán otro.
const CON_SU_UID = /\.t(scn|res)$/;

/** Mueve o renombra archivos y corrige sus rutas en escenas, recursos, scripts, shaders, .json y project.godot.
 *  @param {Map<string, string>} nuevas la ruta de antes → la nueva
 *  @returns {{ guiones: string[], dudosos: { ruta: string, linea: number }[] }} los que ha escrito el usuario y se han corregido, y las líneas (desde 0)
 *    que forman una ruta por trozos, que no se pueden corregir */
export function moverArchivos(archivos, nuevas) {
  const nueva = (r) => nuevas.get(r) ?? r;
  const enComillas = (texto) => texto.replace(ENTERA, (todo, c, antes, r, trozo) => (nuevas.has(r) ? `${c}${antes}${nuevas.get(r)}${trozo}${c}` : todo));
  const guiones = [];
  const dudosos = [];
  for (const [ruta, texto] of Object.entries(archivos)) {
    if (typeof texto !== "string" || ruta.endsWith(".import")) continue;
    const esCodigo = /\.(gd|gdshader|gdshaderinc)$/.test(ruta);
    let corregido = texto;
    if (CON_SU_UID.test(ruta)) {
      corregido = corregido.replace(/^\[ext_resource .*$/gm, (l) => {
        const suya = l.match(/ path="res:\/\/([^"]+)"/)?.[1];
        return nuevas.has(suya) && !CON_SU_UID.test(suya) ? l.replace(/ uid="[^"]*"/, "") : l;
      });
    }
    corregido = enComillas(corregido);
    if (esCodigo) {
      corregido = corregido.replace(RELATIVA, (todo, antes, c, escrita) => {
        const desde = /^load/.test(antes) ? () => "" : carpetaDe;
        const suya = resolver(desde(ruta), escrita);
        return !(suya in archivos) || resolver(desde(nueva(ruta)), escrita) === nueva(suya) ? todo : `${antes}${c}res://${nueva(suya)}${c}`;
      });
    }
    archivos[ruta] = corregido;
    if ((esCodigo || ruta.endsWith(".json")) && corregido !== texto) guiones.push(nueva(ruta));
  }

  const movidos = [...nuevas].map(([r, a]) => {
    const suyo = archivos[r];
    const ajustes = archivos[`${r}.import`];
    delete archivos[r];
    delete archivos[`${r}.import`];
    // Se conservan las opciones; las rutas las vuelve a escribir el editor.
    return [a, suyo, ajustes?.replace(/^path=.*\n/m, "").replace(/^\[deps\][^]*?(?=^\[)/m, "")];
  });
  for (const [a, suyo, ajustes] of movidos) {
    archivos[a] = suyo;
    if (ajustes) archivos[`${a}.import`] = ajustes;
  }

  const antes = [...nuevas.keys()];
  for (const ruta of Object.keys(archivos)) {
    if (!ruta.endsWith(".gd")) continue;
    for (const [linea, texto] of archivos[ruta].split("\n").entries()) {
      if (texto.trimStart().startsWith("#")) continue;
      const trozos = [...texto.matchAll(/(["'])res:\/\/((?:(?!\1).)*)\1/g)].map(([, , r]) => r).filter((r) => !(r in archivos));
      if (trozos.some((r) => antes.some((a) => a.startsWith(r.split(/[%{]/)[0])))) dudosos.push({ ruta, linea });
    }
  }
  return { guiones, dudosos };
}
