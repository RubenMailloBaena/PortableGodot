// Hojas para editar las animaciones de un AnimatedSprite: su recurso SpriteFrames.
import { crearCampo } from "./campos.js";
import { recorrer } from "./escena.js";
import { animacionNueva, escribirAnimaciones, fotogramaEn, imagenDe, leerAnimaciones, recortar, REPETICION, zonaDe } from "./fotogramas.js";
import { abrirHoja, botonIcono, elemento, fila, pedirTexto, soltarAlTocar } from "./hojas.js";
import { abrirImagen, comoBlob } from "./imagenes.js";
import { heredado, ordenar, PISTA } from "./propiedades.js";
import { escribirValor, leerValor, T } from "./valores.js";

const PAUSA = 1; // Segundos antes de volver a empezar, en la vista previa, una animación que no se repite.
const LADO_PREVIA = 512;
const LADO_CASILLA = 44; // Puntos: menos no se acierta con el dedo.
const MAX_CASILLAS = 128; // Columnas o filas, como en Godot.

const cuantos = (n) => (n ? `${n} ${n === 1 ? "fotograma" : "fotogramas"}` : "Sin fotogramas");
const REPETICIONES = [["No se repite", REPETICION.NUNCA], ["En bucle", REPETICION.BUCLE], ["Ida y vuelta", REPETICION.IDA_Y_VUELTA]];

/** Un campo del Inspector con su etiqueta, para usarlo en una hoja. */
function conEtiqueta(p, valor, alCambiar) {
  const campo = crearCampo(p, alCambiar);
  campo.mostrar(valor);
  return elemento("div", { className: "propiedad" }, elemento("span", { className: "etiqueta", textContent: p.etiqueta }), campo.elemento);
}

/**
 * @param {ReturnType<import("./documento.js").crearDocumento>} doc
 * @param {Record<string, string | Uint8Array>} archivos
 * @param {ReturnType<import("./vista_archivos.js").crearVistaArchivos>} recursos
 * @returns {(nodo: object) => void} abre las animaciones de un nodo
 */
export function crearVistaFotogramas(doc, archivos, recursos) {
  // ---------- Dibujar texturas ----------

  let abiertas = new Map(); // Imagen → promesa de <img>, mientras la hoja está abierta.

  function abrirDelProyecto(ruta) {
    if (!abiertas.has(ruta)) {
      abiertas.set(ruta, archivos[ruta] ? abrirImagen(comoBlob(ruta, archivos[ruta])).catch(() => null) : null);
    }
    return abiertas.get(ruta);
  }

  /** Lo que hay que dibujar de una textura, { img, zona }, o null si no se puede. */
  async function trozoDe(textura) {
    const img = await abrirDelProyecto(imagenDe(textura));
    return img && { img, zona: zonaDe(textura, img.naturalWidth, img.naturalHeight) };
  }

  /** Dibuja un trozo en el centro de un canvas, con la ampliación dada. */
  function dibujar(canvas, trozo, factor) {
    const c = canvas.getContext("2d");
    c.clearRect(0, 0, canvas.width, canvas.height);
    if (!trozo) return;
    const [x, y, w, h] = trozo.zona;
    c.imageSmoothingEnabled = factor < 1;
    c.drawImage(trozo.img, x, y, w, h, (canvas.width - w * factor) / 2, (canvas.height - h * factor) / 2, w * factor, h * factor);
  }

  function miniatura(textura) {
    const lado = 40 * Math.min(3, devicePixelRatio);
    const canvas = elemento("canvas", { className: "miniatura", width: lado, height: lado });
    if (textura) trozoDe(textura).then((t) => t && dibujar(canvas, t, lado / Math.max(t.zona[2], t.zona[3])));
    return canvas;
  }

  /** La animación en marcha. Se para sola al quitar el canvas de la página. */
  function previa(animacion) {
    const canvas = elemento("canvas", { className: "previa", width: 1, height: 1 });
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `Vista previa de ${animacion.nombre}`);
    Promise.all(animacion.fotogramas.map((f) => trozoDe(f.textura))).then((trozos) => {
      const lados = [2, 3].map((i) => Math.max(1, ...trozos.map((t) => t?.zona[i] ?? 0)));
      const factor = Math.min(1, LADO_PREVIA / Math.max(...lados));
      [canvas.width, canvas.height] = lados.map((l) => Math.ceil(l * factor));
      canvas.classList.toggle("pixelada", Math.max(...lados) <= 128);
      const inicio = performance.now();
      const dura = animacion.repeticion === REPETICION.NUNCA && animacion.velocidad > 0
        ? animacion.fotogramas.reduce((n, f) => n + f.duracion, 0) / animacion.velocidad + PAUSA : Infinity;
      let visto = -1;
      const paso = () => {
        if (!canvas.isConnected) return;
        requestAnimationFrame(paso);
        const segundos = (performance.now() - inicio) / 1000;
        const i = fotogramaEn(animacion, dura === Infinity ? segundos : segundos % dura);
        if (i !== visto) dibujar(canvas, trozos[i], factor);
        visto = i;
      };
      if (trozos.length) paso();
    });
    return canvas;
  }

  // ---------- Las animaciones de un nodo ----------

  function abrir(nodo) {
    const recurso = nodo.props.sprite_frames;
    const animaciones = leerAnimaciones(recurso);
    // En una escena hecha en el PC, varios nodos pueden compartir las mismas animaciones.
    const nodos = [...recorrer(doc.raiz)].map((r) => r.nodo).filter((n) => n.props.sprite_frames === recurso);

    const TIPOS = { animation: T.STRING_NAME, autoplay: T.STRING };
    const leer = (n, clave) => leerValor(TIPOS[clave], n.props[clave] ?? heredado(n, clave)) ?? "";
    function poner(n, clave, nombre) {
      const texto = escribirValor(TIPOS[clave], nombre);
      if (texto === (heredado(n, clave) ?? '""')) delete n.props[clave];
      else n.props[clave] = texto;
      ordenar(n);
    }

    /** Guarda los cambios. `editada` es la animación que se está tocando. */
    function guardar(editada) {
      escribirAnimaciones(recurso, animaciones);
      const llena = (a) => a?.fotogramas.length > 0;
      for (const n of nodos) {
        // Que el nodo no se quede enseñando una animación vacía, como la "default" con la que nace.
        const vista = animaciones.find((a) => a.nombre === leer(n, "animation"));
        if (llena(vista)) continue;
        const mejor = llena(editada) ? editada : animaciones.find(llena) ?? vista ?? animaciones[0];
        if (mejor && mejor !== vista) poner(n, "animation", mejor.nombre);
      }
      doc.cambio();
    }

    /** Nombre como los que permite Godot, y sin repetir. */
    async function pedirNombre(titulo, valor, boton, salvo) {
      const texto = await pedirTexto(titulo, valor, boton);
      const nombre = texto?.replace(/[/:"\\\n]/g, "_").replace(/,/g, " ").trim();
      if (!nombre) return null;
      let libre = nombre;
      for (let n = 2; animaciones.some((a) => a !== salvo && a.nombre === libre); n++) libre = `${nombre}_${n}`;
      return libre;
    }

    const lista = elemento("div", { className: "lista" });
    function pintar() {
      const sola = leer(nodo, "autoplay");
      lista.replaceChildren(...animaciones.toSorted((a, b) => (a.nombre < b.nombre ? -1 : 1)).map((a) =>
        elemento("button", { onclick: () => editar(a) }, miniatura(a.fotogramas[0]?.textura),
          elemento("span", {}, a.nombre, elemento("small", {
            textContent: `${cuantos(a.fotogramas.length)}${a.nombre === sola ? ", arranca sola" : ""}`,
          })))));
    }

    abrirHoja("Sprite Frames", [lista, elemento("button", {
      textContent: "Añadir animación",
      className: "principal",
      onclick: async () => {
        const nombre = await pedirNombre("Nueva animación", "", "Crear");
        if (!nombre) return;
        const nueva = animacionNueva(nombre);
        animaciones.push(nueva);
        guardar(nueva);
        pintar();
        editar(nueva);
      },
    })], () => { abiertas = new Map(); });
    pintar();

    // ---------- Una animación ----------

    function editar(animacion) {
      const { fotogramas } = animacion;
      let elegido = -1;
      const cambiar = () => { guardar(animacion); pintarla(); };

      const zonaPrevia = elemento("div", { className: "desplazable" });
      const rejilla = elemento("div", { className: "fotogramas" });
      const mover = (paso) => {
        [fotogramas[elegido], fotogramas[elegido + paso]] = [fotogramas[elegido + paso], fotogramas[elegido]];
        elegido += paso;
        cambiar();
      };
      const antes = botonIcono("MoveLeft", "Poner antes", () => mover(-1));
      const despues = botonIcono("MoveRight", "Poner después", () => mover(1));
      const quitar = botonIcono("Remove", "Quitar el fotograma", () => {
        fotogramas.splice(elegido, 1);
        elegido = Math.min(elegido, fotogramas.length - 1);
        cambiar();
      });
      const cual = elemento("span", { className: "etiqueta" });
      const barra = elemento("div", { className: "cabecera" }, cual, antes, despues, quitar);

      function marcar() {
        [...rejilla.children].forEach((b, i) => b.setAttribute("aria-pressed", i === elegido));
        cual.textContent = !fotogramas.length ? "Sin fotogramas"
          : elegido < 0 ? `${cuantos(fotogramas.length)}. Toca uno para moverlo o quitarlo.` : `Fotograma ${elegido + 1} de ${fotogramas.length}`;
        for (const b of [antes, despues, quitar]) b.hidden = elegido < 0;
        antes.disabled = elegido <= 0;
        despues.disabled = elegido >= fotogramas.length - 1;
      }
      const pintarPrevia = () => zonaPrevia.replaceChildren(...(fotogramas.length ? [previa(animacion)] : []));
      function pintarla() {
        pintarPrevia();
        rejilla.replaceChildren(...fotogramas.map(({ textura }, i) => elemento("button", {
          onclick: () => { elegido = elegido === i ? -1 : i; marcar(); },
        }, miniatura(textura), String(i + 1))));
        marcar();
      }
      const anadir = (texturas) => {
        fotogramas.push(...texturas.map((textura) => ({ textura, duracion: 1 })));
        cambiar();
      };

      const sola = elemento("input", { type: "checkbox", checked: leer(nodo, "autoplay") === animacion.nombre, onchange: () => {
        poner(nodo, "autoplay", sola.checked ? animacion.nombre : "");
        doc.cambio();
      } });
      const contenido = elemento("div", { className: "desplazable" },
        zonaPrevia, barra, rejilla,
        elemento("div", { className: "fila" },
          elemento("button", { textContent: "Añadir imágenes",
            onclick: () => recursos.elegirImagenes("Añadir imágenes", (rutas) =>
              anadir(rutas.map((ruta) => ({ tipo: "Texture2D", ruta })))) }),
          elemento("button", { textContent: "Hoja de sprites",
            onclick: () => recursos.elegir("Texture2D", "Hoja de sprites", (ruta) => recortarHoja(ruta, anadir)) })),
        conEtiqueta({ etiqueta: "Fotogramas por segundo", tipo: T.FLOAT, pista: PISTA.RANGO, texto: "0,120,0.01,or_greater" },
          escribirValor(T.FLOAT, animacion.velocidad), (texto) => { animacion.velocidad = Number(texto); guardar(animacion); pintarPrevia(); }),
        conEtiqueta({ etiqueta: "Repetición", tipo: T.INT, pista: PISTA.OPCIONES, texto: REPETICIONES.map((r) => r.join(":")).join(",") },
          String(animacion.repeticion), (texto) => { animacion.repeticion = Number(texto); guardar(animacion); pintarPrevia(); }),
        elemento("label", { className: "casilla" }, sola, "Arranca sola"),
        elemento("p", {}, "En un script: ", elemento("code", { textContent: `play("${animacion.nombre}")` })),
        elemento("div", { className: "lista" },
          fila("Rename", "Renombrar", async () => {
            const nombre = await pedirNombre("Renombrar animación", animacion.nombre, "Aceptar", animacion);
            if (!nombre || nombre === animacion.nombre) return;
            for (const n of nodos) {
              for (const clave of Object.keys(TIPOS)) if (leer(n, clave) === animacion.nombre) poner(n, clave, nombre);
            }
            animacion.nombre = nombre;
            guardar(animacion);
            cerrar();
            editar(animacion);
          }),
          fila("Remove", "Borrar", () => {
            animaciones.splice(animaciones.indexOf(animacion), 1);
            for (const n of nodos) if (leer(n, "autoplay") === animacion.nombre) poner(n, "autoplay", "");
            guardar();
            cerrar();
          })));
      const cerrar = abrirHoja(animacion.nombre, [contenido], pintar);
      soltarAlTocar(contenido.closest("dialog"));
      pintarla();
    }
  }

  // ---------- Recortar una hoja de sprites ----------

  async function recortarHoja(ruta, alElegir) {
    const img = await abrirDelProyecto(ruta);
    if (!img) return;
    const { naturalWidth: ancho, naturalHeight: alto } = img;
    // Se propone una sola fila si la imagen es muy ancha y, si no, 4 columnas, como en Godot; siempre con
    // fotogramas cuadrados si salen exactos.
    const enFila = ancho >= alto * 3 && ancho % alto === 0;
    let columnas = enFila ? Math.min(ancho / alto, MAX_CASILLAS) : 4;
    const cuadradas = alto * columnas / ancho;
    let filas = Number.isInteger(cuadradas) && cuadradas <= MAX_CASILLAS ? cuadradas : 4;
    let elegidas = []; // Números de casilla, en el orden en que se han tocado.
    let escala = 1; // Puntos por píxel de la imagen.

    const datos = elemento("p");
    const canvas = elemento("canvas");
    const marco = elemento("div", { className: "recorte" }, canvas);
    const anadir = elemento("button", { className: "principal", onclick: () => {
      const [w, h] = medida();
      cerrar();
      alElegir(elegidas.map((i) => recortar(ruta, (i % columnas) * w, Math.floor(i / columnas) * h, w, h)));
    } });
    const medida = () => [Math.floor(ancho / columnas), Math.floor(alto / filas)];

    function pintar() {
      const [w, h] = medida();
      const sobra = [ancho - w * columnas, alto - h * filas];
      const vale = w > 0 && h > 0;
      datos.textContent = !vale ? "Son demasiadas para esta imagen."
        : `Cada fotograma mide ${w} × ${h} píxeles.${sobra.some(Boolean) ? ` No es exacto: sobran ${sobra[0]} a lo ancho y ${sobra[1]} a lo alto.` : ""}`;
      anadir.disabled = !elegidas.length;
      anadir.textContent = elegidas.length ? `Añadir ${cuantos(elegidas.length)}` : "Toca los fotogramas en orden";

      escala = Math.max(marco.clientWidth / ancho, vale ? LADO_CASILLA / w : 0, vale ? LADO_CASILLA / h : 0);
      const [cw, ch] = [ancho * escala, alto * escala];
      const ppp = Math.min(devicePixelRatio, Math.sqrt(8e6 / (cw * ch))); // Safari limita el tamaño de un canvas.
      Object.assign(canvas.style, { width: `${cw}px`, height: `${ch}px` });
      Object.assign(canvas, { width: Math.round(cw * ppp), height: Math.round(ch * ppp) });
      const c = canvas.getContext("2d");
      c.scale(ppp, ppp);
      c.imageSmoothingEnabled = escala < 1;
      c.drawImage(img, 0, 0, cw, ch);
      if (!vale) return;
      const [a, b] = [w * escala, h * escala];
      c.lineWidth = 1;
      c.strokeStyle = "#70bafa99";
      for (let i = 0; i < columnas * filas; i++) {
        const [x, y] = [(i % columnas) * a, Math.floor(i / columnas) * b];
        c.strokeRect(x + 0.5, y + 0.5, a - 1, b - 1);
      }
      c.font = "600 14px system-ui, sans-serif";
      c.textBaseline = "top";
      for (const [puesto, i] of elegidas.entries()) {
        const [x, y] = [(i % columnas) * a, Math.floor(i / columnas) * b];
        c.fillStyle = "#70bafa59";
        c.fillRect(x, y, a, b);
        const texto = String(puesto + 1);
        c.fillStyle = "#14202c";
        c.fillRect(x, y, c.measureText(texto).width + 8, 20);
        c.fillStyle = "#70bafa";
        c.fillText(texto, x + 4, y + 4);
      }
    }

    canvas.onclick = (e) => {
      const [w, h] = medida();
      const [x, y] = [Math.floor(e.offsetX / escala / w), Math.floor(e.offsetY / escala / h)];
      if (!(x >= 0 && x < columnas && y >= 0 && y < filas)) return;
      const i = y * columnas + x;
      elegidas = elegidas.includes(i) ? elegidas.filter((otra) => otra !== i) : [...elegidas, i];
      pintar();
    };
    const casillas = (etiqueta, valor, poner) => conEtiqueta({ etiqueta, tipo: T.INT, pista: PISTA.RANGO, texto: `1,${MAX_CASILLAS},1` },
      String(valor), (texto) => { poner(Number(texto)); elegidas = []; pintar(); });
    const contenido = elemento("div", { className: "desplazable" },
      casillas("Columnas", columnas, (n) => { columnas = n; }),
      casillas("Filas", filas, (n) => { filas = n; }),
      datos,
      marco,
      elemento("div", { className: "fila" },
        elemento("button", { textContent: "Todos", onclick: () => {
          elegidas = medida().every(Boolean) ? Array.from({ length: columnas * filas }, (_, i) => i) : [];
          pintar();
        } }),
        elemento("button", { textContent: "Ninguno", onclick: () => { elegidas = []; pintar(); } })));
    const cerrar = abrirHoja("Hoja de sprites", [contenido, anadir]);
    soltarAlTocar(contenido.closest("dialog"));
    pintar();
  }

  return abrir;
}
