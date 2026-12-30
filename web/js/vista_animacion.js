// La línea de tiempo de la pestaña Vista: elegir una animación, recorrerla, verla en marcha y cambiar sus claves.
import {
  animacionesDe, animacionNueva, claveEn, destinoDe, esSuceso, ESTILOS, estiloDe, guardarAnimaciones, moverClave, ponerEstilo, ponerSuceso, propiedadDe,
  seInterpola,
} from "./animaciones.js";
import { enSegundos } from "./animador.js";
import { crearCampo } from "./campos.js";
import { icono } from "./clases.js";
import { anadir, crearNodo, recorrer, rutaDe } from "./escena.js";
import { abrirHoja, botonIcono, conEtiqueta, elemento, fila, pedirTexto, soltarAlTocar } from "./hojas.js";
import { PISTA, propiedadPorNombre } from "./propiedades.js";
import { escribirValor, leerValor, T, tipoDeTexto } from "./valores.js";

const BORDE = 12; // Puntos a cada lado de una pista, para que quepan enteras las claves de los extremos.
const CERCA = 18; // Lo que puede fallar el dedo al tocar una clave.
const UMBRAL = 6; // Lo que tiene que moverse para que no sea un toque.
const REPETICIONES = "No se repite:0,En bucle:1,Ida y vuelta:2";
const DE_SUCESOS = { method: "Funciones", audio: "Sonidos" };
const NUEVA = "\n"; // Valor de "Nueva animación…" en el selector: ninguna puede llamarse así.

/**
 * @param {ReturnType<import("./documento.js").crearDocumento>} doc
 * @param {ReturnType<import("./animador.js").crearAnimador>} animador
 * @param {{ dibujar: () => void, ponerClave: () => void }} vista dibujar() pone la escena en el momento
 *    actual; ponerClave() guarda ahí cómo está el nodo elegido
 * @param {ReturnType<import("./vista_sucesos.js").crearSucesos>} sucesos las funciones y los sonidos
 */
export function crearLineaDeTiempo(doc, animador, vista, sucesos) {
  let animacion = null; // La abierta, leída.
  let elegida = null; // { pista: número, tiempo } de la clave tocada.
  let reloj = 0; // El de la reproducción, o 0 si está parada.

  const selector = elemento("select", { onchange: () => {
    const { value } = selector;
    selector.value = animador.nombre;
    parar();
    if (value === NUEVA) nueva(animador.jugador);
    else animador.abrir(animador.jugador, value);
  } });
  selector.setAttribute("aria-label", "Animación");
  const bClave = botonIcono("Key", "Poner clave", () => {
    parar();
    if (elegida) borrarClave();
    else vista.ponerClave();
  });
  const bPlay = botonIcono("Play", "Ver la animación", () => (reloj ? parar() : reproducir()));
  const momento = elemento("span", { className: "momento" });
  const regla = elemento("div", { className: "carril" });
  const pistas = elemento("div", { className: "pistas" });
  const cursor = elemento("div", { className: "cursor" });
  const tiempos = elemento("div", { className: "tiempos" },
    elemento("div", { className: "pista regla" }, momento, regla), pistas, cursor);
  const panel = elemento("div", { className: "animacion", hidden: true },
    elemento("div", { className: "fila" }, selector, bClave, bPlay,
      botonIcono("GuiTabMenuHl", "Ajustes de la animación", ajustes),
      botonIcono("Close", "Cerrar la animación", () => animador.cerrar())), tiempos);

  // ---------- Tiempo ----------

  /** Lo que abarca la línea: la duración o, si hay claves después, hasta la última. */
  const total = () => Math.max(animacion.duracion, 0.01,
    ...animacion.pistas.flatMap((p) => p.claves?.map((c) => c.tiempo) ?? []));
  const enCarril = (t) => `calc(${BORDE}px + (100% - ${2 * BORDE}px) * ${t / total()})`;
  function tiempoEn(x) {
    const { left, width } = regla.getBoundingClientRect();
    const t = (x - left - BORDE) / (width - 2 * BORDE) * total();
    const { paso } = animacion;
    const ajustado = paso > 0 ? Math.round(t / paso) * paso : t;
    return Number(Math.min(total(), Math.max(0, ajustado)).toFixed(4));
  }

  function irA(t) {
    animador.tiempo = t;
    marcarMomento();
    vista.dibujar();
  }

  function marcarMomento() {
    momento.textContent = enSegundos(animador.tiempo);
    cursor.style.setProperty("--momento", animador.tiempo / total());
  }

  function reproducir() {
    const { duracion, repeticion } = animacion;
    const desde = animador.tiempo >= duracion ? 0 : animador.tiempo;
    const inicio = performance.now();
    elegir(null);
    const paso = () => {
      let t = desde + (performance.now() - inicio) / 1000;
      if (repeticion === 0 && t >= duracion) {
        irA(duracion);
        return parar();
      }
      if (repeticion === 1) t %= duracion;
      if (repeticion === 2) t = duracion - Math.abs(duracion - t % (2 * duracion));
      irA(t);
      reloj = requestAnimationFrame(paso);
    };
    reloj = requestAnimationFrame(paso);
    marcarPlay();
  }

  function parar() {
    cancelAnimationFrame(reloj);
    reloj = 0;
    marcarPlay();
  }

  function marcarPlay() {
    bPlay.replaceChildren(icono(reloj ? "Stop" : "Play"));
    bPlay.setAttribute("aria-label", reloj ? "Parar" : "Ver la animación");
  }

  // ---------- Dibujo ----------

  function pintar() {
    panel.hidden = !animador.jugador;
    if (panel.hidden) {
      parar();
      animacion = elegida = null;
      return;
    }
    animacion = animador.leer();
    if (animador.tiempo > total()) animador.tiempo = total();
    if (elegida && !claveEn(animacion.pistas[elegida.pista], elegida.tiempo)) elegida = null;
    selector.replaceChildren(...animacionesDe(animador.jugador).map(({ nombre }) => new Option(nombre, nombre)),
      new Option("Nueva animación…", NUEVA));
    selector.value = animador.nombre;
    pintarRegla();
    const filas = animacion.pistas.map(filaDe);
    if (!filas.length) filas.push(elemento("p", { textContent: "Toca la regla para elegir un momento y mueve un nodo: se guardará ahí una clave." }));
    const nuevo = (icono_, texto, poner) => {
      const b = elemento("button", { onclick: () => { parar(); poner(alPoner); } }, icono(icono_), texto);
      b.setAttribute("aria-label", `Añadir ${texto.toLowerCase()} en este momento`);
      return b;
    };
    pistas.replaceChildren(...filas, elemento("div", { className: "nuevos" },
      nuevo("MemberMethod", "Función", sucesos.nuevaFuncion), nuevo("AudioStreamPlayer", "Sonido", sucesos.nuevoSonido)));
    // Para saber si falta una función hay que conocer las de Godot.
    if (!sucesos.listo() && animacion.pistas.some((p) => p.tipo === "method")) sucesos.cargarDatos().then(repasar);
    elegir(elegida);
    marcarMomento();
  }

  /** Al volver a la pestaña: los scripts pueden haber cambiado. */
  function repasar() {
    if (animador.jugador && !reloj && !gesto) pintar();
  }

  /** Enseña la función o el sonido que se acaba de añadir. */
  function alPoner(pista, conHoja) {
    elegir({ pista, tiempo: animador.tiempo });
    pistas.children[pista]?.scrollIntoView({ block: "nearest" });
    if (conHoja) verClave();
  }

  function pintarRegla() {
    const fin = total();
    const ancho = regla.clientWidth || 260;
    const salto = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 30, 60].find((s) => fin / s * 34 <= ancho) ?? 120;
    const marcas = [];
    for (let i = 0; i * salto <= fin + 1e-6; i++) {
      const marca = elemento("span", { textContent: (i * salto).toLocaleString("es", { maximumFractionDigits: 2 }) });
      marca.style.left = enCarril(i * salto);
      marcas.push(marca);
    }
    regla.replaceChildren(...marcas);
    tiempos.style.setProperty("--fin", animacion.duracion / fin); // Lo que hay después no se reproduce.
  }

  /** Con poco sitio, de "mesh:material:albedo_color" se enseña solo el final. */
  const abreviar = (propiedad) => (propiedad.length > 14 ? propiedad.split(":").at(-1) : propiedad);

  function filaDe(pista, i) {
    const destino = destinoDe(doc.raiz, animador.jugador, pista.ruta);
    const nodo = pista.ruta.split(":")[0];
    const nombre = elemento("button", { onclick: () => { parar(); verPista(i); } },
      destino && !destino.resto ? destino.nodo.nombre : nodo,
      elemento("small", { textContent: destino || /^[/%]/.test(nodo) ? abreviar(propiedadDe(pista)) || DE_SUCESOS[pista.tipo] || pista.tipo : "No se encuentra" }));
    const carril = elemento("div", { className: "carril" });
    carril.dataset.pista = i;
    for (const [n, { tiempo, valor }] of (pista.claves ?? []).entries()) {
      const clave = elemento("i");
      clave.style.left = enCarril(tiempo);
      clave.dataset.tiempo = tiempo;
      carril.append(clave);
      if (!esSuceso(pista)) continue;
      // Su nombre, en el hueco que hay hasta la siguiente. Si está sola y al final, delante.
      const rotulo = elemento("b", { textContent: sucesos.nombreDe(pista, valor) });
      const delante = pista.claves.length === 1 && tiempo > total() * 0.6;
      const siguiente = pista.claves[n + 1]?.tiempo;
      rotulo.style.left = delante ? "4px" : `calc(${enCarril(tiempo)} + 11px)`;
      rotulo.style.right = delante ? `calc(100% - ${enCarril(tiempo)} + 11px)` : siguiente === undefined ? "2px" : `calc(100% - ${enCarril(siguiente)} + 9px)`;
      rotulo.style.textAlign = delante ? "right" : "";
      if (sucesos.problemaDe(pista, valor)) clave.className = rotulo.className = "mala";
      carril.append(rotulo);
    }
    if (!pista.claves) carril.append(elemento("small", { textContent: "No se edita aquí" }));
    return elemento("div", { className: destino || /^[/%]/.test(nodo) ? "pista" : "pista rota" }, nombre, carril);
  }

  /** El nodo de una pista, para un título. */
  const nombreDe = (pista) => {
    const destino = destinoDe(doc.raiz, animador.jugador, pista.ruta);
    return destino && !destino.resto ? destino.nodo.nombre : pista.ruta;
  };

  function elegir(cual) {
    elegida = cual;
    for (const clave of pistas.querySelectorAll("i")) {
      clave.classList.toggle("elegida", Boolean(elegida) && Number(clave.parentElement.dataset.pista) === elegida.pista
        && Number(clave.dataset.tiempo) === elegida.tiempo);
    }
    bClave.replaceChildren(icono(elegida ? "Remove" : "Key"));
    bClave.setAttribute("aria-label", elegida ? "Borrar la clave" : "Poner clave");
  }

  // ---------- El dedo ----------

  let gesto = null; // { clave?: elemento, desde: x, movida }

  /** La clave que hay bajo el dedo, si toca una pista. */
  function claveBajo(e) {
    let mejor = null;
    let distancia = CERCA;
    for (const clave of e.target.closest(".pistas .carril")?.querySelectorAll("i") ?? []) {
      const { left, width } = clave.getBoundingClientRect();
      const suya = Math.abs(left + width / 2 - e.clientX);
      if (suya < distancia) [mejor, distancia] = [clave, suya];
    }
    return mejor;
  }

  tiempos.addEventListener("pointerdown", (e) => {
    if (gesto || !e.target.closest(".carril")) return;
    parar();
    try { tiempos.setPointerCapture(e.pointerId); } catch { /* el dedo ya no está */ }
    gesto = { dedo: e.pointerId, clave: claveBajo(e), desde: e.clientX, movida: false };
    if (gesto.clave) return;
    elegir(null);
    irA(tiempoEn(e.clientX));
  });
  tiempos.addEventListener("pointermove", (e) => {
    if (gesto?.dedo !== e.pointerId) return;
    if (!gesto.clave) return irA(tiempoEn(e.clientX));
    gesto.movida ||= Math.abs(e.clientX - gesto.desde) > UMBRAL;
    if (!gesto.movida) return;
    if (gesto.clave.nextSibling?.nodeName === "B") gesto.clave.nextSibling.hidden = true;
    gesto.tiempo = tiempoEn(e.clientX);
    gesto.clave.style.left = enCarril(gesto.tiempo);
    momento.textContent = enSegundos(gesto.tiempo);
  });
  tiempos.addEventListener("pointerup", (e) => {
    if (gesto?.dedo !== e.pointerId) return;
    const { clave, movida, tiempo } = gesto;
    gesto = null;
    if (!clave) return;
    const pista = Number(clave.parentElement.dataset.pista);
    const antes = Number(clave.dataset.tiempo);
    if (!movida) {
      const repetido = elegida?.pista === pista && elegida.tiempo === antes;
      elegir({ pista, tiempo: antes });
      irA(antes);
      if (repetido) verClave();
      return;
    }
    elegida = { pista, tiempo };
    animador.tiempo = tiempo;
    animador.editar(({ pistas: todas }) => moverClave(todas[pista], claveEn(todas[pista], antes), tiempo));
    pintar(); // Por si se ha quedado donde estaba.
  });
  tiempos.addEventListener("pointercancel", (e) => { // El dedo estaba desplazando la lista.
    if (gesto?.dedo !== e.pointerId) return;
    gesto = null;
    pintar();
  });

  // ---------- Claves y pistas ----------

  function borrarClave() {
    const { pista, tiempo } = elegida;
    elegida = null;
    animador.editar(({ pistas: todas }) => {
      const suya = todas[pista];
      suya.claves.splice(suya.claves.indexOf(claveEn(suya, tiempo)), 1);
      if (!suya.claves.length) todas.splice(pista, 1);
    });
  }

  /** La propiedad de una pista tal como la describe el Inspector, para usar el mismo campo. */
  function campoDe(pista, valor) {
    const propiedad = propiedadDe(pista);
    const nodo = destinoDe(doc.raiz, animador.jugador, pista.ruta);
    const tipo = tipoDeTexto(valor);
    const p = (nodo && !nodo.resto && propiedadPorNombre(nodo.nodo.tipo, propiedad))
      || { tipo, pista: 0, texto: propiedad === "rotation" ? "radians_as_degrees" : "" };
    return tipo === undefined ? null : { ...p, etiqueta: "Valor" };
  }

  function verClave() {
    const { pista: i, tiempo } = elegida;
    const pista = animacion.pistas[i];
    const clave = claveEn(pista, tiempo);
    const cambiar = (hacer) => animador.editar(({ pistas: todas }) => hacer(todas[i], claveEn(todas[i], elegida.tiempo)));
    const filas = [conEtiqueta(crearCampo({ etiqueta: "Segundos", tipo: T.FLOAT, pista: PISTA.RANGO, texto: "0,3600,0.01" }, (texto) => {
      const nuevo = Number(texto);
      cambiar((p, c) => { moverClave(p, c, nuevo); elegida = { pista: i, tiempo: nuevo }; animador.tiempo = nuevo; });
    }), "Segundos", escribirValor(T.FLOAT, tiempo))];
    const suceso = esSuceso(pista);
    const p = !suceso && campoDe(pista, clave.valor);
    const campo = p && crearCampo(p, (texto) => cambiar((_, c) => { c.valor = texto; }));
    if (suceso) {
      filas.push(...sucesos.filasDe(pista, clave.valor, { cambiar: (valor) => cambiar((_, c) => { c.valor = valor; }),
        cerrar: () => cerrar(), rehacer: () => { cerrar(); verClave(); } }));
    } else if (campo) filas.push(conEtiqueta(campo, "Valor", clave.valor));
    else filas.push(elemento("p", { textContent: "Este valor no se edita aquí." }));
    const contenido = elemento("div", { className: "desplazable" }, ...filas, elemento("div", { className: "lista" },
      fila("Duplicate", "Copiarla en otro momento", async () => {
        const texto = await pedirTexto("¿En qué segundo?", String(animacion.duracion), "Copiar");
        const segundo = Number(texto?.trim().replace(",", ".") || NaN);
        if (!(segundo >= 0)) return;
        cerrar();
        const origen = claveEn(animacion.pistas[i], elegida.tiempo);
        elegida = { pista: i, tiempo: segundo };
        animador.tiempo = segundo;
        animador.editar(({ pistas: todas }) => {
          if (suceso) { // Si ahí ya hay otra, en otra pista: pasan las dos.
            elegida.pista = ponerSuceso({ pistas: todas }, pista.tipo, pista.ruta, origen.valor, segundo);
            return;
          }
          const copia = { ...origen };
          todas[i].claves.push(copia);
          moverClave(todas[i], copia, segundo);
        });
      }),
      fila("Remove", "Borrar", () => { cerrar(); borrarClave(); })));
    const cerrar = abrirHoja(suceso ? `${nombreDe(pista)}, ${pista.tipo === "method" ? "función" : "sonido"}` : `${pista.ruta.split(":")[0]}, ${propiedadDe(pista)}`, [contenido]);
    soltarAlTocar(contenido.closest("dialog"));
  }

  function verPista(i) {
    const pista = animacion.pistas[i];
    const estilo = pista.claves && estiloDe(pista);
    const contenido = [];
    if (!pista.claves) {
      contenido.push(elemento("p", { textContent: "Esta clase de pista se conserva, pero solo se edita en el PC." }));
    } else if (esSuceso(pista)) {
      contenido.push(elemento("p", { textContent: pista.tipo === "method" ? "Llama a funciones de este nodo. En Vista no se ejecutan: solo al jugar."
        : "Hace sonar este nodo. En Vista no se oye: solo al jugar." }));
    } else {
      const intermedios = pista.claves.every((c) => seInterpola(tipoDeTexto(c.valor)) || c.valor.startsWith?.("Quaternion"));
      contenido.push(elemento("p", { textContent: intermedios ? "Cómo pasa de una clave a la siguiente:"
        : "Este valor no tiene puntos intermedios: cambia de golpe en cada clave." }));
      if (intermedios) {
        contenido.push(elemento("div", { className: "lista" }, ...ESTILOS.map(([cual, texto]) => {
          const b = fila("Animation", texto, () => {
            cerrar();
            animador.editar(({ pistas: todas }) => ponerEstilo(todas[i], cual));
          });
          b.setAttribute("aria-pressed", cual === estilo);
          return b;
        })));
        if (!estilo) contenido.push(elemento("p", { textContent: "Ahora usa una curva hecha en el PC. Si eliges otra, se pierde." }));
      }
    }
    contenido.push(elemento("div", { className: "lista" }, fila("Remove", "Borrar la pista", () => {
      cerrar();
      elegida = null;
      animador.editar(({ pistas: todas }) => todas.splice(i, 1));
    })));
    const cerrar = abrirHoja(esSuceso(pista) ? nombreDe(pista) : pista.ruta, contenido);
  }

  // ---------- Animaciones ----------

  /** Nombre como los que permite Godot, y sin repetir. */
  async function pedirNombre(jugador, titulo, valor, boton) {
    const nombre = (await pedirTexto(titulo, valor, boton))?.replace(/[/:,["\\\n]/g, "_").trim();
    if (!nombre || nombre === valor) return null;
    const usados = jugador ? animacionesDe(jugador).map((a) => a.nombre) : [];
    let libre = nombre;
    for (let n = 2; usados.includes(libre); n++) libre = `${nombre}_${n}`;
    return libre;
  }

  /** Crea una animación y, si no lo hay, el AnimationPlayer. */
  async function nueva(jugador) {
    const nombre = await pedirNombre(jugador, "Nueva animación", "", "Crear");
    if (!nombre) return;
    if (!jugador) {
      jugador = crearNodo("AnimationPlayer");
      anadir(doc.raiz, jugador);
    }
    guardarAnimaciones(jugador, [...animacionesDe(jugador), { nombre, recurso: animacionNueva() }]);
    doc.cambio();
    animador.abrir(jugador, nombre);
  }

  const autoplayDe = (jugador) => leerValor(T.STRING_NAME, jugador.props.autoplay) ?? "";
  function ponerAutoplay(jugador, nombre) {
    if (nombre) jugador.props.autoplay = escribirValor(T.STRING_NAME, nombre);
    else delete jugador.props.autoplay;
  }

  function ajustes() {
    parar();
    const { jugador, nombre } = animador;
    const poner = (clave, convertir = Number) => (texto) => animador.editar((a) => { a[clave] = convertir(texto); });
    const dato = (etiqueta, clave, texto, pista = PISTA.RANGO, tipo = T.FLOAT) =>
      conEtiqueta(crearCampo({ etiqueta, tipo, pista, texto }, poner(clave)), etiqueta, escribirValor(tipo, animacion[clave]));
    const sola = elemento("input", { type: "checkbox", checked: autoplayDe(jugador) === nombre, onchange: () => {
      ponerAutoplay(jugador, sola.checked ? nombre : "");
      doc.cambio();
    } });
    const contenido = elemento("div", { className: "desplazable" },
      dato("Duración (segundos)", "duracion", "0.01,3600,0.01"),
      dato("Repetición", "repeticion", REPETICIONES, PISTA.OPCIONES, T.INT),
      dato("Las claves se ajustan a (segundos)", "paso", "0,10,0.001"),
      elemento("label", { className: "casilla" }, sola, "Arranca sola"),
      elemento("p", {}, "En el script del nodo raíz: ",
        elemento("code", { textContent: `$${rutaDe(doc.raiz, jugador).join("/")}.play("${nombre}")` })),
      elemento("div", { className: "lista" },
        fila("Rename", "Renombrar", async () => {
          const otro = await pedirNombre(jugador, "Renombrar animación", nombre, "Aceptar");
          if (!otro) return;
          cerrar();
          guardarAnimaciones(jugador, animacionesDe(jugador).map((a) => (a.nombre === nombre ? { ...a, nombre: otro } : a)));
          if (autoplayDe(jugador) === nombre) ponerAutoplay(jugador, otro);
          animador.renombrada(otro);
          doc.cambio();
        }),
        fila("Remove", "Borrar la animación", () => {
          cerrar();
          if (autoplayDe(jugador) === nombre) ponerAutoplay(jugador, "");
          guardarAnimaciones(jugador, animacionesDe(jugador).filter((a) => a.nombre !== nombre));
          doc.cambio();
        })));
    const cerrar = abrirHoja(nombre, [contenido]);
    soltarAlTocar(contenido.closest("dialog"));
  }

  /** Abre las animaciones de un AnimationPlayer. Sin decir cuál, el de la escena. */
  function abrir(jugador) {
    if (!jugador) {
      const todos = [...recorrer(doc.raiz)].map((r) => r.nodo).filter((n) => n.tipo === "AnimationPlayer" && !n.instancia && !n.dentro);
      jugador = todos.includes(doc.elegido) ? doc.elegido : todos[0];
      if (todos.length > 1 && jugador !== doc.elegido) {
        const cerrar = abrirHoja("¿Las animaciones de cuál?", [elemento("div", { className: "lista" }, ...todos.map((n) =>
          fila(n.tipo, rutaDe(doc.raiz, n).join("/"), () => { cerrar(); abrir(n); })))]);
        return;
      }
    }
    const nombres = jugador ? animacionesDe(jugador).map((a) => a.nombre) : [];
    // "RESET" guarda la postura normal: se puede ver, pero no es la que se quiere abrir.
    const primera = nombres.find((n) => n === autoplayDe(jugador)) ?? nombres.find((n) => n !== "RESET") ?? nombres[0];
    if (primera === undefined) nueva(jugador);
    else animador.abrir(jugador, primera);
  }

  animador.alCambiar(() => { parar(); pintar(); });

  /** Desplaza la lista hasta la pista de una propiedad. */
  function mostrar(nodo, propiedad) {
    const i = animacion.pistas.findIndex((p) =>
      propiedadDe(p) === propiedad && destinoDe(doc.raiz, animador.jugador, p.ruta)?.nodo === nodo);
    pistas.children[i]?.scrollIntoView({ block: "nearest" });
  }

  return { panel, abrir, parar, mostrar, repasar };
}
