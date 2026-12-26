// Las animaciones de un recurso SpriteFrames, el que usan AnimatedSprite2D y AnimatedSprite3D.
//
// Aquí cada una es { nombre, velocidad, repeticion, fotogramas: [{ textura, duracion }] }, donde la textura es
// una imagen ({ tipo, ruta }), un trozo de una imagen (un recurso AtlasTexture) o null.

import { comillas, sinComillas } from "./tscn.js";
import { escribirFloat, leerValor, T } from "./valores.js";

export const REPETICION = { NUNCA: 0, BUCLE: 1, IDA_Y_VUELTA: 2 };

export const animacionNueva = (nombre) => ({ nombre, velocidad: 5, repeticion: REPETICION.BUCLE, fotogramas: [] });

export function leerAnimaciones(recurso) {
  const valor = recurso.props.animations;
  if (valor === undefined) return [animacionNueva("default")]; // Así nace en Godot.
  const texturas = [];
  // Godot lo escribe casi como JSON: solo cambian los nombres (&"correr") y los recursos.
  const json = [valor].flat().map((t) => (typeof t === "string" ? t : `{"textura":${texturas.push(t) - 1}}`)).join("")
    .replace(/&?"(?:[^"\\]|\\.)*"/gs, (t) => JSON.stringify(sinComillas(t.replace(/^&/, ""))));
  return JSON.parse(json).map((a) => ({
    nombre: a.name,
    velocidad: a.speed,
    repeticion: Number(a.loop), // Antes de Godot 4.8 era true o false.
    fotogramas: a.frames.map((f) => ({ textura: texturas[f.texture?.textura] ?? null, duracion: f.duration ?? 1 })),
  }));
}

/** Las guarda como lo hace Godot, por orden alfabético. */
export function escribirAnimaciones(recurso, animaciones) {
  const trozos = [""];
  const texto = (t) => { trozos[trozos.length - 1] += t; };
  const lista = (cosas, escribir) => {
    texto("[");
    for (const [i, cosa] of cosas.entries()) {
      texto(i ? ", {\n" : "{\n");
      escribir(cosa);
      texto("\n}");
    }
    texto("]");
  };
  lista(animaciones.toSorted((a, b) => (a.nombre < b.nombre ? -1 : 1)), (a) => {
    texto('"frames": ');
    lista(a.fotogramas, ({ textura, duracion }) => {
      texto(`"duration": ${escribirFloat(duracion)},\n"texture": `);
      if (textura) trozos.push(textura, "");
      else texto("null");
    });
    texto(`,\n"loop": ${a.repeticion},\n"name": &${comillas(a.nombre)},\n"speed": ${escribirFloat(a.velocidad)}`);
  });
  recurso.props.animations = trozos.length > 1 ? trozos : trozos[0];
}

/** Imagen de la que sale una textura, si es una del proyecto. */
export const imagenDe = (textura) => textura?.ruta ?? textura?.props?.atlas?.ruta;

/** Quita los fotogramas que usan una imagen. */
export function quitarImagen(recurso, ruta) {
  const animaciones = leerAnimaciones(recurso);
  for (const a of animaciones) a.fotogramas = a.fotogramas.filter((f) => imagenDe(f.textura) !== ruta);
  escribirAnimaciones(recurso, animaciones);
}

/** Zona [x, y, ancho, alto] que ocupa una textura en su imagen. */
export function zonaDe(textura, ancho, alto) {
  const [x, y, w, h] = leerValor(T.RECT2, textura.props?.region) ?? [0, 0, 0, 0];
  return [x, y, w || ancho, h || alto]; // Sin medida, Godot la usa entera.
}

/** Trozo de una imagen, como los que hace Godot al recortar una hoja de sprites. */
export const recortar = (ruta, x, y, ancho, alto) => ({
  tipo: "AtlasTexture",
  props: { atlas: { tipo: "Texture2D", ruta }, region: `Rect2(${x}, ${y}, ${ancho}, ${alto})` },
});

/** Número del fotograma que se ve al cabo de unos segundos. */
export function fotogramaEn({ velocidad, repeticion, fotogramas }, segundos) {
  const ida = fotogramas.map((_, i) => i);
  // A la vuelta, los de los extremos no se repiten.
  const orden = repeticion === REPETICION.IDA_Y_VUELTA ? [...ida, ...ida.slice(1, -1).reverse()] : ida;
  const total = orden.reduce((suma, i) => suma + fotogramas[i].duracion, 0);
  let resto = segundos * velocidad;
  if (repeticion !== REPETICION.NUNCA && total) resto %= total;
  for (const i of orden) {
    resto -= fotogramas[i].duracion;
    if (resto < 0) return i;
  }
  return orden.at(-1);
}
