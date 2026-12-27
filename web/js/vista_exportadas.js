// Las filas del Inspector para las variables @export que no se parecen a una propiedad de Godot: escenas, nodos, archivos, recursos propios, listas y diccionarios.
import { buscarDesde, rutaEntre } from "./animaciones.js";
import { cargadasCon, escenasDe } from "./archivos.js";
import { crearCampo, opciones } from "./campos.js";
import { icono } from "./clases.js";
import { padreDe, recorrer, rutaDe } from "./escena.js";
import { anotarNodo, escribirLista, esDe, leerLista, mismaClave, vacioDe } from "./exportadas.js";
import { abrirHoja, botonIcono, conEtiqueta, elemento, fila, soltarAlTocar } from "./hojas.js";
import { esModelo, modelosEn } from "./modelos.js";
import { tipoDe } from "./recursos.js";
import { comillas } from "./tscn.js";
import { escribirPares, leerPares, leerValor, T } from "./valores.js";
import { muestra } from "./vista_archivos.js";

const MAXIMO = 200; // Elementos de una lista o de un diccionario que se enseñan.

/**
 * @param {ReturnType<import("./documento.js").crearDocumento>} doc una escena, o un recurso propio
 * @param {Record<string, string | Uint8Array>} archivos
 * @param {{ crearPropiedad: (objeto: object, p: object) => HTMLElement,
 *   elegirArchivo: (clase: string, titulo: string, alElegir: (ruta: string) => void) => void, alCrearLista: (lista: object, objeto: object, p: object) => void,
 *   crearRecurso: (objeto: object, p: object, recurso: object) => HTMLElement, propios(): ReturnType<import("./vista_recursos.js").crearVistaRecursos> }} ayudas
 */
export function crearFilasDeGuion(doc, archivos, { crearPropiedad, elegirArchivo, alCrearLista, crearRecurso, propios }) {
  // ---------- Hojas para elegir ----------

  function elegirEscena(titulo, alElegir) {
    const poner = (ruta) => () => { cerrar(); alElegir({ tipo: "PackedScene", ruta }); };
    const escenas = escenasDe(archivos).map((ruta) => {
      const vuelve = cargadasCon(archivos, ruta).has(doc.ruta);
      const f = fila("PackedScene", ruta, poner(ruta), vuelve && (ruta === doc.ruta ? "Es la escena abierta" : `Ya carga ${doc.ruta}`));
      f.disabled = vuelve;
      return f;
    });
    const cerrar = abrirHoja(titulo, [elemento("div", { className: "lista" }, ...escenas,
      ...modelosEn(archivos).map((ruta) => fila("MeshInstance3D", ruta, poner(ruta)))),
    ...(escenas.some((f) => f.disabled) ? [elemento("p", {
      textContent: 'Dos escenas no se pueden cargar la una a la otra: el juego podría no arrancar. Para eso, usa @export_file("*.tscn") y load().',
    })] : [])]);
  }

  function elegirNodo(titulo, { nodo: pedidos }, alElegir) {
    const desde = doc.elegido;
    const valen = [...recorrer(doc.raiz)].map((r) => r.nodo).filter((n) => esDe(archivos, n, pedidos));
    const filas = valen.map((n) => {
      const padre = padreDe(doc.raiz, n);
      return fila(n.tipo, n.nombre, () => { cerrar(); alElegir(`NodePath(${comillas(rutaEntre(doc.raiz, desde, n))})`); },
        n === desde ? "Este mismo nodo" : padre && padre !== doc.raiz && `En ${rutaDe(doc.raiz, padre).join("/")}`);
    });
    const que = pedidos.map(({ clase, guion }) => clase ?? guion).join(" o ");
    const cerrar = abrirHoja(titulo, [filas.length ? elemento("div", { className: "lista" }, ...filas)
      : elemento("p", { textContent: `En esta escena no hay ningún nodo que valga: tiene que ser ${que}.` })]);
  }

  function elegirRuta(titulo, { archivos: finales }, alElegir) {
    const valen = Object.keys(archivos).filter((r) => (finales.length ? finales.some((f) => r.endsWith(f)) : !/^project\.godot$|\.import$/.test(r))).sort();
    const cerrar = abrirHoja(titulo, [valen.length
      ? elemento("div", { className: "lista" }, ...valen.map((r) =>
        fila(r.endsWith(".gd") ? "Script" : r.endsWith(".tscn") ? "PackedScene" : esModelo(r) ? "MeshInstance3D" : "ResourcePreloader", r,
          () => { cerrar(); alElegir(comillas(`res://${r}`)); })))
      : elemento("p", { textContent: `El proyecto no tiene archivos ${finales.map((f) => `*${f}`).join(", ")}.` })]);
  }

  /** Pide la clave de un diccionario. No deja repetir una de `usadas`: Godot solo se quedaría con la última. */
  function pedirClave(titulo, p, usadas, actual, alElegir) {
    const repetida = (clave) => usadas.some((u) => mismaClave(p, u, clave));
    if (p.datos) return propios().elegir(titulo, p.datos, doc.ruta, (valor) => (valor ? alElegir(valor) : doc.refrescar()), usadas.map((u) => u.ruta));
    const fijas = p.valores ? opciones(p.texto).map(([nombre, n]) => [nombre, String(n)]) : p.tipo === T.BOOL ? [["false", "false"], ["true", "true"]] : null;
    if (fijas) {
      const cerrar = abrirHoja(titulo, [elemento("div", { className: "lista" }, ...fijas.map(([nombre, clave]) => {
        const f = fila("Key", nombre, () => { cerrar(); alElegir(clave); }, repetida(clave) && "Ya está puesta");
        f.disabled = repetida(clave);
        return f;
      }))]);
      return;
    }
    let clave = actual ?? vacioDe(p);
    if (actual === undefined && p.tipo === T.INT) while (repetida(clave)) clave = String(Number(clave) + 1);
    const error = elemento("p", { className: "error", hidden: true });
    const campo = crearCampo({ ...p, etiqueta: "Clave" }, (texto) => { clave = texto; error.hidden = true; });
    const formulario = elemento("form", { className: "con-clave desplazable" }, conEtiqueta(campo, "Clave", clave), error,
      elemento("button", { className: "principal", textContent: actual === undefined ? "Añadir" : "Cambiar" }));
    formulario.onsubmit = (e) => {
      e.preventDefault();
      document.activeElement?.blur(); // Guarda lo que se estaba escribiendo.
      error.textContent = leerValor(p.tipo, clave) === "" ? "Escribe la clave" : repetida(clave) ? "Esa clave ya está" : "";
      error.hidden = !error.textContent;
      if (error.textContent) return;
      cerrar();
      alElegir(clave);
    };
    formulario.onkeydown = (e) => {
      if (e.key !== "Enter" || !e.target.matches("input")) return;
      e.preventDefault();
      formulario.requestSubmit();
    };
    for (const b of campo.elemento.querySelectorAll("button")) b.type = "button"; // El de cambiar el signo no acaba.
    const cerrar = abrirHoja(titulo, [formulario]);
    soltarAlTocar(formulario);
    if (campo.elemento.matches("input")) campo.elemento.focus();
  }

  /** Cómo se lee una clave. */
  function textoDeClave(p, clave) {
    if (p.datos) return clave.ruta ?? "Vacía";
    const valor = leerValor(p.tipo, clave);
    if (p.valores) return opciones(p.texto).find(([, n]) => n === valor)?.[0] ?? clave;
    return Array.isArray(valor) ? valor.map((n) => Number(n.toFixed(3))).join(", ") : String(valor ?? clave);
  }

  /** La hoja que toca para elegir un valor, o null si se escribe en un campo. */
  const hojaPara = (p) => (p.escena ? elegirEscena
    : p.datos ? (titulo, alElegir) => propios().elegir(titulo, p.datos, doc.ruta, (valor) => (valor ? alElegir(valor) : doc.refrescar()))
    : p.nodo ? (titulo, alElegir) => elegirNodo(titulo, p, alElegir)
      : p.archivos ? (titulo, alElegir) => elegirRuta(titulo, p, alElegir) : null);

  // ---------- Filas ----------

  function cabeza(p, quitar) {
    const nombre = elemento("span", { className: "etiqueta", textContent: p.etiqueta });
    if (p.nota) nombre.append(elemento("small", { textContent: ` ${p.nota}` }));
    const f = elemento("div", { className: "propiedad ancha" }, nombre, ...(quitar ? [quitar] : []));
    f.dataset.busqueda = `${p.nombre} ${p.etiqueta}`.toLowerCase();
    return f;
  }

  /** Lo que se enseña de un valor: [icono, o el nombre de uno, texto], o null si está vacío. */
  function muestraDe(p, valor) {
    if (p.escena) return valor?.ruta ? [esModelo(valor.ruta) ? "MeshInstance3D" : "PackedScene", valor.ruta] : null;
    if (p.datos) {
      if (valor?.props) return ["ResourcePreloader", valor.tipo === "Resource" ? "El de la escena original" : valor.tipo];
      return valor?.ruta ? [muestra(archivos, valor.ruta), valor.ruta in archivos ? valor.ruta : `Falta ${valor.ruta}`] : null;
    }
    if (p.archivos) return leerValor(p.tipo, valor) ? ["ResourcePreloader", leerValor(p.tipo, valor).replace("res://", "")] : null;
    const ruta = leerValor(T.NODE_PATH, valor);
    if (!ruta) return null;
    const hallado = buscarDesde(doc.raiz, doc.elegido, ruta);
    if (!hallado) return ["Node", `No está: ${ruta}`];
    return hallado.resto ? ["Node", `${hallado.nodo.nombre}/${hallado.resto}`] : [hallado.nodo.tipo, hallado.nodo.nombre];
  }

  function filaDeElegir(objeto, p) {
    const defecto = objeto.base?.[p.nombre] ?? p.defecto;
    const propia = p.nombre in objeto.props;
    const quitar = botonIcono(defecto && muestraDe(p, defecto) ? "ReloadSmall" : "Remove", `Quitar ${p.etiqueta}`, () => {
      delete objeto.props[p.nombre];
      doc.cambio();
    }, "restaurar");
    quitar.hidden = !propia;
    const f = cabeza(p, quitar);
    const valor = objeto.props[p.nombre] ?? defecto;
    if (p.datos && propia && valor.props?.script) { // Está aquí dentro: se rellena sin salir.
      f.append(crearRecurso(objeto, p, valor));
      return f;
    }
    if (p.datos && valor?.ruta in archivos) {
      f.append(botonIcono("Edit", `Editar ${valor.ruta}`, () => propios().ver(valor.ruta, () => doc.refrescar()), "restaurar"));
    }
    const actual = muestraDe(p, valor);
    f.append(elemento("button", { className: "archivo", onclick: () => hojaPara(p)(p.etiqueta, (valor) => {
      objeto.props[p.nombre] = valor;
      if (p.referencia) anotarNodo(objeto, p.nombre);
      doc.cambio();
    }) }, ...(actual ? [typeof actual[0] === "string" ? icono(actual[0]) : actual[0], elemento("span", { textContent: actual[1] })] : ["Vacío: tocar para elegir"])));
    return f;
  }

  /** Los elementos de una lista, como si fueran las propiedades "0", "1"… de un objeto: así sirven las mismas filas. */
  function comoObjeto(elementos, que, guardar, objeto, p) {
    const props = new Proxy(elementos, {
      set(lista, clave, valor) { lista[clave] = valor; guardar(); return true; },
      deleteProperty(lista, clave) { lista[clave] = vacioDe(que); guardar(); return true; },
    });
    const suelto = { tipo: "", get props() { return props; }, set props(nuevas) { Object.assign(elementos, nuevas); guardar(); } };
    alCrearLista(suelto, objeto, p);
    return suelto;
  }

  /** Una lista o un diccionario. Las claves van aparte de los valores, en el mismo orden. */
  function filaDeLista(objeto, p) {
    const defecto = objeto.base?.[p.nombre] ?? p.defecto;
    const valor = objeto.props[p.nombre] ?? defecto;
    const pares = p.diccionario && valor !== undefined ? leerPares(valor) : undefined;
    const elementos = p.lista && valor !== undefined ? leerLista(valor, p.lista) : pares?.map(([, v]) => v);
    const claves = pares?.map(([clave]) => clave) ?? [];
    const quitar = botonIcono("ReloadSmall", `Restaurar ${p.etiqueta}`, () => {
      delete objeto.props[p.nombre];
      doc.cambio();
    }, "restaurar");
    quitar.hidden = !(p.nombre in objeto.props);
    const f = cabeza(p, quitar);
    if (!elementos && !p.nota || elementos?.length > MAXIMO) {
      f.append(elemento("small", { textContent: elementos ? `Tiene ${elementos.length} elementos: demasiados para editarlos aquí` : "No se puede editar aquí" }));
      return f;
    }
    if (!(p.nombre in objeto.props) && elementos?.some((e) => e.props)) { // Son los mismos objetos que los de la otra escena.
      f.append(elemento("small", { textContent: `Se cambia en ${objeto.instancia}` }));
      return f;
    }
    const que = p.lista?.elemento ?? p.diccionario.valor;
    const lista = elementos ?? []; // Si el script le da un valor que no se sabe calcular, se empieza de cero.
    const guardar = () => {
      const nuevo = p.lista ? escribirLista(lista, p.lista) : escribirPares(lista.map((v, i) => [claves[i], v]), p.diccionario.tipos);
      if (JSON.stringify(nuevo) === JSON.stringify(defecto)) delete objeto.props[p.nombre];
      else objeto.props[p.nombre] = nuevo;
      if (que.referencia) anotarNodo(objeto, p.nombre);
    };
    const cambiar = (hacer) => () => { hacer(); guardar(); doc.cambio(); };
    const suelto = comoObjeto(lista, que, guardar, objeto, p);
    const filas = p.diccionario ? lista.map(filaDePareja) : lista.map((_, i) => {
      const suya = crearPropiedad(suelto, { ...que, nombre: String(i), etiqueta: String(i), defecto: vacioDe(que) });
      suya.dataset.busqueda = f.dataset.busqueda;
      suya.querySelector(":scope > .restaurar")?.remove(); // Para eso está el de quitar el elemento.
      const subir = botonIcono("MoveUp", `Subir ${p.etiqueta} ${i}`, cambiar(() => { [lista[i - 1], lista[i]] = [lista[i], lista[i - 1]]; }), "restaurar");
      subir.disabled = i === 0;
      suya.querySelector(":scope > .etiqueta").after(subir,
        botonIcono("Remove", `Quitar ${p.etiqueta} ${i}`, cambiar(() => lista.splice(i, 1)), "restaurar"));
      return suya;
    });
    /** Arriba, la clave, que al tocarla se cambia; debajo, el valor. */
    function filaDePareja(_, i) {
      const nombre = textoDeClave(p.diccionario.clave, claves[i]);
      const suya = crearPropiedad(suelto, { ...que, nombre: String(i), etiqueta: nombre, defecto: vacioDe(que) });
      suya.dataset.busqueda = f.dataset.busqueda;
      suya.querySelector(":scope > .restaurar")?.remove(); // Para eso está el de quitar la pareja.
      if (que.tipo !== T.BOOL) suya.classList.add("ancha");
      const clave = elemento("button", { className: "pareja", textContent: nombre, onclick: () => pedirClave(`Clave de ${p.etiqueta}`, p.diccionario.clave,
        claves.filter((_, n) => n !== i), claves[i], (nueva) => cambiar(() => { claves[i] = nueva; })()) });
      clave.setAttribute("aria-label", `Cambiar la clave ${nombre}`);
      const quitarla = cambiar(() => { claves.splice(i, 1); lista.splice(i, 1); });
      suya.querySelector(":scope > .etiqueta").replaceWith(clave, botonIcono("Remove", `Quitar ${nombre}`, quitarla, "restaurar"));
      return suya;
    }
    const elegir = hojaPara(que) ?? (/^(Texture2D|AudioStream)$/.test(que.texto)
      ? (titulo, alElegir) => elegirArchivo(que.texto, titulo, (ruta) => alElegir({ tipo: tipoDe(ruta), ruta })) : null);
    const poner = (nuevo) => cambiar(() => lista.push(nuevo))();
    const ponerPareja = () => pedirClave(p.etiqueta, p.diccionario.clave, claves, undefined, (clave) => { claves.push(clave); poner(vacioDe(que)); });
    const anadir = elemento("button", { className: "anadir", onclick: () => (p.diccionario ? ponerPareja() : elegir ? elegir(p.etiqueta, poner) : poner(vacioDe(que))) },
      icono("Add"), "Añadir");
    f.append(elemento("div", { className: "recurso elementos" }, ...filas, anadir));
    return f;
  }

  function filaConAviso(p) {
    const f = cabeza(p);
    f.className = "propiedad sin-campo";
    f.append(elemento("small", { textContent: p.aviso }));
    return f;
  }

  /** La fila de una variable, o null si es como la de cualquier propiedad. */
  return (objeto, p) => (objeto.tipo === "Resource" && (p.nodo || p.lista?.elemento.nodo || p.diccionario?.valor.nodo) ? filaConAviso({ ...p, aviso: "Un recurso no puede guardar nodos" }) : p.aviso ? filaConAviso(p) : p.lista || p.diccionario ? filaDeLista(objeto, p)
      : hojaPara(p) ? filaDeElegir(objeto, p) : null);
}
