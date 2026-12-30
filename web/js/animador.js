// La animación abierta: cuál es y en qué momento está. La comparten la pestaña Vista, que la dibuja y tiene la
// línea de tiempo (js/vista_animacion.js), y el Inspector, que pone claves de cualquier propiedad.
import {
  animacionesDe, baseDe, claveAntes, claveEn, escribirAnimacion, leerAnimacion, pistaDe, ponerClave, ponerSuceso, rutaEntre,
} from "./animaciones.js";
import { buscarRuta, contiene, rutaDe } from "./escena.js";

export const ORIGEN = "animacion";

/** 0.5 → "0,50 s" */
export const enSegundos = (n) => `${n.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s`;

/** @param {ReturnType<import("./documento.js").crearDocumento>} doc */
export function crearAnimador(doc) {
  let abierta = null; // { escena, jugador: nodo, ruta: dónde estaba, nombre, tiempo }
  const oyentes = [];
  const avisar = () => { for (const f of oyentes) f(); };

  const recurso = () => animacionesDe(abierta.jugador).find((a) => a.nombre === abierta.nombre)?.recurso;

  // Deshacer vuelve a leer la escena: el nodo es otro objeto, y la animación puede haber dejado de existir.
  doc.alCambiar(() => {
    if (!abierta) return;
    if (!contiene(doc.raiz, abierta.jugador)) abierta.jugador = buscarRuta(doc.raiz, abierta.ruta);
    if (abierta.escena !== doc.ruta || abierta.jugador?.tipo !== "AnimationPlayer") {
      abierta = null;
    } else {
      abierta.ruta = rutaDe(doc.raiz, abierta.jugador);
      if (!recurso()) {
        const [otra] = animacionesDe(abierta.jugador);
        abierta = otra ? { ...abierta, nombre: otra.nombre, tiempo: 0 } : null;
      }
    }
    avisar();
  });

  const rutaHasta = (nodo) => {
    const base = baseDe(doc.raiz, abierta.jugador);
    return base && rutaEntre(doc.raiz, base, nodo);
  };

  return {
    /** null si no hay ninguna abierta. */
    get jugador() { return abierta?.jugador ?? null; },
    get nombre() { return abierta?.nombre; },
    get tiempo() { return abierta?.tiempo; },
    set tiempo(t) { abierta.tiempo = t; },
    /** La animación, recién leída: para cambiarla hay que usar editar(). */
    leer: () => leerAnimacion(recurso()),
    alCambiar(f) { oyentes.push(f); },
    abrir(jugador, nombre) {
      abierta = { escena: doc.ruta, jugador, ruta: rutaDe(doc.raiz, jugador), nombre, tiempo: 0 };
      avisar();
    },
    cerrar() { abierta = null; avisar(); },
    renombrada(nombre) { abierta.nombre = nombre; },
    editar(cambiar) {
      const animacion = leerAnimacion(recurso());
      cambiar(animacion);
      escribirAnimacion(recurso(), animacion);
      doc.cambio(ORIGEN);
    },
    /** @param {{ propiedad: string, tipo: number, valor: string, inicial: string }[]} claves */
    poner(nodo, claves) {
      const ruta = rutaHasta(nodo);
      if (!ruta) return;
      this.editar((animacion) => {
        for (const { propiedad, tipo, valor, inicial } of claves) ponerClave(animacion, ruta, propiedad, tipo, valor, abierta.tiempo, inicial);
      });
    },
    /** Una función o un sonido, en este momento. Devuelve el número de su pista. */
    ponerSuceso(tipo, nodo, valor) {
      const ruta = rutaHasta(nodo);
      let pista;
      if (ruta) this.editar((animacion) => { pista = ponerSuceso(animacion, tipo, ruta, valor, abierta.tiempo); });
      return pista;
    },
    /** Lo que hay de una propiedad en este momento: { exacta: ¿hay una clave?, valor de la última que ha pasado }. */
    mirar(nodo, propiedad) {
      const ruta = rutaHasta(nodo);
      const pista = ruta && pistaDe(leerAnimacion(recurso()), ruta, propiedad);
      return { exacta: Boolean(claveEn(pista || null, abierta.tiempo)), valor: pista ? claveAntes(pista, abierta.tiempo)?.valor : undefined };
    },
  };
}
