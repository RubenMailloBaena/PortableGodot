// Los archivos .json: colorearlos y buscar sus errores mientras se escriben. Se leen con las mismas reglas que JSON.parse_string de
// Godot, que deja una coma al final y no admite comentarios. No hace falta el motor.

export const esJson = (ruta) => ruta.endsWith(".json");
export const jsonDe = (archivos) => Object.keys(archivos).filter(esJson).sort();

/** Uno nuevo. */
export const PLANTILLA = '{\n    "nombre": "Pocion",\n    "vida": 20\n}\n';

// ---------- Errores ----------

const TROZO = /\s+|"(?:[^"\\]|\\[^])*("?)|-?\d[\d.]*(?:[eE][+-]?\d+)?|-|[A-Za-z]+|[^]/uy;
const ESCAPE = /\\(?:u([\da-fA-F]{0,4})|([^]?))/g;

/** Los trozos con sentido: [{ texto, linea, hasta (la línea en la que acaba) }]. El último es el final, con `texto` vacío. */
function trocear(codigo) {
  const trozos = [];
  let linea = 0;
  TROZO.lastIndex = 0;
  for (let m = codigo && TROZO.exec(codigo); m; m = TROZO.lastIndex < codigo.length && TROZO.exec(codigo)) {
    const hasta = linea + m[0].split("\n").length - 1;
    if (m[0].trim()) trozos.push({ texto: m[0], linea, hasta, abierto: m[0][0] === '"' && !m[1] });
    linea = hasta;
  }
  return [...trozos, { texto: "", linea, hasta: linea }];
}

class Fallo extends Error {
  constructor(linea, texto) { super(texto); this.linea = linea; }
}

/** El primer error, como Godot, y los avisos: [{ linea (desde 0), texto, aviso }]. */
export function revisarJson(codigo) {
  const trozos = trocear(codigo);
  const avisos = [];
  let i = 0;
  const que = (t) => (t.texto ? `«${t.texto.length > 20 ? `${t.texto.slice(0, 20)}…` : t.texto}»` : "el final del archivo");
  /** Lo que falta se señala donde tendría que estar: detrás de lo anterior. */
  const antes = () => trozos[Math.max(0, i - 1)].hasta;

  function cadena(t) {
    if (t.abierto) throw new Fallo(t.linea, "Faltan las comillas que cierran este texto.");
    for (const [, hex, letra] of t.texto.slice(1, -1).matchAll(ESCAPE)) {
      if (hex !== undefined ? hex.length < 4 : !/["\\/bfnrt]/.test(letra)) throw new Fallo(t.linea, 'Detrás de \\ solo puede ir ", \\, /, n, t, r, b, f o u con cuatro cifras.');
    }
    return t.texto;
  }

  /** Lo de dentro de {} o de [], hasta que se cierra. */
  function varios(cierre, uno) {
    const abre = trozos[i++];
    for (;;) {
      const t = trozos[i];
      if (t.texto === cierre) { i++; return; }
      if (!t.texto) throw new Fallo(abre.linea, `Falta el ${cierre} que cierra este ${abre.texto}.`);
      uno(t);
      const sigue = trozos[i];
      if (sigue.texto === ",") i++;
      else if (sigue.texto && sigue.texto !== cierre) {
        throw /[\]}]/.test(sigue.texto) ? new Fallo(sigue.linea, `Aquí va ${cierre}, no ${sigue.texto}.`) : new Fallo(antes(), `Falta una coma antes de ${que(sigue)}.`);
      }
    }
  }

  function valor(nivel) {
    const t = trozos[i];
    if (nivel > 500) throw new Fallo(t.linea, "Hay demasiadas listas unas dentro de otras.");
    if (t.texto === "{") {
      const claves = new Set();
      varios("}", (clave) => {
        if (clave.texto[0] !== '"') throw new Fallo(clave.linea, clave.texto === "," ? "Sobra una coma." : `Aquí va una clave entre comillas dobles, no ${que(clave)}.`);
        const nombre = cadena(clave);
        if (claves.has(nombre)) avisos.push({ linea: clave.linea, texto: `La clave ${nombre} está repetida: solo vale la última.`, aviso: true });
        claves.add(nombre);
        i++;
        if (trozos[i].texto !== ":") throw new Fallo(antes(), `Faltan los dos puntos detrás de ${nombre}.`);
        i++;
        valor(nivel + 1);
      });
    } else if (t.texto === "[") varios("]", () => valor(nivel + 1));
    else {
      if (t.texto[0] === '"') cadena(t);
      else if (!/^-?\d|^(true|false|null)$/.test(t.texto)) {
        throw new Fallo(t.texto ? t.linea : antes(), !t.texto ? (trozos.length === 1 ? "Está vacío: Godot no puede leerlo." : "Falta un valor.") : t.texto === "/" || t.texto === "#" ? "Un JSON no admite comentarios."
          : t.texto === "'" ? "Los textos van entre comillas dobles." : t.texto === "," ? "Sobra una coma." : /^[\]}:]$/.test(t.texto) ? `Falta un valor antes de ${t.texto}.`
            : /^[a-z]/i.test(t.texto) ? `${que(t)} no es nada: los textos van entre comillas dobles, y lo demás es true, false o null.` : `${que(t)} no puede ir aquí.`);
      }
      i++;
    }
  }

  try {
    valor(0);
    if (trozos[i].texto) throw new Fallo(trozos[i].linea, `Sobra ${que(trozos[i])}: solo puede haber un valor, y lo demás va dentro de él.`);
  } catch (e) {
    if (!(e instanceof Fallo)) throw e;
    return [{ linea: e.linea, texto: e.message, aviso: false }, ...avisos.filter((a) => a.linea !== e.linea)];
  }
  return avisos;
}

// ---------- Para el editor ----------

const escapar = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const COLORES = /("(?:[^"\\]|\\.)*(?:"|\\?$))(\s*:)?|-?\d[\d.]*(?:[eE][+-]?\d+)?|[A-Za-z]+|[^\s\w"]+|\s+|[^]/gu;

function colorear(lineas) {
  let abierto = false; // Un texto que sigue en la línea de abajo: Godot lo admite.
  return lineas.map((linea) => {
    let html = "";
    if (abierto) {
      const fin = linea.match(/^(?:[^"\\]|\\.)*"/)?.[0].length;
      if (!fin) return `<span class="g-texto">${escapar(linea)}</span>`;
      html = `<span class="g-texto">${escapar(linea.slice(0, fin))}</span>`;
      linea = linea.slice(fin);
      abierto = false;
    }
    return html + linea.replace(COLORES, (trozo, texto, puntos) => {
      if (texto) {
        abierto = !/^"(?:[^"\\]|\\.)*"$/.test(texto);
        return `<span class="${puntos ? "g-propio" : "g-texto"}">${escapar(texto)}</span>${puntos ?? ""}`;
      }
      const clase = /^-?\d/.test(trozo) ? "g-numero" : /^(true|false|null)$/.test(trozo) ? "g-palabra" : /^[^\s\w]/.test(trozo) ? "g-signo" : "";
      return clase ? `<span class="${clase}">${escapar(trozo)}</span>` : escapar(trozo);
    });
  });
}

/** Lo que se puede plegar: cada dato que ocupa varias líneas, si está justo dentro del principal. */
function bloques(codigo) {
  const lista = [];
  const abiertos = [];
  for (const t of trocear(codigo)) {
    if (/^[{[]$/.test(t.texto)) abiertos.push(t.linea);
    if (!/^[}\]]$/.test(t.texto) || !abiertos.length) continue;
    const linea = abiertos.pop();
    if (abiertos.length === 1 && t.linea - 1 > linea) lista.push({ linea, desde: linea, hasta: t.linea - 1 });
  }
  return lista;
}

/** Cómo se escribe, para js/editor.js. No tiene comentarios, y por eso no lleva `marca`. */
export const DATOS = { colorear, bloques,
  dentroDeTexto: (trozo) => /"/.test(trozo.replace(/"(?:[^"\\]|\\.)*"/g, "")),
  limpiar: (codigo) => codigo, comentario: /$^/, marca: "",
  sangriaDe: (codigo) => codigo.match(/^([ \t]+)\S/m)?.[1] ?? "    ",
  comunes: (nombre) => /^(true|false|null)$/.test(nombre),
  simbolos: ['""', ":", ",", "{}", "[]", "-", ".", "true", "false", "null", "_"] };
