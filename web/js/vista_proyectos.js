// Hoja "Proyectos": abrir otro, crear, duplicar, renombrar y borrar.
import { icono } from "./clases.js";
import { abrirHoja, botonIcono, confirmar, elemento, fila, pedirTexto } from "./hojas.js";

const fecha = (ms) => new Date(ms).toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" });

/** El botón que dice qué proyecto está abierto.
 *  @param {() => ReturnType<import("./proyectos.js").crearProyectos>} proyectos */
export function crearBotonDeProyecto(boton, proyectos) {
  const nombre = elemento("span");
  boton.append(icono("Folder"), nombre, elemento("small", { textContent: "Proyectos" }));
  boton.onclick = () => abrirProyectos(proyectos());
  return () => { nombre.textContent = proyectos().actual.nombre; };
}

function abrirProyectos(proyectos) {
  const lista = elemento("div", { className: "lista proyectos" });
  const aviso = elemento("p", { hidden: true, className: "error" });
  const cerrar = abrirHoja("Proyectos", [
    lista, aviso, elemento("button", { textContent: "Proyecto nuevo", className: "principal", onclick: nuevo })]);
  pintar();

  function pintar() {
    lista.replaceChildren(...proyectos.lista.map((p) => {
      const abierto = p === proyectos.actual;
      const abrir = fila("Folder", p.nombre, () => (abierto ? cerrar() : hacer(() => proyectos.abrir(p.id), true)),
        abierto ? "Abierto" : `Usado el ${fecha(p.usado)}`);
      abrir.setAttribute("aria-pressed", abierto);
      return elemento("div", { className: "fila" }, abrir, botonIcono("GuiTabMenuHl", `Acciones de ${p.nombre}`, () => acciones(p)));
    }));
  }

  /** Hace algo con la hoja bloqueada. Si falla, lo dice y no ha cambiado nada. */
  async function hacer(tarea, yCerrar = false) {
    const hoja = lista.closest("dialog");
    if (hoja.inert) return;
    hoja.inert = true;
    aviso.hidden = true;
    try {
      await tarea();
      if (yCerrar) cerrar();
      else pintar();
    } catch (e) {
      aviso.textContent = e?.name === "QuotaExceededError" ? "No queda sitio en el móvil para guardarlo." : `No se ha podido hacer. ${e?.message ?? e}`;
      aviso.hidden = false;
    } finally {
      hoja.inert = false;
    }
  }

  async function nuevo() {
    const nombre = await pedirTexto("Nombre del proyecto", proyectos.nombreLibre("Prueba"), "Siguiente");
    if (!nombre?.trim()) return;
    const crear = (tipo) => () => { cerrarTipos(); hacer(() => proyectos.crearVacio(nombre, tipo), true); };
    const cerrarTipos = abrirHoja("¿2D o 3D?", [elemento("div", { className: "lista" },
      fila("Node2D", "2D", crear("Node2D"), "Una escena vacía con un Node2D"),
      fila("Node3D", "3D", crear("Node3D"), "Una escena vacía con un Node3D"))]);
  }

  function acciones(p) {
    const accion = (nombreIcono, texto, tarea, detalle) => fila(nombreIcono, texto, () => { cerrarEsta(); tarea(); }, detalle);
    const unico = proyectos.lista.length < 2;
    const borrar = accion("Remove", "Borrar", async () => {
      if (await confirmar(`Borrar ${p.nombre}`, [
        "Se borrarán de este móvil sus escenas, scripts, imágenes, sonidos, modelos y su partida guardada. No se puede deshacer.",
        "Si tiene una copia en GitHub, la copia se queda allí.",
      ], "Borrar")) hacer(() => proyectos.borrar(p.id));
    }, unico ? "Es el único que hay" : "");
    borrar.disabled = unico;
    const cerrarEsta = abrirHoja(p.nombre, [elemento("div", { className: "lista" },
      accion("Rename", "Renombrar", async () => {
        const nombre = await pedirTexto("Nombre del proyecto", p.nombre, "Renombrar");
        if (nombre?.trim()) hacer(() => proyectos.renombrar(p.id, nombre));
      }),
      accion("Duplicate", "Duplicar", async () => {
        const nombre = await pedirTexto("Nombre de la copia", proyectos.nombreLibre(p.nombre), "Duplicar");
        if (nombre?.trim()) hacer(() => proyectos.duplicar(p.id, nombre), true);
      }, "Para probar cambios sin tocar este"), borrar)]);
  }
}
