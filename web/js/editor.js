// El editor de scripts. El texto se escribe en un campo normal de iOS, con las letras transparentes, para conservar su
// cursor, su lupa y su menú de copiar. Debajo, y con la misma letra, está el mismo texto en colores.
// El campo mide lo que el texto entero y lo que se desplaza es la caja que contiene a los dos: así van siempre juntos.
import { GDSCRIPT } from "./gdscript.js";
import { botonIcono, elemento } from "./hojas.js";
import { aplicar, plantillasPara } from "./plantillas.js";

const LETRA = { normal: 16, minima: 8, maxima: 40 };
const MARGEN = 12; // Por encima de la primera línea. El mismo que en el CSS.
const PASOS = 200; // Cuántos se pueden deshacer.
const SEGUIDO = 1000; // Milisegundos entre dos letras para que se deshagan juntas.

const PAREJAS = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'" };
const CIERRES = new Set(Object.values(PAREJAS));
// iOS cambia " ' y -- por comillas y rayas tipográficas, que GDScript no entiende.
const TIPOGRAFICOS = { "“": '"', "”": '"', "„": '"', "‘": "'", "’": "'", "—": "--" };
const enderezar = (t) => t.replace(/[“”„‘’—]/g, (c) => TIPOGRAFICOS[c]);

/** El color de cada sugerencia, el mismo que tendrá en el texto. */
const CLASES = { funcion: "g-funcion", propiedad: "g-miembro", senal: "g-miembro", constante: "g-numero", tipo: "g-clase", palabra: "g-palabra",
  nodo: "g-nodo", texto: "g-texto" };

/**
 * @param {HTMLElement} contenedor
 * @param {{ alCambiar: (texto: string) => void, clases: () => Set<string>, alCambiarLetra: (n: number) => void,
 *   irA: (sitio: { ruta: string, linea: number, columna: number, largo: number }) => void, volver: () => void,
 *   ayudante: () => Pick<ReturnType<import("./completar.js").crearAyudante>, "sugerir" | "firma" | "hereda" | "definicion"> | null }} avisos
 */
export function crearEditor(contenedor, { alCambiar, clases, alCambiarLetra, ayudante, irA, volver }) {
  const codigo = elemento("textarea", { id: "codigo", wrap: "off", spellcheck: false, autocomplete: "off" });
  codigo.setAttribute("aria-label", "Código");
  codigo.setAttribute("autocapitalize", "off");
  codigo.setAttribute("autocorrect", "off");
  const colores = elemento("div", { className: "colores" });
  colores.setAttribute("aria-hidden", "true");
  const numeros = elemento("div", { className: "numeros" });
  numeros.setAttribute("aria-hidden", "true");
  const caja = elemento("div", { className: "caja" },
    elemento("div", { className: "capas" }, numeros, elemento("div", { className: "texto" }, colores, codigo)));
  const fallos = elemento("button", { className: "fallos", hidden: true });
  const teclas = elemento("div", { className: "teclas" });
  // Una sola franja para todo lo que ayuda: así el texto no salta mientras se escribe.
  const sugerencias = elemento("div", { className: "sugerencias", hidden: true });
  const firma = elemento("div", { className: "firma", hidden: true });
  const bPlantillas = elemento("button", { className: "abrir-plantillas", textContent: "ƒ", onclick: () => abrirPlantillas(plantillas.hidden) });
  bPlantillas.setAttribute("aria-label", "Funciones y bloques");
  const plantillas = elemento("div", { className: "plantillas", hidden: true });
  // Van a donde está escrito lo que hay en el cursor, y vuelven. No salen mientras se escribe.
  const bVolver = botonIcono("Back", "Volver a donde estabas", () => volver(), "volver");
  const bIr = elemento("button", { className: "ir", hidden: true });
  bVolver.hidden = true;
  let hayVuelta = false;
  const ayuda = elemento("div", { className: "ayuda" }, bPlantillas, plantillas, bVolver, bIr, sugerencias, firma, fallos);
  contenedor.replaceChildren(caja, ayuda, teclas);

  // ---------- Dibujo ----------

  let pintadas = []; // El HTML de cada línea dibujada.
  let marcas = []; // Errores: { linea (desde 0), texto }.
  let letra = LETRA.normal;
  let renglon = 0; // Alto de una línea.
  let ancho = 0; // Ancho de una letra.
  let lengua = GDSCRIPT; // El lenguaje de lo que hay abierto: también puede ser SHADER, de js/shader.js.

  function pintar() {
    const nuevas = lengua.colorear(codigo.value.split("\n"), clases());
    // Solo se tocan las líneas que cambian: lo de antes y lo de después se queda como está.
    let igual = 0;
    while (igual < Math.min(nuevas.length, pintadas.length) && nuevas[igual] === pintadas[igual]) igual++;
    let cola = 0;
    while (cola < Math.min(nuevas.length, pintadas.length) - igual && nuevas.at(-1 - cola) === pintadas.at(-1 - cola)) cola++;
    const sobran = pintadas.length - igual - cola;
    for (let i = 0; i < sobran; i++) colores.children[igual].remove();
    const lugar = colores.children[igual] ?? null;
    for (const html of nuevas.slice(igual, nuevas.length - cola)) {
      const linea = elemento("div");
      linea.innerHTML = html;
      colores.insertBefore(linea, lugar);
    }
    const desfase = nuevas.length - pintadas.length;
    if (desfase) marcas = marcas.map((m) => (m.linea > igual ? { ...m, linea: Math.max(igual, m.linea + desfase) } : m));
    while (numeros.childElementCount > nuevas.length) numeros.lastChild.remove();
    while (numeros.childElementCount < nuevas.length) numeros.append(elemento("div", { textContent: numeros.childElementCount + 1 }));
    pintadas = nuevas;
    pintarMarcas();
  }

  function pintarMarcas() {
    const malas = new Set(marcas.map((m) => m.linea));
    for (const capa of [colores, numeros]) {
      for (const linea of capa.querySelectorAll(".mal")) if (!malas.has([...capa.children].indexOf(linea))) linea.className = "";
      for (const n of malas) if (capa.children[n]) capa.children[n].className = "mal";
    }
    fallos.hidden = !marcas.length || !plantillas.hidden || !sugerencias.hidden || !firma.hidden;
    if (!marcas.length) return;
    const cursor = lineaDelCursor();
    const actual = marcas.find((m) => m.linea === cursor) ?? marcas[0];
    fallos.replaceChildren(elemento("b", { textContent: `Línea ${actual.linea + 1}` }), ` ${actual.texto}`,
      ...(marcas.length > 1 ? [elemento("small", { textContent: ` (${marcas.indexOf(actual) + 1} de ${marcas.length})` })] : []));
  }

  // Tocar el aviso lleva a su línea; si ya se está en ella, a la del siguiente error.
  fallos.onclick = () => {
    const i = marcas.findIndex((m) => m.linea === lineaDelCursor());
    const { linea } = marcas[(i + 1) % marcas.length];
    const inicio = inicioDe(linea);
    codigo.setSelectionRange(inicio, inicio + codigo.value.slice(inicio).match(/^[^\S\n]*/)[0].length);
    codigo.setSelectionRange(codigo.selectionEnd, codigo.selectionEnd);
    irALinea(linea);
    pintarMarcas();
  };

  const inicioDe = (linea) => codigo.value.split("\n").slice(0, linea).reduce((n, l) => n + l.length + 1, 0);
  const lineaDelCursor = () => codigo.value.slice(0, codigo.selectionEnd).split("\n").length - 1;

  function irALinea(linea) {
    porPoner = null;
    caja.scrollTo(0, Math.max(0, linea - 2) * renglon);
  }

  /** Va a un trozo de una línea y lo resalta un momento. No enfoca, para que no salga el teclado. */
  function resaltar(linea, columna, largo) {
    irALinea(linea);
    const inicio = inicioDe(linea) + columna;
    codigo.setSelectionRange(inicio, inicio);
    const x = codigo.value.slice(inicioDe(linea), inicio).replace(/\t/g, "    ").length * ancho;
    const hueco = caja.clientWidth - numeros.offsetWidth;
    if (x + largo * ancho > hueco - 2 * ancho) caja.scrollLeft = x - hueco / 3;
    const resalte = elemento("div", { className: "resalte", onanimationend: () => resalte.remove() });
    resalte.style.cssText = `top: ${MARGEN + linea * renglon}px; left: calc(6px + ${x}px); width: ${largo * ancho}px`;
    colores.parentElement.append(resalte);
  }

  /** Desplaza lo justo para que se vea el cursor. */
  function verCursor() {
    const antes = codigo.value.slice(0, codigo.selectionEnd);
    const columna = antes.slice(antes.lastIndexOf("\n") + 1).replace(/\t/g, "    ").length;
    const y = MARGEN + (antes.split("\n").length - 1) * renglon;
    const x = columna * ancho;
    const hueco = caja.clientWidth - numeros.offsetWidth;
    if (y < caja.scrollTop + renglon) caja.scrollTop = y - renglon;
    else if (y + 2 * renglon > caja.scrollTop + caja.clientHeight) caja.scrollTop = y + 2 * renglon - caja.clientHeight;
    if (x < caja.scrollLeft + 2 * ancho) caja.scrollLeft = x < hueco * 0.7 ? 0 : x - hueco / 2;
    else if (x + 4 * ancho > caja.scrollLeft + hueco) caja.scrollLeft = x + 4 * ancho - hueco;
  }

  // ---------- Tamaño de la letra ----------

  function ponerLetra(n) {
    letra = Math.min(LETRA.maxima, Math.max(LETRA.minima, n));
    renglon = Math.round(letra * 1.45); // Entero: con decimales, las dos capas acabarían separándose.
    contenedor.style.setProperty("--letra", `${letra}px`);
    contenedor.style.setProperty("--renglon", `${renglon}px`);
    const regla = elemento("span", { textContent: "M".repeat(100) });
    colores.append(regla);
    ancho = regla.getBoundingClientRect().width / 100;
    regla.remove();
  }

  let pinza = null; // { separacion, letra, y, x }: al empezar, y qué punto del texto había entre los dedos.
  const medir = ({ touches: [a, b] }) => {
    const { left, top } = caja.getBoundingClientRect();
    return { separacion: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
      x: (a.clientX + b.clientX) / 2 - left, y: (a.clientY + b.clientY) / 2 - top };
  };
  caja.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 2) return;
    e.preventDefault();
    const { separacion, x, y } = medir(e);
    pinza = { separacion, letra, linea: (caja.scrollTop + y - MARGEN) / renglon, columna: (caja.scrollLeft + x - numeros.offsetWidth) / ancho };
  }, { passive: false });
  caja.addEventListener("touchmove", (e) => {
    if (!pinza || e.touches.length !== 2) return;
    e.preventDefault();
    const { separacion, x, y } = medir(e);
    let nueva = Math.round(pinza.letra * separacion / pinza.separacion * 2) / 2;
    if (Math.abs(nueva - LETRA.normal) < 1) nueva = LETRA.normal; // Fácil de volver a dejar como estaba.
    if (nueva !== letra) ponerLetra(nueva);
    caja.scrollTop = pinza.linea * renglon + MARGEN - y;
    caja.scrollLeft = pinza.columna * ancho + numeros.offsetWidth - x;
  }, { passive: false });
  const acabarPinza = (e) => {
    if (!pinza || e.touches.length > 1) return;
    pinza = null;
    alCambiarLetra(letra);
  };
  caja.addEventListener("touchend", acabarPinza);
  caja.addEventListener("touchcancel", acabarPinza);
  // Que Safari no amplíe además la página.
  for (const tipo of ["gesturestart", "gesturechange"]) caja.addEventListener(tipo, (e) => e.preventDefault());

  // ---------- Deshacer ----------
  // Propio: el del navegador se pierde cuando el texto se cambia desde aquí.

  let historial = [];
  let ahora = 0; // En qué paso del historial está el texto.
  let ultima = { tipo: "", hora: 0 };

  /** Apunta dónde está el cursor justo antes de un cambio, para volver ahí al deshacerlo. */
  function anotarCursor() {
    const paso = historial[ahora];
    if (paso?.texto === codigo.value) Object.assign(paso, { inicio: codigo.selectionStart, fin: codigo.selectionEnd });
  }

  /** @param {string} tipo los cambios seguidos del mismo tipo se deshacen de una vez */
  function apuntar(tipo) {
    const paso = { texto: codigo.value, inicio: codigo.selectionStart, fin: codigo.selectionEnd };
    if (paso.texto === historial[ahora].texto) return;
    const junto = tipo && tipo === ultima.tipo && Date.now() - ultima.hora < SEGUIDO && ahora > 0;
    ultima = { tipo, hora: Date.now() };
    historial.splice(ahora + (junto ? 0 : 1), Infinity, paso);
    if (historial.length > PASOS) historial.shift();
    ahora = historial.length - 1;
  }

  function irAPaso(n) {
    if (!historial[n]) return;
    ahora = n;
    ultima.tipo = "";
    const { texto, inicio, fin } = historial[n];
    codigo.value = texto;
    codigo.setSelectionRange(inicio, fin);
    trasCambiar();
  }
  const deshacer = () => irAPaso(ahora - 1);
  const rehacer = () => irAPaso(ahora + 1);

  // ---------- Cambios ----------

  function trasCambiar() {
    escrito = { texto: codigo.value, cursor: codigo.selectionEnd };
    pintar();
    verCursor();
    bDeshacer.disabled = ahora === 0;
    bRehacer.disabled = ahora === historial.length - 1;
    alCambiar(codigo.value);
    abrirPlantillas(false);
  }

  // ---------- Sugerencias ----------

  let elegida = null; // Cómo quedó al poner una sugerencia: cuenta como estar escribiendo.
  let escrito = null; // Cómo quedó lo último que se escribió. Al mover el cursor, ya no se sugiere.

  function ayudar() {
    const cursor = codigo.selectionEnd;
    const sinElegir = cursor === codigo.selectionStart && document.body.classList.contains("programando");
    const quien = sinElegir && plantillas.hidden && ayudante();
    const escribiendo = escrito?.cursor === cursor && escrito.texto === codigo.value;
    const { desde, lista = [] } = quien && escribiendo && quien.sugerir(codigo.value, cursor, lengua.sangriaDe(codigo.value)) || {};
    sugerencias.hidden = !lista.length;
    sugerencias.replaceChildren(...lista.map((s) => elemento("button", { onclick: () => {
      reemplazar(desde, codigo.selectionEnd, s.insertar, desde + s.inicio, desde + s.fin);
      escrito = null; // Ya está elegida: hasta la siguiente letra no hay más que sugerir.
      elegida = { texto: codigo.value, cursor: codigo.selectionEnd };
      ayudar();
    } },
      elemento("span", { textContent: s.nombre, className: CLASES[s.clase] ?? "" }),
      ...(s.tipo && !/^(=|res:|escena:)/.test(s.tipo) ? [elemento("small", { textContent: s.tipo })] : []))));
    sugerencias.scrollLeft = 0;
    const quieto = quien && !escribiendo && !(elegida?.cursor === cursor && elegida.texto === codigo.value);
    const sitio = quieto && quien.definicion(codigo.value, cursor);
    bVolver.hidden = !quieto || !hayVuelta;
    bIr.hidden = !sitio;
    if (sitio) {
      bIr.replaceChildren(elemento("span", { textContent: `Ir a ${sitio.nombre}` }),
        elemento("small", { textContent: sitio.ruta === abierto ? `línea ${sitio.linea + 1}` : sitio.ruta === sitio.nombre ? "otro archivo" : sitio.ruta }));
      bIr.onclick = () => irA(sitio);
    }
    const llamada = quien && !lista.length && quien.firma(codigo.value, cursor);
    firma.hidden = !llamada;
    if (llamada) {
      const actual = Math.min(llamada.indice, llamada.datos.length - 1);
      firma.replaceChildren(`${llamada.nombre}(`, ...llamada.datos.flatMap((d, i) => [i ? ", " : "", i === actual ? elemento("b", { textContent: d }) : d]),
        `)${llamada.tipo ? ` → ${llamada.tipo.replace(/^\w+:/, "")}` : ""}`);
      firma.querySelector("b")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    pintarMarcas();
  }

  let pendiente = 0;
  document.addEventListener("selectionchange", () => {
    if (document.activeElement !== codigo) return;
    cancelAnimationFrame(pendiente);
    pendiente = requestAnimationFrame(ayudar);
  });

  // ---------- Funciones y bloques enteros ----------

  /** Sus botones ocupan el sitio de las sugerencias hasta que se toca uno o se escribe algo. */
  function abrirPlantillas(si) {
    plantillas.hidden = !si;
    bPlantillas.setAttribute("aria-pressed", si);
    if (si) {
      const quien = ayudante();
      plantillas.replaceChildren(...plantillasPara((c) => Boolean(quien?.hereda(c))).map((fila) => elemento("div", { className: "botones" },
        ...fila.map((plantilla) => elemento("button", { textContent: plantilla.nombre, className: `de-${plantilla.tipo}`, onclick: () => {
          const { texto, inicio, fin } = aplicar(plantilla, codigo.value, codigo.selectionEnd);
          reemplazar(0, codigo.value.length, texto, inicio, fin);
        } })))));
    }
    ayudar();
  }
  ayuda.addEventListener("mousedown", (e) => e.preventDefault());

  /** Cambia el trozo entre dos posiciones y deja el cursor, o la selección, donde se diga. */
  function reemplazar(desde, hasta, nuevo, inicio = desde + nuevo.length, fin = inicio, tipo = "") {
    anotarCursor();
    codigo.setRangeText(nuevo, desde, hasta, "end");
    codigo.setSelectionRange(inicio, fin);
    apuntar(tipo);
    trasCambiar();
  }

  /** Lo que rodea al cursor. */
  function entorno() {
    const { value: texto, selectionStart: desde, selectionEnd: hasta } = codigo;
    const inicioLinea = texto.slice(0, desde).lastIndexOf("\n") + 1;
    return { texto, desde, hasta, inicioLinea, antes: texto.slice(inicioLinea, desde), previo: texto[desde - 1] ?? "", siguiente: texto[hasta] ?? "" };
  }

  /** Escribe algo como si se tecleara, cerrando paréntesis y comillas. Devuelve false si no hace falta ayudar. */
  function teclear(signo) {
    const { texto, desde, hasta, antes, previo, siguiente } = entorno();
    const enTexto = lengua.dentroDeTexto(antes);
    const esComilla = signo === '"' || signo === "'";
    if (desde === hasta && signo === siguiente && CIERRES.has(signo) && (!esComilla || enTexto)) { // Ya está puesto.
      anotarCursor();
      codigo.setSelectionRange(desde + 1, desde + 1);
      verCursor();
      return true;
    }
    const cierre = PAREJAS[signo];
    if (!cierre) return false;
    if (desde !== hasta) {
      reemplazar(desde, hasta, signo + texto.slice(desde, hasta) + cierre, desde + 1, hasta + 1);
      return true;
    }
    if (enTexto || esComilla && /[\p{L}\p{N}_"']/u.test(previo) || !/^[\s)\]},:]?$/.test(siguiente)) return false;
    reemplazar(desde, hasta, signo + cierre, desde + 1);
    return true;
  }

  function saltoDeLinea() {
    const { texto, desde, hasta, antes, previo, siguiente } = entorno();
    const sangria = antes.match(/^[ \t]*/)[0];
    const abre = /[:([{]$/.test(lengua.limpiar(antes).trimEnd()) && !(lengua.dentroDeTexto(antes) && !lengua.comentario.test(antes));
    const dentro = abre ? sangria + lengua.sangriaDe(texto) : sangria;
    // Entre dos paréntesis, el de cierre baja a su propia línea.
    const cola = "([{".includes(previo || " ") && PAREJAS[previo] === siguiente ? `\n${sangria}` : "";
    reemplazar(desde, hasta, `\n${dentro}${cola}`, desde + 1 + dentro.length);
  }

  /** Borrar en la sangría quita un nivel; entre una pareja vacía, los dos signos. Devuelve false si es un borrado normal. */
  function borrar() {
    const { texto, desde, hasta, antes, previo, siguiente } = entorno();
    if (desde !== hasta) return false;
    if (previo && PAREJAS[previo] === siguiente && (previo !== siguiente || !lengua.dentroDeTexto(antes.slice(0, -1)))) {
      reemplazar(desde - 1, desde + 1, "");
      return true;
    }
    const nivel = lengua.sangriaDe(texto).length;
    if (!/^ {2,}$/.test(antes) || nivel < 2) return false;
    reemplazar(desde - (antes.length % nivel || nivel), desde, "", undefined, undefined, "sangria");
    return true;
  }

  /** Añade o quita un nivel de sangría a las líneas elegidas. */
  function sangrar(poner) {
    const { texto, desde, hasta, inicioLinea } = entorno();
    const nivel = lengua.sangriaDe(texto);
    let finLinea = texto.indexOf("\n", Math.max(desde, hasta - (hasta > desde && texto[hasta - 1] === "\n" ? 1 : 0)));
    if (finLinea < 0) finLinea = texto.length;
    const lineas = texto.slice(inicioLinea, finLinea).split("\n");
    const quitar = nivel === "\t" ? /^(\t| {1,4})/ : new RegExp(`^(\t| {1,${nivel.length}})`);
    const nuevas = lineas.map((l) => (poner ? (l || lineas.length === 1 ? nivel + l : l) : l.replace(quitar, "")));
    const primera = nuevas[0].length - lineas[0].length;
    const total = nuevas.join("\n").length - (finLinea - inicioLinea);
    const inicio = Math.max(inicioLinea, desde + primera);
    reemplazar(inicioLinea, finLinea, nuevas.join("\n"), inicio, desde === hasta ? inicio : hasta + total);
  }

  /** Quita entera la línea del cursor, o todas las que toca la selección. El cursor se queda en la que sube, en la misma columna. */
  function quitarLineas() {
    const { texto, desde, hasta, inicioLinea } = entorno();
    const salto = texto.indexOf("\n", hasta > desde && texto[hasta - 1] === "\n" ? hasta - 1 : hasta);
    const ultima = salto < 0; // Tras ella no hay salto: se quita el de antes.
    const inicio = ultima ? Math.max(0, inicioLinea - 1) : inicioLinea;
    const fin = ultima ? texto.length : salto + 1;
    const resto = texto.slice(0, inicio) + texto.slice(fin);
    const nueva = resto.slice(0, inicio).lastIndexOf("\n") + 1;
    const final = resto.indexOf("\n", nueva);
    reemplazar(inicio, fin, "", Math.min(nueva + desde - inicioLinea, final < 0 ? resto.length : final));
  }

  // Tocar un número elige su línea entera, con su salto: al borrar no queda el hueco.
  numeros.onclick = (e) => {
    // Por la altura, y no por el número tocado: así vale todo el ancho de la columna.
    const linea = Math.floor((e.clientY - numeros.getBoundingClientRect().top - MARGEN) / renglon);
    if (linea < 0 || linea >= pintadas.length) return;
    const inicio = inicioDe(linea);
    const salto = codigo.value.indexOf("\n", inicio);
    codigo.focus({ preventScroll: true });
    codigo.setSelectionRange(inicio, salto < 0 ? codigo.value.length : salto + 1);
    ultima.tipo = "";
  };
  numeros.addEventListener("mousedown", (e) => e.preventDefault()); // El texto no pierde el foco.

  function mover(que) {
    const { value: texto, selectionStart: desde, selectionEnd: hasta } = codigo;
    let n = que === "izquierda" ? Math.max(0, desde === hasta ? desde - 1 : desde) : Math.min(texto.length, desde === hasta ? hasta + 1 : hasta);
    if (que === "arriba" || que === "abajo") {
      const lineas = texto.split("\n");
      const linea = lineaDelCursor();
      const columna = hasta - inicioDe(linea);
      const otra = linea + (que === "arriba" ? -1 : 1);
      if (otra < 0) n = 0;
      else if (otra >= lineas.length) n = texto.length;
      else n = inicioDe(otra) + Math.min(columna, lineas[otra].length);
    }
    codigo.setSelectionRange(n, n);
    ultima.tipo = "";
    verCursor();
  }

  codigo.addEventListener("beforeinput", (e) => {
    if (e.isComposing) return;
    anotarCursor();
    const datos = e.data && enderezar(e.data);
    const hecho = {
      insertText: () => datos?.length === 1 && teclear(datos),
      insertLineBreak: () => { saltoDeLinea(); return true; },
      deleteContentBackward: borrar,
      historyUndo: () => { deshacer(); return true; },
      historyRedo: () => { rehacer(); return true; },
    }[e.inputType]?.();
    if (hecho) e.preventDefault();
  });

  codigo.addEventListener("input", (e) => {
    if (!e.isComposing) {
      const { value, selectionStart, selectionEnd } = codigo;
      const nuevo = enderezar(value);
      if (nuevo !== value) {
        codigo.value = nuevo;
        codigo.setSelectionRange(enderezar(value.slice(0, selectionStart)).length, enderezar(value.slice(0, selectionEnd)).length);
      }
    }
    apuntar(/^(insertText|deleteContentBackward)$/.test(e.inputType) && !/\s/.test(e.data ?? "") ? e.inputType : "");
    trasCambiar();
  });

  // Lo que se copia de una web suele venir con tabuladores, y Godot no deja mezclarlos con espacios.
  codigo.addEventListener("paste", (e) => {
    const texto = e.clipboardData?.getData("text/plain");
    if (!texto) return;
    e.preventDefault();
    const nivel = lengua.sangriaDe(codigo.value);
    const suyo = lengua.sangriaDe(texto);
    const pegado = enderezar(texto.replace(/\r\n?/g, "\n")).replace(/^[ \t]+/gm, (s) =>
      (suyo === nivel ? s : nivel.repeat(Math.floor(s.length / suyo.length)) + " ".repeat(s.length % suyo.length)));
    reemplazar(codigo.selectionStart, codigo.selectionEnd, pegado);
  });

  codigo.addEventListener("keydown", (e) => { // Con un teclado de verdad.
    if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    if (!e.shiftKey && !sugerencias.hidden) return sugerencias.firstChild.click();
    sangrar(!e.shiftKey);
  });
  codigo.addEventListener("scroll", () => codigo.scrollTo(0, 0)); // Lo que se mueve es la caja.

  // ---------- Teclas ----------

  const signos = elemento("div", { className: "signos" });
  function ponerLengua(nueva) {
    lengua = nueva;
    bPlantillas.hidden = nueva !== GDSCRIPT; // Sus botones escriben GDScript.
    signos.replaceChildren(...lengua.simbolos.map((s) => elemento("button", { textContent: s, onclick: () => {
      if (PAREJAS[s[0]] === s[1] && teclear(s[0])) return;
      const signo = PAREJAS[s[0]] === s[1] ? s[0] : s;
      reemplazar(codigo.selectionStart, codigo.selectionEnd, signo);
    } })));
    signos.scrollLeft = 0;
  }
  ponerLengua(lengua);

  /** Una tecla que se repite mientras se mantiene pulsada. */
  function repetible(boton, accion) {
    let reloj = 0;
    const parar = () => clearTimeout(reloj);
    boton.addEventListener("pointerdown", () => {
      parar();
      accion();
      const seguir = () => { accion(); reloj = setTimeout(seguir, 60); };
      reloj = setTimeout(seguir, 400);
    });
    for (const tipo of ["pointerup", "pointercancel", "pointerleave"]) boton.addEventListener(tipo, parar);
    return boton;
  }
  const tecla = (texto, nombre) => {
    const b = elemento("button", { textContent: texto });
    b.setAttribute("aria-label", nombre);
    return b;
  };
  const conClic = (b, accion) => { b.onclick = accion; return b; };
  const bDeshacer = botonIcono("UndoRedo", "Deshacer", deshacer);
  const bRehacer = botonIcono("UndoRedo", "Rehacer", rehacer, "rehacer");
  teclas.append(signos, elemento("div", { className: "mandos" },
    botonIcono("Remove", "Quitar la línea", quitarLineas),
    conClic(tecla("⇥", "Sangrar"), () => sangrar(true)), conClic(tecla("⇤", "Quitar sangría"), () => sangrar(false)),
    repetible(tecla("←", "Izquierda"), () => mover("izquierda")), repetible(tecla("→", "Derecha"), () => mover("derecha")),
    repetible(tecla("↑", "Arriba"), () => mover("arriba")), repetible(tecla("↓", "Abajo"), () => mover("abajo")),
    bDeshacer, bRehacer));
  // Tocar una tecla no quita el foco al texto, y así no se cierra el teclado.
  teclas.addEventListener("mousedown", (e) => e.preventDefault());

  codigo.addEventListener("focus", () => document.body.classList.add("programando"));
  codigo.addEventListener("blur", () => {
    document.body.classList.remove("programando");
    abrirPlantillas(false); // De paso, quita las sugerencias.
  });
  // Al abrirse el teclado queda menos sitio.
  new ResizeObserver(() => {
    if (porPoner) ponerSitio();
    else if (document.activeElement === codigo) verCursor();
  }).observe(caja);
  ponerLetra(LETRA.normal);

  // ---------- Varios scripts ----------
  // De cada uno se recuerda lo que se puede deshacer, el cursor y por dónde se iba.

  let abierto = ""; // Su ruta.
  const dejados = new Map(); // Ruta → { historial, ahora, inicio, fin, x, y }
  let visto = { x: 0, y: 0 }; // Escondida, la caja dice que está en el 0.
  let porPoner = null; // El sitio que hay que poner cuando se vea.
  caja.addEventListener("scroll", () => { if (caja.clientHeight) visto = { x: caja.scrollLeft, y: caja.scrollTop }; });

  const sitioActual = () => porPoner ?? (caja.clientHeight ? { x: caja.scrollLeft, y: caja.scrollTop } : visto);

  function ponerSitio() {
    if (!caja.clientHeight) return;
    caja.scrollTo(porPoner.x, porPoner.y);
    porPoner = null;
  }

  return {
    /** Abre un script, o un shader. Si ya se había abierto y no ha cambiado, sigue como se dejó. */
    abrir(ruta, texto, nueva = GDSCRIPT) {
      if (historial.length) dejados.set(abierto, { historial, ahora, inicio: codigo.selectionStart, fin: codigo.selectionEnd, ...sitioActual() });
      abierto = ruta;
      if (nueva !== lengua) ponerLengua(nueva);
      let antes = dejados.get(ruta);
      if (antes?.historial[antes.ahora].texto !== texto) antes = { historial: [{ texto, inicio: 0, fin: 0 }], ahora: 0, inicio: 0, fin: 0, x: 0, y: 0 };
      ({ historial, ahora } = antes);
      ultima.tipo = "";
      marcas = [];
      escrito = null;
      codigo.value = texto;
      codigo.setSelectionRange(antes.inicio, antes.fin);
      pintar();
      visto = porPoner = { x: antes.x, y: antes.y };
      ponerSitio();
      bDeshacer.disabled = ahora === 0;
      bRehacer.disabled = ahora === historial.length - 1;
    },
    irALinea,
    resaltar,
    ponerLetra,
    get cursor() { return codigo.selectionEnd; },
    /** Dónde se está: para volver luego con `ponerLugar`. */
    get lugar() { return { cursor: codigo.selectionEnd, ...sitioActual() }; },
    ponerLugar({ cursor, x, y }) {
      codigo.setSelectionRange(cursor, cursor);
      porPoner = { x, y };
      ponerSitio();
    },
    /** ¿Hay algún sitio al que volver? */
    ponerVuelta(si) { hayVuelta = si; ayudar(); },
    /** Al cambiar de proyecto. */
    olvidar() { dejados.clear(); historial = []; },
    /** Los errores que se están señalando. */
    get errores() { return marcas.map(({ linea, texto }) => `Línea ${linea + 1}: ${texto}`); },
    /** Señala los errores: { linea (desde 0), texto }. */
    marcar(errores) {
      marcas = errores;
      pintarMarcas();
    },
  };
}
