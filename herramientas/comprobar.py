"""Comprueba que el service worker guarda exactamente los archivos de la app.

Uso: python herramientas/comprobar.py
Un archivo de más en la lista impide instalar el modo sin conexión; uno de menos
hace que la app falle en modo avión. Se ejecuta antes de cada publicación.
"""
import re
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"

codigo = (WEB / "sw.js").read_text("utf-8")
listas = re.findall(r"const (?:APP|MOTOR) = \[(.*?)\];", codigo, re.S)
en_sw = {ruta for lista in listas for ruta in re.findall(r'"([^"]+)"', lista)}
en_disco = {
    f.relative_to(WEB).as_posix() for f in WEB.rglob("*")
    if f.is_file() and f.name != "sw.js" and f.parent.name != "licencias"
}

for ruta in sorted(en_sw - en_disco):
    print(f"ERROR: sw.js incluye {ruta}, pero no existe")
for ruta in sorted(en_disco - en_sw):
    print(f"ERROR: falta añadir {ruta} a las listas de sw.js")
if en_sw != en_disco:
    sys.exit(1)
print(f"Correcto: {len(en_sw)} archivos disponibles sin conexión")
