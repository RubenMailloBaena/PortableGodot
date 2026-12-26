// Funciones y bloques enteros para escribir de un toque. No sabe nada de la interfaz.
import { limpiar, sangriaDe } from "./gdscript.js";

/* Cada una puede tener:
 *   arriba    líneas para el principio del script, si no están ya
 *   funcion   [nombre, datos], y cuerpo: se crea la función o, si ya existe, se le añade el cuerpo
 *   bloque    líneas que van donde está el cursor
 *   elegir    el trozo que queda elegido, para escribir encima
 *   necesita  clase de la que tiene que ser el nodo */
const MOVER = ["const VELOCIDAD := 300.0"];
const PLANTILLAS = {
  "Funciones": [
    { nombre: "Al empezar", detalle: "_ready", funcion: ["_ready", ""], cuerpo: ["pass"] },
    { nombre: "En cada fotograma", detalle: "_process", funcion: ["_process", "delta: float"], cuerpo: ["pass"] },
    { nombre: "En cada paso de la física", detalle: "_physics_process", funcion: ["_physics_process", "delta: float"], cuerpo: ["pass"] },
    { nombre: "Al tocar la pantalla", detalle: "_input", funcion: ["_input", "event: InputEvent"],
      cuerpo: ["if event is InputEventScreenTouch and event.pressed:", "    print(event.position)"], elegir: "print(event.position)" },
    { nombre: "Dibujar", detalle: "_draw", necesita: "CanvasItem", funcion: ["_draw", ""], cuerpo: ["draw_circle(Vector2.ZERO, 50.0, Color.ORANGE)"] },
    { nombre: "Una función mía", detalle: "func", funcion: ["mi_funcion", ""], cuerpo: ["pass"], elegir: "mi_funcion" },
  ],
  "Movimiento": [
    { nombre: "Ir hacia el dedo", detalle: "Sin física", necesita: "Node2D", arriba: MOVER, funcion: ["_process", "delta: float"], cuerpo: [
      "if Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT): # Un dedo cuenta como el ratón.",
      "    global_position = global_position.move_toward(get_global_mouse_position(), VELOCIDAD * delta)"] },
    { nombre: "Visto desde arriba", detalle: "En todas direcciones, con choques", necesita: "CharacterBody2D", arriba: MOVER, funcion: ["_physics_process", "_delta: float"], cuerpo: [
      'var direccion := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")',
      "if Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT): # Hacia el dedo.",
      "    var camino := get_global_mouse_position() - global_position",
      "    direccion = camino.normalized() if camino.length() > 10.0 else Vector2.ZERO",
      "velocity = direccion * VELOCIDAD",
      "move_and_slide()"] },
    { nombre: "Plataformas", detalle: "Andar y saltar", necesita: "CharacterBody2D", arriba: [...MOVER, "const SALTO := -600.0"], funcion: ["_physics_process", "delta: float"], cuerpo: [
      'var direccion := Input.get_axis("ui_left", "ui_right")',
      'var saltar := Input.is_action_just_pressed("ui_accept")',
      "if Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT): # Anda hacia el dedo, y salta si está por encima.",
      "    var camino := get_global_mouse_position() - global_position",
      "    direccion = signf(camino.x) if absf(camino.x) > 20.0 else 0.0",
      "    saltar = camino.y < -150.0",
      "if not is_on_floor():",
      "    velocity += get_gravity() * delta",
      "elif saltar:",
      "    velocity.y = SALTO",
      "velocity.x = direccion * VELOCIDAD",
      "move_and_slide()"] },
    { nombre: "En 3D", detalle: "Andar por el suelo", necesita: "CharacterBody3D", arriba: ["const VELOCIDAD := 5.0"], funcion: ["_physics_process", "delta: float"], cuerpo: [
      'var direccion := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")',
      "if Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT): # Desde el centro de la pantalla hacia el dedo.",
      "    direccion = (get_viewport().get_mouse_position() - get_viewport().get_visible_rect().size / 2.0).normalized()",
      "velocity.x = direccion.x * VELOCIDAD",
      "velocity.z = direccion.y * VELOCIDAD",
      "if not is_on_floor():",
      "    velocity += get_gravity() * delta",
      "move_and_slide()"] },
  ],
  "Donde está el cursor": [
    { nombre: "Si…", detalle: "if", bloque: ["if condicion:", "    pass"], elegir: "condicion" },
    { nombre: "Si… y si no…", detalle: "if, else", bloque: ["if condicion:", "    pass", "else:", "    pass"], elegir: "condicion" },
    { nombre: "Repetir varias veces", detalle: "for, range", bloque: ["for i in range(10):", "    pass"], elegir: "10" },
    { nombre: "Por cada cosa de una lista", detalle: "for", bloque: ["for cosa in lista:", "    pass"], elegir: "lista" },
    { nombre: "Mientras…", detalle: "while", bloque: ["while condicion:", "    pass"], elegir: "condicion" },
    { nombre: "Según lo que valga", detalle: "match", bloque: ["match valor:", "    1:", "        pass", "    _:", "        pass"], elegir: "valor" },
    { nombre: "Esperar un segundo", detalle: "await", bloque: ["await get_tree().create_timer(1.0).timeout"], elegir: "1.0" },
    { nombre: "Animar una propiedad", detalle: "Tween", bloque: ["var tween := create_tween()", 'tween.tween_property(self, "position", Vector2(100, 100), 0.5)'], elegir: "Vector2(100, 100)" },
    { nombre: "Crear una copia de una escena", detalle: "La escena se elige en el Inspector", arriba: ["@export var escena: PackedScene"],
      bloque: ["var copia := escena.instantiate()", "copia.position = Vector2(100, 100)", "add_child(copia)"], elegir: "Vector2(100, 100)" },
    { nombre: "Número al azar", detalle: "randf_range", bloque: ["var azar := randf_range(0.0, 100.0)"], elegir: "0.0, 100.0" },
    { nombre: "Borrar este nodo", detalle: "queue_free", bloque: ["queue_free()"] },
    { nombre: "Volver a empezar la escena", detalle: "reload_current_scene", bloque: ["get_tree().reload_current_scene()"] },
  ],
  "Al principio del script": [
    { nombre: "Variable que sale en el Inspector", detalle: "@export", arriba: ["@export var velocidad := 300.0"], elegir: "velocidad" },
    { nombre: "Señal mía", detalle: "signal", arriba: ["signal cambiado(valor: int)"], elegir: "cambiado" },
  ],
};

/** [[apartado, [{ nombre, detalle, motivo, plantilla }]]]. `motivo`: por qué no se puede usar, o "".
 *  @param {(clase: string) => boolean} hereda del nodo que lleva el script */
export const plantillasPara = (hereda) => Object.entries(PLANTILLAS).map(([titulo, lista]) => [titulo, lista.map((plantilla) => ({
  nombre: plantilla.nombre, detalle: plantilla.detalle, plantilla,
  motivo: !plantilla.necesita || hereda(plantilla.necesita) ? "" : `Es para un ${plantilla.necesita}`,
}))]);

const nombreDe = (linea) => linea.match(/\b(?:var|const|signal)\s+([\p{L}_][\p{L}\p{N}_]*)/u)[1];

/** Pone una plantilla en un script. Devuelve { texto, inicio, fin }: cómo queda y qué trozo se deja elegido. */
export function aplicar({ arriba, funcion, cuerpo, bloque, elegir }, texto, cursor) {
  const nivel = sangriaDe(texto);
  const sangrar = (lineas, delante = "") => lineas.map((l) => delante + l.replace(/^ +/, (s) => nivel.repeat(s.length / 4)));
  let marca = null; // [desde, hasta] de lo que se acaba de poner.
  const meter = (donde, nuevo, dentro = 0) => {
    texto = texto.slice(0, donde) + nuevo + texto.slice(donde);
    if (cursor >= donde) cursor += nuevo.length;
    marca = [donde + dentro, donde + nuevo.length];
  };

  if (arriba) {
    const limpio = limpiar(texto);
    const faltan = arriba.filter((l) => !new RegExp(`^(?:@.*\\s)?(?:var|const|signal)\\s+${nombreDe(l)}(?![\\p{L}\\p{N}_])`, "mu").test(limpio));
    if (faltan.length) {
      const cabecera = texto.match(/^(?:(?:@tool|@icon|extends|class_name|#).*\n|[^\S\n]*\n(?=(?:\s*\n)*(?:@tool|@icon|extends|class_name)))*/)[0].length;
      const pegado = cabecera && texto[cabecera - 1] !== "\n" ? "\n" : "";
      const antes = `${pegado}${cabecera ? "\n" : ""}`;
      const sigue = texto.slice(cabecera);
      meter(cabecera, `${antes}${faltan.join("\n")}\n${/^\n/.test(sigue) || !sigue ? "" : "\n"}`, antes.length);
    }
  }

  if (funcion) {
    const [nombre, datos] = funcion;
    const lineas = texto.split("\n");
    const limpias = limpiar(texto).split("\n");
    const inicio = limpias.findIndex((l) => new RegExp(`^func\\s+${nombre}\\s*\\(`).test(l));
    if (inicio < 0) {
      const base = texto.trimEnd();
      const cabeza = `${base ? "\n\n\n" : ""}func ${nombre}(${datos}) -> void:\n`;
      texto = base;
      meter(base.length, `${cabeza}${sangrar(cuerpo, nivel).join("\n")}\n`, base ? 3 : 0);
    } else {
      let fin = inicio; // Su última línea con algo escrito.
      for (let i = inicio + 1; i < lineas.length && !/^\S/.test(limpias[i]); i++) if (lineas[i].trim()) fin = i;
      const hasta = (n) => lineas.slice(0, n).join("\n").length + (n ? 1 : 0);
      const suyas = limpias.slice(inicio + 1, fin + 1).map((l) => l.trim()).filter(Boolean);
      if (cuerpo.join() === "pass") { // Ya está: solo hay que ir a ella.
        const final = hasta(fin) + lineas[fin].length;
        return { texto, inicio: final, fin: final };
      }
      if (suyas.join() === "pass") {
        const n = limpias.findIndex((l, i) => i > inicio && l.trim() === "pass");
        texto = texto.slice(0, hasta(n)) + texto.slice(hasta(n) + lineas[n].length + 1);
        meter(Math.min(hasta(n), texto.length), `${sangrar(cuerpo, nivel).join("\n")}\n`);
      } else meter(hasta(fin) + lineas[fin].length, `\n${sangrar(cuerpo, nivel).join("\n")}`, 1);
      // El dato puede llamarse de otra manera, como _delta.
      const [suyo, mio] = [lineas[inicio].match(/\(\s*(\w+)/)?.[1], datos.match(/^\w+/)?.[0]];
      if (suyo && mio && suyo !== mio) {
        const puesto = texto.slice(...marca).replace(new RegExp(`\\b${mio}\\b`, "g"), suyo);
        texto = texto.slice(0, marca[0]) + puesto + texto.slice(marca[1]);
        marca[1] = marca[0] + puesto.length;
      }
    }
  }

  if (bloque) {
    const inicio = texto.lastIndexOf("\n", cursor - 1) + 1;
    const fin = texto.indexOf("\n", cursor) < 0 ? texto.length : texto.indexOf("\n", cursor);
    const linea = texto.slice(inicio, fin);
    let sangria = linea.match(/^\s*/)[0];
    if (linea.trim() && limpiar(linea).trimEnd().endsWith(":")) sangria += nivel;
    const nuevo = sangrar(bloque, sangria).join("\n");
    if (linea.trim() && linea.trim() !== "pass") meter(fin, `\n${nuevo}`, 1);
    else {
      texto = texto.slice(0, inicio) + texto.slice(fin);
      meter(inicio, nuevo);
    }
  }

  const buscado = elegir ?? (cuerpo?.join() === "pass" ? "pass" : null);
  const i = buscado ? texto.indexOf(buscado, marca?.[0] ?? 0) : -1;
  if (i >= 0 && marca && i < marca[1]) return { texto, inicio: i, fin: i + buscado.length };
  const final = marca ? marca[1] - (texto[marca[1] - 1] === "\n" ? 1 : 0) : cursor;
  return { texto, inicio: final, fin: final };
}
