"""Crea los iconos de la app a partir del logo oficial de Godot (CC BY 4.0).

Uso: python herramientas/crear_iconos.py carpeta_con_icon.png
Necesita Pillow. Solo hace falta repetirlo si cambia el diseño del icono.
"""
import sys
from pathlib import Path

from PIL import Image

FONDO = "#363d4a"  # iOS no admite transparencia en el icono: pondría negro.
DESTINO = Path(__file__).resolve().parent.parent / "web" / "iconos"

logo = Image.open(Path(sys.argv[1]) / "icon.png").convert("RGBA")
logo = logo.crop(logo.getbbox())
for lado in (180, 192):
    escala = lado * 0.78 / max(logo.size)
    pequeno = logo.resize([round(m * escala) for m in logo.size], Image.LANCZOS)
    icono = Image.new("RGB", (lado, lado), FONDO)
    icono.paste(pequeno, ((lado - pequeno.width) // 2, (lado - pequeno.height) // 2), pequeno)
    icono.save(DESTINO / f"{lado}.png", optimize=True)
