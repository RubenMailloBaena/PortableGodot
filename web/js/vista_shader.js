// El shader de un material en el Inspector: elegirlo, crearlo y abrirlo. Sus uniform son filas corrientes.
import { hereda, icono } from "./clases.js";
import { carpetaDe, unir } from "./carpetas.js";
import { nombreDeScript } from "./escena.js";
import { abrirHoja, botonIcono, elemento, fila } from "./hojas.js";
import { ordenar } from "./propiedades.js";
import { plantilla, shadersDe, tipoDe, uniformesDe } from "./shader.js";
import { sinComillas } from "./tscn.js";
import { pedirRuta } from "./vista_escena.js";

/** El texto del shader de un material, o "" si no tiene. También puede estar dentro de la escena, si se hizo en el PC. */
export function codigoDe(archivos, material) {
  const { shader } = material.props;
  return shader?.ruta ? archivos[shader.ruta] ?? "" : shader?.props?.code ? sinComillas(shader.props.code) : "";
}

export const uniformesDelMaterial = (archivos, material) => uniformesDe(codigoDe(archivos, material), archivos);

/** ¿Hay un material con shader en este valor, o en los recursos que lleva dentro? */
export const llevaShader = (valor) => Boolean(valor?.props && (valor.tipo === "ShaderMaterial" || Object.values(valor.props).some(llevaShader)));

/** De qué tipo tiene que ser el shader de un material, según quién lo lleva y en qué propiedad. */
export const tipoPara = (dueno, propiedad) => ({ process_material: "particles", sky_material: "sky" })[propiedad]
  ?? (hereda(dueno.tipo, "CanvasItem") ? "canvas_item" : dueno.tipo === "FogVolume" ? "fog" : "spatial");

/**
 * @param {ReturnType<import("./documento.js").crearDocumento>} doc
 * @param {string} tipo el que vale aquí: "canvas_item", "spatial"...
 * @param {(ruta: string) => void} abrirScript
 */
export function filaDeShader(doc, archivos, material, tipo, abrirScript) {
  const { shader } = material.props;
  const ruta = shader?.ruta;
  const poner = (nueva) => {
    material.props.shader = { tipo: "Shader", ruta: nueva };
    ordenar(material); // Primero el shader: sin él, Godot no sabe qué son sus valores.
    doc.cambio();
  };
  function elegir() {
    const lista = elemento("div", { className: "lista" });
    const cerrar = abrirHoja("Shader", [lista]);
    if (ruta in archivos) lista.append(fila("Shader", `Abrir ${ruta}`, () => { cerrar(); abrirScript(ruta); }));
    lista.append(fila("Add", "Crear un shader nuevo", async () => {
      cerrar();
      const nueva = await pedirRuta(archivos, "Nombre del shader", unir(carpetaDe(doc.ruta), `${nombreDeScript(doc.elegido.nombre)}.gdshader`), "Crear", ".gdshader");
      if (!nueva) return;
      archivos[nueva] = plantilla(tipo);
      poner(nueva);
      abrirScript(nueva);
    }));
    const otros = shadersDe(archivos).filter((r) => r !== ruta && tipoDe(archivos[r]) === tipo); // Los de otro tipo no dibujarían nada.
    if (otros.length) lista.append(elemento("h3", { textContent: "Usar uno que ya existe" }));
    lista.append(...otros.map((r) => fila("Shader", r, () => { cerrar(); poner(r); })));
  }
  const f = elemento("div", { className: "propiedad ancha" }, elemento("span", { className: "etiqueta", textContent: "Shader" }));
  f.dataset.busqueda = "shader";
  if (shader) {
    f.append(botonIcono("Remove", "Quitar Shader", () => {
      delete material.props.shader;
      doc.cambio();
    }, "restaurar"));
  }
  f.append(elemento("button", { className: "archivo", onclick: elegir },
    ...(shader ? [icono("Shader"), elemento("span", { textContent: ruta ?? "Dentro de la escena" })] : ["Vacío: tocar para elegir"])));
  const suyo = tipoDe(codigoDe(archivos, material));
  if (shader && suyo !== tipo) {
    f.append(elemento("small", { className: "error", textContent: suyo ? `Es de tipo ${suyo}, y aquí hace falta ${tipo}.` : "Le falta la línea shader_type." }));
  }
  return f;
}
