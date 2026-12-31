"""Reúne en web/datos/iconos.json los iconos oficiales del editor de Godot (MIT).

Uso: python herramientas/generar_iconos.py   (después de generar clases.json)
Un solo archivo con todos evita cientos de peticiones y simplifica el uso sin conexión.
Los nodos sin icono propio no se incluyen: la app usa el de su clase padre.
"""
import json
import re
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

VERSION = "4.8-stable"
BASE = f"https://raw.githubusercontent.com/godotengine/godot/{VERSION}/"
ARBOL = f"https://api.github.com/repos/godotengine/godot/git/trees/{VERSION}?recursive=1"
DATOS = Path(__file__).resolve().parent.parent / "web" / "datos"
# Iconos de los botones de la interfaz.
INTERFAZ = ["Add", "Script", "ScriptCreate", "ScriptRemove", "Rename", "Reparent", "Duplicate",
            "Remove", "UndoRedo", "MoveUp", "MoveDown", "GuiTabMenuHl", "ReloadSmall", "CenterView",
            "ToolMove", "ToolRotate", "ToolScale", "SnapGrid", "PackedScene", "Play", "Save",
            "ImageTexture", "MemberSignal", "Slot", "SpriteFrames", "SpriteSheet", "MoveLeft", "MoveRight",
            "Animation", "Key", "Stop", "Close", "Help", "HelpSearch",
            "InputEventAction", "Info",
            "TileSet", "Paint", "Rectangle", "Bucket", "Eraser", "RotateRight", "MirrorX", "Folder", "Pause", "NextFrame", "HSlider",
            "Search", "Groups", "AutoPlay", "Tools", "Shader", "CurveEdit", "CurveCurve", "CurveCreate", "CurveDelete", "Bake", "Edit", "FontFile", "Theme",
            "GuiTreeArrowRight", "GuiTreeArrowDown", "MemberMethod", "Back", "Forward", "ExternalLink",
            "ActionCopy", "ActionCut", "ActionPaste", "ListSelect",
            "AudioBusLayout", "AudioBusMute", "AudioEffect", "FileList", "FileAccess", "Clear",
            "GuiVisibilityVisible", "GuiVisibilityHidden", "Lock", "Unlock", "Group", "ToolSelect"]
# Recursos que se crean desde el inspector.
RECURSOS = [c for c, d in json.loads((DATOS / "propiedades.json").read_text("utf-8")).items() if "padre" in d]


def abrir(url):
    with urllib.request.urlopen(url, timeout=30) as r:
        return r.read().decode()


# Los iconos están en editor/icons y en la carpeta icons de cada módulo.
rutas = {}
for archivo in json.loads(abrir(ARBOL))["tree"]:
    if m := re.fullmatch(r"(?:editor|modules/\w+)/icons/(\w+)\.svg", archivo["path"]):
        rutas.setdefault(m[1], archivo["path"])


def bajar(nombre):
    return nombre, abrir(BASE + rutas[nombre]).strip() if nombre in rutas else None


clases = json.loads((DATOS / "clases.json").read_text("utf-8"))
with ThreadPoolExecutor(8) as grupo:
    iconos = dict(grupo.map(bajar, sorted({*clases, *INTERFAZ, *RECURSOS})))
print("Interfaz sin icono:", [n for n in INTERFAZ if not iconos[n]])
print("Nodos sin icono:", [n for n in clases if not iconos[n]])
lineas = [f"{json.dumps(n)}: {json.dumps(s)}" for n, s in iconos.items() if s]
(DATOS / "iconos.json").write_text("{\n" + ",\n".join(lineas) + "\n}\n", "utf-8", newline="\n")
print(len(lineas), "iconos")
