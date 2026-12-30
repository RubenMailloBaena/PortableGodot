// Operaciones con uno o varios nodos a la vez: moverlos, duplicarlos, borrarlos, copiarlos a otra escena y hacer una escena con uno.
import { conRutas, destinosEn } from "./animaciones.js";
import { abrirEscena, cargadasCon, original } from "./archivos.js";
import { hereda } from "./clases.js";
import { aplicarAjuste, escribirRect, tienePosicion } from "./control.js";
import { anadir, buscarRuta, CANDADO, contiene, crearNodo, duplicar, padreDe, quitar, recorrer, rutaDe } from "./escena.js";
import { escribirParte, seEntiende } from "./espacio.js";
import { esModelo } from "./modelos.js";
import { esFijo } from "./por_dentro.js";
import { heredado, ordenar } from "./propiedades.js";
import { centrar, conSuSitio } from "./sitio.js";
import { escribirTscn } from "./tscn.js";

/** De unos nodos, los que se pueden cambiar de sitio, en el orden del árbol. Los que están dentro de otro de ellos ya van con él. */
export function sueltos(raiz, nodos) {
  const lista = [];
  const visitar = (n) => {
    if (n !== raiz && nodos.includes(n) && !esFijo(n)) lista.push(n);
    else n.hijos.forEach(visitar);
  };
  visitar(raiz);
  return lista;
}

/** Los mete dentro de otro nodo. En la escena se quedan donde estaban. */
export function meter(raiz, nodos, destino) {
  conRutas(raiz, () => conSuSitio(raiz, nodos, () => {
    for (const n of nodos) {
      quitar(raiz, n);
      anadir(destino, n);
    }
  }));
}

/** Los mete en un nodo nuevo, que ocupa el sitio del primero, y lo devuelve. En la escena se quedan donde estaban. */
export function agrupar(raiz, nodos, nombre) {
  const [primero] = nodos;
  let padre = padreDe(raiz, primero);
  while (!nodos.every((n) => contiene(padre, n))) padre = padreDe(raiz, padre);
  const hay = (clase) => nodos.some((n) => hereda(n.tipo, clase));
  // Un Node cortaría la cadena: solo si no hay nada que colocar, o si hay cosas de 2D y de 3D.
  const grupo = crearNodo(hay("CanvasItem") === hay("Node3D") ? "Node" : hay("Node3D") ? "Node3D" : "Node2D", nombre);
  const sitio = Math.max(padre.hijos.findIndex((h) => contiene(h, primero)), padre.hijos.filter((h) => h.dentro).length); // Los de un modelo van delante.
  anadir(padre, grupo, sitio);
  meter(raiz, nodos, grupo);
  if (grupo.tipo === "Node2D" && hay("Control")) {
    if (hereda(padre.tipo, "Container")) {
      // Los colocaba su contenedor: uno igual, si es de los que ordenan, o uno que solo les da su sitio.
      grupo.tipo = /^([HV]?Box|Grid|[HV]?Flow)Container$/.test(padre.tipo) ? padre.tipo : "MarginContainer";
      if (grupo.tipo === padre.tipo) {
        for (const [clave, valor] of Object.entries({ ...padre.base, ...padre.props })) {
          if (/^(columns|vertical|alignment|theme_override_constants\/.*)$/.test(clave)) grupo.props[clave] = valor;
        }
      }
    } else {
      // Mide lo mismo que su padre, para que las anclas de los de dentro sigan valiendo, y deja pasar los toques.
      grupo.tipo = "Control";
      aplicarAjuste(grupo, "15", hereda(padre.tipo, "Control"));
      grupo.props.mouse_filter = "2";
    }
  } else if (grupo.tipo !== "Node") centrar(grupo);
  if (hereda(grupo.tipo, "CanvasItem") && (padre.props.y_sort_enabled ?? padre.base?.y_sort_enabled) === "true") grupo.props.y_sort_enabled = "true";
  ordenar(grupo);
  return grupo;
}

/** Los duplica y devuelve las copias, que van detrás del último de cada padre. */
export function duplicarVarios(raiz, nodos) {
  const ultimo = new Map(nodos.map((n) => [padreDe(raiz, n), n]));
  return nodos.map((n) => {
    const copia = duplicar(raiz, n);
    const padre = quitar(raiz, copia);
    padre.hijos.splice(padre.hijos.indexOf(ultimo.get(padre)) + 1, 0, copia);
    ultimo.set(padre, copia);
    return copia;
  });
}

/** Los borra y devuelve el padre del primero. */
export function borrarVarios(raiz, nodos) {
  const padre = padreDe(raiz, nodos[0]);
  conRutas(raiz, () => { for (const n of nodos) quitar(raiz, n); });
  return padre;
}

// ---------- Copiar y pegar ----------

let copiado = null; // { escena, texto: cómo era entera al copiar, rutas: las de los nodos }

export const hayCopiado = () => Boolean(copiado);
export const olvidarCopiado = () => { copiado = null; };

/** Lo que se copiaría de unos nodos marcados: la raíz también vale, pero sola. */
export function copiables(raiz, nodos) {
  const lista = sueltos(raiz, nodos);
  return lista.length || !nodos.includes(raiz) ? lista : [raiz];
}

export function copiar(escena, raiz, nodos) {
  copiado = { escena, texto: escribirTscn(raiz), rutas: nodos.map((n) => rutaDe(raiz, n)) };
}

const archivosEn = (texto) => [...texto.matchAll(/^\[ext_resource .*? path="res:\/\/([^"]+)"/gm)].map(([, ruta]) => ruta);

/** Pega lo copiado dentro de un nodo. Falla, sin cambiar nada, si no puede ir ahí.
 *  @returns {{ nodos: object[], perdidas: string[] }} lo pegado, y los que apuntaban a algo que aquí no está */
export function pegar(archivos, escena, raiz, destino) {
  const otra = abrirEscena(archivos, copiado.escena, copiado.texto);
  const nodos = copiado.rutas.map((r) => buscarRuta(otra, r));
  for (const ruta of new Set(nodos.flatMap((n) => archivosEn(escribirTscn(n))))) {
    if (!(ruta in archivos)) throw new Error(`Usa ${ruta}, que ya no está en el proyecto. Vuelve a copiarlo.`);
    if (/\.(tscn|tres)$/.test(ruta) && cargadasCon(archivos, ruta).has(escena)) {
      throw new Error(ruta === escena ? `Lleva ${ruta}, que es esta misma escena.` : `Lleva ${ruta}, que usa esta escena: se contendrían la una a la otra.`);
    }
  }
  const suyos = new Set(nodos.flatMap((n) => [...recorrer(n)].map((r) => r.nodo)));
  // Lo que se queda allí: si es esta misma escena, lo que apuntaba a eso sigue apuntando a lo mismo.
  const equivale = new Map([...recorrer(otra)].map((r) => r.nodo).filter((n) => !suyos.has(n))
    .map((n) => [n, copiado.escena === escena ? buscarRuta(raiz, rutaDe(otra, n)) : null]));
  const juntas = { ...crearNodo("Node", ""), hijos: [otra, raiz] };
  const perdidas = conRutas(juntas, () => {
    for (const n of nodos) {
      if (n !== otra) quitar(otra, n);
      anadir(destino, n);
    }
    juntas.hijos = [raiz];
  }, equivale);
  for (const n of suyos) {
    delete n.uid;
    delete n.otros?.unique_id; // Godot le dará otro.
    const antes = n.conexiones ?? [];
    n.conexiones = antes.map((c) => ({ ...c, hacia: equivale.has(c.hacia) ? equivale.get(c.hacia) : c.hacia })).filter((c) => c.hacia);
    if (n.conexiones.length < antes.length) perdidas.push(n.nombre);
  }
  return { nodos, perdidas: [...new Set(perdidas)] };
}

// ---------- Guardar como escena ----------

/** Por qué un nodo no se puede guardar como escena, o null. */
export const porQueNoEscena = (raiz, nodo) => (nodo === raiz ? "Elige antes un nodo que esté dentro de otro"
  : esFijo(nodo) ? `Es de dentro de ${nodo.dentro}`
    : nodo.instancia && !esModelo(nodo.instancia) ? `${nodo.nombre} ya es una copia de ${nodo.instancia}` : null);

const LUGAR = { Node2D: ["position", "rotation"], Control: ["offset_left", "offset_top", "offset_right", "offset_bottom"], Node3D: ["transform"] };

/** Hace una escena nueva con un nodo y lo que lleva dentro, y en su sitio deja una copia de ella.
 *  @returns {{ copia: object, avisos: string[] }} la copia, y lo que deja de funcionar */
export function guardarComoEscena(archivos, raiz, nodo, ruta) {
  const dentro = new Set([...recorrer(nodo)].map((r) => r.nodo));
  const padre = padreDe(raiz, nodo);
  const copia = { ...crearNodo(nodo.tipo, nodo.nombre), instancia: ruta };
  const avisos = [];

  // Las rutas no cambian, porque el árbol del juego es el mismo. Pero una variable que guarda un nodo de fuera solo la puede tener la copia.
  const haciaFuera = (n) => destinosEn(raiz, n).filter(({ destinos }) => destinos.some((d) => d && !dentro.has(d.nodo))).map((a) => a.clave);
  const pasar = (clave) => {
    if (!(clave in nodo.props)) return;
    copia.props[clave] = nodo.props[clave];
    delete nodo.props[clave];
  };
  for (const n of dentro) {
    const claves = haciaFuera(n);
    if (n === nodo) claves.forEach(pasar);
    else if (claves.length) avisos.push(`${n.nombre} apunta a algo de fuera (${claves.join(", ")}): puede quedarse vacío.`);
    if (n !== nodo && n.props.unique_name_in_owner === "true") avisos.push(`%${n.nombre} ya solo se puede usar en los scripts de ${ruta}.`);
  }
  pasar("unique_name_in_owner");
  pasar(CANDADO);
  const { unique_id, node_paths } = nodo.otros ?? {};
  copia.otros = { ...(unique_id && { unique_id }), ...(node_paths && { node_paths }) };
  if (unique_id) delete nodo.otros.unique_id;

  // Señales: entre lo de dentro y lo de fuera solo pueden quedar las del propio nodo.
  const seVa = (de, { senal, hacia }) => avisos.push(`Se pierde la conexión de ${senal}, de ${de.nombre} a ${hacia.nombre}: conéctala por código o pásala por ${nodo.nombre}.`);
  for (const { nodo: n } of recorrer(raiz)) {
    if (!n.conexiones) continue;
    const fuera = (c) => !dentro.has(c.hacia);
    if (n === nodo) copia.conexiones = n.conexiones.filter(fuera);
    else if (dentro.has(n)) n.conexiones.filter(fuera).forEach((c) => seVa(n, c));
    else n.conexiones.filter((c) => !fuera(c) && c.hacia !== nodo).forEach((c) => seVa(n, c));
    n.conexiones = dentro.has(n) ? n.conexiones.filter((c) => !fuera(c))
      : n.conexiones.filter((c) => fuera(c) || c.hacia === nodo).map((c) => (c.hacia === nodo ? { ...c, hacia: copia } : c));
  }

  // La escena queda en su origen, y la copia, donde estaba el nodo.
  const clase = Object.keys(LUGAR).find((c) => hereda(nodo.tipo, c));
  const mueve = clase === "Node3D" ? seEntiende(nodo, "rotation") : clase === "Control" ? tienePosicion(nodo) && !hereda(padre.tipo, "Container") : Boolean(clase);
  const lugar = mueve ? LUGAR[clase].map((c) => [c, nodo.props[c] ?? (clase === "Node3D" ? nodo.base?.[c] : heredado(nodo, c))]) : [];
  if (mueve && clase === "Node2D") for (const c of LUGAR[clase]) delete nodo.props[c];
  if (mueve && clase === "Control") escribirRect(nodo, "position", [0, 0]);
  if (mueve && clase === "Node3D") for (const c of ["position", "rotation"]) escribirParte(nodo, c, "Vector3(0, 0, 0)");
  ordenar(nodo);

  archivos[ruta] = escribirTscn(nodo);
  const { base, guion, grupos } = original(archivos, ruta);
  Object.assign(copia, { base, guion, grupos });
  for (const [clave, valor] of lugar) if (valor !== undefined && valor !== heredado(copia, clave)) copia.props[clave] = valor;
  ordenar(copia);
  padre.hijos[padre.hijos.indexOf(nodo)] = copia;
  return { copia, avisos };
}
