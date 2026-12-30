// Las hojas de los buses de audio: la lista del menú, uno y cada uno de sus efectos.
import * as buses from "./buses.js";
import { crearCampo } from "./campos.js";
import { crearDocumento } from "./documento.js";
import { abrirHoja, botonIcono, conEtiqueta, confirmar, elemento, fila, pedirTexto, soltarAlTocar } from "./hojas.js";
import { PISTA } from "./propiedades.js";
import { T } from "./valores.js";

const enDb = (n) => `${String(Math.round(n * 10) / 10).replace("-", "−").replace(".", ",")} dB`;

/**
 * @param {Record<string, string | Uint8Array>} archivos
 * @param {{ guardar(): void, cambiarArchivos(cambiar: () => void): void,
 *   crearInspector(contenedor: HTMLElement, doc: ReturnType<typeof crearDocumento>): { pintar(): void } }} app
 */
export function abrirBuses(archivos, { guardar, cambiarArchivos, crearInspector }) {
  const cambiar = (hacer) => { buses.cambiarBuses(archivos, hacer); guardar(); };
  const buscar = (nombre) => buses.leerBuses(archivos).find((b) => b.nombre === nombre);

  // ---------- La lista ----------

  const lista = elemento("div", { className: "lista" });
  function pintar() {
    lista.replaceChildren(fila("Add", "Añadir un bus", anadir, "Música, Efectos, Voces…"), ...buses.leerBuses(archivos).map((bus, i) => {
      const usan = i ? buses.cuantosUsan(archivos, bus.nombre) : 0;
      const f = fila(bus.props.mute === "true" ? "AudioBusMute" : "AudioBusLayout", bus.nombre, () => ver(bus.nombre), [
        i ? null : "Por aquí sale todo", enDb(buses.volumenDe(bus)), bus.props.mute === "true" && "en silencio",
        ...bus.efectos.map((e) => buses.nombreDeEfecto(e.efecto.tipo)), usan && `${usan} ${usan === 1 ? "nodo" : "nodos"}`].filter(Boolean).join(" · "));
      return f;
    }));
  }

  async function anadir() {
    const propuesto = ["Música", "Efectos", "Voces"].find((n) => !buscar(n)) ?? "";
    const nombre = (await pedirTexto("Nombre del bus", propuesto, "Añadir", (t) => buses.falloDeNombre(archivos, t.trim())))?.trim();
    if (!nombre) return;
    cambiar((todos) => todos.push({ nombre, props: {}, efectos: [] }));
    pintar();
    ver(nombre);
  }

  // ---------- Uno ----------

  function ver(nombre) {
    const esPrincipal = nombre === buses.PRINCIPAL;
    const enEste = (hacer) => cambiar((todos) => hacer(todos.find((b) => b.nombre === nombre)));
    const bus = buscar(nombre);

    const volumen = conEtiqueta(crearCampo({ etiqueta: "Volumen (dB)", tipo: T.FLOAT, pista: PISTA.RANGO, deslizar: true, texto: "-60,6,0.5,or_less,or_greater" },
      (texto) => enEste((b) => { b.props.volume_db = texto; })), "Volumen (dB)", bus.props.volume_db ?? "0.0");
    const silencio = conEtiqueta(crearCampo({ etiqueta: "Silencio", tipo: T.BOOL, pista: 0, texto: "" }, (texto) => enEste((b) => { b.props.mute = texto; })), "Silencio", bus.props.mute ?? "false");

    // Godot solo deja enviar a uno que esté antes.
    const todos = buses.nombresDeBuses(archivos);
    const antes = todos.slice(0, todos.indexOf(nombre));
    const salida = antes.length < 2 ? [] : [conEtiqueta(crearCampo({ etiqueta: "Sale por", tipo: T.STRING, pista: PISTA.OPCIONES, texto: antes.join(",") },
      (texto) => enEste((b) => buses.ponerEnvio(b, JSON.parse(texto)))), "Sale por", JSON.stringify(buses.envioDe(bus)))];

    const efectos = elemento("div", { className: "lista efectos" });
    const mezcla = elemento("div");
    const pintarEfectos = () => {
      const suyos = buscar(nombre).efectos;
      efectos.replaceChildren(...suyos.map(({ efecto, activo }, i) => {
        const interruptor = elemento("button", { className: "cuadrado", textContent: activo ? "Sí" : "No", onclick: () => { enEste((b) => { b.efectos[i].activo = !activo; }); pintarEfectos(); } });
        interruptor.setAttribute("aria-pressed", activo);
        interruptor.setAttribute("aria-label", `${buses.nombreDeEfecto(efecto.tipo)}, ${activo ? "puesto" : "quitado un momento"}`);
        return elemento("div", { className: "fila" }, fila("AudioEffect", buses.nombreDeEfecto(efecto.tipo), () => verEfecto(nombre, i, pintarEfectos),
          buses.EFECTOS.find(([tipo]) => tipo === efecto.tipo)?.[2] ?? "Se conserva, pero no se edita aquí"), interruptor);
      }), fila("Add", "Añadir un efecto", () => anadirEfecto(nombre, pintarEfectos)));
      pintarMezcla(suyos.length > 0);
    };
    /** Sin esto, en la web los efectos no se oyen. */
    const pintarMezcla = (hay) => {
      mezcla.hidden = !hay;
      if (!hay) return;
      const puesta = buses.conEfectos(archivos);
      const campo = crearCampo({ etiqueta: "Que se oigan en el móvil", tipo: T.BOOL, pista: 0, texto: "" }, (texto) => {
        buses.ponerConEfectos(archivos, texto === "true");
        guardar();
        pintarMezcla(true);
      });
      mezcla.replaceChildren(conEtiqueta(campo, "Que se oigan en el móvil", String(puesta)), elemento("p", { textContent: puesta
        ? "Vale para todo el proyecto. Godot mezcla los sonidos él mismo: gasta más, y si el juego va justo pueden entrecortarse."
        : "Ahora no se oyen: en la web, Godot deja los sonidos al navegador, que va más ligero pero no hace efectos." }));
    };
    pintarEfectos();

    const usan = esPrincipal ? 0 : buses.cuantosUsan(archivos, nombre);
    const guiones = esPrincipal ? [] : buses.guionesQueNombran(archivos, nombre);
    const enCodigo = guiones.length ? `Está escrito en ${guiones.join(", ")}: ahí hay que cambiarlo a mano` : "";
    const acciones = esPrincipal ? [] : [elemento("div", { className: "lista" },
      fila("Rename", "Renombrar", async () => {
        const nuevo = (await pedirTexto("Nombre del bus", nombre, "Aceptar", (t) => buses.falloDeNombre(archivos, t.trim(), nombre)))?.trim();
        if (!nuevo || nuevo === nombre) return;
        cerrar();
        cambiarArchivos(() => buses.renombrarBus(archivos, nombre, nuevo));
        pintar();
        ver(nuevo);
      }, enCodigo),
      fila("Remove", "Borrar", async () => {
        if (!await confirmar(`Borrar ${nombre}`, [usan ? `${usan === 1 ? "El nodo que lo usa sonará" : `Los ${usan} nodos que lo usan sonarán`} por ${buses.PRINCIPAL}.` : "Ningún nodo lo usa.",
          ...(guiones.length ? [`Está escrito en ${guiones.join(", ")}, y ahí puede fallar.`] : []), "No se puede deshacer."], "Borrar")) return;
        cerrar();
        cambiarArchivos(() => buses.renombrarBus(archivos, nombre, null));
      }))];

    const contenido = elemento("div", { className: "desplazable configuracion" }, volumen, silencio, ...salida,
      elemento("p", {}, "En un script: ", elemento("code", { textContent: `AudioServer.set_bus_volume_linear(AudioServer.get_bus_index("${nombre}"), 0.5)` }), ", de 0 a 1."),
      elemento("h3", { textContent: "Efectos" }), efectos, mezcla, ...acciones);
    const cerrar = abrirHoja(nombre, [contenido], pintar);
    soltarAlTocar(contenido.closest("dialog"));
  }

  // ---------- Efectos ----------

  function anadirEfecto(nombre, alCambiar) {
    const cerrar = abrirHoja("Añadir un efecto", [elemento("div", { className: "lista" }, ...buses.EFECTOS.map(([tipo, texto, para]) => fila("AudioEffect", texto, () => {
      cerrar();
      let i;
      cambiar((todos) => { i = todos.find((b) => b.nombre === nombre).efectos.push({ efecto: { tipo, props: {} }, activo: true }) - 1; });
      alCambiar();
      verEfecto(nombre, i, alCambiar);
    }, para)))]);
  }

  function verEfecto(nombre, i, alCerrar) {
    const { efecto: { tipo } } = buscar(nombre).efectos[i];
    const quitar = fila("Remove", "Quitar el efecto", () => {
      cambiar((todos) => todos.find((b) => b.nombre === nombre).efectos.splice(i, 1));
      cerrar();
    });
    const caja = elemento("div", { className: "datos" });
    const cabecera = [];
    if (buses.EFECTOS.some(([t]) => t === tipo)) {
      const doc = crearDocumento(archivos, buses.archivoDe(archivos), guardar, buses.formatoDeEfecto(nombre, i));
      const deshacer = botonIcono("UndoRedo", "Deshacer", doc.deshacer);
      const rehacer = botonIcono("UndoRedo", "Rehacer", doc.rehacer, "rehacer");
      const pintarBotones = () => { deshacer.disabled = !doc.puedeDeshacer; rehacer.disabled = !doc.puedeRehacer; };
      cabecera.push(elemento("div", { className: "cabecera" }, elemento("div", { className: "nombre" }, elemento("span", { textContent: `Bus ${nombre}` })), deshacer, rehacer));
      crearInspector(caja, doc).pintar();
      doc.alCambiar(pintarBotones);
      pintarBotones();
    } else caja.append(elemento("p", { textContent: "La app no sabe editar este efecto. Se conserva como está." }));
    const cerrar = abrirHoja(buses.nombreDeEfecto(tipo), [...cabecera, caja, elemento("div", { className: "lista" }, quitar)], alCerrar);
    const hoja = caja.closest("dialog");
    hoja.classList.add("con-datos");
    soltarAlTocar(hoja);
  }

  try {
    pintar();
  } catch (e) { // Uno del PC con algo que no se sabe leer.
    abrirHoja("Buses de audio", [elemento("p", { textContent: `La app no sabe leer ${buses.archivoDe(archivos)}: ${e.message}. Se conserva como está.` })]);
    return;
  }
  abrirHoja("Buses de audio", [elemento("p", {}, "Un bus junta varios sonidos, para cambiar su volumen a la vez. El de cada sonido se elige en su Inspector, en ", elemento("code", { textContent: "Bus" }), "."), lista]);
}
