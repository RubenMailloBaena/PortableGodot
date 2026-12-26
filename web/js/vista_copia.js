// Hoja "Copia en GitHub": conectar, guardar y recuperar.
import { guardar as anotar, leer } from "./almacen.js";
import { prepararRecuperado } from "./archivos.js";
import * as github from "./github.js";
import { abrirHoja, confirmar, elemento } from "./hojas.js";

// En IndexedDB, "github": { repo, clave, rama, privado, conocidos, fecha }. La clave solo
// sale de aquí hacia api.github.com, y nunca se escribe en Salida.
const CLAVE = "github";

/**
 * @param {Record<string, string>} archivos los del proyecto
 * @param {(nuevos: Record<string, string>) => Promise<void>} sustituir cambia el proyecto entero
 */
export async function abrirCopia(archivos, sustituir) {
  let cuenta = await leer(CLAVE);
  const zona = elemento("div", { className: "copia" });
  const aviso = elemento("p");
  aviso.setAttribute("role", "status");
  abrirHoja("Copia en GitHub", [zona, aviso]);
  if (cuenta) pintarCuenta();
  else pintarConexion();

  /** Hace algo con los botones bloqueados y enseña cómo ha ido. */
  async function hacer(mientras, tarea) {
    const controles = [...zona.querySelectorAll("button, input")];
    for (const c of controles) c.disabled = true;
    decir(mientras);
    try {
      decir(await tarea() ?? "");
    } catch (e) {
      if (!(e instanceof github.ErrorDeCopia)) throw e;
      decir(e.message, true);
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

  // ---------- Sin conectar ----------

  function pintarConexion() {
    const campo = (texto, propiedades) => {
      const c = elemento("input", { autocomplete: "off", spellcheck: false, required: true, ...propiedades });
      c.setAttribute("autocapitalize", "off");
      c.setAttribute("autocorrect", "off");
      return [elemento("label", {}, texto, c), c];
    };
    const [filaRepo, repo] = campo("Repositorio", { placeholder: "usuario/mi-juego" });
    const [filaClave, clave] = campo("Clave", { type: "password", placeholder: "github_pat_…" });
    const formulario = elemento("form", { className: "conexion" }, filaRepo, filaClave,
      elemento("button", { textContent: "Conectar", className: "principal" }));
    formulario.onsubmit = (e) => {
      e.preventDefault();
      hacer("Conectando…", async () => {
        const nombre = github.leerRepositorio(repo.value);
        if (!nombre) throw new github.ErrorDeCopia("Escribe el repositorio así: usuario/mi-juego.");
        const nueva = await github.conectar(nombre, clave.value.trim());
        await recordar({ ...nueva, conocidos: {}, fecha: null });
        await pintarCuenta();
        return nueva.privado ? "Conectado." : "Conectado. Ojo: es un repositorio público, y cualquiera puede ver tu juego.";
      });
    };
    zona.replaceChildren(
      elemento("ol", {},
        elemento("li", {}, "Crea en GitHub un repositorio privado para el juego, con un archivo README."),
        elemento("li", {}, elemento("a", { href: github.ENLACE_CLAVE, target: "_blank", rel: "noopener", textContent: "Crea la clave en GitHub" }),
          ". En «Repository access», marca «Only select repositories» y elige solo ese repositorio."),
        elemento("li", {}, "Copia la clave y pégala aquí. Se guarda en este móvil, sin cifrar.")),
      formulario);
  }

  // ---------- Conectado ----------

  async function pintarCuenta() {
    const alDia = github.sonIguales(await github.identificarTodos(archivos), cuenta.conocidos);
    const boton = (textContent, onclick, className = "") => elemento("button", { textContent, onclick, className });
    zona.replaceChildren(
      elemento("p", {}, elemento("strong", { textContent: cuenta.repo }), elemento("br"),
        !cuenta.fecha ? "Todavía no hay ninguna copia de este móvil."
          : `Última vez: ${new Date(cuenta.fecha).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" })}. ${alDia ? "Todo copiado." : "Hay cambios sin copiar."}`),
      boton("Guardar copia", () => hacer("Guardando…", () => guardarCopia()), "principal"),
      boton("Recuperar copia", () => hacer("Mirando en GitHub…", () => recuperarCopia(alDia))),
      boton("Desconectar", desconectar));
  }

  const alDiaCon = async (conocidos) => {
    await recordar({ conocidos, fecha: Date.now() });
    await pintarCuenta();
  };

  async function guardarCopia(sustituirAlli = false) {
    const estos = { ...archivos }; // Por si se cambia algo mientras se sube.
    let subido;
    try {
      subido = await github.subir(cuenta, estos, cuenta.conocidos, sustituirAlli);
    } catch (e) {
      if (!(e instanceof github.Conflicto)) throw e;
      return resolverConflicto();
    }
    await alDiaCon(await github.identificarTodos(estos));
    return subido ? "Copia guardada." : "No había cambios: la copia ya estaba al día.";
  }

  async function resolverConflicto() {
    const seguir = await confirmar("GitHub tiene otra versión", [
      "En GitHub hay cambios que este móvil no tiene. No se pueden mezclar.",
      "Si pones la del móvil, la de GitHub seguirá en su historial. Si prefieres la de GitHub, cierra esto y pulsa «Recuperar copia».",
    ], "Poner la del móvil");
    return seguir ? guardarCopia(true) : "No se ha guardado nada.";
  }

  async function recuperarCopia(alDia) {
    const { archivos: nuevos, conocidos } = await github.bajar(cuenta);
    if (!nuevos["project.godot"]) throw new github.ErrorDeCopia("En ese repositorio todavía no hay ningún proyecto.");
    const { proyecto, problemas } = prepararRecuperado(nuevos);
    if (problemas.length) {
      throw new github.ErrorDeCopia(`No se ha cambiado nada, porque esta app aún no puede abrir: ${problemas.join(" ")}`);
    }
    const seguir = await confirmar("Recuperar copia", [
      `El proyecto de este móvil se sustituirá por el de GitHub (${Object.keys(nuevos).length} archivos).`,
      alDia ? "Lo que hay ahora en el móvil ya está copiado." : "En el móvil hay cambios sin copiar, y se perderán.",
    ], "Sustituir");
    if (!seguir) return "No se ha cambiado nada.";
    await sustituir(proyecto);
    await alDiaCon(conocidos);
    return "Proyecto recuperado.";
  }

  async function desconectar() {
    if (!await confirmar("Desconectar", [
      "Se borrará la clave de este móvil. Las copias siguen en GitHub.",
      "Para que la clave deje de servir del todo, anúlala también en GitHub.",
    ], "Desconectar")) return;
    cuenta = null;
    await anotar(CLAVE, null);
    pintarConexion();
    decir("");
  }
}
