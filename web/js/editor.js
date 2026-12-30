// El editor de scripts. El texto se escribe en un campo normal de iOS, con las letras transparentes, para conservar su
// cursor, su lupa y su menú de copiar. Debajo, y con la misma letra, está el mismo texto en colores.
// El campo mide lo que el texto entero y lo que se desplaza es la caja que contiene a los dos: así van siempre juntos.
import { crearBuscador } from "./buscador.js";
import { GDSCRIPT } from "./gdscript.js";
import { ordenar } from "./formato.js";
import { botonIcono, elemento } from "./hojas.js";
import { aplicar, plantillasPara } from "./plantillas.js";

const LETRA = { normal: 16, minima: 8, maxima: 40 };
const MARGEN = 12; // Por encima de la primera línea. El mismo que en el CSS.
const PASOS = 200; // Cuántos se pueden deshacer.
const SEGUIDO = 1000; // Milisegundos entre dos letras para que se deshagan juntas.

const PAREJAS = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'" };
const CIERRES = new Set(Object.values(PAREJAS));
const MAXIMO = 500; // Trozos que se señalan a la vez.
// Una función plegada es una de estas letras, de las que Unicode deja sin usar, en lugar de sus líneas (ver «Plegar»).
const FICHA = /[\uE000-\uF7FF]/;
const FICHAS = /[\uE000-\uF7FF]/g;
// iOS cambia " ' y -- por comillas y rayas tipográficas, que GDScript no entiende.
const TIPOGRAFICOS = { "“": '"', "”": '"', "„": '"', "‘": "'", "’": "'", "—": "--" };
const enderezar = (t) => t.replace(/[“”„‘’—]/g, (c) => TIPOGRAFICOS[c]);

/** El color de cada sugerencia, el mismo que tendrá en el texto. */
const CLASES = { funcion: "g-funcion", propiedad: "g-miembro", senal: "g-miembro", constante: "g-numero", tipo: "g-clase", palabra: "g-palabra",
  nodo: "g-nodo", texto: "g-texto" };

/**
 * @param {HTMLElement} contenedor
 * @param {{ alCambiar: (texto: string) => void, clases: () => Set<string>, alCambiarLetra: (n: number) => void,
 *   irA: (sitio: { ruta: string, linea: number, columna: number, largo: number }) => void, volver: () => void, renombrar: () => void,
 *   ayudante: () => Pick<ReturnType<import("./completar.js").crearAyudante>, "sugerir" | "firma" | "hereda" | "definicion"> | null }} avisos
 */
export function crearEditor(contenedor, { alCambiar, clases, alCambiarLetra, ayudante, irA, volver, renombrar }) {
  const codigo = elemento("textarea", { id: "codigo", wrap: "off", spellcheck: false, autocomplete: "off" });
  codigo.setAttribute("aria-label", "Código");
  codigo.setAttribute("autocapitalize", "off");
  codigo.setAttribute("autocorrect", "off");
  const colores = elemento("div", { className: "colores" });
  colores.setAttribute("aria-hidden", "true");
  const numeros = elemento("div", { className: "numeros" });
  numeros.setAttribute("aria-hidden", "true");
  const senales = elemento("div"); // Lo que se señala en el texto: la palabra del cursor y lo que se busca.
  const caja = elemento("div", { className: "caja" },
    elemento("div", { className: "capas" }, numeros, elemento("div", { className: "texto" }, colores, senales, codigo)));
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
  const buscador = crearBuscador({ texto: () => codigo.value, cambiar: cambiarTodo, enderezar, marcar: marcarHallados, alCerrar(hallado, conTeclado) {
    if (conTeclado) codigo.focus({ preventScroll: true });
    if (hallado) codigo.setSelectionRange(hallado.i, hallado.i + hallado.largo);
  } });
  const parte = elemento("p", { className: "parte", hidden: true }); // Cómo ha ido al ordenar.
  parte.setAttribute("role", "status");
  contenedor.replaceChildren(buscador.elemento, caja, elemento("div", { className: "sitio-parte" }, parte), ayuda, teclas);

  // ---------- Dibujo ----------

  let pintadas = []; // El HTML de cada línea dibujada.
  let marcas = []; // Errores y avisos: { linea (desde 0, de las que se ven), dentro (cuántas más abajo, si está plegada), texto, aviso }.
  let letra = LETRA.normal;
  let renglon = 0; // Alto de una línea.
  let ancho = 0; // Ancho de una letra.
  let lengua = GDSCRIPT; // El lenguaje de lo que hay abierto: también puede ser SHADER, de js/shader.js, o DATOS, de js/json.js.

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
      linea.innerHTML = html.replace(FICHAS, '<span class="plegado">$&</span>');
      colores.insertBefore(linea, lugar);
    }
    const desfase = nuevas.length - pintadas.length;
    if (desfase) marcas = marcas.map((m) => (m.linea > igual ? { ...m, linea: Math.max(igual, m.linea + desfase) } : m));
    while (numeros.childElementCount > nuevas.length) numeros.lastChild.remove();
    while (numeros.childElementCount < nuevas.length) numeros.append(elemento("div"));
    let n = 0; // Las líneas plegadas también cuentan.
    for (const [i, texto] of codigo.value.split("\n").entries()) {
      n++;
      if (numeros.children[i].textContent !== String(n)) numeros.children[i].textContent = n;
      n += ocultas(texto);
    }
    pintadas = nuevas;
    pintarMarcas();
  }

  function pintarMarcas() {
    const malas = new Map(marcas.map((m) => [m.linea, m.aviso ? "duda" : "mal"]));
    for (const capa of [colores, numeros]) {
      for (const linea of capa.querySelectorAll(".mal, .duda")) if (!malas.has([...capa.children].indexOf(linea))) linea.className = "";
      for (const [n, clase] of malas) if (capa.children[n]) capa.children[n].className = clase;
    }
    // Un aviso solo se lee con el cursor en su línea: el juego funciona igual, y siempre a la vista estorbaría.
    const cursor = lineaDelCursor();
    const actual = marcas.find((m) => m.linea === cursor) ?? marcas.find((m) => !m.aviso);
    fallos.hidden = !actual || !plantillas.hidden || !sugerencias.hidden || !firma.hidden;
    if (!actual) return;
    const suyas = marcas.filter((m) => Boolean(m.aviso) === Boolean(actual.aviso));
    fallos.classList.toggle("dudas", Boolean(actual.aviso));
    fallos.replaceChildren(elemento("b", { textContent: `Línea ${lineaEntera(actual) + 1}` }), ` ${actual.texto}`,
      ...(suyas.length > 1 ? [elemento("small", { textContent: ` (${suyas.indexOf(actual) + 1} de ${suyas.length})` })] : []));
  }

  // Tocar el aviso lleva a su línea; si ya se está en ella, a la del siguiente error.
  fallos.onclick = () => {
    const aqui = marcas.find((m) => m.linea === lineaDelCursor());
    const suyas = marcas.filter((m) => Boolean(m.aviso) === Boolean(aqui?.aviso));
    const linea = destapar(lineaEntera(suyas[(suyas.indexOf(aqui) + 1) % suyas.length]));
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
    medirAncho();
    linea = destapar(linea);
    irALinea(linea);
    const inicio = inicioDe(linea) + columna;
    codigo.setSelectionRange(inicio, inicio);
    const x = hastaColumna(linea, columna) * ancho;
    verColumna(x, largo);
    const resalte = elemento("div", { className: "resalte", onanimationend: () => resalte.remove() });
    resalte.style.cssText = `top: ${MARGEN + linea * renglon}px; left: calc(6px + ${x}px); width: ${largo * ancho}px`;
    colores.parentElement.append(resalte);
  }

  /** Cuántas letras de ancho hay antes de una columna. */
  const hastaColumna = (linea, columna) => codigo.value.split("\n")[linea].slice(0, columna).replace(/\t/g, "    ").length;

  function verColumna(x, largo) {
    const hueco = caja.clientWidth - numeros.offsetWidth;
    if (x < caja.scrollLeft || x + largo * ancho > caja.scrollLeft + hueco - 2 * ancho) caja.scrollLeft = x + largo * ancho < hueco - 2 * ancho ? 0 : x - hueco / 3;
  }

  /** Señala trozos del texto, dados por su posición: [{ i, largo }]. Los de otra clase se quedan. */
  function senalar(clase, trozos, actual = -1) {
    for (const viejo of senales.querySelectorAll(`.${clase}`)) viejo.remove();
    const texto = codigo.value;
    let [linea, inicio, n] = [0, 0, 0];
    for (const { i, largo } of trozos.slice(0, MAXIMO)) {
      for (let salto; (salto = texto.indexOf("\n", inicio)) >= 0 && salto < i; inicio = salto + 1) linea++;
      const e = elemento("div", { className: n++ === actual ? `${clase} actual` : clase });
      e.style.cssText = `top: calc(${MARGEN}px + ${linea} * var(--renglon)); left: calc(6px + ${hastaColumna(linea, i - inicio)} * var(--ancho)); width: calc(${largo} * var(--ancho))`;
      senales.append(e);
    }
  }

  function marcarHallados(hallados, actual) {
    senalar("hallado", hallados, actual);
    if (actual < 0) return;
    medirAncho();
    const { i, largo } = hallados[actual];
    const antes = codigo.value.slice(0, i).split("\n");
    const y = (antes.length - 1) * renglon + MARGEN;
    if (y < caja.scrollTop || y + 2 * renglon > caja.scrollTop + caja.clientHeight) irALinea(antes.length - 1);
    verColumna(hastaColumna(antes.length - 1, antes.at(-1).length) * ancho, largo);
  }

  /** Señala dónde más está la palabra del cursor, si no es una del lenguaje. */
  function senalarPalabra(si) {
    const { value: texto, selectionStart: desde, selectionEnd: hasta } = codigo;
    const inicio = desde - texto.slice(0, desde).match(/[\p{L}\p{N}_]*$/u)[0].length;
    const palabra = texto.slice(inicio).match(/^[\p{L}_][\p{L}\p{N}_]*/u)?.[0];
    const vale = si && palabra && hasta <= inicio + palabra.length && !lengua.comunes(palabra);
    const iguales = vale ? [...texto.matchAll(new RegExp(`(?<![\\p{L}\\p{N}_])${palabra}(?![\\p{L}\\p{N}_])`, "gu"))] : [];
    senalar("igual", iguales.length > 1 ? iguales.map((m) => ({ i: m.index, largo: palabra.length })) : []);
  }

  /** Desplaza lo justo para que se vea el cursor. */
  function verCursor() {
    medirAncho();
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
    ancho = 0;
    medirAncho();
  }

  /** Con el editor escondido no se puede medir: se hace en cuanto se ve. */
  function medirAncho() {
    if (ancho || !caja.clientWidth) return;
    const regla = elemento("span", { textContent: "M".repeat(100) });
    colores.append(regla);
    ancho = regla.getBoundingClientRect().width / 100;
    regla.remove();
    contenedor.style.setProperty("--ancho", `${ancho}px`);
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
  function apuntar(tipo, inicio = codigo.selectionStart, fin = codigo.selectionEnd) {
    const paso = { texto: codigo.value, inicio, fin };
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

  function trasCambiar(seguirAlCursor = true) {
    escrito = { texto: codigo.value, cursor: codigo.selectionEnd };
    pintar();
    if (seguirAlCursor) verCursor();
    bDeshacer.disabled = ahora === 0;
    bRehacer.disabled = ahora === historial.length - 1;
    alCambiar(desplegado(codigo.value));
    abrirPlantillas(false);
    if (seguirAlCursor) buscador.repasar();
  }

  /** Cambia el texto entero sin tocar la selección. Se deshace de una vez. */
  function cambiarTodo(texto, cursor) {
    anotarCursor();
    codigo.value = texto;
    apuntar("", cursor, cursor);
    trasCambiar(false);
  }

  // ---------- Ordenar ----------

  let relojDeParte = 0;
  function avisar(texto, clase = "") {
    parte.textContent = texto;
    parte.className = `parte ${clase}`;
    parte.hidden = false;
    clearTimeout(relojDeParte);
    relojDeParte = setTimeout(() => { parte.hidden = true; }, clase ? 8000 : 2500);
  }

  /** Arregla la sangría, los espacios y las líneas en blanco de todo el script. Se deshace de una vez. */
  function ordenarTodo() {
    const antes = desplegado(codigo.value);
    const { codigo: nuevo, dudas, fallo } = ordenar(antes);
    if (fallo) {
      irALinea(destapar(fallo.linea));
      return avisar(`Línea ${fallo.linea + 1}: ${fallo.texto}. Arréglalo y vuelve a ordenar.`, "mal");
    }
    if (nuevo === antes) return avisar("Ya estaba ordenado");
    // El cursor sigue detrás de la misma letra, y a la misma altura de la pantalla: solo cambian los huecos.
    let letras = desplegado(codigo.value.slice(0, codigo.selectionEnd)).replace(/\s/g, "").length;
    let cursor = 0;
    for (; letras; cursor++) if (/\S/.test(nuevo[cursor])) letras--;
    const altura = lineaDelCursor() * renglon - caja.scrollTop;
    desplegar(0, codigo.value.length);
    cambiarTodo(nuevo, cursor);
    codigo.setSelectionRange(cursor, cursor);
    caja.scrollTop = lineaDelCursor() * renglon - altura;
    escrito = null; // No se ha escrito nada: que no salgan sugerencias.
    ayudar();
    if (!dudas.length) return avisar("Ordenado");
    const cuales = dudas.length > 5 ? `${dudas.slice(0, 5).map((l) => l + 1).join(", ")}…` : dudas.map((l) => l + 1).join(", ").replace(/, (\d+)$/, " y $1");
    irALinea(dudas[0]);
    avisar(`Ordenado, pero sin sangría no se sabe dónde acaba cada bloque. Repasa ${dudas.length > 1 ? "las líneas" : "la línea"} ${cuales}`, "dudas");
  }

  // ---------- Sugerencias ----------

  let elegida = null; // Cómo quedó al poner una sugerencia: cuenta como estar escribiendo.
  let escrito = null; // Cómo quedó lo último que se escribió. Al mover el cursor, ya no se sugiere.

  function ayudar() {
    const cursor = codigo.selectionEnd;
    const sinElegir = cursor === codigo.selectionStart && document.body.classList.contains("programando");
    const quien = sinElegir && plantillas.hidden && ayudante();
    const escribiendo = escrito?.cursor === cursor && escrito.texto === codigo.value;
    const texto = desplegado(codigo.value);
    const real = desplegado(codigo.value.slice(0, cursor)).length; // El cursor, en el texto entero.
    const { desde: desdeReal, lista = [] } = quien && escribiendo && quien.sugerir(texto, real, lengua.sangriaDe(texto)) || {};
    const desde = desdeReal - real + cursor;
    senalarPalabra(!escribiendo && document.body.classList.contains("programando"));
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
    const sitio = quieto && quien.definicion(texto, real);
    bVolver.hidden = !quieto || !hayVuelta;
    bIr.hidden = !sitio;
    if (sitio) {
      bIr.replaceChildren(elemento("span", { textContent: `Ir a ${sitio.nombre}` }),
        elemento("small", { textContent: sitio.ruta === abierto ? `línea ${sitio.linea + 1}` : sitio.ruta === sitio.nombre ? "otro archivo" : sitio.ruta }));
      bIr.onclick = () => irA(sitio);
    }
    const llamada = quien && !lista.length && quien.firma(texto, real);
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
          desplegar(0, codigo.value.length);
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
    const dentro = abre ? sangria + lengua.sangriaDe(desplegado(texto)) : sangria;
    // Entre dos paréntesis, el de cierre baja a su propia línea.
    const cola = "([{".includes(previo || " ") && PAREJAS[previo] === siguiente ? `\n${sangria}` : "";
    reemplazar(desde, hasta, `\n${dentro}${cola}`, desde + 1 + dentro.length);
  }

  /** Borrar en la sangría quita un nivel; entre una pareja vacía, los dos signos. Devuelve false si es un borrado normal. */
  function borrar() {
    const { texto, desde, hasta, antes, previo, siguiente } = entorno();
    if (desde !== hasta) return false;
    if (FICHA.test(previo)) { // Una función plegada no se borra entera de un toque: se despliega.
      desplegar(desde - 1, desde);
      return true;
    }
    if (previo && PAREJAS[previo] === siguiente && (previo !== siguiente || !lengua.dentroDeTexto(antes.slice(0, -1)))) {
      reemplazar(desde - 1, desde + 1, "");
      return true;
    }
    const nivel = lengua.sangriaDe(desplegado(texto)).length;
    if (!/^ {2,}$/.test(antes) || nivel < 2) return false;
    reemplazar(desde - (antes.length % nivel || nivel), desde, "", undefined, undefined, "sangria");
    return true;
  }

  /** Las líneas que toca la selección, enteras y sin el último salto. */
  function elegidas() {
    const { texto, desde, hasta, inicioLinea } = entorno();
    const salto = texto.indexOf("\n", Math.max(desde, hasta - (hasta > desde && texto[hasta - 1] === "\n" ? 1 : 0)));
    const finLinea = salto < 0 ? texto.length : salto;
    return { texto, desde, hasta, inicioLinea, finLinea, lineas: texto.slice(inicioLinea, finLinea).split("\n") };
  }

  /** Lo mismo, con sus funciones desplegadas: para cambiarlas por dentro. */
  function elegidasEnteras() {
    const { inicioLinea, finLinea } = elegidas();
    desplegar(inicioLinea, finLinea);
    return elegidas();
  }

  /** Añade o quita un nivel de sangría a las líneas elegidas. */
  function sangrar(poner) {
    const { texto, desde, hasta, inicioLinea, finLinea, lineas } = elegidasEnteras();
    const nivel = lengua.sangriaDe(desplegado(texto));
    const quitar = nivel === "\t" ? /^(\t| {1,4})/ : new RegExp(`^(\t| {1,${nivel.length}})`);
    const nuevas = lineas.map((l) => (poner ? (l || lineas.length === 1 ? nivel + l : l) : l.replace(quitar, "")));
    const primera = nuevas[0].length - lineas[0].length;
    const total = nuevas.join("\n").length - (finLinea - inicioLinea);
    const inicio = Math.max(inicioLinea, desde + primera);
    reemplazar(inicioLinea, finLinea, nuevas.join("\n"), inicio, desde === hasta ? inicio : hasta + total);
  }

  /** Convierte en comentario las líneas elegidas o, si ya lo son todas, las devuelve a como estaban. */
  function comentar() {
    const { desde, hasta, inicioLinea, finLinea, lineas } = elegidasEnteras();
    const { marca } = lengua;
    const escritas = lineas.filter((l) => l.trim());
    if (!escritas.length) return;
    const quitar = escritas.every((l) => l.trimStart().startsWith(marca));
    const sangria = Math.min(...escritas.map((l) => l.match(/^\s*/)[0].length)); // Todas a la misma altura: así se ve el bloque.
    const nuevas = lineas.map((l) => (!l.trim() ? l
      : quitar ? l.replace(new RegExp(`^(\\s*)${marca} ?`), "$1") : `${l.slice(0, sangria)}${marca} ${l.slice(sangria)}`));
    const cambio = nuevas[0].length - lineas[0].length;
    const total = nuevas.join("\n").length - (finLinea - inicioLinea);
    const inicio = desde - inicioLinea < Math.min(sangria, lineas[0].length) ? desde : Math.max(inicioLinea, desde + cambio);
    reemplazar(inicioLinea, finLinea, nuevas.join("\n"), inicio, desde === hasta ? inicio : hasta + total);
  }

  /** Repite debajo las líneas elegidas. El cursor pasa a la copia. */
  function duplicar() {
    const { texto, desde, hasta, inicioLinea, finLinea } = elegidas();
    const copia = `\n${texto.slice(inicioLinea, finLinea)}`;
    const alFinal = hasta > finLinea; // Con el salto elegido y sin nada detrás, no hay más sitio.
    reemplazar(finLinea, finLinea, copia, desde + copia.length, Math.min(hasta + copia.length, alFinal ? Infinity : finLinea + copia.length));
  }

  /** Cambia las líneas elegidas por la de arriba o la de abajo. */
  function moverLineas(cuanto) {
    const { texto, desde, hasta, inicioLinea, finLinea } = elegidas();
    if (cuanto < 0 ? inicioLinea === 0 : finLinea === texto.length) return;
    const suyas = texto.slice(inicioLinea, finLinea);
    if (cuanto < 0) {
      const arriba = texto.slice(0, inicioLinea - 1).lastIndexOf("\n") + 1;
      const otra = texto.slice(arriba, inicioLinea - 1);
      const n = otra.length + 1;
      reemplazar(arriba, finLinea, `${suyas}\n${otra}`, desde - n, hasta - n);
    } else {
      const salto = texto.indexOf("\n", finLinea + 1);
      const fin = salto < 0 ? texto.length : salto;
      const otra = texto.slice(finLinea + 1, fin);
      const n = otra.length + 1;
      reemplazar(inicioLinea, fin, `${otra}\n${suyas}`, desde + n, Math.min(hasta + n, texto.length));
    }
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
    const nivel = lengua.sangriaDe(desplegado(codigo.value));
    const suyo = lengua.sangriaDe(texto);
    const pegado = enderezar(texto.replace(/\r\n?/g, "\n")).replace(/^[ \t]+/gm, (s) =>
      (suyo === nivel ? s : nivel.repeat(Math.floor(s.length / suyo.length)) + " ".repeat(s.length % suyo.length)));
    reemplazar(codigo.selectionStart, codigo.selectionEnd, pegado);
  });

  // Al copiar una función plegada, va entera.
  for (const tipo of ["copy", "cut"]) codigo.addEventListener(tipo, (e) => {
    const { value: texto, selectionStart: desde, selectionEnd: hasta } = codigo;
    if (!FICHA.test(texto.slice(desde, hasta))) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", desplegado(texto.slice(desde, hasta)));
    if (tipo === "cut") reemplazar(desde, hasta, "");
  });

  codigo.addEventListener("keydown", (e) => { // Con un teclado de verdad.
    if (e.key === "f" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      return buscar();
    }
    if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    if (!e.shiftKey && !sugerencias.hidden) return sugerencias.firstChild.click();
    sangrar(!e.shiftKey);
  });
  codigo.addEventListener("scroll", () => codigo.scrollTo(0, 0)); // Lo que se mueve es la caja.

  // ---------- Buscar ----------

  function buscar() {
    desplegar(0, codigo.value.length);
    const { value: texto, selectionStart: desde, selectionEnd: hasta } = codigo;
    buscador.abrir(texto.slice(desde, hasta), desde);
  }

  // ---------- Plegar ----------
  // En el campo, las líneas de una función plegada se cambian por una sola letra, su ficha, al final de la cabecera. Así el
  // campo sigue siendo un texto normal, y mover, copiar o quitar esa línea lo hace con la función entera. Todo lo que
  // sale de aquí (el archivo, las ayudas, los números de línea) es el texto entero.

  let pliegues = new Map(); // Los del script abierto. Ficha → las líneas que esconde, con el salto de delante.
  function fichaDe(texto) {
    for (const [ficha, suyo] of pliegues) if (suyo === texto) return ficha;
    const ficha = String.fromCharCode(0xe000 + pliegues.size);
    pliegues.set(ficha, texto);
    return ficha;
  }
  function desplegado(texto) { return texto.replace(FICHAS, (c) => pliegues.get(c) ?? c); }

  /** Cuántas líneas esconde una. */
  function ocultas(linea) { return FICHA.test(linea) ? desplegado(linea).split("\n").length - 1 : 0; }

  /** De una marca, en qué línea del texto entero está. */
  function lineaEntera({ linea, dentro = 0 }) {
    return codigo.value.split("\n").slice(0, linea).reduce((n, l) => n + 1 + ocultas(l), 0) + dentro;
  }

  /** De una línea del texto entero, cuál se ve: { linea, dentro }. */
  function lineaVista(entera) {
    const lineas = codigo.value.split("\n");
    let n = 0;
    for (const [linea, texto] of lineas.entries()) {
      const suyas = ocultas(texto);
      if (entera <= n + suyas) return { linea, dentro: entera - n };
      n += 1 + suyas;
    }
    return { linea: lineas.length - 1, dentro: 0 };
  }

  /** De una posición del texto entero, cuál se ve. En lo que está plegado, la de su ficha. */
  function posicionVista(entera) {
    const texto = codigo.value;
    let i = 0;
    for (let falta = entera; falta > 0 && i < texto.length; i++) {
      const largo = pliegues.get(texto[i])?.length ?? 1;
      if (falta < largo) break;
      falta -= largo;
    }
    return i;
  }

  /** Cambia lo que se ve por lo mismo con otras funciones plegadas. No es un cambio: no se deshace ni se guarda. */
  function replegar(nuevo) {
    if (nuevo === codigo.value) return;
    const [inicio, fin] = [codigo.selectionStart, codigo.selectionEnd].map((n) => desplegado(codigo.value.slice(0, n)).length);
    const enteras = marcas.map((m) => ({ ...m, linea: lineaEntera(m) }));
    const arriba = lineaEntera({ linea: Math.floor(caja.scrollTop / renglon) });
    const resto = caja.scrollTop % renglon;
    codigo.value = nuevo;
    codigo.setSelectionRange(posicionVista(inicio), posicionVista(fin));
    Object.assign(historial[ahora], { texto: nuevo, inicio: codigo.selectionStart, fin: codigo.selectionEnd });
    escrito = elegida = null;
    pintar();
    marcas = enteras.map((m) => ({ ...m, ...lineaVista(m.linea) }));
    caja.scrollTop = lineaVista(arriba).linea * renglon + resto;
    ayudar();
  }

  /** Despliega lo que haya plegado entre dos posiciones. */
  function desplegar(desde, hasta) {
    const texto = codigo.value;
    replegar(texto.slice(0, desde) + desplegado(texto.slice(desde, hasta)) + texto.slice(hasta));
  }

  /** Hace que se vea una línea del texto entero, y dice cuál es de las que se ven. */
  function destapar(entera) {
    const { linea, dentro } = lineaVista(entera);
    if (!dentro) return linea;
    const inicio = inicioDe(linea);
    desplegar(inicio, inicio + codigo.value.slice(inicio).split("\n", 1)[0].length);
    return lineaVista(entera).linea;
  }

  /** Pliega estos bloques de `lengua.bloques`. */
  function plegar(bloques) {
    // Si el script ya usa esas letras (los iconos de algunas fuentes), o se han gastado, no se pliega: se confundirían.
    if (FICHA.test(desplegado(codigo.value)) || pliegues.size + bloques.length > 0x1700) return;
    const lineas = codigo.value.split("\n");
    for (const { desde, hasta } of [...bloques].reverse()) {
      lineas[desde] += fichaDe(desplegado(`\n${lineas.splice(desde + 1, hasta - desde).join("\n")}`));
    }
    replegar(lineas.join("\n"));
  }

  /** La función del cursor: la pliega o la despliega. */
  function plegarEsta() {
    const { inicioLinea, finLinea } = elegidas();
    if (FICHA.test(codigo.value.slice(inicioLinea, finLinea))) return desplegar(inicioLinea, finLinea);
    const linea = lineaDelCursor();
    const suyo = lengua.bloques(codigo.value).findLast((b) => b.linea <= linea && linea <= b.hasta);
    if (!suyo) return;
    plegar([suyo]);
    verCursor();
  }

  function plegarTodas() {
    if (FICHA.test(codigo.value)) return desplegar(0, codigo.value.length);
    plegar(lengua.bloques(codigo.value));
    if (document.activeElement === codigo) verCursor();
  }

  // Tocar los puntos, o más a la derecha, la despliega.
  codigo.addEventListener("click", (e) => {
    const { inicioLinea, finLinea, desde, hasta, texto } = elegidas();
    const i = texto.slice(inicioLinea, finLinea).search(FICHA);
    if (i < 0 || desde !== hasta) return;
    const x = e.clientX - codigo.getBoundingClientRect().left - 6;
    if (x > (hastaColumna(lineaDelCursor(), i) - 0.5) * ancho) desplegar(inicioLinea, finLinea);
  });

  // ---------- Teclas ----------

  const signos = elemento("div", { className: "signos" });
  const bComentar = elemento("button", { textContent: "Comentar", onclick: comentar });
  const bRenombrar = elemento("button", { textContent: "Renombrar", onclick: () => renombrar() });
  const bOrdenar = botonIcono("Clear", "Ordenar todo el script", ordenarTodo, "ordenar");
  function ponerLengua(nueva) {
    lengua = nueva;
    bPlantillas.hidden = bOrdenar.hidden = nueva !== GDSCRIPT; // Escriben GDScript, o solo saben ordenarlo.
    bComentar.hidden = bRenombrar.hidden = !nueva.marca; // Un .json no tiene ni comentarios ni nombres.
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
  // El botón de la izquierda cambia los signos por lo que se hace con líneas enteras, y ahí se quedan hasta tocarlo otra vez.
  const conTexto = (textContent, onclick) => elemento("button", { textContent, onclick });
  const flecha = (icono, nombre, cuanto) => repetible(botonIcono(icono, nombre, null), () => moverLineas(cuanto));
  const lineas = elemento("div", { className: "signos lineas", hidden: true },
    bComentar, conTexto("Duplicar", duplicar), flecha("MoveUp", "Subir la línea", -1), flecha("MoveDown", "Bajar la línea", 1),
    conTexto("Buscar", buscar), bRenombrar, conTexto("Plegar", plegarEsta), conTexto("Plegar todo", plegarTodas));
  const bLineas = botonIcono("GuiTabMenuHl", "Líneas y buscar", () => {
    lineas.hidden = !lineas.hidden;
    signos.hidden = !lineas.hidden;
    bLineas.setAttribute("aria-pressed", !lineas.hidden);
  }, "abrir-lineas");
  bLineas.setAttribute("aria-pressed", "false");
  teclas.append(elemento("div", { className: "fila-signos" }, bLineas, bOrdenar, signos, lineas), elemento("div", { className: "mandos" },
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
    medirAncho();
    if (porPoner) ponerSitio();
    else if (document.activeElement === codigo) verCursor();
  }).observe(caja);
  ponerLetra(LETRA.normal);

  // ---------- Varios scripts ----------
  // De cada uno se recuerda lo que se puede deshacer, el cursor y por dónde se iba.

  let abierto = ""; // Su ruta.
  const dejados = new Map(); // Ruta → { historial, ahora, pliegues, inicio, fin, x, y }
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
    /** Abre un script, un shader o un .json. Si ya se había abierto y no ha cambiado, sigue como se dejó. */
    abrir(ruta, texto, nueva = GDSCRIPT) {
      if (historial.length) dejados.set(abierto, { historial, ahora, pliegues, inicio: codigo.selectionStart, fin: codigo.selectionEnd, ...sitioActual() });
      abierto = ruta;
      if (nueva !== lengua) ponerLengua(nueva);
      let antes = dejados.get(ruta);
      pliegues = antes?.pliegues ?? pliegues;
      if (!antes || desplegado(antes.historial[antes.ahora].texto) !== texto) antes = { historial: [{ texto, inicio: 0, fin: 0 }], ahora: 0, pliegues: new Map(), inicio: 0, fin: 0, x: 0, y: 0 };
      ({ historial, ahora, pliegues } = antes);
      ultima.tipo = "";
      marcas = [];
      escrito = null;
      buscador.cerrar(false);
      senalar("igual", []);
      codigo.value = historial[ahora].texto;
      codigo.setSelectionRange(antes.inicio, antes.fin);
      pintar();
      visto = porPoner = { x: antes.x, y: antes.y };
      ponerSitio();
      bDeshacer.disabled = ahora === 0;
      bRehacer.disabled = ahora === historial.length - 1;
    },
    irALinea: (linea) => irALinea(destapar(linea)),
    resaltar,
    ponerLetra,
    buscar,
    ordenar: ordenarTodo,
    /** Pliega todas las funciones o, si hay alguna plegada, las despliega. */
    plegarTodas,
    get hayPlegadas() { return FICHA.test(codigo.value); },
    /** El texto entero que se está viendo. */
    get texto() { return desplegado(codigo.value); },
    /** Lo cambia entero, como un paso más que se puede deshacer. */
    cambiar(texto, lugar) {
      desplegar(0, codigo.value.length);
      cambiarTodo(texto, lugar.cursor);
      this.ponerLugar(lugar);
    },
    get cursor() { return desplegado(codigo.value.slice(0, codigo.selectionEnd)).length; },
    /** Dónde se está: para volver luego con `ponerLugar`. */
    get lugar() { return { cursor: this.cursor, ...sitioActual() }; },
    ponerLugar({ cursor, x, y }) {
      if (FICHA.test(codigo.value)) destapar(desplegado(codigo.value).slice(0, cursor).split("\n").length - 1);
      cursor = posicionVista(cursor);
      codigo.setSelectionRange(cursor, cursor);
      porPoner = { x, y };
      ponerSitio();
    },
    /** ¿Hay algún sitio al que volver? */
    ponerVuelta(si) { hayVuelta = si; ayudar(); },
    /** Han cambiado de ruta: Map de la de antes a la nueva. */
    renombrar(nuevas) {
      const antes = [...dejados];
      dejados.clear();
      for (const [ruta, suyo] of antes) dejados.set(nuevas.get(ruta) ?? ruta, suyo);
      abierto = nuevas.get(abierto) ?? abierto;
    },
    /** Al cambiar de proyecto. */
    olvidar() { dejados.clear(); historial = []; },
    /** Los errores que se están señalando. */
    get errores() { return marcas.filter((m) => !m.aviso).map((m) => `Línea ${lineaEntera(m) + 1}: ${m.texto}`); },
    /** Señala los errores y los avisos: { linea (desde 0), texto, aviso }. */
    marcar(errores) {
      marcas = errores.map((m) => ({ ...m, ...lineaVista(m.linea) }));
      pintarMarcas();
    },
  };
}
