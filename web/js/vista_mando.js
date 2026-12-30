// Lo que hay debajo del juego en cada Play: las pestañas Controles, con el mando, y Salida; y la hoja para elegir qué pulsa cada botón.
// También decide si salen los mensajes encima del juego: solo con Controles a la vista.
import { accionesDe, DE_GODOT } from "./acciones.js";
import { abrirHoja, botonIcono, conEtiqueta, elemento } from "./hojas.js";
import { crearCampo } from "./campos.js";
import { BOTONES, crearMando } from "./mando.js";
import { crearMensajes } from "./mensajes.js";
import { T } from "./valores.js";

const NORMAL = {
  arriba: "ui_up", izquierda: "ui_left", derecha: "ui_right", abajo: "ui_down", a: "ui_accept", b: "ui_cancel",
  mando: true, mensajes: true, pestana: "controles",
};

/**
 * @param {{ pestanas: HTMLElement, mando: HTMLElement, panel: HTMLElement, mensajes: HTMLElement }} lugares
 * @param {{ archivos: () => Record<string, string>, leer: () => object, guardar: () => void, pulsar: (accion: string, si: boolean) => boolean, dejarDeAjustar: () => void }} app
 *   `leer` da lo guardado de este proyecto, que se cambia ahí mismo
 */
export function crearZonaDeJuego(lugares, app) {
  let juego = null; // { ventana } del que está en marcha.
  let ajustando = false; // Entonces, en su sitio está el panel de los @export.
  const opcion = (clave) => app.leer()[clave] ?? NORMAL[clave];
  const poner = (clave, valor) => { app.leer()[clave] = valor; app.guardar(); ver(); };

  const mando = crearMando(lugares.mando, {
    accionDe: opcion,
    pulsar: app.pulsar,
    alLevantar: () => { try { juego?.ventana?.sonar(); } catch { /* Se está cerrando. */ } }, // En iOS, el sonido espera a un toque.
  });
  const sinMando = elemento("p", { textContent: "El mando está apagado. Enciéndelo con el botón de arriba a la derecha." });
  lugares.mando.append(sinMando);
  const mensajes = crearMensajes(lugares.mensajes);

  const pestana = (clave, textContent) => elemento("button", { textContent, onclick: () => {
    if (ajustando) app.dejarDeAjustar();
    poner("pestana", clave);
  } });
  const pestanas = { controles: pestana("controles", "Controles"), salida: pestana("salida", "Salida") };
  lugares.pestanas.append(...Object.values(pestanas), botonIcono("Tools", "Elegir qué pulsa el mando", () => abrirMando()));
  lugares.pestanas.addEventListener("mousedown", (e) => e.preventDefault()); // El foco se queda en el juego.

  function ver() {
    const enSalida = !juego || (!ajustando && opcion("pestana") === "salida");
    const enControles = Boolean(juego) && !ajustando && !enSalida;
    if (!enControles || !opcion("mando")) mando.soltar();
    lugares.pestanas.hidden = !juego;
    lugares.panel.hidden = !enSalida;
    lugares.mando.hidden = !enControles;
    lugares.mando.classList.toggle("sin-mando", !opcion("mando"));
    sinMando.hidden = opcion("mando");
    pestanas.controles.toggleAttribute("aria-current", enControles);
    pestanas.salida.toggleAttribute("aria-current", enSalida);
    if (enSalida) {
      pestanas.salida.classList.remove("con-errores");
      lugares.panel.scrollTop = lugares.panel.scrollHeight; // Escondido no se desplaza.
    }
    mensajes.activar(enControles && opcion("mensajes"));
    document.body.classList.toggle("con-barra", Boolean(juego)); // Para el móvil girado: en los tests no la hay.
  }

  /** La hoja: qué acción pulsa cada botón, y apagar el mando o los mensajes. */
  function abrirMando() {
    mando.soltar();
    const [suyas, deGodot] = [accionesDe(app.archivos()), DE_GODOT];
    const filaDe = (clave) => {
      const actual = opcion(clave);
      const campo = elemento("select", { onchange: () => poner(clave, campo.value) });
      const grupo = (label, acciones) => elemento("optgroup", { label }, ...acciones.map((a) => new Option(a, a, false, a === actual)));
      if (suyas.length) campo.append(grupo("Tuyas", suyas));
      campo.append(grupo("De Godot", deGodot.filter((a) => !suyas.includes(a))));
      if (![...suyas, ...deGodot].includes(actual)) campo.append(new Option(`${actual} (ya no existe)`, actual, false, true));
      campo.setAttribute("aria-label", BOTONES[clave]);
      return elemento("div", { className: "propiedad" }, elemento("span", { className: "etiqueta", textContent: BOTONES[clave] }), campo);
    };
    const interruptor = (clave, etiqueta) =>
      conEtiqueta(crearCampo({ etiqueta, tipo: T.BOOL, pista: 0, texto: "" }, (texto) => poner(clave, texto === "true")), etiqueta, String(opcion(clave)));
    abrirHoja("Mando y mensajes", [elemento("div", { className: "propiedades mando-y-mensajes" },
      interruptor("mando", "Mando debajo del juego"), ...Object.keys(BOTONES).map(filaDe),
      interruptor("mensajes", "Mensajes encima del juego")),
    elemento("p", { textContent: "Las acciones nuevas se crean en ⋮, Acciones. Todo esto se guarda en cada proyecto." })]);
  }

  ver();
  return {
    /** Con cada Play. El mando no sirve hasta `listo`. */
    abrir(elJuego) {
      juego = elJuego;
      ajustando = false;
      mando.encender(false);
      pestanas.salida.classList.remove("con-errores");
      ver();
    },
    listo() {
      mando.encender(true);
      juego?.ventana.addEventListener("blur", mando.soltar); // Godot también las suelta.
    },
    /** El juego se ha cerrado solo. */
    apagar: () => mando.encender(false),
    cerrar() {
      mando.encender(false);
      juego = null;
      ver();
    },
    soltar: mando.soltar,
    ajustar(si) {
      if (ajustando === si) return;
      ajustando = si;
      ver();
    },
    escribir(texto, clase) {
      if (!juego) return;
      mensajes.escribir(texto, clase);
      if (clase === "error" && lugares.panel.hidden) pestanas.salida.classList.add("con-errores");
    },
    abrirMando,
  };
}
