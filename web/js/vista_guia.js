// La guía de la app: cómo se usa cada cosa. El texto está en datos/guia.txt, con su propio formato:
//   # Grupo   ## Icono | Título | Resumen   ### Apartado   1. paso   - punto   > nota   ```Clase … ``` (código; la clase es la del nodo que lo lleva, "shader" o "json")
//   **importante**   `código`   [Icono|Botón] o [Botón]   [[Título de otro tema]]
import { guardar, leer } from "./almacen.js";
import { icono } from "./clases.js";
import { colorear } from "./gdscript.js";
import { DATOS } from "./json.js";
import { SHADER } from "./shader.js";
import { abrirHoja, elemento, fila } from "./hojas.js";

const LETRA = { minima: 12, normal: 16, maxima: 30 };
const TROZOS = /\[\[(.+?)\]\]|\*\*(.+?)\*\*|`(.+?)`|\[(?:(\w+)\|)?([^\]]*)\]/g;

/** "¿Qué es una SEÑAL?" → "que es una senal", para buscar sin tildes ni mayúsculas. */
const llano = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const sinMarcas = (t) => t.replace(TROZOS, (_, tema, fuerte, codigo, nombre, boton) => tema ?? fuerte ?? codigo ?? boton);

/** El texto de la guía → [{ grupo, icono, titulo, resumen, apartados: [{ titulo, bloques: [{ tipo, lineas, clase }] }] }] */
export function leerGuia(texto) {
  const temas = [];
  let grupo = "";
  let codigo = null;
  for (const linea of texto.split(/\r?\n/)) {
    const tema = temas.at(-1);
    const poner = (tipo, contenido) => {
      const { bloques } = tema.apartados.at(-1);
      if (bloques.at(-1)?.tipo !== tipo || tipo === "p" || tipo === "nota") bloques.push({ tipo, lineas: [] });
      bloques.at(-1).lineas.push(contenido);
    };
    if (codigo) {
      if (linea === "```") codigo = null;
      else codigo.lineas.push(linea);
    } else if (linea.startsWith("```")) {
      codigo = { tipo: "codigo", clase: linea.slice(3), lineas: [] };
      tema.apartados.at(-1).bloques.push(codigo);
    } else if (linea.startsWith("### ")) tema.apartados.push({ titulo: linea.slice(4), bloques: [] });
    else if (linea.startsWith("## ")) {
      const [nombre, titulo, resumen] = linea.slice(3).split(" | ");
      temas.push({ grupo, icono: nombre, titulo, resumen, apartados: [{ titulo: "", bloques: [] }] });
    } else if (linea.startsWith("# ")) grupo = linea.slice(2);
    else if (/^\d+\. /.test(linea)) poner("ol", linea.replace(/^\d+\. /, ""));
    else if (linea.startsWith("- ")) poner("ul", linea.slice(2));
    else if (linea.startsWith("> ")) poner("nota", linea.slice(2));
    else if (linea) poner("p", linea);
  }
  return temas;
}

let guia = null;

export async function abrirGuia() {
  guia ??= leerGuia(await (await fetch("datos/guia.txt")).text());
  let letra = await leer("letraGuia") ?? LETRA.normal;

  const buscador = elemento("input", { type: "search", placeholder: "Buscar en la guía", autocomplete: "off", spellcheck: false });
  buscador.setAttribute("autocapitalize", "off");
  buscador.setAttribute("autocorrect", "off");
  buscador.setAttribute("aria-label", "Buscar en la guía");
  const cuerpo = elemento("div", { className: "cuerpo" });
  abrirHoja("Guía", [buscador, cuerpo]);
  const hoja = cuerpo.closest("dialog");
  hoja.classList.add("guia");
  const titulo = hoja.querySelector("h2");
  const volver = elemento("button", { textContent: "‹ Temas", hidden: true, onclick: () => verIndice() });
  const normal = elemento("button", { textContent: "100 %", onclick: () => { ponerLetra(LETRA.normal); guardar("letraGuia", letra); } });
  normal.setAttribute("aria-label", "Tamaño normal");
  titulo.before(volver);
  titulo.after(normal);

  // ---------- Índice y búsqueda ----------

  let altura = 0; // Por dónde iba el índice, para volver ahí.

  function verIndice() {
    titulo.textContent = "Guía";
    volver.hidden = true;
    buscador.hidden = false;
    const palabras = llano(buscador.value).split(/\s+/).filter(Boolean);
    const lista = elemento("div", { className: "lista" });
    if (palabras.length) {
      const hallados = guia.flatMap((tema) => tema.apartados.map((apartado, i) => {
        const cabeza = llano(`${tema.titulo} ${apartado.titulo}`);
        const todo = `${cabeza} ${llano(apartado.bloques.flatMap((b) => b.lineas).map(sinMarcas).join(" "))}`;
        return { tema, apartado, i, puntos: palabras.every((p) => todo.includes(p)) ? 1 + palabras.filter((p) => cabeza.includes(p)).length : 0 };
      })).filter((h) => h.puntos).sort((a, b) => b.puntos - a.puntos);
      lista.append(...(hallados.length ? hallados.map(({ tema, apartado, i }) =>
        fila(tema.icono, apartado.titulo || tema.titulo, () => verTema(tema, i), apartado.titulo ? tema.titulo : tema.resumen))
        : [elemento("h3", { textContent: "No hay nada con esas palabras." })]));
    } else {
      let grupo = "";
      for (const tema of guia) {
        if (tema.grupo !== grupo) lista.append(elemento("h3", { textContent: grupo = tema.grupo }));
        lista.append(fila(tema.icono, tema.titulo, () => verTema(tema), tema.resumen));
      }
    }
    cuerpo.replaceChildren(lista);
    cuerpo.scrollTop = altura;
  }
  buscador.oninput = () => { altura = 0; verIndice(); };

  // ---------- Un tema ----------

  /** Un texto con sus marcas → los elementos que lo dibujan. */
  function adornar(texto) {
    const partes = [];
    let i = 0;
    for (const m of texto.matchAll(TROZOS)) {
      const [todo, tema, fuerte, codigo, nombre, boton] = m;
      partes.push(texto.slice(i, m.index));
      i = m.index + todo.length;
      if (tema) partes.push(elemento("button", { className: "enlace", textContent: tema, onclick: () => verTema(guia.find((t) => t.titulo === tema)) }));
      else if (fuerte) partes.push(elemento("strong", {}, ...adornar(fuerte)));
      else if (codigo) partes.push(elemento("code", { textContent: codigo }));
      else partes.push(elemento("span", { className: "boton" }, ...(nombre ? [icono(nombre)] : []), boton));
    }
    return [...partes, texto.slice(i)];
  }

  function dibujar({ tipo, lineas, clase }) {
    if (tipo === "codigo") return elemento("pre", { innerHTML: (clase === "shader" ? SHADER.colorear : clase === "json" ? DATOS.colorear : colorear)(lineas).join("\n") });
    if (tipo === "ol" || tipo === "ul") return elemento(tipo, {}, ...lineas.map((l) => elemento("li", {}, elemento("div", {}, ...adornar(l)))));
    return elemento("p", { className: tipo === "nota" ? "ojo" : "" }, ...adornar(lineas[0]));
  }

  function verTema(tema, cual = 0) {
    if (!buscador.hidden) altura = cuerpo.scrollTop;
    buscador.blur();
    buscador.hidden = true;
    volver.hidden = false;
    titulo.textContent = "";
    const secciones = tema.apartados.map((a) => elemento("section", {}, ...(a.titulo ? [elemento("h4", { textContent: a.titulo })] : []), ...a.bloques.map(dibujar)));
    const saltos = tema.apartados.flatMap((a, i) => (a.titulo ? [elemento("button", { textContent: a.titulo, onclick: () => secciones[i].scrollIntoView({ behavior: "smooth" }) })] : []));
    cuerpo.replaceChildren(elemento("article", {},
      elemento("h3", {}, icono(tema.icono), tema.titulo),
      ...(saltos.length > 2 ? [elemento("div", { className: "saltos" }, ...saltos)] : []), ...secciones));
    cuerpo.scrollTop = 0;
    if (cual) secciones[cual].scrollIntoView();
  }

  // ---------- Tamaño ----------

  function ponerLetra(n) {
    letra = Math.min(LETRA.maxima, Math.max(LETRA.minima, n));
    if (Math.abs(letra - LETRA.normal) < 1) letra = LETRA.normal; // Fácil de volver a dejar como estaba.
    cuerpo.style.fontSize = `${letra}px`;
    normal.hidden = letra === LETRA.normal;
  }

  let pinza = null; // { separacion, letra, ancla, parte }: al empezar, y qué había entre los dedos.
  const medir = ({ touches: [a, b] }) => ({ separacion: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
    x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
  cuerpo.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 2) return;
    e.preventDefault();
    const { separacion, x, y } = medir(e);
    const bajo = document.elementFromPoint(x, y);
    const ancla = bajo !== cuerpo && cuerpo.contains(bajo) ? bajo : cuerpo.firstChild;
    const { top, height } = ancla.getBoundingClientRect();
    pinza = { separacion, letra, ancla, parte: (y - top) / height };
  }, { passive: false });
  cuerpo.addEventListener("touchmove", (e) => {
    if (!pinza || e.touches.length !== 2) return;
    e.preventDefault();
    const { separacion, y } = medir(e);
    ponerLetra(Math.round(pinza.letra * separacion / pinza.separacion * 2) / 2);
    const { top, height } = pinza.ancla.getBoundingClientRect();
    cuerpo.scrollTop += top + height * pinza.parte - y; // Lo que se leía sigue entre los dedos.
  }, { passive: false });
  const acabarPinza = (e) => {
    if (!pinza || e.touches.length > 1) return;
    pinza = null;
    guardar("letraGuia", letra);
  };
  cuerpo.addEventListener("touchend", acabarPinza);
  cuerpo.addEventListener("touchcancel", acabarPinza);
  // Que Safari no amplíe además la página.
  for (const tipo of ["gesturestart", "gesturechange"]) cuerpo.addEventListener(tipo, (e) => e.preventDefault());

  ponerLetra(letra);
  verIndice();
}
