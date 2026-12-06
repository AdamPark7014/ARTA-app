#!/usr/bin/env python3
"""Reemplaza las capturas de iPhone de una versión de App Store con la API (sin abrir App Store Connect).

Uso:
    python scripts/asc_capturas.py 1.0.6 --ver
    python scripts/asc_capturas.py 1.0.6 01-inicio.png 02-eventos.png ...   (1 a 10, en el orden de la ficha)

Sube a todos los idiomas de la versión, en el juego de 6.9"/6.7" (APP_IPHONE_67, 1320x2868 o 1290x2796), borrando
antes las capturas de ese juego. Llave: ASC_KEY_PATH / ASC_KEY_ID / ASC_ISSUER_ID (por omisión C:\\dev\\secrets\\arta-ios).
"""
from __future__ import annotations

import hashlib
import os
import sys
import time

import requests

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from asc_version import app_id, llamar, sesion, versiones  # noqa: E402

TIPO = os.environ.get("ASC_TIPO_CAPTURA", "APP_IPHONE_67")


def juego(s, loc_id):
    sets = llamar(s, "GET", f"/appStoreVersionLocalizations/{loc_id}/appScreenshotSets")["data"]
    for st in sets:
        if st["attributes"]["screenshotDisplayType"] == TIPO:
            return st["id"]
    return llamar(s, "POST", "/appScreenshotSets", json={"data": {
        "type": "appScreenshotSets", "attributes": {"screenshotDisplayType": TIPO},
        "relationships": {"appStoreVersionLocalization": {"data": {"type": "appStoreVersionLocalizations", "id": loc_id}}}}})["data"]["id"]


def subir(s, set_id, ruta):
    datos = open(ruta, "rb").read()
    shot = llamar(s, "POST", "/appScreenshots", json={"data": {
        "type": "appScreenshots", "attributes": {"fileName": os.path.basename(ruta), "fileSize": len(datos)},
        "relationships": {"appScreenshotSet": {"data": {"type": "appScreenshotSets", "id": set_id}}}}})["data"]
    for op in shot["attributes"]["uploadOperations"]:
        trozo = datos[op["offset"]:op["offset"] + op["length"]]
        headers = {h["name"]: h["value"] for h in op.get("requestHeaders", [])}
        r = requests.request(op["method"], op["url"], data=trozo, headers=headers, timeout=120)
        if r.status_code >= 300:
            sys.exit(f"Subida de {ruta} falló ({r.status_code}): {r.text[:300]}")
    llamar(s, "PATCH", f"/appScreenshots/{shot['id']}", json={"data": {
        "type": "appScreenshots", "id": shot["id"],
        "attributes": {"uploaded": True, "sourceFileChecksum": hashlib.md5(datos).hexdigest()}}})
    return shot["id"]


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    version, rutas = sys.argv[1], sys.argv[2:]
    s = sesion()
    aid = app_id(s)
    v = next((x for x in versiones(s, aid) if x["attributes"]["versionString"] == version), None)
    if v is None:
        sys.exit(f"No existe la versión {version}")
    locs = llamar(s, "GET", f"/appStoreVersions/{v['id']}/appStoreVersionLocalizations")["data"]
    for loc in locs:
        set_id = juego(s, loc["id"])
        viejas = llamar(s, "GET", f"/appScreenshotSets/{set_id}/appScreenshots")["data"]
        if rutas == ["--ver"]:
            print(f"{loc['attributes']['locale']}: {len(viejas)} capturas en {TIPO}")
            continue
        if not 1 <= len(rutas) <= 10:
            sys.exit("App Store acepta de 1 a 10 capturas por juego")
        for vieja in viejas:
            llamar(s, "DELETE", f"/appScreenshots/{vieja['id']}")
        ids = [subir(s, set_id, r) for r in rutas]
        # Apple procesa cada imagen; se espera a que todas queden COMPLETE antes de dar por buena la ficha.
        for _ in range(40):
            estados = [llamar(s, "GET", f"/appScreenshots/{i}")["data"]["attributes"].get("assetDeliveryState", {}).get("state") for i in ids]
            if all(e == "COMPLETE" for e in estados):
                break
            if any(e == "FAILED" for e in estados):
                sys.exit(f"Apple rechazó alguna captura: {estados}")
            time.sleep(5)
        llamar(s, "PATCH", f"/appScreenshotSets/{set_id}/relationships/appScreenshots",
               json={"data": [{"type": "appScreenshots", "id": i} for i in ids]})
        print(f"{loc['attributes']['locale']}: {len(ids)} capturas subidas en {TIPO} ({estados})")


if __name__ == "__main__":
    main()
