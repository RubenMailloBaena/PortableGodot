// Las hojas de Ajustes del proyecto.
import { crearCampo } from "./campos.js";
import { adaptacionDe, FISICA, GRAVEDAD, gravedadDe, nombrarCapa, nombresDeCapas, pantallaDe, ponerAdaptacion, ponerGravedad, ponerPantalla } from "./configuracion.js";
import { abrirHoja, botonIcono, conEtiqueta, elemento, fila, soltarAlTocar } from "./hojas.js";
import { PISTA } from "./propiedades.js";
import { escribirValor, T } from "./valores.js";

const MODOS = [["canvas_items", "Nítido: se dibuja a la resolución del móvil"], ["viewport", "A píxeles: se dibuja pequeño y se amplía"], ["disabled", "Sin ampliar: un píxel es un píxel"]];
const ENCAJES = [["expand", "Se ve más escena por los lados"], ["keep", "Bandas negras"], ["keep_width", "Más escena, solo por arriba y abajo"],
  ["keep_height", "Más escena, solo por los lados"], ["ignore", "Se estira y se deforma"]];
const CAPAS = 32;

/**
 * @param {Record<string, string | Uint8Array>} archivos
 * @param {{ guardar(): void, alCambiarPantalla(): void }} app
 */
export function abrirConfiguracion(archivos, app) {
  const numero = (etiqueta, tipo, pista, valor, alCambiar) => {
    const campo = crearCampo({ etiqueta, tipo, pista: PISTA.RANGO, texto: pista }, (texto) => alCambiar(Number(texto)));
    return { campo, fila: conEtiqueta(campo, etiqueta, escribirValor(tipo, valor)) };
  };

  // ---------- Pantalla ----------

  const cambiarPantalla = (tamano) => {
    ponerPantalla(archivos, { ...pantallaDe(archivos), ...tamano });
    app.guardar();
    app.alCambiarPantalla();
    pintar();
  };
  const girar = (horizontal) => {
    const { ancho, alto } = pantallaDe(archivos);
    if (ancho !== alto && horizontal !== ancho > alto) cambiarPantalla({ ancho: alto, alto: ancho });
  };
  const posturas = ["Vertical", "Horizontal"].map((textContent, i) => elemento("button", { textContent, onclick: () => girar(i === 1) }));
  const [ancho, alto] = [["Ancho", "ancho"], ["Alto", "alto"]].map(([etiqueta, lado]) =>
    numero(etiqueta, T.INT, "64,4096,1", pantallaDe(archivos)[lado], (n) => cambiarPantalla({ [lado]: n })));
  const elegir = (etiqueta, clave, opciones) => {
    const actual = adaptacionDe(archivos)[clave];
    const campo = elemento("select", { onchange: () => { ponerAdaptacion(archivos, clave, campo.value); app.guardar(); pintar(); } });
    campo.append(...opciones.map(([valor, texto]) => new Option(texto, valor, false, valor === actual)));
    if (!opciones.some(([valor]) => valor === actual)) campo.append(new Option(actual, actual, false, true)); // De una versión que no se conoce.
    campo.setAttribute("aria-label", etiqueta);
    return { campo, fila: elemento("div", { className: "propiedad ancha" }, elemento("span", { className: "etiqueta", textContent: etiqueta }), campo) };
  };
  const modo = elegir("Cómo se amplía", "mode", MODOS);
  const encaje = elegir("Si el móvil es más largo o más ancho", "aspect", ENCAJES);

  function pintar() {
    const pantalla = pantallaDe(archivos);
    posturas.forEach((b, i) => b.setAttribute("aria-pressed", i === 1 ? pantalla.ancho > pantalla.alto : pantalla.ancho < pantalla.alto));
    ancho.campo.mostrar(String(pantalla.ancho));
    alto.campo.mostrar(String(pantalla.alto));
    encaje.fila.hidden = modo.campo.value === "disabled"; // Entonces Godot no hace caso.
  }

  // ---------- Gravedad ----------

  const gravedad = (dimension, unidad) => {
    const g = numero(`Gravedad ${dimension} (${unidad})`, T.FLOAT, "-100000,100000,0.01", gravedadDe(archivos, dimension), (n) => poner(n));
    const volver = botonIcono("ReloadSmall", `Restaurar la gravedad ${dimension}`, () => { g.campo.mostrar(escribirValor(T.FLOAT, GRAVEDAD[dimension])); poner(GRAVEDAD[dimension]); }, "restaurar");
    const poner = (n) => { ponerGravedad(archivos, dimension, n); app.guardar(); mirar(); };
    const mirar = () => { volver.hidden = gravedadDe(archivos, dimension) === GRAVEDAD[dimension]; };
    g.fila.lastChild.before(volver);
    mirar();
    return g.fila;
  };

  // ---------- Capas ----------

  function abrirCapas(dimension) {
    const pista = FISICA[dimension];
    const nombres = nombresDeCapas(archivos, pista);
    const lista = elemento("div", { className: "desplazable nombres" }, ...Array.from({ length: CAPAS }, (_, i) => {
      const campo = elemento("input", { value: nombres.get(i + 1) ?? "", autocomplete: "off", spellcheck: false, enterKeyHint: "done", placeholder: "Sin nombre" });
      campo.setAttribute("autocapitalize", "off");
      campo.setAttribute("autocorrect", "off");
      campo.onchange = () => { nombrarCapa(archivos, pista, i + 1, campo.value = campo.value.trim()); app.guardar(); };
      campo.onkeydown = (e) => { if (e.key === "Enter") campo.blur(); };
      return elemento("label", {}, elemento("span", { textContent: i + 1 }), campo);
    }));
    abrirHoja(`Capas de física ${dimension}`, [elemento("p", { textContent: "Los nombres salen en el Inspector, en Collision. No cambian nada en el juego." }), lista], () => abrirConfiguracion(archivos, app));
    soltarAlTocar(lista.closest("dialog"));
  }
  const filaCapas = (dimension) => fila(dimension === "2D" ? "CollisionShape2D" : "CollisionShape3D", `Capas de física ${dimension}`, () => { cerrar(); abrirCapas(dimension); },
    [...nombresDeCapas(archivos, FISICA[dimension])].map(([n, nombre]) => `${n} ${nombre}`).join(", ") || "Sin nombres");

  const contenido = elemento("div", { className: "desplazable configuracion" },
    elemento("h3", { textContent: "Pantalla" }), elemento("div", { className: "modos" }, ...posturas), ancho.fila, alto.fila,
    elemento("p", { textContent: "Lo que ya está puesto en las escenas no se recoloca, salvo lo que está anclado a un borde." }), modo.fila, encaje.fila,
    elemento("h3", { textContent: "Gravedad" }), gravedad("2D", "px/s²"), gravedad("3D", "m/s²"),
    elemento("p", {}, "La siguen los ", elemento("code", { textContent: "RigidBody" }), ". En el script de un ", elemento("code", { textContent: "CharacterBody" }), ", úsala con ",
      elemento("code", { textContent: "get_gravity()" }), "."),
    elemento("h3", { textContent: "Nombres de las capas" }), elemento("div", { className: "lista" }, filaCapas("2D"), filaCapas("3D")));
  const cerrar = abrirHoja("Ajustes del proyecto", [contenido]);
  soltarAlTocar(contenido.closest("dialog"));
  pintar();
}
