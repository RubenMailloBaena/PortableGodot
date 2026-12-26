// La escena abierta: el árbol, el nodo elegido y el historial para deshacer.
// Las pestañas Escena e Inspector trabajan sobre el mismo documento.
import { buscarRuta, rutaDe } from "./escena.js";
import { escribirTscn, leerTscn } from "./tscn.js";

const MAX_HISTORIAL = 100;

export function crearDocumento(texto, alGuardar) {
  let raiz = leerTscn(texto);
  let elegido = raiz;
  let actual = texto; // La escena tal como está guardada.
  const pasado = [];
  const futuro = [];
  const oyentes = [];
  const avisar = (origen) => { for (const f of oyentes) f(origen); };

  function viajar(desde, hacia) {
    if (!desde.length) return;
    hacia.push(actual);
    actual = desde.pop();
    const ruta = rutaDe(raiz, elegido);
    raiz = leerTscn(actual);
    elegido = buscarRuta(raiz, ruta) ?? raiz;
    alGuardar(actual);
    avisar();
  }

  return {
    get raiz() { return raiz; },
    get elegido() { return elegido; },
    get puedeDeshacer() { return pasado.length > 0; },
    get puedeRehacer() { return futuro.length > 0; },
    /** f(origen) se llama tras cada cambio; origen dice quién lo hizo. */
    alCambiar(f) { oyentes.push(f); },
    elegir(nodo) { elegido = nodo; avisar(); },
    /** Hay que llamarla después de modificar el árbol o sus propiedades. */
    cambio(origen) {
      const nuevo = escribirTscn(raiz);
      if (nuevo !== actual) {
        pasado.push(actual);
        if (pasado.length > MAX_HISTORIAL) pasado.shift();
        futuro.length = 0;
        actual = nuevo;
        alGuardar(actual);
      }
      avisar(origen);
    },
    deshacer() { viajar(pasado, futuro); },
    rehacer() { viajar(futuro, pasado); },
  };
}
