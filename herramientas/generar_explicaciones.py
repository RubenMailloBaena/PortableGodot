"""Prepara las explicaciones de las propiedades que enseña el Inspector: web/datos/explicaciones.json.

Uso, al cambiar de versión de Godot (hace falta el editor, que las lleva dentro, también en español):
  python herramientas/generar_explicaciones.py ruta/al/editor/de/godot

Formato: {clase: {propiedad: texto}}, solo de lo que hay en propiedades.json. En el texto, lo que va entre `acentos` es código.
Las que Godot no tiene traducidas empiezan por "(en inglés)".
Los textos son de la documentación de Godot: © Juan Linietsky, Ariel Manzur y colaboradores de Godot, licencia CC BY 3.0.
"""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

DATOS = Path(__file__).resolve().parent.parent / "web" / "datos"
MAXIMO = 700  # Letras. Lo demás se lee en la documentación, con el enlace de la hoja.

# Las que Godot no explica.
PROPIAS = {"Control": {
    "anchors_preset": "A qué parte de su padre se pega: una esquina, un lado, el centro o entero. Cambia de una vez las anclas y los márgenes.",
}}

COMPLEMENTO = '''@tool
extends EditorPlugin
func _enter_tree():
	var dominio := TranslationServer.get_or_add_domain("godot.documentation")
	var salida := {}
	for t in JSON.parse_string(FileAccess.get_file_as_string("res://textos.json")):
		var r := String(dominio.translate(t))
		if r != t and r != "": salida[t] = r
	FileAccess.open("res://salida.json", FileAccess.WRITE).store_string(JSON.stringify(salida))
	get_tree().quit()
'''


def limpiar(t):
    """De las marcas de la documentación de Godot a texto corriente."""
    t = re.sub(r"\[(codeblocks?|gdscript|csharp)\b[^\]]*\].*?\[/\1\]", "", t, flags=re.S)
    t = re.sub(r"\[(?:code|kbd)[^\]]*\](.*?)\[/(?:code|kbd)\]", r"`\1`", t, flags=re.S)
    t = re.sub(r"\[(?:member|method|constant|enum|signal|param|annotation|theme_item|constructor|operator) ([^\]]+)\]",
               lambda m: f"`{m[1].removeprefix('@GlobalScope.')}`", t)
    t = re.sub(r"\[/?(?:b|i|u|s|center|url)(?:=[^\]]*)?\]", "", t)
    t = re.sub(r"\[(@?[A-Z]\w*|int|float|bool)\]", r"`\1`", t)
    t = t.replace("[br]", "\n").replace("[lb]", "[").replace("[rb]", "]")
    return re.sub(r"\n{2,}", "\n", t).strip()


def recortar(t):
    if len(t) <= MAXIMO:
        return t
    corte = max(t.rfind("\n", 0, MAXIMO), t.rfind(". ", 0, MAXIMO) + 1)
    return t[:corte if corte > MAXIMO / 3 else MAXIMO].rstrip() + " […]"


def main():
    godot = str(Path(sys.argv[1]).resolve())
    propiedades = json.loads((DATOS / "propiedades.json").read_text("utf-8"))
    with tempfile.TemporaryDirectory() as carpeta:
        c = Path(carpeta)
        subprocess.run([godot, "--headless", "--dump-extension-api-with-docs"], cwd=c, check=True, stdout=subprocess.DEVNULL, timeout=120)
        api = {x["name"]: {p["name"]: p.get("description", "") for p in x.get("properties", [])}
               for x in json.loads((c / "extension_api.json").read_text("utf-8"))["classes"]}
        hay = {clase: {p[0]: api[clase][p[0]] for p in d["props"] if api.get(clase, {}).get(p[0])} for clase, d in propiedades.items()}
        p = c / "traducir"
        (p / "addons" / "traducir").mkdir(parents=True)
        (p / "project.godot").write_text('config_version=5\n[editor_plugins]\nenabled=PackedStringArray("res://addons/traducir/plugin.cfg")\n', "utf-8")
        (p / "addons" / "traducir" / "plugin.cfg").write_text('[plugin]\nname="t"\ndescription=""\nauthor=""\nversion="1"\nscript="t.gd"\n', "utf-8")
        (p / "addons" / "traducir" / "t.gd").write_text(COMPLEMENTO, "utf-8")
        (p / "textos.json").write_text(json.dumps(sorted({t for d in hay.values() for t in d.values()})), "utf-8")
        subprocess.run([godot, "--headless", "--editor", "--path", str(p), "--language", "es"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=180)
        espanol = json.loads((p / "salida.json").read_text("utf-8"))
    salida = {clase: {n: recortar(limpiar(espanol[t]) if t in espanol else f"(en inglés) {limpiar(t)}") for n, t in d.items()} | PROPIAS.get(clase, {})
              for clase, d in hay.items()}
    salida = {k: v for k, v in salida.items() if v}
    texto = json.dumps(salida, ensure_ascii=False, separators=(",", ":"))
    (DATOS / "explicaciones.json").write_text(texto + "\n", "utf-8", newline="\n")
    todas = [t for d in salida.values() for t in d.values()]
    print(f"{len(todas)} explicaciones, {sum(t.startswith('(en inglés)') for t in todas)} en inglés, {len(texto.encode()) // 1024} KB")


main()
