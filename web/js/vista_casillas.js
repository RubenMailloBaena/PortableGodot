// Lo que se ve de las casillas de un tilemap: la hoja para cortar una imagen y el panel para pintar, en la Vista 2D.
// Quien pinta es el visor (datos/visor_2d.gd); al levantar el dedo, aquí se guarda el resultado.
import { crearCampo } from "./campos.js";
import { casillasDelNodo, cuantosCaben, fuentesDe, guardarPintado, ladoDe, llenas, proponerCorte } from "./casillas.js";
import { icono } from "./clases.js";
import { abrirHoja, botonIcono, conEtiqueta, elemento, soltarAlTocar } from "./hojas.js";
import { abrirImagen, comoBlob } from "./imagenes.js";
import { PISTA } from "./propiedades.js";
import { leerTres } from "./tscn.js";
import { T } from "./valores.js";

const LADO_CASILLA = 44; // Puntos: menos no se acierta con el dedo.
const PIXELES = 8e6; // Safari limita el tamaño de un canvas.
const LADO_PINTANDO = [22, 32]; // Puntos que tiene que medir una casilla del nivel para poder pintar, y a los que se acerca.

/** Dibuja una imagen ampliada en un canvas. Devuelve su contexto, en píxeles de la imagen. */
function ampliar(canvas, img, escala) {
  const [w, h] = [img.naturalWidth * escala, img.naturalHeight * escala];
  const ppp = Math.min(devicePixelRatio, Math.sqrt(PIXELES / (w * h)));
  Object.assign(canvas.style, { width: `${w}px`, height: `${h}px` });
  Object.assign(canvas, { width: Math.round(w * ppp), height: Math.round(h * ppp) });
  const c = canvas.getContext("2d");
  c.scale(escala * ppp, escala * ppp);
  c.imageSmoothingEnabled = escala < 1;
  c.drawImage(img, 0, 0);
  return c;
}

/** Hoja para decir cómo está cortada una imagen.
 *  @param {[number, number]} [lado] el de las casillas que ya hay
 *  @param {(corte: object, casillas: [number, number][]) => void} alAceptar */
export async function cortarImagen(archivos, ruta, lado, alAceptar) {
  let img;
  try {
    img = await abrirImagen(comoBlob(ruta, archivos[ruta]));
  } catch {
    abrirHoja("No se puede leer la imagen", [elemento("p", { textContent: ruta })]);
    return;
  }
  const medidas = [img.naturalWidth, img.naturalHeight];
  const corte = proponerCorte(medidas, lado);
  let casillas = [];
  const datos = elemento("p");
  const canvas = elemento("canvas");
  const marco = elemento("div", { className: "recorte" }, canvas);
  const aceptar = elemento("button", { className: "principal", onclick: () => { cerrar(); alAceptar(corte, casillas); } });

  function pintar() {
    const [columnas, filas] = cuantosCaben(medidas, corte);
    casillas = columnas * filas ? llenas(img, corte) : [];
    const sobra = medidas.map((total, i) => total - corte.margen - [columnas, filas][i] * (corte.lado[i] + corte.hueco) + corte.hueco);
    datos.textContent = `La imagen mide ${medidas.join(" × ")} píxeles: ${columnas} columnas y ${filas} filas.${
      sobra.some((n) => n > corte.margen) ? " No es exacto: mira si la rejilla cuadra con el dibujo." : ""} Los cuadros vacíos no cuentan.`;
    aceptar.disabled = !casillas.length;
    aceptar.textContent = casillas.length === 1 ? "Crear 1 casilla" : `Crear ${casillas.length} casillas`;
    const escala = Math.max(marco.clientWidth / medidas[0], 24 / Math.min(...corte.lado));
    const c = ampliar(canvas, img, escala);
    c.lineWidth = 1 / escala;
    c.strokeStyle = "#70bafa";
    for (const [x, y] of casillas) {
      c.strokeRect(corte.margen + x * (corte.lado[0] + corte.hueco) + c.lineWidth / 2, corte.margen + y * (corte.lado[1] + corte.hueco) + c.lineWidth / 2,
        corte.lado[0] - c.lineWidth, corte.lado[1] - c.lineWidth);
    }
  }

  const campo = (etiqueta, minimo, valor, poner) => conEtiqueta(
    crearCampo({ etiqueta, tipo: T.INT, pista: PISTA.RANGO, texto: `${minimo},1024,1` }, (texto) => { poner(Number(texto)); pintar(); }), `${etiqueta} (px)`, String(valor));
  const contenido = elemento("div", { className: "desplazable" },
    campo("Ancho de cada casilla", 1, corte.lado[0], (n) => { corte.lado = [n, corte.lado[1]]; }),
    campo("Alto de cada casilla", 1, corte.lado[1], (n) => { corte.lado = [corte.lado[0], n]; }),
    campo("Separación entre casillas", 0, corte.hueco, (n) => { corte.hueco = n; }),
    campo("Margen alrededor", 0, corte.margen, (n) => { corte.margen = n; }),
    datos, marco);
  const cerrar = abrirHoja("Cortar en casillas", [contenido, aceptar]);
  soltarAlTocar(contenido.closest("dialog"));
  pintar();
}

/** El panel para pintar un TileMapLayer.
 *  @param vista { doc, archivos, lienzo, pedir, enPixeles, acercar(factor, punto), alPintar(), alCambiar() }
 *  @param {ReturnType<import("./vista_archivos.js").crearVistaArchivos>} recursos */
export function crearPintor(vista, recursos) {
  const { doc, archivos, pedir } = vista;
  let activo = false;
  let fuentes = [];
  let puesta = null; // La casilla con la que se pinta: { id, x, y }.
  let herramienta = "pincel"; // "pincel", "rectangulo" o "rellenar".
  let borrando = false;
  let pintada = ""; // Qué casillas se están viendo en el panel.

  const cual = elemento("select", { onchange: () => { elegirFuente(Number(cual.value)); } });
  cual.setAttribute("aria-label", "Imagen de las casillas");
  const mas = botonIcono("GuiTabMenuHl", "Estas casillas", () => {
    const { ruta } = doc.elegido.props.tile_set ?? {};
    if (ruta) recursos.ver("TileSet", ruta, vista.alCambiar);
    else abrirHoja("Casillas", [elemento("p", { textContent: "Están guardadas dentro de una escena, no en un archivo aparte. Se puede pintar con ellas, pero no cambiarlas." })]);
  });
  const canvas = elemento("canvas");
  const marca = elemento("i");
  const paleta = elemento("div", { className: "paleta" }, elemento("div", {}, canvas, marca));
  const panel = elemento("div", { className: "casillas", hidden: true }, elemento("div", { className: "fila" }, cual, mas), paleta);

  const barra = elemento("div", { className: "herramientas", hidden: true });
  const boton = (texto, nombreIcono, marcado, accion) => {
    const b = elemento("button", { onclick: () => { accion(); marcar(); } }, icono(nombreIcono), texto);
    barra.append(b);
    return () => b.setAttribute("aria-pressed", marcado());
  };
  const usar = (cualH) => [() => herramienta === cualH, () => { herramienta = cualH; }];
  const marcas = [
    boton("Pincel", "Paint", ...usar("pincel")),
    boton("Rectángulo", "Rectangle", ...usar("rectangulo")),
    boton("Rellenar", "Bucket", ...usar("rellenar")),
    boton("Borrar", "Eraser", () => borrando, () => { borrando = !borrando; }),
  ];
  function marcar() {
    for (const m of marcas) m();
    const casilla = fuente()?.casillas.find((c) => c.x === puesta.x && c.y === puesta.y);
    marca.hidden = !casilla || borrando;
    if (!casilla) return;
    const [x, y, w, h] = casilla.zona.map((n) => n * escala);
    Object.assign(marca.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  }

  const fuente = () => fuentes.find((f) => f.id === puesta?.id);
  let escala = 1;
  let turno = 0;

  async function elegirFuente(id) {
    const f = fuentes.find((otra) => otra.id === id);
    if (puesta?.id !== id) puesta = f?.casillas.length ? { id, x: f.casillas[0].x, y: f.casillas[0].y } : { id };
    const mio = ++turno;
    const img = f && archivos[f.ruta] ? await abrirImagen(comoBlob(f.ruta, archivos[f.ruta])).catch(() => null) : null;
    if (mio !== turno) return;
    canvas.hidden = !img;
    if (img) {
      const menor = Math.min(Infinity, ...f.casillas.map((c) => Math.min(c.zona[2], c.zona[3])));
      escala = Number.isFinite(menor) ? LADO_CASILLA / menor : 1;
      ampliar(canvas, img, escala);
    }
    marcar();
  }

  canvas.onclick = (e) => {
    const [x, y] = [e.offsetX / escala, e.offsetY / escala];
    const casilla = fuente()?.casillas.find(({ zona: [a, b, w, h] }) => x >= a && x < a + w && y >= b && y < b + h);
    if (!casilla) return;
    puesta = { id: puesta.id, x: casilla.x, y: casilla.y };
    borrando = false;
    marcar();
  };

  /** Relee las casillas del nodo, si han cambiado. */
  function leer() {
    const { ruta } = doc.elegido.props.tile_set ?? doc.elegido.base?.tile_set ?? {};
    const ahora = ruta ? ruta + archivos[ruta] : doc.ruta + doc.elegido.nombre;
    if (ahora === pintada) return;
    pintada = ahora;
    fuentes = fuentesDe(casillasDelNodo(archivos, doc.elegido));
    cual.replaceChildren(...fuentes.map((f) => new Option(f.ruta, f.id)));
    if (!fuentes.length) cual.append(new Option("No hay ninguna imagen", ""));
    const id = fuente() ? puesta.id : fuentes[0]?.id;
    if (!fuente()?.casillas.some((c) => c.x === puesta.x && c.y === puesta.y)) puesta = null;
    cual.value = id ?? "";
    elegirFuente(id);
  }

  function cerrar() {
    if (!activo) return;
    activo = false;
    panel.hidden = barra.hidden = true;
    pintada = "";
  }

  /** Si hay un nodo elegido en el que se puede pintar. */
  const sePuede = () => doc.elegido.tipo === "TileMapLayer" && Boolean(doc.elegido.props.tile_set ?? doc.elegido.base?.tile_set);

  return {
    panel, barra, cerrar,
    get activo() { return activo; },
    get nota() { return borrando ? "Un dedo borra, dos mueven" : "Un dedo pinta, dos mueven"; },
    abrir() {
      activo = true;
      panel.hidden = barra.hidden = false;
      try {
        leer();
      } catch (e) {
        cerrar();
        abrirHoja("No se puede pintar", [elemento("p", { textContent: `Estas casillas no se pueden leer: ${e.message}.` })]);
      }
    },
    /** Tras cualquier cambio en la escena. */
    actualizar() {
      if (!activo) return;
      if (sePuede()) this.abrir();
      else cerrar();
    },
    /** Con la escena ya cargada: enseña la rejilla y, si hace falta, acerca la vista. */
    alCargar(conZoom) {
      const r = pedir("rejilla", activo);
      if (!r || !activo || !conZoom) return;
      const lado = r[0] / vista.densidad;
      if (lado > 0 && lado < LADO_PINTANDO[0]) vista.acercar(LADO_PINTANDO[1] / lado, r[1]?.map((n) => n / vista.densidad));
    },
    /** @returns {string | null} por qué no se puede */
    empezar(aqui) {
      if (!borrando && puesta?.x === undefined) return "Elige antes una casilla";
      pedir("trazo", herramienta, ...vista.enPixeles(aqui), borrando ? -1 : puesta.id, puesta?.x ?? 0, puesta?.y ?? 0);
      return null;
    },
    seguir: (aqui) => pedir("trazar", ...vista.enPixeles(aqui)),
    cancelar: () => pedir("borrar_trazo"),
    /** @returns {string | null} por qué no ha hecho nada */
    soltar() {
      const { datos, motivo } = pedir("dejar");
      if (datos === undefined) return motivo ?? null;
      guardarPintado(doc.elegido, datos);
      vista.alPintar();
      return null;
    },
  };
}

/** Lo que se dice de unas casillas en una lista. */
export function resumen(texto) {
  try {
    const recurso = leerTres(texto);
    const cuantas = fuentesDe(recurso).reduce((n, f) => n + f.casillas.length, 0);
    return `${cuantas} ${cuantas === 1 ? "casilla" : "casillas"} de ${ladoDe(recurso).join(" × ")}`;
  } catch {
    return "No se puede leer";
  }
}
