"""Prepara lo que la app sabe del lenguaje de shaders de Godot: web/datos/shaders.json.

Uso, al cambiar de versión de Godot: python herramientas/generar_shaders.py
Lo lee del código de Godot, porque el motor no lo cuenta de ninguna otra forma.

Formato:
  tipos, control, palabras, pistas   nombres, en el orden de Godot
  funciones   {nombre: [["dato: tipo, dato: tipo", tipo que devuelve], ...]}, una por cada número de datos
  modos       {canvas_item: {render: modos de dibujo, stencil, comunes: {VARIABLE: tipo},
                             partes: {fragment: {VARIABLE: tipo}}, funciones: {nombre: [datos, tipo]}}}
"""
import json
import re
import urllib.request
from pathlib import Path

VERSION = "4.8-stable"
BASE = f"https://raw.githubusercontent.com/godotengine/godot/{VERSION}/servers/rendering/"
DESTINO = Path(__file__).resolve().parent.parent / "web" / "datos" / "shaders.json"
# La niebla volumétrica y las DrawableTexture no están en el renderizador web o no se usan en un juego pequeño.
MODOS = ["canvas_item", "spatial", "particles", "sky"]
CONTROL = {"if", "else", "for", "while", "do", "switch", "case", "default", "break", "continue", "return", "discard"}


def abrir(archivo):
    with urllib.request.urlopen(BASE + archivo, timeout=60) as r:
        return r.read().decode()


def trozo(texto, desde, hasta="\n};"):
    i = texto.index(desde)
    return texto[i:texto.index(hasta, i)]


lenguaje, modos = abrir("shader_language.cpp"), abrir("shader_types.cpp")

# TYPE_SAMPLER2DARRAY → sampler2DArray
claves = re.findall(r'\{ TK_(\w+), "(\w+)", ([\w |]+),', trozo(lenguaje, "KeyWord ShaderLanguage::keyword_list[]"))
nombres = {t.removeprefix("TYPE_"): n for t, n, _ in claves if t.startswith("TYPE_")}
es_pista = lambda grupos: grupos.strip() == "CF_UNSPECIFIED"

VARIOS = [({"float", "vec2", "vec3", "vec4"}, "vec_type"), ({"int", "ivec2", "ivec3", "ivec4"}, "ivec_type"),
          ({"uint", "uvec2", "uvec3", "uvec4"}, "uvec_type"), ({"bool", "bvec2", "bvec3", "bvec4"}, "bvec_type"),
          ({"mat2", "mat3", "mat4"}, "mat_type")]


def comun(tipos):
    """Cómo se llama en la documentación a un dato que admite varios tipos. Si no tiene nombre, el primero."""
    unicos = list(dict.fromkeys(tipos))
    if len(unicos) == 1:
        return unicos[0]
    return next((nombre for grupo, nombre in VARIOS if unicos[0] in grupo), unicos[0])


funciones = {}
for nombre, tipo, datos, args in re.findall(r'\{ "(\w+)", TYPE_(\w+), \{ ([\w, ]*) \}, \{ ([^}]*) \}, TAG_GLOBAL',
                                            trozo(lenguaje, "BuiltinFuncDef ShaderLanguage::builtin_func_defs[]")):
    if nombre in nombres.values():
        continue  # vec4(...) y los demás: ya están en los tipos.
    suyos = [nombres[d.removeprefix("TYPE_")] for d in datos.split(", ") if d != "TYPE_VOID"]
    funciones.setdefault(nombre, {}).setdefault(tuple(re.findall(r'"(\w+)"', args)), []).append((nombres[tipo], suyos))
de_salida = {n: [int(a), int(b)] for n, a, b in re.findall(r'\{ "(\w+)", \{ (\d), (-?\d) \} \}', trozo(lenguaje, "builtin_func_out_args[]"))}


def describir(nombre, args, formas):
    if any("sampler2D" in f[1] for f in formas):  # Con las demás texturas es igual, y casi no se usan.
        formas = [f for f in formas if "sampler2D" in f[1]]
    tipos = [comun([f[1][i] for f in formas]) for i in range(len(args))]
    return [", ".join(f"{'out ' if i in de_salida.get(nombre, []) else ''}{a}: {t}" for i, (a, t) in enumerate(zip(args, tipos))),
            comun([f[0] for f in formas])]


def leer_modo(modo):
    propio = "\n".join(re.findall(rf"^.*RSE::SHADER_{modo.upper()}\].*$", modos, re.M))
    partes = {}
    for parte, variable, tipo in re.findall(r'functions\["(\w+)"\]\.built_ins\["(\w+)"\] = .*?TYPE_(\w+)', propio):
        partes.setdefault(parte, {})[variable] = nombres[tipo]
    comunes = {**partes.pop("global", {}), **partes.pop("constants", {})}

    def lista(cual):
        for linea in re.findall(rf"\.{cual}\.push_back\((.*)\);", propio):
            nombre, *opciones = re.findall(r'"(\w+)"', linea)
            yield from (f"{nombre}_{o}" for o in opciones) if opciones else [nombre]

    # Cada bloque describe una función y dice en qué partes vale. El mismo bloque puede cambiar lo que devuelve.
    extra = {}
    for bloque in re.findall(r"\{\n\t\tShaderLanguage::StageFunctionInfo (?:.*\n)*?\t\}", modos):
        datos = ", ".join(f"{n}: {nombres[t]}" for n, t in re.findall(r'Argument\("(\w+)", ShaderLanguage::TYPE_(\w+)\)', bloque))
        tipo = ""
        for devuelve, de, nombre in re.findall(r'return_type = ShaderLanguage::TYPE_(\w+)|RSE::SHADER_(\w+)\].*stage_functions\["(\w+)"\]', bloque):
            tipo = nombres[devuelve] if devuelve else tipo
            if de == modo.upper():
                extra[nombre] = [datos, tipo]
    return {"render": list(lista("modes")), "stencil": list(lista("stencil_modes")), "comunes": comunes, "partes": partes, "funciones": extra}


datos = {
    "tipos": list(nombres.values()),
    "control": [n for _, n, _ in claves if n in CONTROL],
    "palabras": [n for t, n, g in claves if not t.startswith("TYPE_") and n not in CONTROL and not es_pista(g)],
    "pistas": [n for _, n, g in claves if es_pista(g) and "blit" not in n],
    "funciones": {n: [describir(n, args, formas) for args, formas in v.items()] for n, v in funciones.items()},
    "modos": {m: leer_modo(m) for m in MODOS},
}
lineas = [f'"{k}": {json.dumps(v, separators=(",", ":"))}' for k, v in datos.items()]
DESTINO.write_text("{\n" + ",\n".join(lineas) + "\n}\n", "utf-8", newline="\n")
print(len(datos["funciones"]), "funciones;", {m: sum(map(len, d["partes"].values())) for m, d in datos["modos"].items()}, "variables")
