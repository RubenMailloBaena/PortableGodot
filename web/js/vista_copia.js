// Hoja "Copia en GitHub": conectar, guardar y recuperar. Un solo repositorio para todos los proyectos.
import { guardar as anotar, leer } from "./almacen.js";
import { nombraPorUid, prepararRecuperado } from "./archivos.js";
import * as github from "./github.js";
import { abrirHoja, confirmar, elemento, fila } from "./hojas.js";
import { nombreDe } from "./proyecto.js";

// En IndexedDB, "github": { repo, clave, rama, privado, copias: { id del proyecto: { carpeta, conocidos, fecha } } }.
// La clave solo sale de aquí hacia api.github.com, y nunca se escribe en Salida. Al desconectar se borra, pero se recuerda
// dónde está cada copia: las claves caducan y hay que poner otra.
const CLAVE = "github";
const SIN_COPIA = { carpeta: null, conocidos: {}, fecha: null };

/** Antes solo había un proyecto, y se guardaba en la raíz del repositorio. */
function alDiaDeVersion(cuenta) {
  if (!cuenta || cuenta.copias) return cuenta;
  const { conocidos, fecha, ...resto } = cuenta;
  return { ...resto, copias: fecha ? { "": { carpeta: "", conocidos, fecha } } : {} };
}

/**
 * @param {Record<string, string>} archivos los del proyecto abierto
 * @param {ReturnType<import("./proyectos.js").crearProyectos>} proyectos
 */
export async function abrirCopia(archivos, proyectos) {
  let cuenta = alDiaDeVersion(await leer(CLAVE));
  const zona = elemento("div", { className: "copia" });
  const aviso = elemento("p");
  aviso.setAttribute("role", "status");
  abrirHoja("Copia en GitHub", [zona, aviso]);

  /** Hace algo con los botones bloqueados y enseña cómo ha ido. */
  async function hacer(mientras, tarea) {
    const controles = [...zona.querySelectorAll("button, input")];
    for (const c of controles) c.disabled = true;
    decir(mientras);
    try {
      decir(await tarea() ?? "");
    } catch (e) {
      decir(e instanceof github.ErrorDeCopia ? e.message : `No se ha podido hacer: ${e?.message ?? e}`, true);
    } finally {
      for (const c of controles) c.disabled = false;
    }
  }
  function decir(texto, esError = false) {
    aviso.textContent = texto;
    aviso.classList.toggle("error", esError);
  }

  const recordar = async (cambios) => {
    cuenta = { ...cuenta, ...cambios };
    await anotar(CLAVE, cuenta);
  };
  const copiaDe = (id) => cuenta.copias[id] ?? SIN_COPIA;
  const anotarCopia = (id, copia) => recordar({ copias: { ...cuenta.copias, [id]: { ...copia, fecha: Date.now() } } });

  // ---------- Sin conectar ----------

  function pintarConexion() {
    const campo = (texto, propiedades) => {
      const c = elemento("input", { autocomplete: "off", spellcheck: false, required: true, ...propiedades });
      c.setAttribute("autocapitalize", "off");
      c.setAttribute("autocorrect", "off");
      return [elemento("label", {}, texto, c), c];
    };
    const [filaRepo, repo] = campo("Repositorio", { placeholder: "usuario/mis-juegos", value: cuenta?.repo ?? "" });
    const [filaClave, clave] = campo("Clave", { type: "password", placeholder: "github_pat_…" });
    const formulario = elemento("form", { className: "conexion" }, filaRepo, filaClave,
      elemento("button", { textContent: "Conectar", className: "principal" }));
    formulario.onsubmit = (e) => {
      e.preventDefault();
      hacer("Conectando…", async () => {
        const nombre = github.leerRepositorio(repo.value);
        if (!nombre) throw new github.ErrorDeCopia("Escribe el repositorio así: usuario/mis-juegos.");
        const nueva = await github.conectar(nombre, clave.value.trim());
        await recordar({ ...nueva, copias: nueva.repo === cuenta?.repo ? cuenta.copias : {} });
        await pintarCuenta();
        return nueva.privado ? "Conectado." : "Conectado. Ojo: es un repositorio público, y cualquiera puede ver tus juegos.";
      });
    };
    zona.replaceChildren(
      elemento("ol", {},
        elemento("li", {}, "Crea en GitHub un repositorio privado para todos tus proyectos, con un archivo README."),
        elemento("li", {}, elemento("a", { href: github.ENLACE_CLAVE, target: "_blank", rel: "noopener", textContent: "Crea la clave en GitHub" }),
          ". En «Repository access», marca «Only select repositories» y elige solo ese repositorio."),
        elemento("li", {}, "Copia la clave y pégala aquí. Se guarda en este móvil, sin cifrar.")),
      formulario);
  }

  // ---------- Conectado ----------

  async function pintarCuenta() {
    const { carpeta, conocidos, fecha } = copiaDe(proyectos.actual.id);
    const alDia = fecha && github.sonIguales(await github.identificarTodos(archivos), conocidos);
    const boton = (textContent, onclick, className = "") => elemento("button", { textContent, onclick, className });
    zona.replaceChildren(
      elemento("p", {}, elemento("strong", { textContent: proyectos.actual.nombre }), elemento("br"),
        !fecha ? "Todavía no tiene copia."
          : `Última copia: ${new Date(fecha).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" })}. ${alDia ? "Todo copiado." : "Hay cambios sin copiar."}`,
        elemento("br"), elemento("small", { textContent: [cuenta.repo, carpeta].filter(Boolean).join(" / ") })),
      boton("Guardar copia", () => hacer("Guardando…", () => guardarCopia()), "principal"),
      boton("Recuperar un proyecto", () => hacer("Mirando en GitHub…", elegirCopia)),
      boton("Desconectar", desconectar));
  }

  async function guardarCopia(sustituirAlli = false) {
    const { id, nombre } = proyectos.actual;
    const estos = { ...archivos }; // Por si se cambia algo mientras se sube.
    const { conocidos, ...antes } = copiaDe(id);
    const carpeta = antes.carpeta ?? await github.elegirCarpeta(cuenta, nombre, estos);
    let subido;
    try {
      subido = await github.subir(cuenta, carpeta, estos, conocidos, sustituirAlli);
    } catch (e) {
      if (!(e instanceof github.Conflicto)) throw e;
      return resolverConflicto();
    }
    await anotarCopia(id, { carpeta, conocidos: await github.identificarTodos(estos) });
    await pintarCuenta();
    return subido ? "Copia guardada." : "No había cambios: la copia ya estaba al día.";
  }

  async function resolverConflicto() {
    const seguir = await confirmar("GitHub tiene otra versión", [
      "En GitHub hay cambios de este proyecto que el móvil no tiene. No se pueden mezclar.",
      "Si pones la del móvil, la de GitHub seguirá en su historial. Si prefieres la de GitHub, cierra esto y pulsa «Recuperar un proyecto».",
    ], "Poner la del móvil");
    return seguir ? guardarCopia(true) : "No se ha guardado nada.";
  }

  /** El proyecto del móvil que tiene su copia en esa carpeta. */
  const enElMovil = (carpeta) => proyectos.lista.find((p) => copiaDe(p.id).fecha && copiaDe(p.id).carpeta === carpeta);

  async function elegirCopia() {
    const copias = await github.listar(cuenta);
    if (!copias.length) throw new github.ErrorDeCopia("En ese repositorio todavía no hay ningún proyecto.");
    const cerrar = abrirHoja("¿Cuál quieres recuperar?", [elemento("div", { className: "lista" }, ...copias.map((copia) => {
      const mio = enElMovil(copia.carpeta);
      return fila("Folder", copia.carpeta || "El de la raíz del repositorio", () => {
        cerrar();
        hacer("Descargando…", () => recuperar(copia, mio));
      }, mio ? `En este móvil es «${mio.nombre}»` : "No está en este móvil");
    }))]);
  }

  async function recuperar({ carpeta, archivos: conocidos, uids }, mio) {
    const bajado = await github.bajar(cuenta, conocidos);
    if (nombraPorUid(bajado["project.godot"])) Object.assign(bajado, await github.bajar(cuenta, uids));
    await proyectos.prepararArboles(bajado);
    const { proyecto, problemas } = prepararRecuperado(bajado);
    if (problemas.length) {
      throw new github.ErrorDeCopia(`No se ha cambiado nada, porque esta app aún no puede abrir: ${problemas.join(" ")}`);
    }
    let id = mio?.id;
    if (mio) {
      const alDia = github.sonIguales(await github.identificarTodos(await proyectos.leer(id)), copiaDe(id).conocidos);
      if (!await confirmar(`Recuperar ${mio.nombre}`, [
        `Lo que hay en este móvil se sustituirá por lo de GitHub (${Object.keys(conocidos).length} archivos). Los demás proyectos no se tocan.`,
        alDia ? "Lo que hay ahora en el móvil ya está copiado." : "En el móvil hay cambios sin copiar, y se perderán.",
      ], "Sustituir")) return "No se ha cambiado nada.";
      await proyectos.sustituir(id, proyecto);
    } else {
      id = await proyectos.crear(nombreDe(proyecto["project.godot"]), proyecto);
    }
    await anotarCopia(id, { carpeta, conocidos });
    await pintarCuenta();
    return mio ? "Proyecto recuperado." : "Proyecto recuperado. Se ha añadido a los demás y está abierto.";
  }

  async function desconectar() {
    if (!await confirmar("Desconectar", [
      "Se borrará la clave de este móvil. Las copias siguen en GitHub.",
      "Para que la clave deje de servir del todo, anúlala también en GitHub.",
    ], "Desconectar")) return;
    await recordar({ clave: null });
    pintarConexion();
    decir("");
  }

  if (cuenta?.clave) await pintarCuenta();
  else pintarConexion();
}
