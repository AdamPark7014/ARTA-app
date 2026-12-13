#!/usr/bin/env python3
"""Reemplaza las capturas de teléfono de la ficha de Google Play con la API (sin abrir Play Console).

Uso:
    python capturas-play.py --ver
    python capturas-play.py 10-inicio.png 11-eventos.png ...   (2 a 8, en el orden de la ficha)

Sube a todos los idiomas de la ficha (`phoneScreenshots`), borrando antes las que había, y confirma el cambio.
Llave: la misma de subir-play.py (PLAY_JSON o ~/.claves/play-publisher.json).
"""
from __future__ import annotations

import argparse
import mimetypes
import sys
from pathlib import Path

from google.auth.transport.requests import AuthorizedSession
from google.oauth2 import service_account

sys.path.insert(0, str(Path(__file__).resolve().parent))
API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications"
UPLOAD = "https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications"
SCOPE = "https://www.googleapis.com/auth/androidpublisher"
PAQUETE = "com.artaproducciones.ops"


def revisar(r, que):
    if r.status_code >= 300:
        sys.exit(f"Error al {que} ({r.status_code}): {r.text}")
    return r.json() if r.text else {}


def main():
    import os
    p = argparse.ArgumentParser()
    p.add_argument("archivos", nargs="*")
    p.add_argument("--ver", action="store_true")
    llave = Path(os.environ.get("PLAY_JSON") or Path.home() / ".claves" / "play-publisher.json")
    a = p.parse_args()
    if not a.ver and not 2 <= len(a.archivos) <= 8:
        sys.exit("Play pide de 2 a 8 capturas de teléfono")
    s = AuthorizedSession(service_account.Credentials.from_service_account_file(str(llave), scopes=[SCOPE]))
    edit = revisar(s.post(f"{API}/{PAQUETE}/edits"), "abrir la edición")["id"]
    base = f"{API}/{PAQUETE}/edits/{edit}"
    idiomas = [x["language"] for x in revisar(s.get(f"{base}/listings"), "leer la ficha").get("listings", [])]
    for idioma in idiomas:
        hay = revisar(s.get(f"{base}/listings/{idioma}/phoneScreenshots"), "leer capturas").get("images", [])
        print(f"{idioma}: {len(hay)} capturas de teléfono")
        if a.ver:
            continue
        revisar(s.delete(f"{base}/listings/{idioma}/phoneScreenshots"), "borrar capturas")
        for ruta in a.archivos:
            tipo = mimetypes.guess_type(ruta)[0] or "image/png"
            with open(ruta, "rb") as f:
                revisar(s.post(f"{UPLOAD}/{PAQUETE}/edits/{edit}/listings/{idioma}/phoneScreenshots",
                               params={"uploadType": "media"}, data=f.read(), headers={"Content-Type": tipo}), f"subir {ruta}")
        print(f"{idioma}: {len(a.archivos)} capturas subidas")
    if a.ver:
        s.delete(base)
        return
    revisar(s.post(f"{base}:commit"), "confirmar la edición")
    print("Ficha actualizada")


if __name__ == "__main__":
    main()
