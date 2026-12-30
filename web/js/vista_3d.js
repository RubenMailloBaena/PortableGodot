// La vista 3D de la pestaña Vista: la cámara, que gira alrededor de un punto, y los arrastres. Con datos/visor_3d.gd.
import { hereda, svgDe } from "./clases.js";
import { escribirParte, leerParte, seEntiende } from "./espacio.js";
import { bloqueadoPor, recorrer } from "./escena.js";
import { ordenar } from "./propiedades.js";
import { escribirValor, leerValor, T } from "./valores.js";

const CAMPO = 70 * Math.PI / 180; // El ángulo de visión, de arriba abajo, de la cámara del visor.
const GIRO = 0.4 * Math.PI / 180; // Lo que gira por cada punto que se mueve el dedo.
const TOPE = 89 * Math.PI / 180; // Justo encima, "arriba" dejaría de tener sentido.
const MARGEN = 1.15;
const [CERCA, LEJOS] = [0.05, 5000]; // Metros.

/** @param vista lo común con la vista 2D (ver vista.js) */
export function crearVista3D(vista) {
  const { doc, lienzo, pedir } = vista;
  const camaras = new Map(); // Escena → { centro: [x, y, z], giro, inclinacion, distancia }
  const camara = () => camaras.get(doc.ruta);

  const redondo = (n) => Number(n.toFixed(2));

  function encuadrar() {
    const { centro, giro, inclinacion, distancia } = camara();
    pedir("encuadrar", ...centro, giro, inclinacion, distancia, vista.densidad);
  }

  /** Hacia dónde están la derecha, el arriba y el atrás de la cámara. */
  function ejes({ giro, inclinacion }) {
    const [sg, cg, si, ci] = [Math.sin(giro), Math.cos(giro), Math.sin(inclinacion), Math.cos(inclinacion)];
    return { derecha: [cg, 0, -sg], arriba: [-si * sg, ci, -si * cg], atras: [ci * sg, si, ci * cg] };
  }

  /** Lleva la cámara a donde se vea entero un nodo. */
  function mirar(ruta) {
    const [centro, medidas] = pedir("medir", ruta);
    const c = { giro: Math.PI / 6, inclinacion: Math.PI / 7, ...camara(), centro };
    const alto = Math.tan(CAMPO / 2) / MARGEN;
    const ancho = alto * lienzo.clientWidth / lienzo.clientHeight;
    const { derecha, arriba, atras } = ejes(c);
    const por = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    c.distancia = 1.5; // Algo sin tamaño, como una luz, se ve con lo que tiene alrededor.
    for (let i = 0; i < 8; i++) { // Cada esquina de la caja que lo rodea tiene que caber.
      const esquina = medidas.map((m, eje) => (i & (1 << eje) ? m : -m) / 2);
      c.distancia = Math.max(c.distancia, por(esquina, atras)
        + Math.max(Math.abs(por(esquina, derecha)) / ancho, Math.abs(por(esquina, arriba)) / alto));
    }
    c.distancia = Math.min(LEJOS, c.distancia);
    camaras.set(doc.ruta, c);
    encuadrar();
  }

  /** Un dedo gira la cámara. */
  function desplazar(dx, dy) {
    const c = camara();
    c.giro -= dx * GIRO;
    c.inclinacion = Math.min(TOPE, Math.max(-TOPE, c.inclinacion + dy * GIRO));
    encuadrar();
  }

  /** Dos dedos la desplazan y la acercan: lo que se mira sigue a los dedos. */
  function pinza(antes, ahora) {
    const c = camara();
    const metros = 2 * c.distancia * Math.tan(CAMPO / 2) / lienzo.clientHeight; // Por punto.
    const [dx, dy] = [(ahora.x - antes.x) * metros, (ahora.y - antes.y) * metros];
    const { derecha, arriba } = ejes(c);
    c.centro = c.centro.map((v, i) => v - dx * derecha[i] + dy * arriba[i]);
    c.distancia = Math.min(LEJOS, Math.max(CERCA, c.distancia * antes.separacion / ahora.separacion));
    encuadrar();
  }

  function porQueNo(nodo) {
    const candado = bloqueadoPor(doc.raiz, nodo);
    if (candado) return candado === nodo ? "Está bloqueado" : `Bloqueado con ${candado.nombre}`;
    if (vista.varios && vista.herramienta !== "mover") return "De uno en uno";
    if (vista.varios && nodo === doc.raiz) return "Es la raíz";
    if (hereda(nodo.tipo, "CanvasItem")) return "Se ve en 2D";
    if (!hereda(nodo.tipo, "Node3D") || !seEntiende(nodo, "position")) return "No tiene posición";
    if (nodo.tipo === "BoneAttachment3D" && nodo.props.override_pose !== "true") return "Lo lleva su hueso: mueve lo que tiene dentro";
    if (vista.herramienta === "rotar" && !seEntiende(nodo, "rotation")) return "Gira en un orden que aquí no se admite";
    // Con escala 0, la matriz ya no guarda el giro ni el tamaño.
    if (vista.herramienta !== "mover" && leerValor(T.VECTOR3, leerParte(nodo, "scale")).includes(0)) {
      return "Con escala 0, cámbiala en el Inspector";
    }
    if (vista.herramienta === "escalar") {
      // La física no cuenta con la escala: el choque no coincidiría con lo que se ve.
      if (hereda(nodo.tipo, "CollisionShape3D")) return "Cambia su tamaño en el Inspector";
      if (hereda(nodo.tipo, "RigidBody3D")) return "La física no permite escalarlo";
    }
    return null;
  }

  const PARTES = { mover: "position", rotar: "rotation", escalar: "scale" };

  /** Lo que cambia la herramienta actual, según lo que hay guardado. */
  function describir(nodo) {
    const parte = PARTES[vista.herramienta];
    const grados = parte === "rotation";
    const valores = leerValor(T.VECTOR3, leerParte(nodo, parte)).map((v) => redondo(grados ? v * 180 / Math.PI : v));
    return parte === "scale" ? `Escala ${valores.join(", ")}` : valores.map((v, i) => `${"xyz"[i]} ${v}${grados ? "°" : ""}`).join(", ");
  }

  /** Los números vienen del visor con el error de los decimales de 32 bits. */
  const LIMPIAR = {
    position: (v) => Number(v.toFixed(5)),
    rotation: (v) => Number((v * 180 / Math.PI).toFixed(2)) * Math.PI / 180,
    scale: (v) => Number(v.toPrecision(6)),
  };

  function guardar(nodo, { parte, valor }) {
    escribirParte(nodo, parte, escribirValor(T.VECTOR3, valor.map(LIMPIAR[parte])));
    ordenar(nodo);
  }

  return {
    porQueNo, describir, guardar, desplazar, pinza,
    olvidar: () => camaras.clear(),
    alAbrir() {
      if (camara()) encuadrar();
      else mirar(".");
    },
    centrar: () => mirar(doc.elegido === doc.raiz ? "." : vista.rutaElegida),
    antesDeCargar() {
      const clases = new Set([...recorrer(doc.raiz)].map(({ nodo }) => nodo.tipo).filter((c) => hereda(c, "Node3D")));
      pedir("dibujos", JSON.stringify(Object.fromEntries([...clases].map((c) => [c, svgDe(c)]))), vista.densidad);
    },
    alCargar: () => vista.anotar(vista.ventana.conLuzDePrueba ? "Luz de prueba, solo en esta vista. En el juego hace falta una." : ""),
    elegir: (nodo, otros) => pedir("elegir", vista.ruta(nodo), porQueNo(nodo) ? "" : vista.herramienta, vista.cuadricula, JSON.stringify(otros.map(vista.ruta))),
    tirador: ([x, y], margen) => pedir("tirador", x, y, margen),
    queArrastra: (tirador) => tirador,
    alSoltar: () => pedir("soltar"),
  };
}
