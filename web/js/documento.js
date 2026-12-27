// La escena abierta: el árbol, el nodo elegido y el historial para deshacer.
// Las pestañas Escena, Vista e Inspector trabajan sobre el mismo documento. Un recurso propio, mientras se ve su hoja, es otro.
import { abrirEscena } from "./archivos.js";
import { buscarRuta, rutaDe } from "./escena.js";
import { escribirTscn } from "./tscn.js";

const MAX_HISTORIAL = 100;
const MAX_LETRAS = 3e7; // Una escena con colisiones exactas puede ocupar mucho.

const ESCENA = { abrir: abrirEscena, escribir: (_, raiz) => escribirTscn(raiz) };

/** @param {Record<string, string>} archivos los del proyecto; aquí se escribe la escena
 *  @param {typeof ESCENA} [formato] cómo se lee y se escribe, si no es una escena */
export function crearDocumento(archivos, inicial, alGuardar, formato = ESCENA) {
  let ruta, raiz, elegido;
  let pasado, futuro; // Textos de la escena.
  let conocido; // El que corresponde a `raiz`.
  const aparcadas = new Map(); // Escena → { pasado, futuro, elegido } al dejar de verla.
  const oyentes = [];
  const avisar = (origen) => { for (const f of oyentes) f(origen); };

  function guardar(texto) {
    archivos[ruta] = conocido = texto;
    alGuardar();
  }

  function cargar(nueva) {
    raiz = formato.abrir(archivos, nueva); // Si falla, sigue abierta la de antes.
    ruta = nueva;
    conocido = archivos[ruta];
    ({ pasado, futuro } = aparcadas.get(ruta) ?? { pasado: [], futuro: [] });
    elegido = buscarRuta(raiz, aparcadas.get(ruta)?.elegido ?? []) ?? raiz;
  }

  function viajar(desde, hacia) {
    if (!desde.length) return;
    hacia.push(archivos[ruta]);
    const texto = desde.pop();
    const donde = rutaDe(raiz, elegido);
    raiz = formato.abrir(archivos, ruta, texto);
    elegido = buscarRuta(raiz, donde) ?? raiz;
    guardar(texto);
    avisar();
  }

  cargar(inicial);
  return {
    get ruta() { return ruta; },
    get raiz() { return raiz; },
    get elegido() { return elegido; },
    get puedeDeshacer() { return pasado.length > 0; },
    get puedeRehacer() { return futuro.length > 0; },
    /** f(origen) se llama tras cada cambio; origen dice quién lo hizo. */
    alCambiar(f) { oyentes.push(f); },
    /** Abre otra escena. Cada una conserva su historial. */
    abrir(nueva) {
      aparcadas.set(ruta, { pasado, futuro, elegido: rutaDe(raiz, elegido) });
      cargar(nueva);
      avisar();
    },
    /** Tras borrar o renombrar archivos. El historial los nombraría como antes, así que
     *  se olvida. */
    reabrir(nueva = ruta) {
      aparcadas.clear();
      cargar(nueva);
      avisar();
    },
    /** Tras haber abierto otra hoja encima: puede haber borrado o renombrado algo que esta usa. */
    refrescar() {
      if (archivos[ruta] === conocido) avisar();
      else if (ruta in archivos) this.reabrir();
    },
    elegir(nodo) { elegido = nodo; avisar(); },
    /** Hay que llamarla después de modificar el árbol o sus propiedades. */
    cambio(origen) {
      const texto = formato.escribir(archivos, raiz);
      if (texto !== archivos[ruta]) {
        pasado.push(archivos[ruta]);
        while (pasado.length > MAX_HISTORIAL || (pasado.length > 1 && pasado.length * texto.length > MAX_LETRAS)) pasado.shift();
        futuro.length = 0;
        guardar(texto);
      }
      avisar(origen);
    },
    deshacer() { viajar(pasado, futuro); },
    rehacer() { viajar(futuro, pasado); },
  };
}
