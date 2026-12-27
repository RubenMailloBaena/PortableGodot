"""Servidor local para desarrollo. Uso: python herramientas/servidor.py [puerto]

En Windows los tipos MIME salen del registro y a veces .js o .wasm llegan mal,
así que aquí se fijan a mano. No envía COOP/COEP a propósito: GitHub Pages
tampoco lo hace y queremos probar en las mismas condiciones.
"""
import json
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent / "web"


class Manejador(SimpleHTTPRequestHandler):
    extensions_map = {
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json",
        ".webmanifest": "application/manifest+json",
        ".wasm": "application/wasm",
        ".png": "image/png",
        ".svg": "image/svg+xml",
        "": "application/octet-stream",
    }

    def do_PUT(self):
        # Lo único que se puede escribir: los datos que crea generar_clases.html.
        if self.path != "/__clases":
            return self.send_error(405)
        datos = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        for nombre in ("clases", "propiedades", "senales"):
            lineas = [f"{json.dumps(c)}: {json.dumps(d, ensure_ascii=False, separators=(',', ':'))}"
                      for c, d in sorted(datos[nombre].items())]
            texto = "{\n" + ",\n".join(lineas) + "\n}\n"
            (RAIZ / "datos" / f"{nombre}.json").write_text(texto, "utf-8", newline="\n")
        self.send_response(204)
        self.end_headers()

    def translate_path(self, path):
        if path == "/__clases.html":
            return str(Path(__file__).with_name("generar_clases.html"))
        return super().translate_path(path)

    def do_GET(self):
        if self.path.split("?")[0] != "/sw.js":
            return super().do_GET()
        # Igual que hace GitHub Actions, pero con la fecha del último cambio.
        version = max(f.stat().st_mtime_ns for f in RAIZ.rglob("*") if f.is_file())
        datos = (RAIZ / "sw.js").read_text("utf-8").replace("__VERSION__", str(version)).encode()
        self.send_response(200)
        self.send_header("Content-Type", self.extensions_map[".js"])
        self.send_header("Content-Length", str(len(datos)))
        self.end_headers()
        self.wfile.write(datos)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


if __name__ == "__main__":
    puerto = int(sys.argv[1]) if len(sys.argv) > 1 else 8060
    print(f"Sirviendo {RAIZ} en http://localhost:{puerto}", flush=True)
    ThreadingHTTPServer.request_queue_size = 128  # La app pide todos sus archivos a la vez, y con 5 se rechazaba alguno.
    ThreadingHTTPServer(("127.0.0.1", puerto), partial(Manejador, directory=str(RAIZ))).serve_forever()
