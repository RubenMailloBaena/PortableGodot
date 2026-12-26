"""Prepara lo que sabe el autocompletado de Godot: web/datos/autocompletado.json.

Uso, al cambiar de versión de Godot (hace falta el editor, porque la web no sabe hacerlo):
  1. godot --headless --dump-extension-api      crea extension_api.json en la carpeta actual
  2. python herramientas/generar_autocompletado.py ruta/extension_api.json

Formato. En todas partes, una función es "nombre(dato: Tipo, dato: Tipo = valor)Tipo que devuelve".
  clases       {clase: {p: padre, i: se puede crear, f: funciones, e: funciones estáticas, v: virtuales,
                        m: propiedades "nombre:Tipo", s: señales, c: constantes y valores de enumeraciones, n: enumeraciones}}
  basicos      {tipo: {f, e, m, c: constantes "nombre:Tipo", k: maneras de crearlo, solo los datos, x: tipo de lo que contiene}}
  funciones    las globales
  constantes   las globales
  unicos       clases que se usan por su nombre, como Input
"""
import json
import re
import sys
from pathlib import Path

DESTINO = Path(__file__).resolve().parent.parent / "web" / "datos" / "autocompletado.json"

# Lo que no se usa en un juego pequeño, o no existe en la web. Ocuparía más que todo lo demás.
SOBRA = re.compile(
    r"Extension|^(Open)?XR|^OpenXR|^WebXR|^GLTF|^FBX|^VisualShader|^RD[A-Z]|^Rendering(Device|Server)|^PhysicsServer|"
    r"^PhysicsDirect|^NavigationServer|^TextServer|^WebRTC|^ENet|^JavaClass|^JavaObject|^Native|^Accessibility|"
    r"^EngineDebugger|^EngineProfiler|^GDExtension|^ResourceImporter|^ResourceFormat|^StreamPeer|^PacketPeer|^Crypto|"
    r"^X509|^TLS|^UPNP|^UDP|^TCP|^UDS|^DTLS|^HMAC|^Script(Backtrace|Language)|^MovieWriter|^Lightmap|^CameraServer|^CameraFeed|"
    r"^GDScriptLanguage|^NavigationMeshSource|^WorkerThread|^EditorInterface|^RenderSceneBuffers|^RenderData|^CompositorEffect")


def tipo(t):
    """El tipo como se escribe en GDScript."""
    if not t:
        return ""
    if t.startswith(("enum::", "bitfield::")):
        return "int"
    if t.startswith("typedarray::"):
        dentro = tipo(re.sub(r"^\d+/\d+:", "", t[12:]))
        return f"Array[{dentro}]" if re.fullmatch(r"\w+", dentro or "") else "Array"
    if t.startswith("typeddictionary::"):
        return "Dictionary"
    return "Variant" if t.endswith("*") else t.split(",")[0]


def valor(v):
    v = v.replace('&"', '"')
    return v if len(v) <= 24 else "…"


def datos(f):
    lista = [f"{a['name']}: {tipo(a['type'])}" + (f" = {valor(a['default_value'])}" if "default_value" in a else "")
             for a in f.get("arguments", [])]
    return ", ".join(lista + (["..."] if f.get("is_vararg") else []))


def funcion(f):
    return f"{f['name']}({datos(f)}){tipo(f.get('return_value', {}).get('type') or f.get('return_type'))}"


def limpio(d):
    return {k: v for k, v in d.items() if v}


def clase(c):
    metodos = c.get("methods", [])
    propiedades = [p for p in c.get("properties", []) if "/" not in p["name"]]
    # Con la propiedad basta: set_position y get_position solo harían bulto.
    sobran = {p.get(k) for p in propiedades for k in ("setter", "getter")}
    publicos = [m for m in metodos if not m["name"].startswith("_") and m["name"] not in sobran]
    return limpio({
        "p": c.get("inherits", ""),
        "i": int(c["is_instantiable"]),
        "f": [funcion(m) for m in publicos if not m["is_static"]],
        "e": [funcion(m) for m in publicos if m["is_static"]],
        "v": [funcion(m) for m in metodos if m["is_virtual"] and m["name"].startswith("_")],
        "m": [f"{p['name']}:{tipo(p['type'])}" for p in propiedades],
        "s": [funcion(s) for s in c.get("signals", [])],
        "c": [k["name"] for k in c.get("constants", [])] + [v["name"] for e in c.get("enums", []) for v in e["values"]],
        "n": [e["name"] for e in c.get("enums", [])],
    })


def basico(b):
    metodos = b.get("methods", [])
    return limpio({
        "f": [funcion(m) for m in metodos if not m["is_static"]],
        "e": [funcion(m) for m in metodos if m["is_static"]],
        "m": [f"{p['name']}:{tipo(p['type'])}" for p in b.get("members", [])],
        "c": [f"{k['name']}:{tipo(k['type'])}" for k in b.get("constants", [])] + [f"{v['name']}:int" for e in b.get("enums", []) for v in e["values"]],
        # Sin las copias y conversiones, que solo reciben "from".
        "k": [datos(k) for k in b["constructors"] if k.get("arguments") and k["arguments"][0]["name"] != "from"],
        "x": tipo(b.get("indexing_return_type")),
    })


api = json.loads(Path(sys.argv[1]).read_text("utf-8"))
clases = {c["name"]: clase(c) for c in api["classes"] if c["api_type"] == "core" and not SOBRA.search(c["name"])}
todas = {c["name"]: c for c in api["classes"]}
for c in list(clases.values()):  # Que ninguna se quede sin su padre.
    while (padre := c.get("p")) and padre not in clases:
        c = clases[padre] = clase(todas[padre])
resultado = {
    "version": api["header"]["version_full_name"],
    "clases": clases,
    "basicos": {b["name"]: basico(b) for b in api["builtin_classes"] if b["name"] != "Nil"},
    "funciones": [funcion(f) for f in api["utility_functions"]],
    "constantes": [v["name"] for e in api["global_enums"] for v in e["values"]],
    "unicos": [s["name"] for s in api["singletons"] if s["name"] in clases],
}
DESTINO.write_text(json.dumps(resultado, ensure_ascii=False, separators=(",", ":")), "utf-8")
print(f"{len(clases)} clases, {DESTINO.stat().st_size // 1024} KB")
