// Busca errores en los scripts y los shaders mientras se escriben. Lo hace el propio Godot: mientras se ve la pestaña Script hay otro
// motor abierto con datos/revisor.gd, sin pantalla. No ejecuta el juego, solo lee sus scripts.
import { leerAutoload, sinAutoload } from "./autoload.js";
import { ejecutar } from "./ejecutor.js";
import { fuentesEn } from "./fuentes.js";
import { esImagen } from "./imagenes.js";
import { escenasDeModelos } from "./modelos.js";
import { crearPck } from "./pck.js";
import { cacheDeClases } from "./proyecto.js";
import { esBinario } from "./recursos.js";
import { esAjusteDeSonido, sonidosDe } from "./sonidos.js";

const ESCENA = '[gd_scene format=3]\n\n[ext_resource type="Script" path="res://.godot/revisor.gd" id="1"]\n\n' +
  '[node name="Revisor" type="Node"]\nscript = ExtResource("1")\n';
const FUENTE = '[gd_resource type="FontFile" format=3]\n\n[resource]\n';
const TEXTURA = '[gd_resource type="PlaceholderTexture2D" format=3]\n\n[resource]\n';

const nada = () => {};
const esDelProyecto = (ruta) => !esBinario(ruta) && !esAjusteDeSonido(ruta) && ruta !== "project.godot";

/**
 * @param {Object<string, string|Uint8Array>} archivos
 * @param {(ruta: string, errores: { linea: number, texto: string, aviso: boolean }[]) => void} alRevisar los avisos son los amarillos de Godot
 */
export function crearRevisor(archivos, alRevisar) {
  let motor = null;
  let lugar = null;
  let listo = false;
  let turno = 0;
  let firma = ""; // Lo que el motor solo lee al arrancar.
  let escritos = {}; // Lo que ya tiene el motor: ruta → texto.
  let globales = {};
  let actual = null; // El script o el shader que hay que revisar.
  let reloj = 0;
  let caidas = 0; // Veces que el motor ha fallado desde que se abrió la pestaña.

  const firmaDe = () => JSON.stringify([archivos["project.godot"], cacheDeClases(archivos), Object.keys(archivos).filter(esBinario).sort()]);

  /** Un proyecto ligero: en lugar de las imágenes, los sonidos y los modelos, unos vacíos del mismo tipo. */
  async function preparar(guion) {
    const todos = leerAutoload(archivos["project.godot"]);
    globales = Object.fromEntries(todos.map((a) => [a.nombre, `${a.global ? "*" : ""}res://${a.ruta}`]));
    // Sin ellos, porque el motor los pondría en marcha.
    const proyecto = todos.reduce((texto, a) => sinAutoload(texto, a.nombre), archivos["project.godot"]).replace(/^run\/main_scene=.*\n/m, "")
      .replace(/^\[application\]\n/m, '$&\nrun/main_scene="res://.godot/revisor.tscn"\n');
    return crearPck({
      "project.godot": `${proyecto}\n[audio]\n\ndriver/driver="Dummy"\n`,
      ".godot/global_script_class_cache.cfg": cacheDeClases(archivos),
      ".godot/revisor.gd": guion,
      ".godot/revisor.tscn": ESCENA,
      ".godot/textura.tres": TEXTURA,
      ".godot/fuente.tres": FUENTE,
      ...Object.fromEntries(Object.keys(archivos).filter(esImagen).map((ruta) =>
        [`${ruta}.import`, '[remap]\n\nimporter="texture"\ntype="Texture2D"\npath="res://.godot/textura.tres"\n'])),
      ...Object.fromEntries(fuentesEn(archivos).map((ruta) =>
        [`${ruta}.import`, '[remap]\n\nimporter="font_data_dynamic"\ntype="FontFile"\npath="res://.godot/fuente.tres"\n'])),
      ...sonidosDe(archivos, nada, true),
      ...await escenasDeModelos(archivos, nada, true),
    });
  }

  async function abrir() {
    if (motor) return;
    const mio = ++turno;
    const guion = await (await fetch("datos/revisor.gd")).text();
    if (mio !== turno) return;
    firma = firmaDe();
    escritos = {};
    // Tiene que estar en pantalla, aunque no se vea, hasta que arranque.
    lugar = document.createElement("div");
    lugar.className = "motor-auxiliar";
    document.body.append(lugar);
    motor = ejecutar(lugar, preparar(guion), (tipo) => {
      if (mio !== turno) return;
      if (tipo === "visor") {
        listo = true;
        lugar.hidden = true; // A partir de aquí solo trabaja cuando se le llama.
        revisar();
      } else if (tipo === "agotado" || tipo === "terminado") cerrar();
    }, { args: ["--headless"], focusCanvas: false });
  }

  function cerrar() {
    turno++;
    clearTimeout(reloj);
    motor?.cerrar();
    lugar?.remove();
    motor = lugar = null;
    listo = false;
  }

  function revisar() {
    if (!listo || !(actual in archivos)) return;
    if (firma !== firmaDe()) { // Por ejemplo, hay un class_name nuevo.
      cerrar();
      abrir();
      return;
    }
    const cambios = {};
    for (const [ruta, texto] of Object.entries(archivos)) if (esDelProyecto(ruta) && escritos[ruta] !== texto) cambios[ruta] = texto;
    for (const ruta of Object.keys(escritos)) if (!(ruta in archivos)) cambios[ruta] = null;
    let respuesta;
    try {
      motor.ventana.respuesta = "[]";
      motor.ventana.revisar(actual, JSON.stringify(cambios), JSON.stringify(globales));
      respuesta = JSON.parse(motor.ventana.respuesta);
    } catch { // El motor se ha roto: se abre otro, pero no para siempre.
      cerrar();
      if (++caidas < 3) abrir();
      return;
    }
    escritos = Object.fromEntries(Object.entries(archivos).filter(([ruta]) => esDelProyecto(ruta)));
    const errores = respuesta
      .filter(([archivo, , texto]) => archivo === `res://${actual}` &&
        !Object.keys(globales).some((g) => texto === `Compile Error: Identifier not found: ${g}`)) // Solo existen con el juego en marcha.
      .map(([, linea, texto, aviso]) => ({ linea: linea - 1, texto: texto.replace(/^(Parse|Compile) Error: /, ""), aviso: Boolean(aviso) }));
    // De cada línea, solo el primero: los demás suelen ser consecuencia suya.
    alRevisar(actual, errores.filter((e, i) => errores.findIndex((otro) => otro.linea === e.linea) === i).sort((a, b) => a.linea - b.linea));
  }

  return {
    abrir() { caidas = 0; return abrir(); },
    cerrar,
    /** Revisa un script dentro de un momento. Pedirlo otra vez vuelve a empezar la espera. */
    pedir(ruta, espera = 0) {
      actual = ruta;
      clearTimeout(reloj);
      reloj = setTimeout(revisar, espera);
    },
  };
}
