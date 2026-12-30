// Dónde va cada pieza del mando: la cruceta y los botones. Solo son cuentas; se dibuja en mando.js y se cambia en colocador.js.
//
// Una pieza es { x, y, t }: su centro y su tamaño, en píxeles. Con el móvil derecho, el hueco es lo que hay debajo del juego; girado, toda la
// pantalla menos la columna de botones de la app, con el juego en medio y las piezas a los lados.
// Se guardan aparte para cada postura, y de forma que valgan en otra pantalla: lo que se mide en partes, de 0 a 1, y girado, desde su borde.

export const LETRAS = ["a", "b", "x", "y", "l", "r"];
const LADO = 210; // Girado, hasta dónde puede llegar el mando por cada lado.
const HUNDE = 5; // Lo que baja un botón al pulsarlo.
const AIRE = 2; // Entre dos piezas.
const MENOR = 40;

/** Entre qué tamaños puede estar una pieza. */
export const tamanos = (clave, { alto }) => (clave === "cruceta" ? [96, Math.min(200, alto - HUNDE)] : [MENOR, Math.min(110, alto - HUNDE)]);

/** Lo que se pone solo, según cuántos botones haya. */
function normales({ ancho, alto, girado }, letras) {
  const n = letras.length;
  const util = alto - HUNDE;
  const poner = (lugares) => Object.fromEntries(letras.map((clave, i) => [clave, lugares[i]]));
  if (girado) {
    const c = Math.min(150, util * 0.42);
    const t = Math.min(n > 2 ? 62 : 72, util / 4);
    const suelo = util - 20;
    const cruceta = { x: c / 2, y: suelo - c / 2, t: c };
    // Una columna, o dos, de abajo arriba. La L queda a la izquierda de la R.
    const lugares = letras.map((_, i) => {
      const [columna, fila] = n > 2 ? [i < 4 ? i % 2 : 1 - (i % 2), Math.floor(i / 2)] : [0, i];
      return { x: ancho - 6 - t / 2 - columna * (t + 8), y: suelo - t / 2 - fila * t * 1.18, t };
    });
    return { cruceta, ...poner(lugares) };
  }
  const c = Math.min(util, ancho * 0.46);
  const cruceta = { x: 4 + c / 2, y: util / 2, t: c };
  const derecha = ancho - 6;
  const libre = derecha - (4 + c + 12);
  const medio = util / 2;
  if (n <= 2) { // En diagonal, como en una consola pequeña.
    const t = Math.min(ancho * 0.21, util * 0.45);
    const [x, d] = [derecha - t / 2, t * 0.55];
    return { cruceta, ...poner(n === 1 ? [{ x: x - d, y: medio, t }] : [{ x, y: medio - d, t }, { x: x - 2 * d, y: medio + d, t }]) };
  }
  if (n <= 4) { // En rombo: A a la derecha, B abajo, X arriba, Y a la izquierda.
    const lado = Math.min(util, libre);
    const t = lado * 0.39;
    const d = (lado - t) / 2;
    const x = derecha - lado / 2;
    return { cruceta, ...poner([{ x: x + d, y: medio, t }, { x, y: medio + d, t }, { x, y: medio - d, t }, { x: x - d, y: medio, t }]) };
  }
  const t = Math.min((libre - 12) / 3, (util - 8) / 2, 64); // Tres columnas: R B A y, encima, L Y X.
  return { cruceta, ...poner([[0, 1], [1, 1], [0, 0], [1, 0], [2, 0], [2, 1]].map(([columna, fila]) =>
    ({ x: derecha - t / 2 - columna * (t + 6), y: medio + (fila - 0.5) * (t + 8), t }))) };
}

/** La mete en el hueco. */
export function meter({ x, y, t }, { ancho, alto, girado }) {
  y = Math.min(Math.max(y, t / 2), alto - HUNDE - t / 2);
  x = Math.min(Math.max(x, t / 2), ancho - t / 2);
  if (girado) x = x < ancho / 2 ? Math.min(x, LADO - t / 2) : Math.max(x, ancho - LADO + t / 2);
  return { x, y, t };
}

/** ¿Cabe ahí sin tocar a las demás? */
export const cabe = (p, otras) => otras.every((o) => Math.hypot(o.x - p.x, o.y - p.y) >= (o.t + p.t) / 2 + AIRE - 0.5);

/** El sitio libre más cercano, o null si no hay. */
function buscarSitio(p, otras, hueco) {
  let mejor = null;
  for (let y = p.t / 2; y <= hueco.alto; y += 6) {
    for (let x = p.t / 2; x <= hueco.ancho; x += 6) {
      const q = meter({ x, y, t: p.t }, hueco);
      const lejos = Math.hypot(q.x - p.x, q.y - p.y);
      if ((!mejor || lejos < mejor.lejos) && cabe(q, otras)) mejor = { ...q, lejos };
    }
  }
  return mejor && { x: mejor.x, y: mejor.y, t: mejor.t };
}

/** Para guardarla. */
export function aGuardar({ x, y, t }, { ancho, alto, girado }) {
  const derecha = x > ancho / 2;
  return { x: girado ? (derecha ? ancho - x : x) : x / ancho, y: y / alto, t, ...(girado ? { derecha } : {}) };
}
function deGuardar({ x, y, t, derecha }, hueco) {
  return meter({ x: hueco.girado ? (derecha ? hueco.ancho - x : x) : x * hueco.ancho, y: y * hueco.alto, t }, hueco);
}

/** Dónde va cada pieza.
 *  @param {{ ancho: number, alto: number, girado: boolean }} hueco
 *  @param {string[]} letras los botones que hay, en el orden de LETRAS
 *  @param {Record<string, object>} [guardados] los que se han colocado a mano en esta postura. Un botón nuevo, o uno que ya no quepa ahí, va al
 *    sitio libre más cercano; si no queda ninguno, se vuelve a lo normal */
export function repartir(hueco, letras, guardados) {
  const normal = normales(hueco, letras);
  if (!guardados) return normal;
  const puestas = {};
  // Primero las que ya tienen sitio: una nueva no puede echar a otra.
  for (const clave of Object.keys(normal).sort((a, b) => (b in guardados) - (a in guardados))) {
    const [menor, mayor] = tamanos(clave, hueco);
    const quiere = clave in guardados ? deGuardar({ ...guardados[clave], t: Math.min(Math.max(guardados[clave].t, menor), mayor) }, hueco) : normal[clave];
    const otras = Object.values(puestas);
    puestas[clave] = cabe(quiere, otras) ? quiere : buscarSitio(quiere, otras, hueco) ?? buscarSitio({ ...quiere, t: menor }, otras, hueco);
    if (!puestas[clave]) return normal;
  }
  return puestas;
}

/** Girado, lo que hay que dejarle al mando a cada lado del juego: [izquierda, derecha]. */
export function lados(piezas, { ancho }) {
  const todas = Object.values(piezas);
  const hasta = (lista, borde) => (lista.length ? Math.ceil(Math.max(...lista.map(borde))) + 8 : 0);
  return [hasta(todas.filter((p) => p.x < ancho / 2), (p) => p.x + p.t / 2), hasta(todas.filter((p) => p.x >= ancho / 2), (p) => ancho - p.x + p.t / 2)];
}
