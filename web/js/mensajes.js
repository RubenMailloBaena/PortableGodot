// Los print y los errores, encima del juego, como los mensajes en pantalla de Unreal. Enteros están en Salida (panel.js).
// Un print en cada fotograma no puede frenar al juego: aquí solo se apunta, y se dibuja como mucho cada `CADA` milisegundos.
import { elemento } from "./hojas.js";

const MAXIMO = 6;
const CADA = 100;
const DURA = { salida: 4000, alerta: 8000, error: 8000 };
const SE_VA = 400; // Lo que tarda en desvanecerse. Igual en app.css.

/** De lo que escribe el motor, su primera línea, sin lo que ya dice el color. Lo demás (dónde ha sido) empieza por espacios. */
function resumir(texto, clase) {
  if (!texto.trim() || (clase === "error" && /^\s/.test(texto))) return null;
  if (clase !== "error") return { clase, texto };
  return { clase: /^(USER )?WARNING: /.test(texto) ? "alerta" : "error", texto: texto.replace(/^(?:USER )?(?:SCRIPT |SHADER )?(?:ERROR|WARNING): /, "") };
}

/** @param {HTMLElement} lugar no puede recibir toques: están sobre el juego */
export function crearMensajes(lugar) {
  let lista = []; // [{ clase, texto, veces, hasta, linea }], los nuevos al final
  let activos = false;
  let reloj = null;
  let cuando = 0; // La hora del próximo dibujo.
  let ultimo = 0;

  function dibujarA(hora) {
    hora = Math.max(hora, ultimo + CADA);
    if (reloj !== null && cuando <= hora) return;
    clearTimeout(reloj);
    cuando = hora;
    reloj = setTimeout(dibujar, hora - performance.now());
  }

  function dibujar() {
    reloj = null;
    const ahora = ultimo = performance.now();
    lista = lista.filter((m) => ahora < m.hasta + SE_VA);
    for (const m of lista) {
      if (!m.linea) {
        m.cuantos = elemento("b");
        m.linea = elemento("div", { className: m.clase }, elemento("span", { textContent: m.texto }), m.cuantos);
      }
      const cuantos = m.veces > 1 ? `×${m.veces}` : "";
      if (m.cuantos.textContent !== cuantos) m.cuantos.textContent = cuantos;
      m.linea.classList.toggle("se-va", ahora >= m.hasta);
    }
    const lineas = lista.map((m) => m.linea);
    for (const vieja of [...lugar.children]) if (!lineas.includes(vieja)) vieja.remove();
    lugar.append(...lineas.filter((l) => !l.isConnected)); // Las que siguen no se mueven: siempre están en el mismo orden.
    if (lista.length) dibujarA(Math.min(...lista.map((m) => (ahora < m.hasta ? m.hasta : m.hasta + SE_VA))));
  }

  return {
    escribir(textoEntero, claseDada) {
      const nuevo = activos && resumir(textoEntero, claseDada);
      if (!nuevo) return;
      const { clase, texto } = nuevo;
      const ahora = performance.now();
      const igual = lista.find((m) => m.texto === texto && m.clase === clase && ahora < m.hasta + SE_VA);
      if (igual) {
        igual.veces++;
        igual.hasta = ahora + DURA[clase];
      } else {
        lista.push({ clase, texto, veces: 1, hasta: ahora + DURA[clase] });
        // Sobra el más antiguo. Un print en cada fotograma no puede llevarse por delante a los errores.
        if (lista.length > MAXIMO) lista.splice(Math.max(0, lista.slice(0, -1).findIndex((m) => m.clase === "salida")), 1);
      }
      dibujarA(ahora);
    },
    /** Al dejar de verse, se olvidan. */
    activar(si) {
      if (activos === si) return;
      activos = si;
      clearTimeout(reloj);
      reloj = null;
      lista = [];
      lugar.replaceChildren();
    },
  };
}
