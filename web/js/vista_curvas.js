// Las hojas para editar curvas y degradados con el dedo, y sus miniaturas en el Inspector.
import { crearCampo } from "./campos.js";
import { colorEn, enderezar, escribirCurva, escribirDegradado, leerCurva, leerDegradado, LIBRE, nuevaCurva, nuevoDegradado, RECTA, valorEn } from "./curvas.js";
import { abrirHoja, conEtiqueta, elemento, soltarAlTocar } from "./hojas.js";
import { PISTA } from "./propiedades.js";
import { escribirValor, T } from "./valores.js";

/** Si una propiedad con esta pista lleva una curva o un degradado. */
export const esDibujo = (texto) => /^(Curve(XYZ)?(Texture)?|Gradient(Texture1D)?)(,|$)/.test(texto);

const MARGEN = 26; // Puntos alrededor de la gráfica, para poder tocar los puntos de los bordes.
const CERCA = 24; // Un dedo no acierta en algo más pequeño.
const ASA = 52; // De un punto a la bolita con la que se inclina la curva.
const [ACENTO, TEXTO, TENUE, LINEA, OSCURO] = ["#70bafa", "#e0e6ef", "#aab4c4", "#3a4352", "#14202c"];

const entre = (n, a, b) => Math.min(b, Math.max(a, n));
const enCss = ([r, g, b, a]) => `rgb(${[r, g, b].map((c) => Math.round(entre(c, 0, 1) * 255)).join(" ")} / ${entre(a, 0, 1)})`;

/** Prepara un canvas para dibujar en puntos de la pantalla. */
function lienzoDe(canvas, ancho, alto) {
  const d = devicePixelRatio;
  [canvas.width, canvas.height] = [Math.round(ancho * d), Math.round(alto * d)];
  const c = canvas.getContext("2d");
  c.scale(d, d);
  return c;
}

function trazar(c, curva, enX, enY, ancho) {
  c.beginPath();
  for (let i = 0; i <= ancho; i += 2) {
    const x = curva.desde + (curva.hasta - curva.desde) * i / ancho;
    c.lineTo(enX(x), enY(valorEn(curva, x)));
  }
  c.strokeStyle = ACENTO;
  c.lineWidth = 2;
  c.stroke();
}

function rellenar(c, degradado, x, y, ancho, alto) {
  for (let i = 0; i < ancho; i++) {
    c.fillStyle = enCss(colorEn(degradado, (i + 0.5) / ancho));
    c.fillRect(x + i, y, 1.5, alto); // Algo más de un punto: si no, se ven rayas.
  }
}

// ---------- Lo que lleva dentro cada recurso ----------

/** Un CurveTexture o un GradientTexture1D solo envuelven lo que se edita: [[propiedad, letrero]]. */
const DENTRO = { CurveTexture: [["curve", ""]], CurveXYZTexture: [["curve_x", "X"], ["curve_y", "Y"], ["curve_z", "Z"]], GradientTexture1D: [["gradient", ""]] };
const esCurva = (tipo) => tipo.startsWith("Curve");
const nuevo = (tipo, rango) => (esCurva(tipo) ? nuevaCurva(rango) : nuevoDegradado());

/** Crea un recurso de estos, con su curva o su degradado ya dentro. */
export const crearDibujo = (tipo, rango) => (DENTRO[tipo]
  ? { tipo, props: Object.fromEntries(DENTRO[tipo].map(([nombre]) => [nombre, nuevo(tipo, rango)])) } : nuevo(tipo, rango));

/**
 * Los botones con el dibujo de lo que hay: uno o, si es una curva por eje, tres.
 * @param {() => void} alCambiar se llama cada vez que se edita algo
 */
export function botonesDe(recurso, titulo, rango, alCambiar) {
  const partes = DENTRO[recurso.tipo] ?? [[null, ""]];
  return partes.map(([nombre, letrero]) => {
    const parte = () => (nombre ? recurso.props[nombre] : recurso);
    const canvas = elemento("canvas");
    const boton = elemento("button", { className: "dibujo", onclick: () => editar(recurso, titulo, rango, alCambiar, nombre) }, canvas);
    if (letrero) boton.prepend(elemento("span", { textContent: letrero }));
    boton.setAttribute("aria-label", `Editar ${titulo} ${letrero}`.trim());
    pintarMiniatura(canvas, parte() ?? nuevo(recurso.tipo, rango));
    return boton;
  });
}

function pintarMiniatura(canvas, parte) {
  const [ancho, alto] = [300, 40];
  const c = lienzoDe(canvas, ancho, alto);
  if (!esCurva(parte.tipo)) return rellenar(c, leerDegradado(parte), 0, 0, ancho, alto);
  const curva = leerCurva(parte);
  trazar(c, curva, (x) => 4 + (x - curva.desde) / (curva.hasta - curva.desde) * (ancho - 8),
    (y) => alto - 5 - (y - curva.min) / (curva.max - curva.min) * (alto - 10), ancho);
}

/** Abre la hoja de un recurso; en uno con varias curvas, la de `nombre`. */
export function editar(recurso, titulo, rango, alCambiar, nombre = DENTRO[recurso.tipo]?.[0][0]) {
  const parte = nombre ? (recurso.props[nombre] ??= nuevo(recurso.tipo, rango)) : recurso;
  const letrero = DENTRO[recurso.tipo]?.find(([n]) => n === nombre)[1];
  (esCurva(parte.tipo) ? editarCurva : editarDegradado)(parte, letrero ? `${titulo} (${letrero})` : titulo, alCambiar);
}

// ---------- Hojas ----------

/** Un canvas que avisa de los dedos: `coger(x, y)` devuelve qué hacer al arrastrar, y al soltar se llama a `soltar`. */
function superficie(alto, coger, soltar) {
  const canvas = elemento("canvas", { className: "grafica" });
  canvas.style.height = `${alto}px`;
  let arrastre = null;
  const lugar = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  canvas.onpointerdown = (e) => {
    if (arrastre) return; // Otro dedo.
    const inicio = lugar(e);
    arrastre = { dedo: e.pointerId, inicio, mover: coger(...inicio), movido: false };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* Ya se había levantado. */ }
  };
  canvas.onpointermove = (e) => {
    if (arrastre?.dedo !== e.pointerId) return;
    const aqui = lugar(e);
    arrastre.movido ||= Math.hypot(aqui[0] - arrastre.inicio[0], aqui[1] - arrastre.inicio[1]) > 5; // Un toque no lo mueve.
    if (arrastre.movido) arrastre.mover(...aqui);
  };
  canvas.onpointerup = canvas.onpointercancel = (e) => {
    if (arrastre?.dedo !== e.pointerId) return;
    arrastre = null;
    soltar();
  };
  return canvas;
}

const campoNumero = (etiqueta, valor, [min, max], alCambiar) =>
  conEtiqueta(crearCampo({ etiqueta, tipo: T.FLOAT, pista: PISTA.RANGO, texto: `${min},${max}` }, (texto) => alCambiar(Number(texto))),
    etiqueta, escribirValor(T.FLOAT, valor));

/** Abre la hoja y devuelve la función que la vuelve a pintar entera. */
function abrir(titulo, canvas, dibujar, opciones) {
  const zona = elemento("div", { className: "desplazable" });
  abrirHoja(titulo, [canvas, zona]);
  soltarAlTocar(zona.closest("dialog"));
  const pintar = () => {
    dibujar(lienzoDe(canvas, canvas.clientWidth, canvas.clientHeight), canvas.clientWidth, canvas.clientHeight);
    zona.replaceChildren(...opciones());
  };
  pintar();
  return { pintar, dibujar: () => dibujar(lienzoDe(canvas, canvas.clientWidth, canvas.clientHeight), canvas.clientWidth, canvas.clientHeight) };
}

function editarCurva(recurso, titulo, alCambiar) {
  const curva = leerCurva(recurso);
  const { puntos } = curva;
  let elegido = null;
  let anterior = JSON.stringify(curva);
  const ALTO = 250;
  const separacion = (curva.hasta - curva.desde) / 1000; // Godot no admite dos puntos en el mismo sitio.

  const anchoUtil = () => canvas.clientWidth - 2 * MARGEN;
  const enX = (x) => MARGEN + (x - curva.desde) / (curva.hasta - curva.desde) * anchoUtil();
  const enY = (y) => ALTO - MARGEN - (y - curva.min) / (curva.max - curva.min) * (ALTO - 2 * MARGEN);
  const deX = (px) => entre(curva.desde + (px - MARGEN) / anchoUtil() * (curva.hasta - curva.desde), curva.desde, curva.hasta);
  const deY = (py) => entre(curva.min + (ALTO - MARGEN - py) / (ALTO - 2 * MARGEN) * (curva.max - curva.min), curva.min, curva.max);

  /** Las bolitas del punto elegido: [{ lado, x, y }]. Un lado recto no tiene. */
  function asas() {
    const i = puntos.indexOf(elegido);
    if (i < 0) return [];
    const [porX, porY] = [enX(1) - enX(0), enY(1) - enY(0)];
    return [["izq", -1, i > 0 && elegido.modoIzq === LIBRE], ["der", 1, i < puntos.length - 1 && elegido.modoDer === LIBRE]]
      .filter(([, , hay]) => hay).map(([lado, sentido]) => {
        const [dx, dy] = [sentido * porX, sentido * elegido[lado] * porY];
        const largo = Math.hypot(dx, dy);
        return { lado, x: enX(elegido.x) + dx / largo * ASA, y: enY(elegido.y) + dy / largo * ASA };
      });
  }

  const cercano = (lista, px, py) => lista.map((o) => [o, Math.hypot(o.px - px, o.py - py)])
    .filter(([, d]) => d <= CERCA).sort((a, b) => a[1] - b[1])[0]?.[0];

  const canvas = superficie(ALTO, (px, py) => {
    const punto = cercano(puntos.map((p) => ({ p, px: enX(p.x), py: enY(p.y) })), px, py)?.p;
    const asa = punto !== elegido && cercano(asas().map((a) => ({ a, px: a.x, py: a.y })), px, py)?.a;
    if (asa) return (x, y) => inclinar(asa.lado, x, y);
    if (punto) elegido = punto;
    else {
      elegido = { x: deX(px), y: deY(py), izq: 0, der: 0, modoIzq: LIBRE, modoDer: LIBRE };
      const i = puntos.findIndex((p) => p.x > elegido.x);
      puntos.splice(i < 0 ? puntos.length : i, 0, elegido);
      moverA(elegido.x, elegido.y);
    }
    hoja.dibujar();
    return (x, y) => { moverA(deX(x), deY(y)); hoja.dibujar(); };
  }, () => guardar());

  /** Un punto no puede pasar por encima de los de al lado. */
  function moverA(x, y) {
    const i = puntos.indexOf(elegido);
    elegido.x = entre(x, puntos[i - 1] ? puntos[i - 1].x + separacion : curva.desde, puntos[i + 1] ? puntos[i + 1].x - separacion : curva.hasta);
    elegido.y = entre(y, curva.min, curva.max);
    enderezar(curva);
  }

  function inclinar(lado, px, py) {
    const sentido = lado === "izq" ? -1 : 1;
    const dx = Math.max(sentido * (px - enX(elegido.x)), 3) * sentido;
    const pendiente = ((py - enY(elegido.y)) / (enY(1) - enY(0))) / (dx / (enX(1) - enX(0)));
    if (elegido.modoIzq === LIBRE && elegido.modoDer === LIBRE) elegido.izq = elegido.der = pendiente; // Sin hacer esquina.
    else elegido[lado] = pendiente;
    hoja.dibujar();
  }

  function guardar() {
    enderezar(curva);
    hoja.pintar();
    const ahora = JSON.stringify(curva);
    if (ahora === anterior) return;
    anterior = ahora;
    escribirCurva(recurso, curva);
    alCambiar();
  }

  function dibujar(c, ancho) {
    const [izquierda, derecha, arriba, abajo] = [MARGEN, ancho - MARGEN, MARGEN, ALTO - MARGEN];
    c.strokeStyle = LINEA;
    c.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const [x, y] = [izquierda + (derecha - izquierda) * i / 4, arriba + (abajo - arriba) * i / 4];
      c.beginPath();
      c.moveTo(x, arriba); c.lineTo(x, abajo);
      c.moveTo(izquierda, y); c.lineTo(derecha, y);
      c.stroke();
    }
    c.fillStyle = TENUE;
    c.font = "12px system-ui, sans-serif";
    c.fillText(String(curva.max), izquierda, arriba - 9);
    c.fillText(String(curva.min), izquierda, abajo + 18);
    trazar(c, curva, enX, enY, derecha - izquierda);
    for (const a of asas()) {
      c.beginPath();
      c.moveTo(enX(elegido.x), enY(elegido.y));
      c.lineTo(a.x, a.y);
      c.strokeStyle = TENUE;
      c.stroke();
      c.beginPath();
      c.arc(a.x, a.y, 7, 0, 7);
      c.fillStyle = TENUE;
      c.fill();
    }
    for (const p of puntos) {
      c.beginPath();
      c.arc(enX(p.x), enY(p.y), p === elegido ? 10 : 8, 0, 7);
      c.fillStyle = p === elegido ? ACENTO : TEXTO;
      c.fill();
      c.strokeStyle = OSCURO;
      c.lineWidth = 2;
      c.stroke();
    }
  }

  const lado = (texto, clave, hay) => {
    const b = elemento("button", { textContent: texto, disabled: !hay, onclick: () => { elegido[clave] = elegido[clave] === RECTA ? LIBRE : RECTA; guardar(); } });
    b.setAttribute("aria-pressed", elegido[clave] === RECTA);
    return b;
  };

  function opciones() {
    const i = puntos.indexOf(elegido);
    const delPunto = i < 0 ? [elemento("p", { textContent: "Toca la gráfica para añadir un punto. Arrastra un punto para moverlo." })] : [
      campoNumero("Posición", elegido.x, [curva.desde, curva.hasta], (n) => { moverA(n, elegido.y); guardar(); }),
      campoNumero("Valor", elegido.y, [curva.min, curva.max], (n) => { moverA(elegido.x, n); guardar(); }),
      elemento("div", { className: "bits lados" }, lado("Recta a la izquierda", "modoIzq", i > 0), lado("Recta a la derecha", "modoDer", i < puntos.length - 1)),
      elemento("button", { textContent: "Borrar el punto", disabled: puntos.length < 2, onclick: () => { puntos.splice(i, 1); elegido = null; guardar(); } }),
    ];
    const alturas = puntos.map((p) => p.y);
    return [...delPunto,
      // Como en Godot, los límites no pueden dejar fuera a un punto.
      campoNumero("Valor mínimo", curva.min, [-1e6, 1e6], (n) => { curva.min = Math.min(n, curva.max - 0.01, ...alturas); guardar(); }),
      campoNumero("Valor máximo", curva.max, [-1e6, 1e6], (n) => { curva.max = Math.max(n, curva.min + 0.01, ...alturas); guardar(); })];
  }

  const hoja = abrir(titulo, canvas, dibujar, opciones);
}

function editarDegradado(recurso, titulo, alCambiar) {
  const degradado = leerDegradado(recurso);
  const { puntos } = degradado;
  let elegido = puntos[0];
  let anterior = JSON.stringify(degradado);
  const [ALTO, BARRA] = [120, 70];
  const PIE = BARRA + 26; // Donde están las bolitas de los colores.

  const anchoUtil = () => canvas.clientWidth - 2 * MARGEN;
  const enX = (x) => MARGEN + x * anchoUtil();
  const deX = (px) => entre((px - MARGEN) / anchoUtil(), 0, 1);

  const canvas = superficie(ALTO, (px, py) => {
    const [cerca] = puntos.filter((p) => Math.abs(enX(p.x) - px) <= CERCA).sort((a, b) => Math.abs(enX(a.x) - px) - Math.abs(enX(b.x) - px));
    // En la barra se puede añadir uno aunque haya otro cerca; con las bolitas, no.
    if (cerca && (py > BARRA || Math.abs(enX(cerca.x) - px) < CERCA / 2)) elegido = cerca;
    else {
      elegido = { x: deX(px), color: [...colorEn(degradado, deX(px))] };
      puntos.push(elegido);
      ordenar();
    }
    hoja.dibujar();
    return (x) => { elegido.x = deX(x); ordenar(); hoja.dibujar(); };
  }, () => guardar());

  const ordenar = () => puntos.sort((a, b) => a.x - b.x);

  function guardar() {
    hoja.pintar();
    const ahora = JSON.stringify(degradado);
    if (ahora === anterior) return;
    anterior = ahora;
    escribirDegradado(recurso, degradado);
    alCambiar();
  }

  function dibujar(c) {
    // Cuadros de fondo, para que se note lo transparente.
    for (let x = 0; x < anchoUtil(); x += 10) {
      for (let y = 0; y < BARRA; y += 10) {
        c.fillStyle = (x + y) / 10 % 2 ? "#4a5261" : "#6b7484";
        c.fillRect(MARGEN + x, y, Math.min(10, anchoUtil() - x), 10);
      }
    }
    rellenar(c, degradado, MARGEN, 0, anchoUtil(), BARRA);
    for (const p of [...puntos.filter((q) => q !== elegido), elegido]) {
      const x = enX(p.x);
      c.beginPath();
      c.moveTo(x, BARRA + 2);
      c.lineTo(x, PIE);
      c.strokeStyle = p === elegido ? ACENTO : TEXTO;
      c.lineWidth = 2;
      c.stroke();
      c.beginPath();
      c.arc(x, PIE, p === elegido ? 13 : 11, 0, 7);
      c.fillStyle = enCss([...p.color.slice(0, 3), 1]);
      c.fill();
      c.lineWidth = 3;
      c.stroke();
    }
  }

  const opciones = () => {
    const color = crearCampo({ etiqueta: "Color", tipo: T.COLOR, texto: "" }, (texto) => {
      elegido.color = texto.match(/-?[\d.]+(?:e-?\d+)?/g).map(Number);
      guardar();
    });
    const modo = crearCampo({ etiqueta: "Interpolation Mode", tipo: T.INT, pista: PISTA.OPCIONES, texto: "Linear,Constant,Cubic" }, (texto) => { degradado.modo = Number(texto); guardar(); });
    return [
      elemento("p", { textContent: "Toca la barra para añadir un color. Arrastra su bolita para moverlo." }),
      conEtiqueta(color, "Color", escribirValor(T.COLOR, elegido.color)),
      campoNumero("Posición", elegido.x, [0, 1], (n) => { elegido.x = n; ordenar(); guardar(); }),
      elemento("button", { textContent: "Borrar el color", disabled: puntos.length < 2, onclick: () => {
        puntos.splice(puntos.indexOf(elegido), 1);
        elegido = puntos[0];
        guardar();
      } }),
      conEtiqueta(modo, "Interpolation Mode", String(degradado.modo)),
    ];
  };

  const hoja = abrir(titulo, canvas, dibujar, opciones);
}
