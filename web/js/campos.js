// Campos para editar un valor con el dedo. Cada función devuelve
//   { elemento, ancho, mostrar(texto) }
// y llama a alCambiar(texto) con el valor escrito como en un .tscn.
import { elemento } from "./hojas.js";
import { PISTA } from "./propiedades.js";
import { COMPUESTOS, escribirValor, leerValor, T } from "./valores.js";

const GRADOS = 180 / Math.PI;

/** Interpreta la pista de un número: "0,1,0.01,or_greater,suffix:px". */
function limites({ pista, texto, tipo }) {
  const partes = texto.split(",");
  const numeros = pista === PISTA.RANGO ? partes.slice(0, 2).map(Number) : [];
  return {
    minimo: numeros.length && !partes.includes("or_less") ? numeros[0] : -Infinity,
    maximo: numeros.length && !partes.includes("or_greater") ? numeros[1] : Infinity,
    unidad: partes.find((p) => p.startsWith("suffix:"))?.slice(7) ?? "",
    grados: partes.includes("radians_as_degrees"),
    entero: tipo === T.INT,
  };
}

export const unidadDe = (p) => {
  const { unidad, grados } = limites(p);
  return grados ? "°" : unidad;
};

/** Una casilla numérica. El teclado de números del iPhone no tiene signo menos: lo pone ±. */
function numero({ minimo, maximo, entero, etiqueta }, alCambiar) {
  let valor = 0;
  const campo = elemento("input", { inputMode: entero ? "numeric" : "decimal", autocomplete: "off", enterKeyHint: "done" });
  campo.setAttribute("aria-label", etiqueta);
  const mostrar = (n) => {
    valor = n;
    campo.value = n === undefined ? "" : String(Number(n.toFixed(4)));
  };
  const confirmar = (n) => {
    if (!Number.isFinite(n)) return mostrar(valor); // No es un número: se deja como estaba.
    let nuevo = Math.min(maximo, Math.max(minimo, n));
    if (entero) nuevo = Math.round(nuevo);
    const cambia = nuevo !== valor;
    mostrar(nuevo);
    if (cambia) alCambiar(nuevo);
  };
  const leer = () => (campo.value.trim() === "" ? NaN : Number(campo.value.trim().replace(",", ".")));
  campo.onchange = () => confirmar(leer());
  campo.onkeydown = (e) => { if (e.key === "Enter") campo.blur(); };
  campo.onfocus = () => campo.select();
  const caja = elemento("span", { className: "numero" }, campo);
  if (minimo < 0) {
    const signo = elemento("button", { textContent: "±", onclick: () => confirmar(-leer()) });
    signo.setAttribute("aria-label", `Cambiar el signo de ${etiqueta}`);
    caja.append(signo);
  }
  return { elemento: caja, mostrar };
}

function campoNumero(p, alCambiar) {
  const l = limites(p);
  const factor = l.grados ? GRADOS : 1;
  const n = numero({ ...l, etiqueta: p.etiqueta }, (v) => alCambiar(escribirValor(p.tipo, v / factor)));
  return {
    elemento: n.elemento,
    mostrar(texto) {
      const v = leerValor(p.tipo, texto);
      n.mostrar(v === undefined ? undefined : v * factor);
    },
  };
}

/** Un número con un deslizador. No avisa hasta que se suelta. */
function campoDeslizador(p, alCambiar) {
  const casilla = campoNumero(p, (texto) => { barra.value = texto; alCambiar(texto); });
  const [min, max, step] = p.texto.split(",");
  const barra = elemento("input", { type: "range", min, max, step });
  barra.setAttribute("aria-label", `Deslizador de ${p.etiqueta}`);
  const valor = () => escribirValor(p.tipo, Number(barra.value));
  barra.oninput = () => casilla.mostrar(valor());
  barra.onchange = () => alCambiar(valor());
  return {
    elemento: elemento("div", { className: "deslizable" }, barra, casilla.elemento),
    ancho: true,
    mostrar(texto) {
      casilla.mostrar(texto);
      barra.value = leerValor(p.tipo, texto) ?? min;
    },
  };
}

function campoCompuesto(p, alCambiar) {
  const [, partes, enteros] = COMPUESTOS[p.tipo];
  let valores = partes.map(() => 0);
  const l = { ...limites(p), entero: Boolean(enteros) };
  const factor = l.grados ? GRADOS : 1;
  const casillas = partes.map((parte, i) => numero({ ...l, etiqueta: `${p.etiqueta} ${parte}` }, (v) => {
    valores = valores.with(i, v / factor);
    alCambiar(escribirValor(p.tipo, valores));
  }));
  const caja = elemento("div", { className: "partes" }, ...casillas.map((c, i) =>
    elemento("div", {}, elemento("span", { textContent: partes[i], className: `eje eje-${partes[i]}` }), c.elemento)));
  return {
    elemento: caja,
    ancho: true,
    mostrar(texto) {
      const v = leerValor(p.tipo, texto);
      valores = v ?? partes.map(() => 0);
      casillas.forEach((c, i) => c.mostrar(v && v[i] * factor));
    },
  };
}

function campoCasilla(p, alCambiar) {
  const campo = elemento("input", { type: "checkbox" });
  campo.setAttribute("aria-label", p.etiqueta);
  // No se usa campo.checked: si el toque guarda antes otro campo, mostrar() ya lo ha repuesto.
  let valor = false;
  const mostrar = (texto) => { campo.checked = valor = texto === "true"; };
  campo.onchange = () => {
    mostrar(String(!valor));
    alCambiar(String(valor));
  };
  return { elemento: campo, mostrar };
}

function campoTexto(p, alCambiar) {
  const varias = p.pista === PISTA.VARIAS_LINEAS;
  const campo = elemento(varias ? "textarea" : "input", { autocomplete: "off", rows: 3 });
  if (!varias) {
    campo.setAttribute("autocapitalize", "off");
    campo.setAttribute("autocorrect", "off");
    campo.enterKeyHint = "done";
    campo.onkeydown = (e) => { if (e.key === "Enter") campo.blur(); };
  }
  campo.spellcheck = false;
  if (p.tipo === T.NODE_PATH) campo.placeholder = "Ruta, por ejemplo ../Jugador";
  campo.setAttribute("aria-label", p.etiqueta);
  campo.onchange = () => alCambiar(escribirValor(p.tipo, campo.value));
  return { elemento: campo, ancho: true, mostrar: (texto) => { campo.value = leerValor(p.tipo, texto) ?? ""; } };
}

/** "Stop,Pass,Ignore" o "Fill:1,Expand:2" → [[nombre, número]]. */
export function opciones(texto, valorInicial = (n) => n) {
  let siguiente = 0;
  return texto.split(",").map((o, i) => {
    const corte = o.lastIndexOf(":");
    const explicito = corte > 0 && /^-?\d+$/.test(o.slice(corte + 1));
    const valor = explicito ? Number(o.slice(corte + 1)) : valorInicial(siguiente, i);
    siguiente = valor + 1;
    return [explicito ? o.slice(0, corte) : o, valor];
  });
}

function campoOpciones(p, alCambiar) {
  const esTexto = p.tipo !== T.INT;
  const lista = opciones(p.texto).map(([n, v]) => new Option(n, esTexto ? n : v));
  const campo = elemento("select");
  campo.append(...lista);
  campo.setAttribute("aria-label", p.etiqueta);
  campo.onchange = () => alCambiar(escribirValor(p.tipo, esTexto ? campo.value : Number(campo.value)));
  return { elemento: campo, ancho: true, mostrar: (texto) => { campo.value = String(leerValor(p.tipo, texto) ?? ""); } };
}

/** Varias casillas en un solo número: cada una es un bit. Las capas pueden llevar `nombres` (número → nombre), y esas van primero. */
function campoBits(p, alCambiar) {
  const capas = PISTA.CAPAS.includes(p.pista);
  const lista = capas
    ? Array.from({ length: p.pista === 7 || p.pista === 10 ? 20 : 32 }, (_, i) => [[i + 1, p.nombres?.get(i + 1)].filter(Boolean).join(" "), 2 ** i])
    : opciones(p.texto, (_, i) => 2 ** i);
  let valor = 0;
  const tiene = (bits) => ((valor & bits) >>> 0) === bits;
  const botones = lista.map(([nombre, bits]) => {
    const b = elemento("button", { textContent: nombre });
    b.onclick = () => {
      valor = (tiene(bits) ? valor & ~bits : valor | bits) >>> 0;
      pintar();
      alCambiar(String(valor));
    };
    return b;
  });
  const pintar = () => botones.forEach((b, i) => b.setAttribute("aria-pressed", tiene(lista[i][1])));
  const conNombre = botones.filter((_, i) => p.nombres?.has(i + 1));
  const sinNombre = elemento("div", { className: capas ? "bits capas" : "bits" }, ...botones.filter((b) => !conNombre.includes(b)));
  const caja = conNombre.length ? elemento("div", { className: "bits" }, ...conNombre, sinNombre) : sinNombre;
  caja.setAttribute("role", "group");
  caja.setAttribute("aria-label", p.etiqueta);
  return { elemento: caja, ancho: true, mostrar(texto) { valor = leerValor(T.INT, texto) ?? 0; pintar(); } };
}

function campoColor(p, alCambiar) {
  let valor = [1, 1, 1, 1];
  const color = elemento("input", { type: "color" });
  color.setAttribute("aria-label", p.etiqueta);
  const alfa = elemento("input", { type: "range", min: 0, max: 100 });
  alfa.setAttribute("aria-label", `Opacidad de ${p.etiqueta}`);
  const cifra = elemento("span", { className: "cifra" });
  const guardar = () => alCambiar(escribirValor(T.COLOR, valor));
  color.onchange = () => {
    valor = [1, 3, 5].map((i) => parseInt(color.value.slice(i, i + 2), 16) / 255).concat(valor[3]);
    guardar();
  };
  alfa.oninput = () => { cifra.textContent = `${alfa.value} %`; };
  alfa.onchange = () => { valor = valor.with(3, alfa.value / 100); guardar(); };
  return {
    elemento: elemento("div", { className: "color" }, color, ...(p.pista === PISTA.SIN_ALFA ? [] : [alfa, cifra])),
    ancho: true,
    mostrar(texto) {
      valor = leerValor(T.COLOR, texto) ?? [1, 1, 1, 1];
      const hex = (n) => Math.round(Math.min(1, Math.max(0, n)) * 255).toString(16).padStart(2, "0");
      color.value = "#" + valor.slice(0, 3).map(hex).join("");
      alfa.value = Math.round(valor[3] * 100);
      cifra.textContent = `${alfa.value} %`;
    },
  };
}

/** Campo adecuado para una propiedad, o null si todavía no se puede editar aquí. */
export function crearCampo(p, alCambiar) {
  if (p.tipo === T.BOOL) return campoCasilla(p, alCambiar);
  if (p.pista === PISTA.OPCIONES && [T.INT, T.STRING, T.STRING_NAME].includes(p.tipo)) return campoOpciones(p, alCambiar);
  if (p.tipo === T.INT && (p.pista === PISTA.CASILLAS || PISTA.CAPAS.includes(p.pista))) return campoBits(p, alCambiar);
  if (p.tipo === T.INT || p.tipo === T.FLOAT) return (p.deslizar ? campoDeslizador : campoNumero)(p, alCambiar);
  if (p.tipo === T.COLOR) return campoColor(p, alCambiar);
  if (COMPUESTOS[p.tipo]) return campoCompuesto(p, alCambiar);
  if ([T.STRING, T.STRING_NAME, T.NODE_PATH].includes(p.tipo)) return campoTexto(p, alCambiar);
  return null;
}
