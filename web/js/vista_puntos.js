// Editar con el dedo, en la pestaña Vista, los puntos de un camino, una línea, un polígono o el contorno de una zona de
// navegación. Los puntos se cambian aquí, en la escena; el visor los dibuja y dice qué hay bajo el dedo.
import { crearCampo } from "./campos.js";
import { icono } from "./clases.js";
import { elemento } from "./hojas.js";
import { ordenar } from "./propiedades.js";
import { crearPunto, curvar, ejesDe, escribirPuntos, esCurva, insertar, leerPuntos, llevaPuntos, menos, moverAsa, seCruza, siempreCerrado,
  soloMover, valoresPara } from "./puntos.js";
import { escribirValor, leerValor, T } from "./valores.js";

const AYUDA = {
  mover: "Arrastra un punto, o tócalo para elegirlo",
  anadir: "Toca para poner un punto, también en medio de la línea",
  curvar: "Toca un punto para curvarlo o volverlo recto, y tira de sus asas",
};

/** @param vista { doc, pedir, lista, enPixeles(aqui), ruta(nodo), cualEs(), anotar(texto), alGuardar(), alCerrar() } */
export function crearTrazador(vista) {
  const { doc, pedir } = vista;
  let activo = false;
  let herramienta = "mover"; // "mover", "anadir" o "curvar".
  let datos = { puntos: [], cerrado: false };
  let elegido = -1;
  let asa = ""; // "", "entra" o "sale": cuál de las dos del punto elegido.
  let deQuien = ""; // El nodo cuyos puntos se editan.
  let arrastre = null;

  const etiqueta = elemento("span", { className: "etiqueta" });
  const hueco = elemento("div");
  const panel = elemento("div", { className: "punto", hidden: true }, etiqueta, hueco);
  const barra = elemento("div", { className: "herramientas", hidden: true });
  const boton = (texto, nombreIcono, accion) => {
    const b = elemento("button", { onclick: accion }, icono(nombreIcono), texto);
    barra.append(b);
    return b;
  };
  const usar = (cual) => () => { herramienta = cual; asa = ""; mostrar(); dibujar(); vista.anotar(AYUDA[cual]); };
  const botones = {
    mover: boton("Mover", "CurveEdit", usar("mover")),
    anadir: boton("Añadir", "CurveCreate", usar("anadir")),
    curvar: boton("Curvar", "CurveCurve", usar("curvar")),
  };
  const bQuitar = boton("Quitar", "CurveDelete", () => {
    datos.puntos.splice(elegido, 1);
    if (datos.puntos.length < 3 && !siempreCerrado(doc.elegido)) datos.cerrado = false;
    elegido = Math.min(elegido, datos.puntos.length - 1);
    asa = "";
    guardar();
  });

  const campos = [2, 3].map((ejes) => crearCampo({ nombre: "punto", etiqueta: "Punto", tipo: ejes === 3 ? T.VECTOR3 : T.VECTOR2, pista: 0, texto: "" }, (texto) => {
    colocar(leerValor(ejes === 3 ? T.VECTOR3 : T.VECTOR2, texto));
    guardar();
  }));

  /** Lleva el punto elegido, o su asa, a un sitio. El asa se mide desde el punto. */
  function colocar(lugar) {
    if (asa) moverAsa(datos.puntos[elegido], asa, lugar);
    else datos.puntos[elegido].p = lugar;
  }

  function mostrar() {
    const nodo = doc.elegido;
    const punto = datos.puntos[elegido];
    const tipo = ejesDe(nodo) === 3 ? T.VECTOR3 : T.VECTOR2;
    const campo = campos[ejesDe(nodo) - 2];
    for (const [cual, b] of Object.entries(botones)) b.setAttribute("aria-pressed", herramienta === cual);
    botones.curvar.hidden = !esCurva(nodo);
    botones.anadir.disabled = soloMover(nodo);
    bQuitar.disabled = !punto || soloMover(nodo);
    etiqueta.textContent = !punto ? (datos.puntos.length ? "Ningún punto elegido" : "Todavía no hay puntos")
      : asa ? `Asa del punto ${elegido + 1}` : `Punto ${elegido + 1} de ${datos.puntos.length}`;
    if (hueco.firstChild !== campo.elemento) hueco.replaceChildren(campo.elemento);
    hueco.style.visibility = punto ? "" : "hidden"; // Sin quitarlo, para que el dibujo no cambie de tamaño.
    if (punto) campo.mostrar(escribirValor(tipo, asa ? punto[asa] : punto.p));
  }

  /** Lo que está mal, si algo lo está. */
  function pega() {
    const { puntos } = datos;
    if (!siempreCerrado(doc.elegido) || !puntos.length) return "";
    if (puntos.length < 3) return `Le ${puntos.length === 2 ? "falta 1 punto" : "faltan 2 puntos"} para ser un polígono`;
    return seCruza(puntos) ? "Dos lados se cruzan: Godot no puede rellenarlo" : "";
  }

  /** Si el visor aún no está listo, los pedirá al cargar la escena. */
  function dibujar() {
    if (!vista.lista) return;
    pedir("editar", JSON.stringify({ ruta: vista.ruta(doc.elegido), valores: valoresPara(doc.elegido), elegido, asa,
      flechas: elegido >= 0 && herramienta !== "anadir" }));
  }

  /** Pasa los puntos a la escena y al visor, sin cerrar el cambio. */
  function aplicar() {
    escribirPuntos(doc.elegido, datos);
    dibujar();
    mostrar();
  }

  function guardar() {
    aplicar();
    ordenar(doc.elegido);
    vista.anotar(pega());
    vista.alGuardar();
  }

  function leer() {
    const quien = `${doc.ruta}:${vista.ruta(doc.elegido)}`;
    datos = leerPuntos(doc.elegido);
    if (quien !== deQuien) {
      [deQuien, elegido, asa] = [quien, -1, ""];
      herramienta = datos.puntos.length ? "mover" : "anadir";
      vista.anotar(soloMover(doc.elegido) ? "Este polígono tiene datos de cada punto, hechos en el PC: aquí solo se pueden mover" : AYUDA[herramienta]);
    }
    if (elegido >= datos.puntos.length) [elegido, asa] = [datos.puntos.length - 1, ""];
    if (herramienta === "curvar" && !esCurva(doc.elegido) || herramienta === "anadir" && soloMover(doc.elegido)) herramienta = "mover";
    mostrar();
  }

  const en3D = () => ejesDe(doc.elegido) === 3;
  const sePuede = () => llevaPuntos(doc.elegido) && doc.elegido.tipo.endsWith("3D") === (vista.cualEs() === "3D");

  const trazador = {
    panel, barra, sePuede,
    get activo() { return activo; },
    get nota() { return `${datos.puntos.length} ${datos.puntos.length === 1 ? "punto" : "puntos"}${datos.cerrado && !siempreCerrado(doc.elegido) ? ", cerrada" : ""}`; },
    abrir() {
      activo = true;
      deQuien = "";
      leer();
      panel.hidden = barra.hidden = false;
    },
    cerrar() {
      if (!activo) return;
      activo = false;
      arrastre = null;
      panel.hidden = barra.hidden = true;
      vista.anotar("");
      vista.alCerrar();
    },
    /** Tras cualquier cambio en la escena. */
    actualizar() {
      if (!activo) return;
      if (sePuede()) leer();
      else trazador.cerrar();
    },
    /** Con la escena ya cargada en el visor. */
    alCargar() { if (activo) dibujar(); },

    // ---------- Gestos ----------

    /** Lo que se puede arrastrar desde ahí, o null. */
    agarrar(aqui, margen) {
      const hay = pedir("tocar_punto", ...vista.enPixeles(aqui), margen);
      if (hay?.asa) return hay; // Las asas suelen quedar entre las flechas: van antes.
      const flecha = en3D() ? pedir("tirador", ...vista.enPixeles(aqui), margen) : null;
      if (flecha) return { flecha };
      return hay?.punto === undefined ? null : hay;
    },
    empezar(que, aqui) {
      arrastre = { que, desde: vista.enPixeles(aqui), antes: { ...doc.elegido.props }, copia: structuredClone(datos), recurso: null };
      const { propiedad, valor } = recursoDe(doc.elegido);
      if (valor) Object.assign(arrastre, { propiedad, recurso: valor, props: { ...valor.props } });
      if (que.punto !== undefined) {
        [elegido, asa] = [que.punto, que.asa];
        dibujar();
        mostrar();
      }
      const punto = datos.puntos[elegido];
      arrastre.origen = asa ? punto.p.map((v, i) => v + punto[asa][i]) : punto.p;
      if (en3D() && (que.flecha || asa)) pedir("empezar", que.flecha ?? "todo", ...arrastre.desde);
    },
    seguir(aqui) {
      const { que, desde, origen } = arrastre;
      const a = vista.enPixeles(aqui);
      const lugar = !en3D() ? pedir("llevar", ...a, ...desde, ...origen)
        : que.flecha || asa ? pedir("arrastrar", ...a).valor : pedir("llevar", ...a);
      if (!lugar) return;
      arrastre.movido = true;
      colocar(asa ? menos(lugar, datos.puntos[elegido].p) : lugar);
      aplicar();
    },
    soltar() {
      if (en3D()) pedir("soltar");
      if (arrastre.movido) guardar();
      arrastre = null;
    },
    cancelar() {
      if (en3D()) pedir("soltar");
      doc.elegido.props = arrastre.antes;
      if (arrastre.recurso) arrastre.recurso.props = arrastre.props;
      datos = arrastre.copia;
      // Si no tenía ninguno guardado, el visor se queda con los de antes de moverlos.
      arrastre = null;
      dibujar();
      mostrar();
    },
    tocar(aqui, margen) {
      const hay = pedir("tocar_punto", ...vista.enPixeles(aqui), margen);
      const { puntos } = datos;
      if (hay?.punto !== undefined) {
        const cierra = herramienta === "anadir" && hay.punto === 0 && !hay.asa && puntos.length > 2 && !siempreCerrado(doc.elegido);
        [elegido, asa] = [hay.punto, hay.asa];
        if (cierra) datos.cerrado = !datos.cerrado;
        else if (herramienta === "curvar" && !asa) curvar(datos, elegido);
        else {
          dibujar();
          return mostrar();
        }
        return guardar();
      }
      if (herramienta !== "anadir") {
        [elegido, asa] = [-1, ""];
        dibujar();
        return mostrar();
      }
      if (!hay) return vista.anotar("Ahí no hay nada donde ponerlo");
      if (hay.lado !== undefined) elegido = insertar(puntos, hay.lado, hay.t, hay.lugar);
      else elegido = puntos.push(crearPunto(hay.lugar)) - 1;
      asa = "";
      guardar();
    },
  };
  return trazador;
}

const recursoDe = (nodo) => {
  const propiedad = ["curve", "navigation_polygon"].find((n) => nodo.props[n]?.props);
  return { propiedad, valor: nodo.props[propiedad] };
};
