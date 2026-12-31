// Pestaña Vista: la escena dibujada por el propio motor, sin ejecutar los scripts.
// El motor corre en un iframe con datos/visor.gd; los gestos se atienden aquí. Lo que cambia
// entre 2D y 3D está en vista_2d.js y vista_3d.js, cada una con su motor: solo hay uno abierto.
import { guardar, leer } from "./almacen.js";
import { enSegundos } from "./animador.js";
import { abrirEscena, dependencias } from "./archivos.js";
import { hereda, icono } from "./clases.js";
import { pantallaDe } from "./configuracion.js";
import { elegirQueColocar } from "./colocar.js";
import { cartelesDe } from "./carteles.js";
import { ponerCasillas } from "./casillas.js";
import { ejecutar } from "./ejecutor.js";
import { bloqueadoPor, buscarRuta, conCandado, ponerCandado, recorrer, rutaDe } from "./escena.js";
import { abrirHoja, botonIcono, elemento, fila } from "./hojas.js";
import { esRegion, guardarZona } from "./navegacion.js";
import { esEmisor } from "./particulas.js";
import { esBinario } from "./recursos.js";
import { ordenar } from "./propiedades.js";
import { empaquetarVisor } from "./proyecto.js";
import { escribirTscn } from "./tscn.js";
import { escribirValor, leerValor, T, tipoDeTexto } from "./valores.js";
import { borrarVarios, duplicarVarios, sueltos } from "./varios.js";
import { crearLineaDeTiempo } from "./vista_animacion.js";
import { agrupar } from "./vista_escena.js";
import { crearSucesos } from "./vista_sucesos.js";
import { crearPintor } from "./vista_casillas.js";
import { crearTrazador } from "./vista_puntos.js";
import { delProyecto, propiosDe, propsDe as leerTema, temasQueLlegan, tipoEn } from "./temas.js";
import { crearVista2D } from "./vista_2d.js";
import { crearVista3D } from "./vista_3d.js";
import { llevaShader } from "./vista_shader.js";

const ORIGEN = "vista";
const UMBRAL = 8; // Puntos que tiene que moverse el dedo para que no sea un toque.
const CERRADO = "Aquí ya no se toca, ni lo que lleva dentro. El candado se quita en Escena";
const MARGEN_TOQUE = 22; // Un dedo no acierta en algo más pequeño.

// Sin scripts, tampoco hay funciones que reciban señales ni variables que guarden nodos, otras escenas o recursos propios.
const deVariable = (valor) => [valor].flat().some((t) => /^(PackedScene|Resource|Script)$/.test(t.tipo));
const sinScripts = (nodo) => {
  const { node_paths, ...otros } = nodo.otros ?? {};
  return { ...nodo, otros, script: null, conexiones: [], hijos: nodo.hijos.map(sinScripts),
    props: Object.fromEntries(Object.entries(nodo.props).filter(([, valor]) => !deVariable(valor))) };
};

const CARPETA = "/tmp/escena/"; // Dentro del visor: "res://" no se puede escribir.

/** Lo que cambia un arrastre, para guardarlo en una animación. */
const ARRASTRABLES = ["position", "rotation", "scale"];
/** Los pasos de la cuadrícula: metros en 3D y píxeles del juego en 2D. */
const PASOS = { "2D": [4, 8, 16, 32, 64, 128], "3D": [0.1, 0.25, 0.5, 1, 2, 4] };
const enPaso = (cual, paso) => `${paso.toLocaleString("es")} ${cual === "2D" ? "px" : "m"}`;
const DE_FORMA = ["size", "radius", "height", "length", "distance", "a", "b"].map((p) => `shape:${p}`);

/**
 * @param {ReturnType<import("./documento.js").crearDocumento>} doc
 * @param {ReturnType<import("./animador.js").crearAnimador>} animador
 * @param {ReturnType<import("./vista_archivos.js").crearVistaArchivos>} recursos
 * @param {(contenedor: HTMLElement) => { pintar(): void, ver(que: string): void }} crearInspector
 * @param {ReturnType<import("./vista_temas.js").crearVistaTemas>} temas
 * @param {{ abrir(ruta: string, funcion: string): void, escribir(ruta: string, texto: string): void }} guiones
 */
export function crearVista(contenedor, doc, archivos, animador, recursos, crearInspector, temas, guiones) {
  let motor = null; // El iframe, mientras la pestaña está a la vista.
  let lista = false; // Ya se le pueden pedir cosas al visor.
  let cargada = null; // Lo que está dibujando: la escena y las que lleva dentro.
  let cargas = 0;
  let encuadrada = false;
  let dentro = ""; // Las imágenes y los modelos que lleva el motor abierto.
  let fallos = []; // Imágenes y modelos que no se han podido preparar.

  const nombre = elemento("span");
  const detalle = elemento("small");
  const cabecera = elemento("div", { className: "nombre" });
  const deshacer = botonIcono("UndoRedo", "Deshacer", () => enCurso().deshacer());
  const rehacer = botonIcono("UndoRedo", "Rehacer", () => enCurso().rehacer(), "rehacer");
  const centrar = botonIcono("CenterView", "Centrar", () => { if (lista) modo.centrar(); });
  const aviso = elemento("p", { className: "aviso" });
  aviso.setAttribute("role", "status");
  const gestos = elemento("div", { className: "gestos" });
  const nota = elemento("p", { className: "nota" });
  const selector = elemento("div", { className: "selector" });
  const montaje = elemento("div", { className: "montaje" });
  const edicion = elemento("div", { className: "edicion" });
  const lienzo = elemento("div", { className: "lienzo" }, gestos, elemento("div", { className: "pie" }, edicion, nota), aviso, selector, montaje);

  /** Llama a una función pública del visor y devuelve su respuesta. */
  function pedir(funcion, ...datos) {
    motor.ventana.respuesta = "null"; // Algunas no responden nada.
    motor.ventana[funcion](...datos);
    return JSON.parse(motor.ventana.respuesta);
  }

  // ---------- Herramientas ----------

  let herramienta = "mover"; // "mover", "rotar" o "escalar".
  let cuadriculas = { "2D": 0, "3D": 0 }; // El paso de cada vista, o 0 si no se ajusta a nada.
  leer("cuadriculas").then((guardadas) => { cuadriculas = guardadas ?? cuadriculas; marcarBarra(); }, () => {});
  const cualEs = () => (modo === vistas["3D"] ? "3D" : "2D");
  const barra = elemento("div", { className: "herramientas" });
  const boton = (texto, nombreIcono, activo, accion) => {
    const b = elemento("button", {}, icono(nombreIcono), texto);
    b.onclick = () => { accion(); marcarBarra(); actualizar(); };
    barra.append(b);
    return () => {
      b.setAttribute("aria-pressed", Boolean(activo()));
      b.lastChild.data = (typeof activo() === "string" && activo()) || texto; // Si dice con qué está activo, se lee en el botón.
    };
  };
  const usar = (nombreH) => [() => herramienta === nombreH, () => { herramienta = nombreH; }];
  const marcas = [
    boton("Mover", "ToolMove", ...usar("mover")),
    boton("Rotar", "ToolRotate", ...usar("rotar")),
    boton("Escalar", "ToolScale", ...usar("escalar")),
    boton("Cuadrícula", "SnapGrid", () => (cuadriculas[cualEs()] ? enPaso(cualEs(), cuadriculas[cualEs()]) : false), elegirPaso),
  ];
  function elegirPaso() {
    const cual = cualEs();
    const opcion = (paso) => {
      const f = fila("SnapGrid", paso ? enPaso(cual, paso) : "Sin cuadrícula", () => {
        cerrarHoja();
        cuadriculas[cual] = paso;
        guardar("cuadriculas", cuadriculas);
        marcarBarra();
        actualizar();
      });
      f.setAttribute("aria-pressed", paso === cuadriculas[cual]);
      return f;
    };
    const cerrarHoja = abrirHoja("Cuadrícula", [
      elemento("p", { textContent: `Al mover y al colocar, todo va de este paso en este paso. Además, los giros van de 15° en 15° y la escala, de 0,1 en 0,1.` }),
      elemento("div", { className: "lista" }, ...[0, ...PASOS[cual]].map(opcion))]);
  }
  const linea = crearLineaDeTiempo(doc, animador, { dibujar: animar, ponerClave }, crearSucesos(doc, archivos, animador, recursos, guiones));
  marcas.push(boton("Animar", "Animation", () => Boolean(animador.jugador), () => (animador.jugador ? animador.cerrar() : linea.abrir())));
  const marcarBarra = () => { for (const marcar of marcas) marcar(); };

  const comun = {
    doc, archivos, lienzo, pedir, actualizar,
    get herramienta() { return herramienta; },
    get cuadricula() { return cuadriculas[cualEs()]; },
    get ventana() { return motor.ventana; },
    get densidad() { return motor.ventana.devicePixelRatio; },
    get rutaElegida() { return ruta(doc.elegido); },
    get varios() { return variosMarcados(); },
    ruta: (nodo) => ruta(nodo),
    anotar(texto) { nota.textContent = texto; },
  };
  /* Cada vista tiene:
   *   alAbrir(), centrar()        encuadre inicial, y el del botón
   *   antesDeCargar?(), alCargar?()
   *   elegir(nodo, otros)         pasa al visor el nodo elegido y los que se mueven con él
   *   porQueNo(nodo), describir(nodo)   lo que se dice de él en la cabecera
   *   tirador(aqui)               el que hay bajo el dedo, o null
   *   queArrastra(tirador, nodo)  qué hace un dedo al moverse, o null si mueve la vista
   *   guardar(nodo, cambios)      pasa a la escena un arrastre
   *   alSoltar?(), alCambiarDeTamano?()
   *   desplazar(dx, dy), pinza(antes, ahora)   mueven la vista */
  const vistas = { "2D": crearVista2D(comun), "3D": crearVista3D(comun) };
  let modo = vistas["2D"];
  marcarBarra();
  const preferidas = new Map(); // Escena → la vista que se ha elegido a mano.
  for (const v of Object.keys(vistas)) {
    selector.append(elemento("button", { textContent: v, onclick: () => {
      preferidas.set(doc.ruta, v);
      cerrar();
      abrir();
    } }));
  }

  const pintor = crearPintor({
    doc, archivos, pedir, enPixeles: (aqui) => enPixeles(aqui),
    get densidad() { return comun.densidad; },
    acercar: (factor, punto) => modo.acercar(factor, punto),
    alPintar: () => doc.cambio(ORIGEN),
    alCambiar: () => actualizar(),
  }, recursos);

  const trazador = crearTrazador({
    doc, pedir, cualEs, enPixeles: (aqui) => enPixeles(aqui), ruta: (nodo) => ruta(nodo),
    get lista() { return Boolean(lista && cargada); },
    anotar: comun.anotar,
    alGuardar: () => doc.cambio(ORIGEN),
    alCerrar: () => { if (lista && cargada) { pedir("editar", "null"); modo.alCargar?.(); } },
  });

  const panel = elemento("div", { className: "bajo-vista", hidden: true });
  const cajaDelNodo = elemento("div", { hidden: true });
  const cajaDelTema = elemento("div", { hidden: true });
  const dondeCambia = elemento("div", { className: "modos", hidden: true }); // El aspecto, en el nodo o en su tema.
  const pasarAlTema = elemento("button", { className: "archivo", hidden: true, onclick: () => temas.pasar(tema.doc) });
  panel.append(dondeCambia, pasarAlTema, cajaDelNodo, cajaDelTema);
  const susPropiedades = crearInspector(cajaDelNodo);

  contenedor.replaceChildren(
    elemento("div", { className: "cabecera" }, cabecera, centrar, deshacer, rehacer), lienzo, panel, linea.panel, pintor.panel, trazador.panel, barra, pintor.barra, trazador.barra);

  /** La que se ha elegido o, si no, la del primer nodo que sea de una de las dos. */
  function vistaDe() {
    if (preferidas.has(doc.ruta)) return preferidas.get(doc.ruta);
    for (const { nodo } of recorrer(doc.raiz)) {
      if (hereda(nodo.tipo, "Node3D")) return "3D";
      if (hereda(nodo.tipo, "CanvasItem")) return "2D";
    }
    return "2D";
  }

  const mostrarAviso = (...contenido) => {
    aviso.replaceChildren(...contenido);
    aviso.hidden = !contenido.length;
  };

  // ---------- Abrir y cerrar ----------

  let turno = 0; // Para no abrir si se ha cambiado de pestaña mientras se descargaba.

  async function abrir() {
    linea.repasar();
    if (motor) return;
    const mio = ++turno;
    const cual = vistaDe();
    modo = vistas[cual];
    for (const b of selector.children) b.setAttribute("aria-pressed", b.textContent === cual);
    nota.textContent = "";
    marcarBarra();
    pintarCabecera();
    mostrarAviso("Abriendo la vista…");
    const [base, guion] = await Promise.all(["visor", `visor_${cual.toLowerCase()}`].map(async (r) => (await fetch(`datos/${r}.gd`)).text()));
    if (mio !== turno) return;
    let fallo = "";
    fallos = [];
    dentro = binarios();
    const pck = empaquetarVisor(cual, base, guion, pantallaDe(archivos), archivos, (texto) => fallos.push(texto));
    motor = ejecutar(lienzo, pck, (tipo, dato) => {
      if (tipo === "visor") {
        lista = true;
        mostrarAviso();
        actualizar();
      } else if (tipo === "agotado") {
        cerrar();
        mostrarAviso("El navegador ha cerrado la vista, quizá por falta de memoria.",
          elemento("button", { textContent: "Abrir otra vez", onclick: abrir }));
      } else if (tipo === "error" && !lista && !fallo && /^\[|ERROR/.test(dato)) {
        fallo = dato; // Solo el primero: los demás suelen ser consecuencia suya.
        mostrarAviso(`No se ha podido abrir la vista. ${fallo}`);
      }
    });
  }

  function cerrar() {
    turno++;
    linea.parar();
    terminar();
    if (lista && gesto?.tipo === "punto") trazador.cancelar();
    motor?.cerrar();
    motor = cargada = null;
    lista = encuadrada = enMarcha = false;
    panel.hidden = cajaDelNodo.hidden = true;
    enPanel = "";
    dedos.clear();
    gesto = null;
  }

  // ---------- Escena ----------

  const binarios = () => Object.keys(archivos).filter(esBinario).sort().join();

  // Cada shader va siempre a la misma ruta mientras no cambie: así Godot no lo compila otra vez en cada carga.
  const rutasDeShader = new Map(); // Texto → ruta dentro del visor.
  function rutaDeShader(texto) {
    if (!rutasDeShader.has(texto)) rutasDeShader.set(texto, `/tmp/shaders/${rutasDeShader.size}.gdshader`);
    return rutasDeShader.get(texto);
  }

  /** Los textos que necesita el visor: la escena, las que lleva dentro, sus casillas y sus shaders. */
  function textos() {
    const todos = Object.fromEntries([...dependencias(archivos, doc.ruta, doc.raiz)].map((r) =>
      [CARPETA + r, escribirTscn(sinScripts(r === doc.ruta ? doc.raiz : abrirEscena(archivos, r)), CARPETA)]));
    const general = delProyecto(archivos);
    const anadir = (ruta) => { // Uno puede llevar otros: un tema, un estilo.
      if (ruta in todos) return;
      todos[ruta] = (archivos[ruta.slice(CARPETA.length)] ?? "").replace(/^(\[ext_resource .*? path=")res:\/\/([^"]+\.tres")/gm, `$1${CARPETA}$2`);
      lleva(todos[ruta]);
    };
    const lleva = (texto) => { for (const [, ruta] of texto.matchAll(/^\[ext_resource .*? path="([^"]+\.tres)"/gm)) anadir(ruta); };
    for (const texto of Object.values(todos)) lleva(texto);
    if (general in archivos) anadir(CARPETA + general);
    for (const [suya, texto] of Object.entries(todos)) {
      todos[suya] = texto.replace(/^(\[ext_resource .*? path=")(?:res:\/\/|\/tmp\/escena\/)([^"]+\.gdshader)"/gm, (_, antes, ruta) => {
        const codigo = archivos[ruta] ?? "";
        todos[rutaDeShader(codigo)] = codigo;
        return `${antes}${rutaDeShader(codigo)}"`;
      });
    }
    return { archivos: JSON.stringify(todos), general: general in archivos ? CARPETA + general : "" };
  }

  function actualizar(origen) {
    if (contenedor.hidden) return;
    pintarCabecera();
    if (motor && dentro !== binarios()) { // Se ha añadido una imagen desde aquí.
      cerrar();
      abrir();
      return;
    }
    if (!lista) return;
    const pedidos = textos();
    const texto = pedidos.archivos + pedidos.general;
    // Lo que se arrastra aquí ya está movido en el visor.
    if (texto !== cargada && origen !== ORIGEN) {
      const carpeta = CARPETA.replace("escena", `escena_${++cargas}`);
      modo.antesDeCargar?.();
      const bien = pedir("cargar", ...[pedidos.archivos, CARPETA + doc.ruta, pedidos.general].map((t) => t.replaceAll(CARPETA, carpeta)));
      mostrarAviso(...(bien ? [] : [`Godot no ha podido cargar la escena. ${fallos.join(". ")}`]));
      cargada = bien ? texto : null;
      enMarcha = false;
      if (!bien) return;
      modo.alCargar?.();
      if (!encuadrada) modo.alAbrir();
      const primera = !encuadrada;
      encuadrada = true;
      if (primera) conZoom = true;
    } else {
      if (!cargada) return; // Sigue sin poder cargarse.
      cargada = texto;
    }
    animar();
    pasarCarteles();
    pasarElegidos();
    if (modo === vistas["2D"]) pintor.alCargar(conZoom);
    trazador.alCargar();
    conZoom = false;
    if (emitiendo && !enMarcha) {
      pedir("emitir");
      enMarcha = true;
    }
    pintarMontaje();
  }

  // El nombre y las variables con #vista, encima de cada nodo (ver carteles.js).
  let conCarteles = true;
  let carteles = [];
  function pasarCarteles() {
    try {
      carteles = cartelesDe(archivos, doc.raiz);
    } catch { // Falta una de las escenas que lleva dentro: ya se avisa al cargarla.
      carteles = [];
    }
    pedir("rotular", JSON.stringify(conCarteles ? carteles : []));
  }
  const bCarteles = elemento("button", { onclick: () => {
    conCarteles = !conCarteles;
    if (lista && cargada) pasarCarteles();
    pintarMontaje();
  } }, icono("GuiVisibilityVisible"), "Carteles");

  let conZoom = false; // Si hay que acercar la vista para poder pintar.
  doc.alCambiar(actualizar);
  animador.alCambiar(() => {
    if (contenedor.hidden) return;
    marcarBarra();
    pintarCabecera();
    if (!lista || !cargada) return;
    if (!animador.jugador) {
      nota.textContent = "";
      modo.alCargar?.(); // En 3D, vuelve a poner su aviso.
    }
    animar();
    pasarElegidos();
  });

  // Al abrir la línea de tiempo queda menos sitio.
  new ResizeObserver(() => { if (lista && encuadrada) modo.alCambiarDeTamano?.(); }).observe(lienzo);

  // ---------- Animación ----------

  /** Pone la escena como en el momento elegido de la animación abierta o, si no la hay, como está guardada. */
  function animar() {
    if (!lista || !cargada) return;
    if (animador.jugador) pedir("animar", ruta(animador.jugador), animador.nombre, animador.tiempo);
    else pedir("animar", "", "", 0);
  }

  /** Cómo está ahora en el visor el nodo elegido: { propiedad: valor }. */
  const posturaDe = (nodo) => pedir("leer", JSON.stringify([...ARRASTRABLES, ...(hereda(nodo.tipo, "Control") ? ["size"] : []),
    ...(nodo.tipo === "CollisionShape2D" ? DE_FORMA : [])]));

  /** Quita los decimales que sobran y elige, entre los giros que son iguales, el más cercano al de antes. */
  function limpiar(propiedad, texto, antes) {
    const tipo = tipoDeTexto(texto) === T.INT ? T.FLOAT : tipoDeTexto(texto);
    const esGiro = propiedad === "rotation";
    const previo = [leerValor(tipo, antes)].flat();
    const uno = (n, i) => {
      if (!esGiro) return Number(n.toFixed(4));
      const grados = Number((n * 180 / Math.PI).toFixed(2));
      const vueltas = tipo === T.VECTOR3 ? Math.round((previo[i] * 180 / Math.PI - grados) / 360) : 0;
      return (grados + 360 * vueltas) * Math.PI / 180;
    };
    const valor = leerValor(tipo, texto);
    return { tipo, valor: escribirValor(tipo, Array.isArray(valor) ? valor.map(uno) : uno(valor, 0)) };
  }

  function guardarClaves(nodo, propiedades, antes, ahora) {
    const claves = propiedades.map((propiedad) => ({
      propiedad, inicial: limpiar(propiedad, antes[propiedad], antes[propiedad]).valor, ...limpiar(propiedad, ahora[propiedad], antes[propiedad]),
    }));
    if (!claves.length) return;
    animador.poner(nodo, claves);
    linea.mostrar(nodo, claves[0].propiedad);
    nota.textContent = `Clave en ${enSegundos(animador.tiempo)}`;
  }

  /** Guarda el nodo elegido tal como está en este momento, para que se quede quieto hasta aquí. */
  function ponerClave() {
    const nodo = doc.elegido;
    if (!lista || !cargada) return;
    const motivo = modo.porQueNo(nodo);
    if (motivo) {
      nota.textContent = nodo === doc.raiz ? "Elige antes un nodo" : motivo;
      return;
    }
    const postura = posturaDe(nodo);
    guardarClaves(nodo, [{ mover: "position", rotar: "rotation", escalar: "scale" }[herramienta]], postura, postura);
  }

  const ruta = (nodo) => rutaDe(doc.raiz, nodo).join("/") || ".";

  // ---------- Varios a la vez ----------

  /** ¿Hay varios marcados? Con una animación, unos puntos o unas casillas a medias solo cuenta el elegido. */
  const variosMarcados = () => doc.marcados.length > 1 && !animador.jugador && !trazador.activo && !pintor.activo;

  /** El nodo que lleva el dedo y los que se mueven con él. Los que están dentro de otro marcado ya van con él. */
  function grupo() {
    if (!variosMarcados()) return { nodo: doc.elegido, otros: [] };
    const lista = sueltos(doc.raiz, doc.marcados).filter((n) => !modo.porQueNo(n));
    const nodo = lista.includes(doc.elegido) ? doc.elegido : lista[0] ?? doc.elegido;
    return { nodo, otros: lista.filter((n) => n !== nodo) };
  }

  function pasarElegidos() {
    const { nodo, otros } = grupo();
    modo.elegir(nodo, otros);
  }

  /** Lo que se dice en la cabecera cuando hay varios. */
  function describirVarios() {
    if (herramienta !== "mover") return "Girar y escalar, de uno en uno";
    const quietos = sueltos(doc.raiz, doc.marcados).filter((n) => modo.porQueNo(n));
    return quietos.length ? `No se mueve aquí: ${quietos.map((n) => n.nombre).join(", ")}` : "Se mueven juntos";
  }

  const bMarcar = elemento("button", { onclick: () => {
    terminar();
    doc.marcando = !doc.marcando;
    nota.textContent = doc.marcando ? "Toca los nodos que quieras mover, duplicar o borrar a la vez" : "";
    if (!doc.marcando && lista && cargada) modo.alCargar?.(); // En 3D, vuelve a poner su aviso.
  } }, icono("ListSelect"), "Marcar");
  const bDuplicar = botonIcono("Duplicate", "Duplicar", () => {
    const copias = duplicarVarios(doc.raiz, sueltos(doc.raiz, doc.marcados));
    doc.elegirVarios(copias);
    doc.cambio();
    nota.textContent = copias.length > 1 ? "Las copias están encima: arrástralas" : "La copia está encima: arrástrala";
  });
  const bBorrar = botonIcono("Remove", "Borrar", () => {
    doc.elegir(borrarVarios(doc.raiz, sueltos(doc.raiz, doc.marcados)));
    doc.marcando = false;
    doc.cambio();
    nota.textContent = "";
  });
  const bCandado = botonIcono("Lock", "Bloquear", () => {
    const suyos = doc.marcados.filter((n) => n !== doc.raiz);
    const poner = !suyos.every(conCandado);
    ponerCandado(suyos, poner);
    doc.cambio();
    nota.textContent = poner ? CERRADO : "";
  });
  const bAgrupar = botonIcono("Group", "Agrupar", async () => {
    await agrupar(doc);
    if (!doc.marcando) nota.textContent = "";
  });
  edicion.append(bMarcar, bDuplicar, bBorrar, bCandado, bAgrupar);

  function pintarEdicion() {
    edicion.hidden = pintor.activo || trazador.activo || Boolean(animador.jugador);
    bMarcar.setAttribute("aria-pressed", doc.marcando);
    bMarcar.lastChild.data = doc.marcando ? "Listo" : "Marcar";
    bDuplicar.hidden = bBorrar.hidden = !sueltos(doc.raiz, doc.marcados).length;
    const suyos = doc.marcados.filter((n) => n !== doc.raiz);
    const cerrado = suyos.length > 0 && suyos.every(conCandado);
    bCandado.hidden = !suyos.length;
    bCandado.setAttribute("aria-pressed", cerrado);
    bCandado.setAttribute("aria-label", cerrado ? "Quitar el candado" : "Bloquear");
    bAgrupar.hidden = doc.marcados.length < 2 || !sueltos(doc.raiz, doc.marcados).length;
  }

  function pintarCabecera() {
    const nodo = doc.elegido;
    if (modo !== vistas["2D"] || animador.jugador) pintor.cerrar();
    pintor.actualizar();
    if (animador.jugador) trazador.cerrar();
    trazador.actualizar();
    barra.hidden = pintor.activo || trazador.activo;
    const conVarios = variosMarcados();
    nombre.replaceChildren(conVarios ? `${doc.marcados.length} nodos` : nodo.nombre, detalle);
    cabecera.replaceChildren(icono(nodo.tipo), nombre);
    detalle.textContent = conVarios ? describirVarios() : trazador.activo ? trazador.nota : nodo === doc.raiz ? "Toca un nodo para elegirlo" :
      pintor.activo ? pintor.nota : modo.porQueNo(nodo) ?? (animador.jugador ? "Muévelo para poner una clave" : modo.describir(nodo));
    pintarMontaje();
    pintarEdicion();
    const nuevo = !lista || conVarios || pintor.activo || trazador.activo || animador.jugador ? "" : conShader && tieneShader(nodo) ? "shader" : conAspecto && tieneAspecto(nodo) ? "aspecto" : emitiendo && esEmisor(nodo.tipo) ? "particulas" : "";
    if (nuevo !== enPanel) {
      enPanel = nuevo;
      panel.hidden = cajaDelNodo.hidden = !enPanel; // Lo que no se ve no se dibuja.
      susPropiedades.ver(enPanel === "particulas" ? "" : enPanel);
    }
    pintarTema();
    deshacer.disabled = !enCurso().puedeDeshacer;
    rehacer.disabled = !enCurso().puedeRehacer;
  }

  let enPanel = ""; // Qué propiedades hay debajo del dibujo: "shader", "aspecto", "particulas" o "", ninguna.

  // ---------- Shaders ----------

  // Debajo del dibujo, los uniform de los materiales del nodo elegido.
  let conShader = false;
  const tieneShader = (nodo) => Object.values(nodo.props).some(llevaShader);
  const bShader = elemento("button", { onclick: () => {
    conShader = !conShader;
    conAspecto = false;
    pintarCabecera();
  } }, icono("Shader"), "Shader");

  // ---------- Aspecto de la interfaz ----------

  // Debajo del dibujo, los estilos, las fuentes y los colores del nodo elegido.
  let conAspecto = false;
  const tieneAspecto = (nodo) => modo === vistas["2D"] && hereda(nodo.tipo, "Control");
  const bAspecto = elemento("button", { onclick: () => {
    conAspecto = !conAspecto;
    conShader = false;
    pintarCabecera();
  } }, icono("Theme"), "Aspecto");

  // Si al nodo le llega un tema, se puede cambiar ahí mismo, y se ve en todos los demás.
  let conTema = false;
  let tema = null; // El abierto: { doc, inspector, para, texto }.
  const enTema = () => Boolean(enPanel === "aspecto" && conTema && tema);
  const enCurso = () => (enTema() ? tema.doc : doc); // Lo que deshacen los botones.
  function pintarTema() {
    const nodo = doc.elegido;
    const conAlguno = enPanel === "aspecto"; // Si no, el tema se queda abierto, con lo que se puede deshacer.
    const llega = conAlguno ? temasQueLlegan(archivos, doc.raiz, nodo)[0]?.ruta : tema?.doc.ruta;
    if (conAlguno && llega !== tema?.doc.ruta || (conAlguno && llega && archivos[llega] !== tema.texto)) {
      const caja = elemento("div");
      cajaDelTema.replaceChildren(caja);
      tema = llega ? temas.abrirEn(llega, caja) : null;
      if (tema) {
        tema.texto = archivos[llega];
        const { doc: suyo } = tema;
        suyo.alCambiar(() => {
          if (tema?.doc !== suyo) return;
          tema.texto = archivos[llega];
          actualizar();
        });
      }
    }
    const si = enTema();
    dondeCambia.hidden = !conAlguno || !tema;
    if (tema) {
      dondeCambia.replaceChildren(...[[`Solo ${nodo.nombre}`, false], [tema.doc.ruta, true]].map(([textContent, elTema]) => {
        const b = elemento("button", { textContent, onclick: () => { conTema = elTema; pintarCabecera(); } });
        b.setAttribute("aria-pressed", elTema === si);
        return b;
      }));
    }
    const propios = si ? propiosDe(nodo).length : 0;
    pasarAlTema.hidden = !propios;
    pasarAlTema.textContent = `${nodo.nombre} tiene ${propios === 1 ? "un cambio propio, que manda" : `${propios} cambios propios, que mandan`}. Tocar para pasarlos al tema`;
    if (enPanel && cajaDelNodo.hidden !== si) {
      cajaDelNodo.hidden = si;
      if (!si) susPropiedades.pintar();
    }
    cajaDelTema.hidden = !si;
    const solo = si && tipoEn(leerTema(archivos, llega), nodo);
    if (si && tema.ver.solo !== solo) {
      tema.ver.solo = solo;
      tema.inspector.pintar();
    }
  }

  // ---------- Partículas ----------

  // Mientras se ven en marcha, debajo están las propiedades de la elegida. Cada cambio vuelve a cargar la escena, y empiezan de nuevo.
  let emitiendo = false;
  let enMarcha = false; // Ya se le ha pedido al visor, para la escena que tiene cargada.
  const bParticulas = elemento("button", { onclick: () => {
    emitiendo = !emitiendo;
    if (!emitiendo) cargada = null; // Al cargarla otra vez, se quedan quietas.
    actualizar();
  } }, icono("GPUParticles2D"), "Partículas");

  // ---------- Montar niveles ----------

  // En 2D, con un TileMapLayer elegido: se pinta con el dedo (ver vista_casillas.js).
  const bPintar = elemento("button", { onclick: () => {
    if (pintor.activo) {
      pintor.cerrar();
      nota.textContent = "";
      return actualizar();
    }
    const pintar = () => {
      pintor.abrir();
      conZoom = true;
      actualizar();
    };
    if (doc.elegido.props.tile_set ?? doc.elegido.base?.tile_set) return pintar();
    const nodo = doc.elegido;
    recursos.elegir("TileSet", "¿Con qué casillas?", (elegida) => {
      ponerCasillas(nodo, elegida);
      pintor.abrir();
      conZoom = true;
      doc.cambio();
    });
  } }, icono("Paint"), "Pintar");

  // Los puntos de un camino, una línea o un polígono (ver vista_puntos.js).
  const bPuntos = elemento("button", { onclick: () => {
    if (trazador.activo) trazador.cerrar();
    else {
      terminar();
      linea.parar();
      trazador.abrir();
    }
    actualizar();
  } }, icono("CurveEdit"), "Puntos");

  // Con una NavigationRegion elegida. No se recalcula sola: puede tardar.
  const bCalcular = elemento("button", { onclick: async () => {
    const nodo = doc.elegido;
    if (!lista || !cargada) return;
    nota.textContent = "Calculando…";
    bCalcular.disabled = true;
    await new Promise((seguir) => { setTimeout(seguir, 60); }); // Para que se lea: mientras calcula, no se dibuja nada.
    bCalcular.disabled = false;
    if (!lista || !cargada || doc.elegido !== nodo) return;
    const zona = pedir("calcular", ruta(nodo));
    if (!zona || zona.motivo) {
      nota.textContent = zona?.motivo ?? "Godot no ha podido calcularlo";
      return;
    }
    guardarZona(nodo, zona);
    ordenar(nodo);
    doc.cambio(ORIGEN);
    nota.textContent = "En azul, por donde se puede andar. Si cambias algo, vuelve a calcular";
  } }, icono("Bake"), "Calcular");

  // En 3D.

  let colocando = null; // { nombre, poner, escena } mientras se coloca algo con cada toque.
  const bApoyar = elemento("button", { onclick: apoyar }, icono("MoveDown"), "Apoyar");
  const bColocar = elemento("button", { onclick: () => {
    if (colocando) return terminar();
    if (doc.marcando) doc.marcando = false;
    elegirQueColocar(doc, archivos, (que) => {
      colocando = { ...que, escena: doc.ruta };
      nota.textContent = `Toca donde quieras poner ${que.nombre}`;
      pintarMontaje();
    });
  } }, icono("Add"), "Colocar");
  montaje.append(bCarteles, bPintar, bPuntos, bCalcular, bApoyar, bColocar, bParticulas, bAspecto, bShader);

  function pintarMontaje() {
    if (colocando && (colocando.escena !== doc.ruta || animador.jugador)) return terminar();
    const en3D = modo === vistas["3D"];
    bCarteles.hidden = !carteles.length || pintor.activo || trazador.activo;
    bCarteles.setAttribute("aria-pressed", conCarteles);
    montaje.hidden = Boolean(animador.jugador) || variosMarcados();
    bPuntos.hidden = !trazador.sePuede();
    bPuntos.lastChild.data = trazador.activo ? "Terminar" : "Puntos";
    bPuntos.setAttribute("aria-pressed", trazador.activo);
    bCalcular.hidden = !esRegion(doc.elegido) || !doc.elegido.tipo.endsWith(cualEs());
    bParticulas.hidden = pintor.activo || !new RegExp(`\\b[GC]PUParticles${cualEs()}\\b`).test(cargada ?? "");
    bParticulas.setAttribute("aria-pressed", emitiendo);
    bAspecto.hidden = pintor.activo || trazador.activo || !tieneAspecto(doc.elegido);
    bAspecto.setAttribute("aria-pressed", conAspecto);
    bShader.hidden = pintor.activo || !tieneShader(doc.elegido);
    bShader.setAttribute("aria-pressed", conShader);
    bApoyar.hidden = bColocar.hidden = !en3D || trazador.activo;
    bPintar.hidden = en3D || doc.elegido.tipo !== "TileMapLayer";
    bPintar.lastChild.data = pintor.activo ? "Terminar" : "Pintar";
    bPintar.setAttribute("aria-pressed", pintor.activo);
    bApoyar.disabled = doc.elegido === doc.raiz || !hereda(doc.elegido.tipo, "Node3D") || Boolean(bloqueadoPor(doc.raiz, doc.elegido));
    bColocar.lastChild.data = colocando ? "Terminar" : "Colocar";
    bColocar.setAttribute("aria-pressed", Boolean(colocando));
  }

  function terminar() {
    if (!colocando) return;
    colocando = null;
    nota.textContent = "";
    if (lista) modo.alCargar?.(); // Vuelve a poner su aviso.
    pintarMontaje();
  }

  /** Baja, o sube, el nodo elegido hasta lo que tiene debajo. */
  function apoyar() {
    if (!lista || !cargada) return;
    const valor = pedir("apoyar");
    if (!valor) return;
    modo.guardar(doc.elegido, { parte: "position", valor });
    doc.cambio(ORIGEN);
  }

  /** Pone uno más donde se ha tocado. Primero se carga en el visor, que es quien sabe lo que mide; se guarda ya en su sitio. */
  async function colocar(aqui) {
    if (colocando.ocupado) return;
    const suyo = colocando;
    const lugar = pedir("lugar", ...enPixeles(aqui));
    if (!lugar) {
      nota.textContent = "Ahí no hay nada donde ponerlo";
      return;
    }
    const nodo = suyo.poner();
    if (!nodo) return terminar();
    suyo.ocupado = true;
    try {
      doc.elegir(nodo);
      let valor = pedir("asentar", ruta(nodo), ...lugar, false);
      for (let i = 1; !valor && cargada && i <= 10; i++) { // Lo que se dibuja con CSG o con letras no tiene tamaño hasta algún fotograma después.
        await new Promise((seguir) => { setTimeout(seguir, 50); });
        if (!lista || !cargada || doc.elegido !== nodo) return doc.cambio();
        valor = pedir("asentar", ruta(nodo), ...lugar, i === 10);
      }
      if (valor) modo.guardar(nodo, { parte: "position", valor });
      doc.cambio(ORIGEN);
      if (colocando === suyo) nota.textContent = `Toca donde quieras poner ${suyo.nombre}`;
    } finally {
      suyo.ocupado = false;
    }
  }

  // ---------- Gestos ----------

  const dedos = new Map(); // Dedo → { x, y } dentro del lienzo.
  let ultimoToque = null; // Dónde, si desde entonces no se ha movido nada.
  let gesto = null; // { tipo: "toque" | "arrastre" | "desplazar" | "pinza" | "nada", ... }

  const lugar = (e) => {
    const { left, top } = gestos.getBoundingClientRect();
    return { x: e.clientX - left, y: e.clientY - top };
  };

  /** Centro y separación de los dos primeros dedos. */
  function medirPinza() {
    const [a, b] = [...dedos.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, separacion: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  }

  /** Un punto del lienzo, en píxeles del canvas. */
  const enPixeles = ({ x, y }) => [x, y].map((n) => n * comun.densidad);

  function arrastrar(aqui) {
    gesto.cambios = pedir("arrastrar", ...enPixeles(aqui));
    detalle.textContent = gesto.cambios.texto;
  }

  /** Empieza a pintar. Devuelve si se puede. */
  function pintar(aqui) {
    const motivo = pintor.empezar(aqui);
    nota.textContent = motivo ?? "";
    return !motivo;
  }
  const dejarDePintar = () => { nota.textContent = pintor.soltar() ?? ""; };

  /** Deja el nodo donde estaba. */
  function cancelar() {
    if (gesto?.tipo === "pintar") pintor.cancelar();
    if (gesto?.tipo === "punto") trazador.cancelar();
    if (gesto?.tipo !== "arrastre") return;
    pedir("cancelar");
    pintarCabecera();
  }

  /** Pasa a la escena lo que el visor ya ha cambiado. */
  function soltar() {
    modo.alSoltar?.();
    if (animador.jugador) { // Cambia la animación, no la escena.
      const ahora = posturaDe(gesto.nodo);
      // Al girar en 3D, la escala cambia en el último decimal: eso no es una clave.
      const cambia = (p) => limpiar(p, ahora[p], gesto.antes[p]).valor !== limpiar(p, gesto.antes[p], gesto.antes[p]).valor;
      return guardarClaves(gesto.nodo, Object.keys(ahora).filter(cambia), gesto.antes, ahora);
    }
    modo.guardar(gesto.nodo, gesto.cambios);
    gesto.otros.forEach((n, i) => modo.guardar(n, gesto.cambios.otros[i]));
    doc.cambio(ORIGEN);
  }

  function tocar(aqui) {
    if (nota.textContent === CERRADO) nota.textContent = "";
    const rutas = pedir("tocar", ...enPixeles(aqui), MARGEN_TOQUE * comun.densidad);
    if (doc.marcando) {
      const nodo = rutas.length && buscarRuta(doc.raiz, rutas[0].split("/"));
      if (nodo) doc.marcar(nodo);
      return;
    }
    // Al volver a tocar en el mismo sitio, le toca al que hay debajo del elegido.
    const repetido = ultimoToque && Math.hypot(aqui.x - ultimoToque.x, aqui.y - ultimoToque.y) < MARGEN_TOQUE;
    ultimoToque = aqui;
    const siguiente = rutas[repetido ? (rutas.indexOf(ruta(doc.elegido)) + 1) % rutas.length : 0];
    doc.elegir(siguiente ? buscarRuta(doc.raiz, siguiente.split("/")) ?? doc.raiz : doc.raiz);
  }

  gestos.addEventListener("pointerdown", (e) => {
    if (!lista || !cargada) return;
    e.preventDefault();
    try { gestos.setPointerCapture(e.pointerId); } catch { /* el dedo ya no está */ }
    dedos.set(e.pointerId, lugar(e));
    if (dedos.size === 1) {
      const desde = lugar(e);
      gesto = { tipo: "toque", desde, tirador: pintor.activo ? null : trazador.activo ? trazador.agarrar(desde, MARGEN_TOQUE * comun.densidad) : modo.tirador(enPixeles(desde), MARGEN_TOQUE * comun.densidad) };
    } else if (dedos.size === 2) {
      ultimoToque = null;
      cancelar(); // El segundo dedo convierte el arrastre en una pinza.
      gesto = { tipo: "pinza", ...medirPinza() };
    }
  });

  gestos.addEventListener("pointermove", (e) => {
    if (!dedos.has(e.pointerId) || !gesto) return;
    const aqui = lugar(e);
    dedos.set(e.pointerId, aqui);
    if (gesto.tipo === "toque" && Math.hypot(aqui.x - gesto.desde.x, aqui.y - gesto.desde.y) > UMBRAL) {
      // Se cuenta desde aquí, para que no dé un salto del tamaño del umbral.
      ultimoToque = null;
      const { nodo, otros } = grupo();
      const que = pintor.activo || trazador.activo ? null : modo.queArrastra(gesto.tirador, nodo);
      if (pintor.activo) {
        gesto = { tipo: pintar(gesto.desde) ? "pintar" : "nada" };
      } else if (trazador.activo && gesto.tirador) {
        trazador.empezar(gesto.tirador, aqui);
        gesto = { tipo: "punto" };
      } else if (que) {
        linea.parar();
        const antes = animador.jugador && posturaDe(doc.elegido);
        pedir("empezar", que, ...enPixeles(aqui));
        gesto = { tipo: "arrastre", nodo, otros, antes };
      } else {
        gesto = { tipo: "desplazar", ...aqui };
      }
    }
    if (gesto.tipo === "pintar") {
      pintor.seguir(aqui);
    } else if (gesto.tipo === "punto") {
      trazador.seguir(aqui);
    } else if (gesto.tipo === "arrastre") {
      arrastrar(aqui);
    } else if (gesto.tipo === "desplazar") {
      modo.desplazar(aqui.x - gesto.x, aqui.y - gesto.y);
      Object.assign(gesto, aqui);
    } else if (gesto.tipo === "pinza") {
      const ahora = medirPinza();
      modo.pinza(gesto, ahora);
      Object.assign(gesto, ahora);
    }
  });

  function levantar(e) {
    if (!dedos.delete(e.pointerId) || !gesto) return;
    if (e.type === "pointercancel") cancelar();
    else if (gesto.tipo === "arrastre" && gesto.cambios) soltar();
    else if (gesto.tipo === "pintar") dejarDePintar();
    else if (gesto.tipo === "punto") trazador.soltar();
    else if (gesto.tipo === "toque" && pintor.activo) {
      if (pintar(gesto.desde)) dejarDePintar();
    } else if (gesto.tipo === "toque" && trazador.activo) trazador.tocar(gesto.desde, MARGEN_TOQUE * comun.densidad);
    else if (gesto.tipo === "toque") (colocando ? colocar : tocar)(gesto.desde);
    // Hasta que no se levanten todos los dedos no empieza otro gesto.
    gesto = dedos.size ? { tipo: "nada" } : null;
  }
  gestos.addEventListener("pointerup", levantar);
  gestos.addEventListener("pointercancel", levantar);

  return {
    abrir, cerrar, verAnimaciones: linea.abrir,
    /** Al cambiar de proyecto: lo que se recuerda de cada escena era del otro. */
    olvidar() {
      preferidas.clear();
      emitiendo = conShader = conAspecto = conTema = false;
      tema = null;
      for (const v of Object.values(vistas)) v.olvidar();
    },
    /** Al cambiar el tamaño de la pantalla del juego: la vista 2D la vuelve a encajar. */
    reencajar: () => vistas["2D"].olvidar(),
  };
}
