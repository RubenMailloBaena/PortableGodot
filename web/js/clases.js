// Catálogo de nodos (sacado del motor) e iconos oficiales del editor de Godot.

export const leerDatos = async (ruta) => {
  const r = await fetch(ruta);
  if (!r.ok) throw new Error(`No se pudo cargar ${ruta}`);
  return r.json();
};
const [clases, iconos] = await Promise.all([leerDatos("datos/clases.json"), leerDatos("datos/iconos.json")]);

export function hereda(clase, base) {
  for (let c = clase; c; c = clases[c]?.[0]) if (c === base) return true;
  return false;
}

export const padreDeClase = (clase) => clases[clase]?.[0];

const grupoDe = (c) =>
  hereda(c, "Node2D") ? "2D" : hereda(c, "Control") ? "Interfaz" : hereda(c, "Node3D") ? "3D" : "Otros";

/** [{clase, grupo}] de los nodos que se pueden crear, por orden alfabético. */
export const CREABLES = Object.keys(clases)
  .filter((c) => clases[c][1] && c !== "MissingNode") // MissingNode es interno.
  .map((clase) => ({ clase, grupo: grupoDe(clase) }));

export const HABITUALES = ["Node2D", "Sprite2D", "AnimatedSprite2D", "CharacterBody2D", "StaticBody2D",
  "RigidBody2D", "Area2D", "CollisionShape2D", "Camera2D", "TileMapLayer", "Label", "Button",
  "CanvasLayer", "ColorRect", "Timer", "AudioStreamPlayer", "AnimationPlayer", "Node"];

export function svgDe(nombre) {
  let c = nombre.replace(/^AudioEffect.*/, "AudioEffect"); // Todos comparten el suyo.
  while (c && !iconos[c]) c = clases[c]?.[0];
  return iconos[c || "Node"];
}

/** Imagen con el icono de un nodo (o de su clase padre) o de la interfaz. */
export function icono(nombre) {
  const img = document.createElement("img");
  img.className = "icono";
  img.alt = "";
  img.src = "data:image/svg+xml," + encodeURIComponent(svgDe(nombre));
  return img;
}
