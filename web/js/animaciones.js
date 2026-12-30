// Las animaciones de un AnimationPlayer: leerlas, cambiarlas y que sigan a los nodos si cambian de nombre o de sitio.
//
// Un AnimationPlayer tiene una biblioteca (AnimationLibrary) con sus animaciones (Animation), y cada una, pistas.
// Aquí una animación es { duracion, repeticion, paso, pistas } y una pista
//   { tipo, ruta, interpolacion, modo, claves: [{ tiempo, transicion, valor }], campos }
// La ruta es la del nodo y su propiedad ("Nave:position"). `campos` es la pista tal como estaba escrita. Las que
// aquí no se editan (curvas de Bézier, otras animaciones) tienen `claves: null` y se conservan.
// En las que llaman a funciones ("method") y en las que suenan ("audio"), la ruta es solo la del nodo, y el valor de cada
// clave lo leen `leerLlamada` y `leerClip`.

import { contiene, padreDe, recorrer, rutaDe } from "./escena.js";
import { comillas, sinComillas } from "./tscn.js";
import { conMarcas, escribirFloat, leerValor, partir, partirDiccionario, sinMarcas, T } from "./valores.js";

const PASO_DE_GODOT = 1 / 30;
export const PASO = 0.05; // Segundos. El de una animación nueva: con el dedo, uno más fino no se nota.
const [CONTINUO, DISCRETO] = [0, 1];
const [CERCANA, LINEAL] = [0, 1]; // Interpolación.
const ACELERA_Y_FRENA = -2;

/** Pistas de un nodo 3D, más compactas: propiedad que cambian y números de cada clave. */
const EN_3D = { position_3d: ["position", "Vector3", 3], rotation_3d: ["rotation", "Quaternion", 4], scale_3d: ["scale", "Vector3", 3] };

/** Las pistas en las que pasa algo en un momento: dónde guarda cada una lo de sus claves. */
const EN_SUCESOS = { method: "values", audio: "clips" };
export const esSuceso = (pista) => pista.tipo in EN_SUCESOS;

// Como Godot, que solo calcula lo de en medio en estos tipos.
const INTERPOLABLES = [T.FLOAT, T.VECTOR2, T.RECT2, T.VECTOR3, T.VECTOR4, T.COLOR];

const numero = (n) => String(Number(n.toPrecision(9))); // Bastan para los números de 32 bits de Godot.
const numeros = (texto) => partir(texto).map(Number);

// ---------- Bibliotecas ----------

/** Las bibliotecas de un AnimationPlayer: [nombre, recurso]. Las animaciones de la app van en la que no tiene nombre. */
function bibliotecasDe(jugador) {
  const lista = Object.entries(jugador.props).filter(([clave, valor]) => clave.startsWith("libraries/") && valor.props)
    .map(([clave, valor]) => [clave.slice("libraries/".length), valor]);
  if (jugador.props.libraries) { // Así lo escribían las versiones anteriores de Godot.
    const { texto, recursos } = conMarcas(jugador.props.libraries);
    for (const [nombre, valor] of Object.entries(partirDiccionario(texto))) lista.push([nombre, sinMarcas(valor, recursos)]);
  }
  return lista;
}

function contenidoDe(biblioteca) {
  if (!biblioteca?.props._data) return [];
  const { texto, recursos } = conMarcas(biblioteca.props._data);
  return Object.entries(partirDiccionario(texto)).map(([nombre, valor]) => ({ nombre, recurso: sinMarcas(valor, recursos) }));
}

const propia = (jugador) => bibliotecasDe(jugador).find(([nombre]) => !nombre)?.[1];

/** Las animaciones de un AnimationPlayer: [{ nombre, recurso }], por orden alfabético. */
export const animacionesDe = (jugador) => contenidoDe(propia(jugador));

export function guardarAnimaciones(jugador, lista) {
  const biblioteca = propia(jugador) ?? (jugador.props["libraries/"] = { tipo: "AnimationLibrary", props: {} });
  if (!lista.length) {
    delete biblioteca.props._data;
    return;
  }
  const orden = lista.toSorted((a, b) => (a.nombre < b.nombre ? -1 : 1));
  biblioteca.props._data = [
    ...orden.flatMap(({ nombre, recurso }, i) => [`${i ? ",\n" : "{\n"}&${comillas(nombre)}: `, recurso]), "\n}"];
}

export const animacionNueva = () => ({ tipo: "Animation", props: { step: String(PASO) } });

// ---------- Una animación ----------

function leerPista(campos) {
  const tipo = JSON.parse(campos.type);
  const pista = {
    tipo, campos, ruta: leerValor(T.NODE_PATH, campos.path) ?? "",
    interpolacion: Number(campos.interp ?? LINEAL), modo: CONTINUO, claves: null,
  };
  if (tipo === "value") {
    const { texto, recursos } = conMarcas(campos.keys);
    const { times, transitions, update, values } = partirDiccionario(texto);
    const transiciones = numeros(transitions);
    const valores = partir(values);
    pista.modo = Number(update);
    pista.claves = numeros(times).map((tiempo, i) => ({ tiempo, transicion: transiciones[i], valor: sinMarcas(valores[i], recursos) }));
  } else if (EN_SUCESOS[tipo]) {
    const { texto, recursos } = conMarcas(campos.keys);
    const suyo = partirDiccionario(texto);
    const transiciones = suyo.transitions ? numeros(suyo.transitions) : [];
    const valores = partir(suyo[EN_SUCESOS[tipo]]);
    pista.claves = numeros(suyo.times).map((tiempo, i) => ({ tiempo, transicion: transiciones[i] ?? 1, valor: sinMarcas(valores[i], recursos) }));
  } else if (EN_3D[tipo] && !campos.compressed_track) {
    const [, clase, cuantos] = EN_3D[tipo];
    const todos = numeros(campos.keys);
    pista.claves = [];
    for (let i = 0; i < todos.length; i += cuantos + 2) {
      pista.claves.push({ tiempo: todos[i], transicion: todos[i + 1], valor: `${clase}(${todos.slice(i + 2, i + 2 + cuantos).join(", ")})` });
    }
  }
  return pista;
}

function escribirClaves({ tipo, modo, claves }) {
  const lista = (valores) => `PackedFloat32Array(${valores.map(numero).join(", ")})`;
  if (EN_3D[tipo]) return lista(claves.flatMap((c) => [c.tiempo, c.transicion, ...numeros(c.valor)]));
  const recursos = [];
  const valores = claves.map(({ valor }) => (typeof valor === "string" ? valor
    : [valor].flat().map((t) => (typeof t === "string" ? t : `\u0001${recursos.push(t) - 1}\u0001`)).join("")));
  const tiempos = `"times": ${lista(claves.map((c) => c.tiempo))}`;
  if (tipo === "audio") return sinMarcas(`{\n"clips": [${valores.join(", ")}],\n${tiempos}\n}`, recursos);
  const transiciones = `"transitions": ${lista(claves.map((c) => c.transicion))}`;
  if (tipo === "method") return sinMarcas(`{\n${tiempos},\n${transiciones},\n"values": [${valores.join(", ")}]\n}`, recursos);
  return sinMarcas(`{\n${tiempos},\n${transiciones},\n`
    + `"update": ${modo},\n"values": [${valores.join(", ")}]\n}`, recursos);
}

export function leerAnimacion({ props }) {
  const pistas = [];
  for (const [clave, valor] of Object.entries(props)) {
    const [, i, campo] = clave.match(/^tracks\/(\d+)\/(\w+)$/) ?? [];
    if (campo) (pistas[i] ??= {})[campo] = valor;
  }
  return {
    duracion: Number(props.length ?? 1),
    repeticion: Number(props.loop_mode ?? 0),
    paso: Number(props.step ?? PASO_DE_GODOT),
    pistas: pistas.map(leerPista),
  };
}

export function escribirAnimacion(recurso, { duracion, repeticion, paso, pistas }) {
  const { resource_name: nombre, length, loop_mode: _, step, ...resto } = recurso.props;
  const props = {};
  if (nombre) props.resource_name = nombre;
  if (duracion !== 1) props.length = escribirFloat(duracion);
  if (repeticion) props.loop_mode = String(repeticion);
  if (Math.abs(paso - PASO_DE_GODOT) > 1e-6) props.step = numero(paso);
  for (const [clave, valor] of Object.entries(resto)) if (!clave.startsWith("tracks/")) props[clave] = valor;
  for (const [i, pista] of pistas.entries()) {
    const campos = { ...pista.campos, path: `NodePath(${comillas(pista.ruta)})` };
    if (pista.claves) Object.assign(campos, { interp: String(pista.interpolacion), keys: escribirClaves(pista) });
    for (const [campo, valor] of Object.entries(campos)) props[`tracks/${i}/${campo}`] = valor;
  }
  recurso.props = props;
}

// ---------- Pistas y claves ----------

/** Propiedad que cambia una pista: "position", "mesh:material:albedo_color"... */
export const propiedadDe = (pista) => EN_3D[pista.tipo]?.[0] ?? pista.ruta.split(":").slice(1).join(":");

const MISMO = 1e-4; // Segundos.
export const claveEn = (pista, tiempo) => pista?.claves?.find((c) => Math.abs(c.tiempo - tiempo) < MISMO);

/** La última clave que ya ha pasado o, si no la hay, la primera. */
export const claveAntes = (pista, tiempo) =>
  pista?.claves?.findLast((c) => c.tiempo <= tiempo + MISMO) ?? pista?.claves?.[0];

export const pistaDe = ({ pistas }, ruta, propiedad) =>
  pistas.find((p) => p.claves && propiedadDe(p) === propiedad && p.ruta.split(":")[0] === ruta);

/** Giros en radianes, como los de un nodo 3D (en orden YXZ) → cuaternión. Como Quaternion::from_euler. */
function cuaternion([x, y, z]) {
  const [sx, sy, sz] = [x, y, z].map((n) => Math.sin(n / 2));
  const [cx, cy, cz] = [x, y, z].map((n) => Math.cos(n / 2));
  return [sy * cx * sz + cy * sx * cz, sy * cx * cz - cy * sx * sz, cy * cx * sz - sy * sx * cz, sy * sx * sz + cy * cx * cz];
}

export const ESTILOS = [["lineal", "Lineal"], ["suave", "Suave: acelera y frena"], ["golpe", "De golpe"]];

/** Cómo pasa de una clave a otra. null: de una forma que solo se puede elegir en el PC. */
export function estiloDe({ interpolacion, modo, claves }) {
  if (interpolacion === CERCANA || modo === DISCRETO) return "golpe";
  if (interpolacion !== LINEAL || modo !== CONTINUO) return null;
  if (claves.every((c) => c.transicion === 1)) return "lineal";
  return claves.every((c) => c.transicion === ACELERA_Y_FRENA) ? "suave" : null;
}

export function ponerEstilo(pista, estilo) {
  pista.interpolacion = estilo === "golpe" ? CERCANA : LINEAL;
  if (estilo === "golpe") return;
  pista.modo = CONTINUO;
  for (const c of pista.claves) c.transicion = estilo === "suave" ? ACELERA_Y_FRENA : 1;
}

/** ¿Hay valores intermedios entre dos como este? */
export const seInterpola = (tipo) => INTERPOLABLES.includes(tipo) || tipo === T.INT;

/** Pone una clave, en una pista nueva si hace falta.
 *  @param {string} inicial el valor en la escena. Una pista nueva empieza por él: con una sola clave no
 *    se movería nada. */
export function ponerClave(animacion, ruta, propiedad, tipo, valor, tiempo, inicial) {
  let pista = pistaDe(animacion, ruta, propiedad);
  if (!pista) {
    pista = {
      tipo: "value", ruta: `${ruta}:${propiedad}`, interpolacion: LINEAL, modo: INTERPOLABLES.includes(tipo) ? CONTINUO : DISCRETO, claves: [],
      campos: { type: '"value"', imported: "false", enabled: "true", path: "", interp: "", loop_wrap: "true", keys: "" },
    };
    if (tiempo > MISMO && inicial !== undefined) pista.claves.push({ tiempo: 0, transicion: 1, valor: inicial });
    animacion.pistas.push(pista);
  }
  if (pista.tipo === "rotation_3d") valor = `Quaternion(${cuaternion(leerValor(T.VECTOR3, valor)).map(numero).join(", ")})`;
  const actual = claveEn(pista, tiempo);
  if (actual) actual.valor = valor;
  else pista.claves.push({ tiempo, transicion: pista.claves.length && estiloDe(pista) === "suave" ? ACELERA_Y_FRENA : 1, valor });
  pista.claves.sort((a, b) => a.tiempo - b.tiempo);
}

// ---------- Funciones y sonidos ----------

/** Lo que hay en una clave de una pista de funciones: { metodo, datos: valores ya escritos }. */
export function leerLlamada(valor) {
  const { texto, recursos } = conMarcas(valor);
  const { method, args } = partirDiccionario(texto);
  return { metodo: leerValor(T.STRING_NAME, method) ?? "", datos: partir(args ?? "[]").map((d) => sinMarcas(d, recursos)) };
}

export function escribirLlamada({ metodo, datos }) {
  const { texto, recursos } = conMarcas(datos.flatMap((d, i) => [i ? ", " : "", d].flat()));
  return sinMarcas(`{\n"args": [${texto}],\n"method": &${comillas(metodo)}\n}`, recursos);
}

/** Lo que hay en una clave de una pista de sonido: { sonido: recurso o null, inicio, fin }. Los segundos que se quitan de cada lado. */
export function leerClip(valor) {
  const { texto, recursos } = conMarcas(valor);
  const { stream, start_offset: inicio, end_offset: fin } = partirDiccionario(texto);
  const sonido = sinMarcas(stream ?? "null", recursos);
  return { sonido: sonido === "null" ? null : sonido, inicio: Number(inicio ?? 0), fin: Number(fin ?? 0) };
}

export const escribirClip = ({ sonido, inicio, fin }) =>
  [`{\n"end_offset": ${escribirFloat(fin)},\n"start_offset": ${escribirFloat(inicio)},\n"stream": `, sonido ?? "null", "\n}"];

/** Pone una clave en la pista de funciones o de sonido de un nodo, y devuelve el número de la pista. Si ahí ya hay otra clave, va en una
 *  pista más: así pueden pasar dos cosas a la vez. */
export function ponerSuceso({ pistas }, tipo, ruta, valor, tiempo) {
  let pista = pistas.find((p) => p.tipo === tipo && p.ruta === ruta && !claveEn(p, tiempo));
  if (!pista) {
    pista = { tipo, ruta, interpolacion: LINEAL, modo: CONTINUO, claves: [],
      campos: { type: `"${tipo}"`, imported: "false", enabled: "true", path: "", interp: "", loop_wrap: "true", keys: "", ...(tipo === "audio" && { use_blend: "true" }) } };
    pistas.push(pista);
  }
  pista.claves.push({ tiempo, transicion: 1, valor });
  pista.claves.sort((a, b) => a.tiempo - b.tiempo);
  return pistas.indexOf(pista);
}

/** Cambia una clave de sitio. Si ya había otra, la sustituye. */
export function moverClave(pista, clave, tiempo) {
  pista.claves = pista.claves.filter((c) => c === clave || Math.abs(c.tiempo - tiempo) >= MISMO);
  clave.tiempo = tiempo;
  pista.claves.sort((a, b) => a.tiempo - b.tiempo);
}

// ---------- Rutas de los nodos ----------

/** Sigue una ruta desde un nodo hasta donde se pueda: { nodo, resto }. `resto` es lo que queda por encontrar. */
function seguir(raiz, nodo, ruta) {
  const partes = ruta.split("/").filter((p) => p && p !== ".");
  while (partes.length) {
    const otro = partes[0] === ".." ? padreDe(raiz, nodo) : nodo.hijos.find((h) => h.nombre === partes[0]);
    if (!otro) break;
    nodo = otro;
    partes.shift();
  }
  return { nodo, resto: partes.join("/") };
}

/** Nodo desde el que un AnimationPlayer cuenta las rutas. */
export function baseDe(raiz, jugador) {
  const { nodo, resto } = seguir(raiz, jugador, leerValor(T.NODE_PATH, jugador.props.root_node) ?? "..");
  return resto ? null : nodo;
}

export function rutaEntre(raiz, desde, hacia) {
  const [a, b] = [desde, hacia].map((n) => rutaDe(raiz, n));
  let iguales = 0;
  while (iguales < a.length && iguales < b.length && a[iguales] === b[iguales]) iguales++;
  return [...a.slice(iguales).map(() => ".."), ...b.slice(iguales)].join("/") || ".";
}

/** A qué apunta la ruta de una pista: { nodo, resto }, o null si no se encuentra. Lo que hay dentro de una
 *  copia de otra escena no se ve desde aquí: es el `resto`. */
export function destinoDe(raiz, jugador, ruta) {
  const base = baseDe(raiz, jugador);
  return base && buscarDesde(raiz, base, ruta.replace(/^(?=:|$)/, "."));
}

const RUTA = /NodePath\("((?:[^"\\]|\\.)*)"\)/g;

/** El nodo al que apunta una ruta contada desde otro: { nodo, resto }, o null. `resto` es lo que hay dentro de una copia. */
export function buscarDesde(raiz, desde, ruta) {
  const nodos = ruta.split(":")[0];
  if (!nodos || /^[/%]/.test(nodos)) return null;
  const hallado = seguir(raiz, desde, nodos);
  return hallado.resto && (!hallado.nodo.instancia || hallado.resto.startsWith("..")) ? null : hallado;
}

/** Las rutas a otros nodos que hay en las propiedades de uno: [{ nodo, clave, destinos }]. Cuentan desde él. */
export function destinosEn(raiz, nodo) {
  const apuntes = [];
  for (const [clave, valor] of Object.entries(nodo.props)) {
    const textos = [valor].flat().filter((t) => typeof t === "string" && t.includes("NodePath("));
    const destinos = textos.flatMap((t) => [...t.matchAll(RUTA)].map(([, ruta]) => buscarDesde(raiz, nodo, sinComillas(`"${ruta}"`))));
    if (destinos.some(Boolean)) apuntes.push({ nodo, clave, destinos });
  }
  return apuntes;
}

/** Devuelve los nombres de los nodos a los que se les ha quedado alguna vacía. */
function corregirPropiedades(raiz, apuntes, ahoraEs) {
  const vacias = [];
  const vivos = new Set([...recorrer(raiz)].map((r) => r.nodo));
  for (const { nodo, clave, destinos } of apuntes) {
    if (!vivos.has(nodo)) continue;
    let i = 0;
    const corregir = (texto) => texto.replace(RUTA, (escrita, dentro) => {
      const antiguo = destinos[i++];
      if (!antiguo) return escrita;
      const destino = { ...antiguo, nodo: ahoraEs(antiguo.nodo) };
      if (!vivos.has(destino.nodo)) {
        vacias.push(nodo.nombre);
        return 'NodePath("")';
      }
      const antes = sinComillas(`"${dentro}"`);
      const ahora = buscarDesde(raiz, nodo, antes);
      if (ahora?.nodo === destino.nodo && ahora.resto === destino.resto) return escrita;
      const ruta = [rutaEntre(raiz, nodo, destino.nodo), destino.resto].filter(Boolean).join("/");
      return `NodePath(${comillas([ruta, ...antes.split(":").slice(1)].join(":"))})`;
    });
    const valor = nodo.props[clave];
    const nuevo = Array.isArray(valor) ? valor.map((t) => (typeof t === "string" ? corregir(t) : t)) : corregir(valor);
    if (nuevo === 'NodePath("")' && !nodo.base?.[clave]) delete nodo.props[clave];
    else nodo.props[clave] = nuevo;
  }
  return vacias;
}

/** Cambia las pistas de las animaciones de una escena, y dice cuántas.
 *  @param {(pista: ReturnType<typeof leerPista>, nodo: object) => boolean} cambiar recibe cada una y el nodo que mueve; dice si la ha cambiado */
export function cambiarPistas(raiz, cambiar) {
  let cuantas = 0;
  for (const { nodo: jugador } of recorrer(raiz)) {
    if (jugador.tipo !== "AnimationPlayer") continue;
    for (const { recurso } of bibliotecasDe(jugador).flatMap(([, b]) => contenidoDe(b))) {
      const animacion = leerAnimacion(recurso);
      const suyas = animacion.pistas.filter((pista) => {
        const destino = destinoDe(raiz, jugador, pista.ruta);
        return destino && !destino.resto && cambiar(pista, destino.nodo);
      }).length;
      if (suyas) escribirAnimacion(recurso, animacion);
      cuantas += suyas;
    }
  }
  return cuantas;
}

/** Hace un cambio en el árbol (renombrar, mover o borrar nodos) y corrige las propiedades y las animaciones, como Godot:
 *  siguen apuntando a los mismos nodos. Lo que apuntaba a uno borrado queda vacío, y sus pistas se quitan.
 *  @param {Map<object, object | null>} [equivale] al pegar en otra escena: qué nodo hace allí de cada uno de los que no vienen. Las
 *    pistas de los que no tienen ninguno se conservan, por si se les da uno con el mismo nombre
 *  @returns {string[]} los nombres de los nodos a los que se les ha quedado algo vacío */
export function conRutas(raiz, cambiar, equivale) {
  const ahoraEs = (nodo) => (equivale?.has(nodo) ? equivale.get(nodo) : nodo);
  const enPropiedades = [...recorrer(raiz)].flatMap(({ nodo }) => destinosEn(raiz, nodo));
  const apuntes = [];
  for (const { nodo: jugador } of recorrer(raiz)) {
    if (jugador.tipo !== "AnimationPlayer") continue;
    for (const { recurso } of bibliotecasDe(jugador).flatMap(([, b]) => contenidoDe(b))) {
      for (const [i, { ruta }] of leerAnimacion(recurso).pistas.entries()) {
        const destino = destinoDe(raiz, jugador, ruta);
        if (destino) apuntes.push({ jugador, recurso, i, ...destino });
      }
    }
  }
  cambiar();
  const vacias = corregirPropiedades(raiz, enPropiedades, ahoraEs); // Antes: una de ellas dice desde dónde cuenta sus rutas un AnimationPlayer.
  for (const recurso of new Set(apuntes.map((a) => a.recurso))) {
    const suyos = apuntes.filter((a) => a.recurso === recurso);
    const { jugador } = suyos[0];
    const base = contiene(raiz, jugador) && baseDe(raiz, jugador);
    if (!base) continue;
    const animacion = leerAnimacion(recurso);
    const antes = animacion.pistas.map((p) => p.ruta).join("\n");
    for (const { i, nodo: antiguo, resto } of suyos) {
      const pista = animacion.pistas[i];
      const nodo = ahoraEs(antiguo);
      if (!contiene(raiz, nodo)) {
        if (equivale) vacias.push(jugador.nombre);
        else pista.sobra = true;
        continue;
      }
      const ruta = [rutaEntre(raiz, base, nodo), resto].filter(Boolean).join("/");
      pista.ruta = [ruta, ...pista.ruta.split(":").slice(1)].join(":");
    }
    animacion.pistas = animacion.pistas.filter((p) => !p.sobra);
    if (animacion.pistas.map((p) => p.ruta).join("\n") !== antes) escribirAnimacion(recurso, animacion);
  }
  return vacias;
}
