"""Descarga la plantilla web oficial de Godot, la verifica y deja el motor en web/motor/.

Uso: python herramientas/preparar_motor.py
Sirve igual en Windows y en GitHub Actions. Solo usa la biblioteca estándar.
"""
import hashlib
import io
import shutil
import sys
import urllib.request
import zipfile
from pathlib import Path

VERSION = "4.8-stable"
NOMBRE = f"Godot_v{VERSION}_export_templates.tpz"
URL = f"https://github.com/godotengine/godot/releases/download/{VERSION}/{NOMBRE}"
# Suma publicada por Godot en SHA512-SUMS.txt de esa misma versión.
SHA512 = (
    "1a9f118018565249d83751c9278940b08c1c00bf5c02951a55741a122cefed49"
    "7fe7178832ec3818b3887f7adab03b0e4f07b0526080325292d2a08679f7e307"
)
# Sin hilos (GitHub Pages no permite COOP/COEP) y de depuración (errores detallados).
PLANTILLA = "templates/web_nothreads_debug.zip"
# Lo que hace falta para ejecutar. El HTML y el service worker de la plantilla no se usan.
ARCHIVOS = ["godot.js", "godot.wasm", "godot.audio.worklet.js", "godot.audio.position.worklet.js"]

RAIZ = Path(__file__).resolve().parent.parent
DESCARGA = RAIZ / ".descargas" / NOMBRE
DESTINO = RAIZ / "web" / "motor"


def main():
    if not DESCARGA.exists():
        DESCARGA.parent.mkdir(exist_ok=True)
        print(f"Descargando {URL} (1,35 GB)...", flush=True)
        parcial = DESCARGA.with_suffix(".parcial")
        with urllib.request.urlopen(URL) as origen, open(parcial, "wb") as salida:
            shutil.copyfileobj(origen, salida, 1 << 20)
        parcial.replace(DESCARGA)

    print("Verificando SHA-512...", flush=True)
    with open(DESCARGA, "rb") as f:
        suma = hashlib.file_digest(f, "sha512").hexdigest()
    if suma != SHA512:
        sys.exit(f"ERROR: la suma no coincide. Borra {DESCARGA} y repite.\n  {suma}")

    DESTINO.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(DESCARGA) as tpz:
        with zipfile.ZipFile(io.BytesIO(tpz.read(PLANTILLA))) as plantilla:
            print("Contenido de la plantilla:", ", ".join(plantilla.namelist()))
            for nombre in ARCHIVOS:
                datos = plantilla.read(nombre)
                (DESTINO / nombre).write_bytes(datos)
                print(f"  {nombre}: {len(datos):,} bytes")
    print("Motor listo en", DESTINO)


if __name__ == "__main__":
    main()
