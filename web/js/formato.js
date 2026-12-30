// Ordena un script de GDScript: sangría, espacios y líneas en blanco, según la guía de estilo de Godot. No sabe nada de la interfaz.
// Solo cambia los huecos: si algo de lo escrito cambiara, no se hace nada (ver el final de `ordenar`).
import { CONTROL, PALABRAS } from "./gdscript.js";

const TROZOS = new RegExp([
  "(?<sigue>\\\\[ \\t\\r]*\\n)",
  "(?<salto>\\n)",
  "(?<espacio>[^\\S\\n]+)",
  "(?<comentario>#.*)",
  "(?<texto>[&^r]?(?:\"\"\"|'''|\"|'))",
  "(?<anotacion>@[\\p{L}_][\\p{L}\\p{M}\\p{N}_]*)",
  "(?<nodo>\\$(?:\"[^\"\\n]*\"|'[^'\\n]*'|[%/]?[\\p{L}_][\\p{L}\\p{M}\\p{N}_]*(?:/%?[\\p{L}_][\\p{L}\\p{M}\\p{N}_]*)*)|%(?:[\\p{L}_][\\p{L}\\p{M}\\p{N}_]*|\"[^\"\\n]*\"))",
  "(?<numero>0[xX][\\da-fA-F_]+|0[bB][01_]+|(?:\\d[\\d_]*(?:\\.(?!\\.)[\\d_]*)?|\\.\\d[\\d_]*)(?:[eE][+-]?[\\d_]+)?)",
  "(?<nombre>[\\p{L}_][\\p{L}\\p{M}\\p{N}_]*)",
  "(?<signo>\\*\\*=|<<=|>>=|\\.\\.\\.|:=|==|!=|<=|>=|&&|\\|\\||[-+*/%&|^]=|->|\\*\\*|<<|>>|\\.\\.|[^])",
].join("|"), "uy");
const CIERRE = { "(": ")", "[": "]", "{": "}" };
const CIERRES = new Set(Object.values(CIERRE));
// Palabras del lenguaje que son un valor, o que se llaman como una función.
const VALORES = new Set(["self", "super", "true", "false", "null", "PI", "TAU", "INF", "NAN", "void"]);
const LLAMADAS = new Set(["preload", "assert", "func"]);
const ABREN = new Set(["if", "elif", "else", "for", "while", "match", "func", "class"]);
const DE_CLASE = new Set(["func", "class", "class_name", "extends", "signal", "enum"]);

/** Dónde acaba un texto que se abre antes de `i`, o -1 si no se cierra. */
function finDeTexto(codigo, i, comillas) {
  for (; i < codigo.length; i++) {
    if (codigo[i] === "\\") i++;
    else if (codigo.startsWith(comillas, i)) return i + comillas.length;
    else if (codigo[i] === "\n" && comillas.length === 1) return -1;
  }
  return -1;
}

/** ¿Acaba aquí un valor? Entonces un "-" que venga detrás es una resta. */
const esValor = (t) => Boolean(t) && (t.clase === "signo" ? CIERRES.has(t.texto) : t.clase === "nombre" ? !t.reservada || VALORES.has(t.texto)
  : ["numero", "texto", "nodo"].includes(t.clase));

/** El código en líneas: [{ trozos, sangria, vacias, sigue }]. `vacias` son las que tiene delante; `sigue`, si acaba en "\". */
function leer(codigo) {
  const lineas = [];
  let linea = { trozos: [], sangria: 0, vacias: 0, numero: 0 };
  let numero = 0; // La línea del texto, desde 0.
  let previo = null;
  let hueco = 0;
  const cerrar = (sigue) => {
    if (linea.trozos.length || sigue) lineas.push({ ...linea, sigue });
    const vacias = linea.trozos.length || sigue ? 0 : linea.vacias + 1;
    numero++;
    linea = { trozos: [], sangria: 0, vacias, numero };
    hueco = 0;
  };
  for (let i = 0; i < codigo.length;) {
    TROZOS.lastIndex = i;
    const { 0: trozo, groups: g } = TROZOS.exec(codigo);
    const clase = Object.keys(g).find((k) => g[k] !== undefined);
    let texto = trozo;
    if (clase === "salto" || clase === "sigue") cerrar(clase === "sigue");
    else if (clase === "espacio") {
      if (linea.trozos.length) hueco = trozo.replace(/\r/g, "").length;
      else for (const c of trozo) linea.sangria += c === "\t" ? 4 - linea.sangria % 4 : c === "\r" ? 0 : 1;
    } else {
      if (clase === "texto") {
        const comillas = trozo.replace(/^[&^r]/, "");
        const fin = finDeTexto(codigo, i + trozo.length, comillas);
        if (fin < 0) return { fallo: { linea: numero, texto: `Falta cerrar ${comillas.length === 3 ? "las tres comillas" : "las comillas"}` } };
        texto = codigo.slice(i, fin);
      } else if (clase === "nodo" && trozo[0] === "%" && esValor(previo)) texto = "%"; // El resto de una división, y no un nodo.
      const nuevo = { clase: texto === "%" ? "signo" : clase, texto: texto.trimEnd(), hueco, numero };
      if (clase === "nombre") nuevo.reservada = previo?.texto !== "." && previo?.texto !== "func" && (CONTROL.has(texto) || PALABRAS.has(texto));
      if (clase === "signo") nuevo.solo = /^([!~$@]|\.\.\.)$/.test(texto) || /^[-+]$/.test(texto) && !esValor(previo); // El signo de un número: "-1".
      linea.trozos.push(nuevo);
      if (clase !== "comentario") previo = nuevo;
      hueco = 0;
      numero += texto.split("\n").length - 1;
    }
    i += texto.length;
  }
  cerrar(false);
  return { lineas };
}

/** Los espacios que van entre dos trozos de una línea. */
function entre(a, b) {
  if (b.clase === "comentario") return Math.max(1, b.hueco);
  const [x, y] = [a.texto, b.texto];
  const signoA = a.clase === "signo";
  const signoB = b.clase === "signo";
  if (signoB && y === ".") return a.clase === "numero" ? b.hueco : 0;
  if (signoA && (x === "." || x === "(" || x === "[" || a.solo)) return 0;
  if (signoA && x === "{" || signoB && y === "}") return x === "{" && y === "}" ? 0 : Math.min(1, b.hueco); // Al gusto de quien escribe.
  if (signoB && [")", "]", ",", ";", ":"].includes(y)) return 0;
  if (signoB && (y === "(" || y === "[")) {
    if (a.clase === "anotacion" || a.reservada && LLAMADAS.has(x)) return 0;
    return esValor(a) ? 0 : 1;
  }
  return 1;
}

const escribir = (trozos) => trozos.map((t, i) => (i ? " ".repeat(entre(trozos[i - 1], t)) : "") + t.texto).join("");

/** Las palabras que dicen qué es una línea, sin sus anotaciones: ["func", "mover"]. */
function cabecera(trozos) {
  let i = 0;
  while (trozos[i]?.clase === "anotacion") {
    i++;
    if (trozos[i]?.texto !== "(") continue;
    for (let abiertos = 0; i < trozos.length;) {
      const t = trozos[i++].texto;
      if (t === "(") abiertos++;
      if (t === ")" && !--abiertos) break;
    }
  }
  if (trozos[i]?.texto === "static") i++;
  return trozos.slice(i, i + 2).map((t) => t.texto);
}

/** ¿Solo puede ir fuera de las funciones? Con `func` tiene que haber un nombre: sin él, es una función sin nombre. */
function esDeClase(linea) {
  const [que, nombre] = cabecera(linea.codigo);
  return linea.codigo[0].clase === "anotacion" && !/^@warning_ignore/.test(linea.codigo[0].texto) || DE_CLASE.has(que) && nombre !== "(";
}

/**
 * Pone a cada línea su `nivel` de sangría. Un bloque es { sangria: la que tenía escrita, nivel, tipo }. El de una función sin nombre que va
 * dentro de unos paréntesis tiene su propia pila de bloques, en `marcos`, y su propia instrucción en curso: `inicio` es donde empieza. Devuelve lo que no se cierra, si lo hay.
 */
function nivelar(lineas) {
  const marcos = [{ prof: 0, bloques: [{ sangria: lineas.find((l) => l.codigo.length)?.sangria ?? 0, nivel: 0, tipo: "class" }], abre: null, inicio: null }];
  const abiertos = []; // Paréntesis, corchetes y llaves: { signo, linea, numero, func }
  const marco = () => marcos.at(-1);
  const bloque = () => marco().bloques.at(-1);
  let previa = null;
  let comentarios = []; // Los que esperan a saber cómo va la línea siguiente.

  /** Dentro de unos paréntesis: un nivel más si se abren al final de su línea, y dos si no. */
  const dentro = () => {
    const abierto = abiertos.at(-1);
    if (!abierto || abiertos.length <= marco().prof) return marco().inicio.nivel + 2;
    return abierto.linea.nivel + (CIERRE[abierto.linea.codigo.at(-1).texto] ? 1 : 2);
  };

  /** ¿Se sale esta línea de un bloque que está escrito sin sangría? */
  function sale({ tipo, lineas: suyas }, linea) {
    const [que] = cabecera(linea.codigo);
    if (esDeClase(linea)) return true;
    if (que === "elif" || que === "else") return marco().bloques.some((b) => b.supuesto && /^(el)?if$/.test(b.tipo));
    if (tipo === "func") return false;
    return tipo === "match" || tipo === "var" ? linea.codigo.at(-1).texto !== ":" || ABREN.has(que) : suyas > 0;
  }

  function deInstruccion(linea) {
    const { bloques, abre } = marco();
    const { sangria } = linea;
    marco().abre = null;
    if (abre && sangria > abre.sangria) bloques.push({ sangria, nivel: abre.nivel + 1, tipo: abre.tipo, lineas: 0 });
    else if (abre && sangria === abre.sangria && abre.tipo !== "class" && !esDeClase(linea) && !/^(elif|else)$/.test(linea.codigo[0].texto)) {
      bloques.push({ sangria, nivel: abre.nivel + 1, tipo: abre.tipo, lineas: 0, supuesto: true });
      linea.dudosa = true;
    } else {
      while (bloques.length > 1 && bloque().sangria > sangria) {
        const [fuera, suyo] = bloques.slice(-2).map((b) => b.sangria);
        if (sangria > fuera && sangria - fuera >= suyo - sangria) break; // Entre dos niveles: el más cercano.
        bloques.pop();
      }
      while (bloque().supuesto && sangria <= bloque().sangria && sale(bloque(), linea)) {
        const { tipo } = bloques.pop();
        if (/^(elif|else)$/.test(linea.codigo[0].texto) && /^(el)?if$/.test(tipo)) break;
      }
    }
    bloque().lineas++;
    linea.tipo = bloque().tipo;
    return bloque().nivel;
  }

  /** Un comentario va con lo que tiene debajo, salvo que esté escrito a la altura de lo de arriba. */
  function deComentarios(bloques, previo, siguiente) {
    const [bajo, alto] = [Math.min(previo.nivel, siguiente.nivel), Math.max(previo.nivel, siguiente.nivel)];
    for (const c of comentarios) {
      const suyos = bloques.filter((b) => b.nivel >= bajo && b.nivel <= alto && b.sangria <= c.sangria).map((b) => b.nivel);
      c.nivel = c.sangria === siguiente.sangria || !suyos.length ? (c.sangria === siguiente.sangria ? siguiente.nivel : bajo) : Math.max(...suyos);
    }
    comentarios = [];
  }

  for (const [i, linea] of lineas.entries()) {
    const { codigo } = linea;
    if (!codigo.length) {
      if (linea.trozos.length) comentarios.push(linea);
      else linea.nivel = 0; // Solo una "\".
      continue;
    }
    const [primero] = codigo;
    const cierra = primero.clase === "signo" && CIERRES.has(primero.texto);
    if (abiertos.length > marco().prof && esDeClase(linea) && cabecera(codigo)[0] !== "enum") return abiertos[0];
    const antes = [...marco().bloques];
    const eraDentro = abiertos.length > marco().prof;
    const abria = Boolean(marco().abre);
    if (marcos.length > 1 && abiertos.length === marco().prof && (cierra || primero.texto === ",")) marcos.pop();
    if (abiertos.length === marco().prof && !previa?.sigue) {
      linea.instruccion = true;
      marco().inicio = linea;
      linea.nivel = deInstruccion(linea);
    } else linea.nivel = cierra && abiertos.length ? abiertos.at(-1).linea.nivel : dentro();

    if (comentarios.length) {
      if (eraDentro) for (const c of comentarios.splice(0)) c.nivel = dentro();
      else {
        const siguiente = { sangria: linea.sangria, nivel: linea.nivel };
        deComentarios(antes, abria && linea.nivel > previa.nivel ? siguiente : { nivel: antes.at(-1).nivel }, siguiente);
      }
    }

    const acaba = codigo.at(-1).texto === ":" && codigo.at(-1).clase === "signo";
    for (const t of codigo) {
      if (t.clase === "nombre" && t.texto === "func" && t.reservada && abiertos.length) abiertos.at(-1).func = true;
      if (t.clase !== "signo") continue;
      if (CIERRE[t.texto]) abiertos.push({ signo: t.texto, linea, numero: t.numero });
      else if (CIERRES.has(t.texto)) {
        const abierto = abiertos.pop();
        if (!abierto || CIERRE[abierto.signo] !== t.texto) return abierto ?? { signo: t.texto, numero: t.numero, sobra: true };
        while (marcos.length > 1 && abiertos.length < marco().prof) marcos.pop();
      } else if (t.texto === ",") {
        if (marcos.length > 1 && abiertos.length === marco().prof && !acaba) marcos.pop();
        if (abiertos.length) abiertos.at(-1).func = false;
      }
    }

    // Lo que viene detrás, ¿va un nivel más adentro?
    const { inicio } = marco();
    if (acaba && abiertos.length > marco().prof) {
      if (abiertos.at(-1).func) {
        marcos.push({ prof: abiertos.length, bloques: [{ sangria: inicio.sangria, nivel: linea.nivel, tipo: "func", lineas: 0 }],
          abre: { sangria: inicio.sangria, nivel: linea.nivel, tipo: "func" } });
      }
    } else if (abiertos.length === marco().prof && !linea.sigue) {
      const [que] = cabecera(inicio.codigo);
      const siguiente = lineas.slice(i + 1).find((l) => l.codigo.length);
      // Si solo faltan los dos puntos, lo de dentro sigue siendo de dentro.
      const olvidados = inicio === linea && (ABREN.has(que) || codigo.some((t) => t.reservada && t.texto === "func")) && !codigo.some((t) => t.texto === ":") && siguiente?.sangria > linea.sangria;
      if (acaba || olvidados) marco().abre = { sangria: inicio.sangria, nivel: inicio.nivel, tipo: ABREN.has(que) || que === "var" ? que : /^[gs]et$/.test(que) ? "func" : "patron" };
    }
    linea.abre = Boolean(marco().abre);
    previa = linea;
  }
  if (abiertos.length) return abiertos[0];
  if (previa) deComentarios(marcos[0].bloques, { nivel: bloque().nivel }, { sangria: marcos[0].bloques[0].sangria, nivel: 0 });
  else for (const c of comentarios) c.nivel = 0;
  return null;
}

/** Cuántas líneas en blanco lleva cada una delante: una, al menos, entre funciones, y nunca más de dos. */
function espaciar(lineas) {
  let previa = null; // La última con código.
  for (const [i, linea] of lineas.entries()) {
    const [encima] = lineas.slice(i ? i - 1 : lineas.length); // Al empezar un bloque, ninguna.
    linea.vacias = !i || encima.abre && linea.nivel > encima.nivel ? 0 : Math.min(linea.vacias, linea.nivel ? 1 : 2);
    if (!linea.codigo.length) continue;
    if (previa && linea.instruccion && linea.tipo === "class" && !previa.abre) {
      const esFuncion = (l) => cabecera(l.codigo)[0] === "func";
      const trasBloque = previa.nivel > linea.nivel && /^(func|class)$/.test(previa.dueno);
      if (trasBloque || esFuncion(linea) && !esFuncion(previa.inicio) && !previa.soloAnotacion) {
        let j = i; // Con los comentarios que lleva encima.
        while (!lineas[j].vacias && !lineas[j - 1].codigo.length && lineas[j - 1].nivel === linea.nivel) j--;
        lineas[j].vacias ||= 1;
      }
    }
    if (linea.instruccion && linea.tipo === "class") {
      linea.dueno = cabecera(linea.codigo)[0];
      linea.inicio = linea;
      linea.soloAnotacion = !linea.dueno;
      if (linea.soloAnotacion && previa && !previa.soloAnotacion) { // "@rpc" en su propia línea: es de la función de debajo.
        const debajo = lineas.slice(i + 1).find((l) => l.codigo.length && cabecera(l.codigo)[0]);
        if (debajo && cabecera(debajo.codigo)[0] === "func" && !previa.abre) linea.vacias ||= 1;
      }
    } else if (previa) {
      linea.dueno = previa.dueno;
      linea.inicio = previa.inicio;
    }
    previa = linea;
  }
}

const seguidos = (lineas) => lineas.flatMap((l) => [...l.trozos.map((t) => t.texto), ...(l.sigue ? ["\\"] : [])]);

/**
 * Ordena un script entero.
 * @returns {{ codigo: string, dudas: number[], fallo?: { linea: number, texto: string } }} `dudas` son las líneas (desde 0) que no tenían
 *   sangría y se han metido en su bloque. Con `fallo`, el código vuelve como estaba.
 */
export function ordenar(codigo) {
  const { lineas, fallo } = leer(codigo);
  if (fallo) return { codigo, dudas: [], fallo };
  for (const l of lineas) l.codigo = l.trozos.filter((t) => t.clase !== "comentario");
  const suelto = nivelar(lineas);
  if (suelto) return { codigo, dudas: [], fallo: { linea: suelto.numero, texto: `${suelto.sobra ? "Sobra" : "Falta cerrar"} «${suelto.signo}»` } };
  espaciar(lineas);

  // Los que vienen del PC llevan tabuladores: se respetan si son mayoría.
  const conTab = (codigo.match(/^\t/gm) ?? []).length;
  const unidad = conTab > (codigo.match(/^ {2}/gm) ?? []).length ? "\t" : "    ";
  const dudas = [];
  let nuevo = "";
  for (const l of lineas) {
    nuevo += "\n".repeat(l.vacias);
    if (l.dudosa) dudas.push(nuevo.split("\n").length - 1);
    nuevo += `${unidad.repeat(l.nivel)}${escribir(l.trozos)}${l.sigue ? `${l.trozos.length ? " " : ""}\\` : ""}\n`;
  }
  // Lo escrito tiene que ser lo mismo, trozo a trozo.
  const igual = leer(nuevo).lineas;
  if (!igual || seguidos(igual).join("\n") !== seguidos(lineas).join("\n")) return { codigo, dudas: [], fallo: { linea: 0, texto: "No sé ordenar este script" } };
  return { codigo: nuevo, dudas };
}
