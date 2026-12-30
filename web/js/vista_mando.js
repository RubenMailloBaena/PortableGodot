// Lo que hay debajo del juego en cada Play: las pestañas Controles, con el mando, y Salida; y la hoja para elegir qué pulsa cada botón.
// También decide si salen los mensajes encima del juego: solo con Controles a la vista.
import { accionesDe, DE_GODOT } from "./acciones.js";
import { abrirHoja, botonIcono, conEtiqueta, elemento, fila } from "./hojas.js";
import { crearCampo } from "./campos.js";
import { crearColocador } from "./colocador.js";
import { LETRAS } from "./distribucion.js";
import { crearMando, DIRECCIONES, FORMAS } from "./mando.js";
import { crearMensajes } from "./mensajes.js";
import { T } from "./valores.js";

const NORMAL = {
  arriba: "ui_up", izquierda: "ui_left", derecha: "ui_right", abajo: "ui_down", a: "ui_accept", b: "ui_cancel",
  mando: true, mensajes: true, pestana: "controles", forma: "cuatro", letras: ["a", "b"],
  derecho: null, girado: null, // Las piezas colocadas a mano en cada postura (distribucion.js).
};

/**
 * @param {{ pestanas: HTMLElement, mando: HTMLElement, panel: HTMLElement, mensajes: HTMLElement, colocador: HTMLElement }} lugares
 * @param {{ archivos: () => Record<string, string>, leer: () => object, guardar: () => void, pulsar: (accion: string, si: boolean, fuerza?: number) => boolean, dejarDeAjustar: () => void, simular: (si: boolean) => void }} app
 *   `leer` da lo guardado de este proyecto, que se cambia ahí mismo
 */
export function crearZonaDeJuego(lugares, app) {
  let juego = null; // { ventana } del que está en marcha.
  let listo = false; // Ya se puede pulsar.
  let colocando = false; // Las piezas del mando, jugando o no.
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
  const colocador = crearColocador(lugares.mando, lugares.colocador, mando, { guardar: poner, alTerminar: () => colocar(false) });

  function colocar(si) {
    colocando = si;
    mando.encender(listo && !si);
    document.body.classList.toggle("colocando", si);
    if (!juego) app.simular(si);
    ver();
    if (si) colocador.abrir();
  }

  const pestana = (clave, textContent) => elemento("button", { textContent, onclick: () => {
    if (ajustando) app.dejarDeAjustar();
    poner("pestana", clave);
  } });
  const pestanas = { controles: pestana("controles", "Controles"), salida: pestana("salida", "Salida") };
  lugares.pestanas.append(...Object.values(pestanas), botonIcono("Tools", "Elegir qué pulsa el mando", () => abrirMando()));
  lugares.pestanas.addEventListener("mousedown", (e) => e.preventDefault()); // El foco se queda en el juego.

  function ver() {
    const enSalida = !colocando && (!juego || (!ajustando && opcion("pestana") === "salida"));
    const enControles = colocando || (Boolean(juego) && !ajustando && !enSalida);
    const conMando = enControles && opcion("mando");
    lugares.pestanas.hidden = !juego && !colocando; // Al colocar no se ven, pero ocupan: el hueco tiene que medir lo mismo que al jugar.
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
    mensajes.activar(enControles && !colocando && opcion("mensajes"));
    document.body.classList.toggle("con-barra", Boolean(juego) || colocando); // Para el móvil girado: en los tests no la hay.
    document.body.classList.toggle("con-mando", conMando);
    if (conMando) mando.vestir({ forma: opcion("forma"), letras: LETRAS.filter((l) => opcion("letras").includes(l)), guardados: { derecho: opcion("derecho"), girado: opcion("girado") } });
    else mando.soltar();
  }

  /** La hoja: qué lleva el mando, qué acción pulsa cada botón, y apagarlo a él o a los mensajes. */
  function abrirMando() {
    mando.soltar();
    const [suyas, deGodot] = [accionesDe(app.archivos()), DE_GODOT];
    const cambiar = (clave, valor) => { poner(clave, valor); pintar(); };
    const filaCon = (etiqueta, ...campos) => elemento("div", { className: "propiedad" }, elemento("span", { className: "etiqueta", textContent: etiqueta }), ...campos);
    const lista = (etiqueta, alElegir) => {
      const campo = elemento("select", { onchange: () => alElegir(campo.value) });
      campo.setAttribute("aria-label", etiqueta);
      return campo;
    };
    const acciones = (clave, etiqueta) => {
      const actual = opcion(clave);
      const campo = lista(etiqueta, (accion) => poner(clave, accion));
      const grupo = (label, nombres) => elemento("optgroup", { label }, ...nombres.map((a) => new Option(a, a, false, a === actual)));
      if (suyas.length) campo.append(grupo("Tuyas", suyas));
      campo.append(grupo("De Godot", deGodot.filter((a) => !suyas.includes(a))));
      if (![...suyas, ...deGodot].includes(actual)) campo.append(new Option(`${actual} (ya no existe)`, actual, false, true));
      return campo;
    };
    const interruptor = (clave, etiqueta) =>
      conEtiqueta(crearCampo({ etiqueta, tipo: T.BOOL, pista: 0, texto: "" }, (texto) => cambiar(clave, texto === "true")), etiqueta, String(opcion(clave)));

    const quitar = (letra) => botonIcono("Remove", `Quitar el botón ${letra.toUpperCase()}`, () => cambiar("letras", opcion("letras").filter((l) => l !== letra)));
    function anadir() {
      const puestas = opcion("letras");
      const letra = LETRAS.find((l) => !puestas.includes(l));
      // Una acción tuya que aún no pulse nadie.
      const usadas = [...Object.keys(DIRECCIONES), ...puestas].map(opcion);
      app.leer()[letra] ??= suyas.find((a) => !usadas.includes(a)) ?? NORMAL[letra] ?? "ui_select";
      cambiar("letras", [...puestas, letra]);
    }

    const cuerpo = elemento("div", { className: "propiedades mando-y-mensajes" });
    function pintar() {
      const forma = lista("Cruceta", (valor) => poner("forma", valor));
      forma.append(...Object.entries(FORMAS).map(([valor, texto]) => new Option(texto, valor, false, valor === opcion("forma"))));
      const puestas = LETRAS.filter((l) => opcion("letras").includes(l));
      const arriba = cuerpo.scrollTop;
      cuerpo.replaceChildren(interruptor("mando", "Mando debajo del juego"), interruptor("mensajes", "Mensajes encima del juego"), ...(opcion("mando") ? [
        filaCon("Cruceta", forma), ...Object.entries(DIRECCIONES).map(([clave, etiqueta]) => filaCon(etiqueta, acciones(clave, etiqueta))),
        ...puestas.map((l) => filaCon(l.toUpperCase(), acciones(l, l.toUpperCase()), quitar(l))),
        elemento("div", { className: "lista" },
          ...(puestas.length < LETRAS.length ? [fila("Add", "Añadir un botón", anadir)] : []),
          fila("ToolMove", "Colocar el mando", () => { cerrar(); colocar(true); }, "Mover las piezas y cambiar su tamaño")),
      ] : []));
      cuerpo.scrollTop = arriba;
    }
    pintar();
    const cerrar = abrirHoja("Mando y mensajes", [cuerpo, elemento("p", { textContent: "Las acciones nuevas se crean en ⋮, Acciones. Todo esto se guarda en cada proyecto." })]);
  }

  ver();
  return {
    /** Con cada Play. El mando no sirve hasta `listo`. */
    abrir(elJuego) {
      juego = elJuego;
      ajustando = listo = false;
      mando.encender(false);
      pestanas.salida.classList.remove("con-errores");
      ver();
    },
    listo() {
      listo = true;
      mando.encender(!colocando);
      juego?.ventana.addEventListener("blur", mando.soltar); // Godot también las suelta.
    },
    /** El juego se ha cerrado solo. */
    apagar() {
      listo = false;
      mando.encender(false);
    },
    cerrar() {
      listo = false;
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
