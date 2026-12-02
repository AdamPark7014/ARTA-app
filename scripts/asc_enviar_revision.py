#!/usr/bin/env python3
"""Manda una versión de iOS a revisión de la App Store solo con la llave de API.

Sin entrar a App Store Connect: espera a que Apple procese el build, crea (o reusa)
la versión de App Store, le liga el build, pone las novedades en todos los idiomas
y la envía a revisión. Lo usan los flujos «iOS · TestFlight» (con revision=true) e
«iOS · enviar a revisión». Guía: docs/store/IOS-APP-STORE.md.

Variables:
  ASC_KEY_PATH, ASC_KEY_ID, ASC_ISSUER_ID   llave .p8 de App Store Connect (rol Admin o App Manager)
  BUNDLE_ID        p. ej. com.artaproducciones.ops
  APP_VERSION      p. ej. 1.0.6 (versión de la tienda)
  BUILD_NUMBER     p. ej. 18
  WHATS_NEW        novedades (obligatorias para una actualización)
  WAIT_MINUTES     cuánto esperar el procesado del build (por omisión 60)
"""
from __future__ import annotations

import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from asc_signing import Asc, AscError, make_jwt  # noqa: E402

EDITABLE = {
    "PREPARE_FOR_SUBMISSION",
    "DEVELOPER_REJECTED",
    "REJECTED",
    "METADATA_REJECTED",
    "INVALID_BINARY",
}


def env(name: str, default: str | None = None) -> str:
    value = os.environ.get(name, default)
    if not value:
        sys.exit(f"Falta la variable {name}")
    return value


class Cliente:
    """Renueva el JWT (dura ~18 min) en cada llamada larga."""

    def __init__(self) -> None:
        self.key = (env("ASC_KEY_PATH"), env("ASC_KEY_ID"), env("ASC_ISSUER_ID"))
        self.asc = Asc(make_jwt(*self.key))
        self.desde = time.time()

    def call(self, *a, **k) -> dict:
        if time.time() - self.desde > 900:
            self.asc = Asc(make_jwt(*self.key))
            self.desde = time.time()
        return self.asc.call(*a, **k)


def main() -> None:
    c = Cliente()
    bundle = env("BUNDLE_ID", "com.artaproducciones.ops")
    version = env("APP_VERSION")
    build_no = env("BUILD_NUMBER")
    whats_new = env("WHATS_NEW")
    espera = int(os.environ.get("WAIT_MINUTES", "60"))

    apps = c.call("GET", "/apps", query={"filter[bundleId]": bundle})["data"]
    if not apps:
        sys.exit(f"No hay app con bundle {bundle} en App Store Connect")
    app_id = apps[0]["id"]

    # 1. Build procesado
    build = None
    limite = time.time() + espera * 60
    while time.time() < limite:
        datos = c.call(
            "GET",
            "/builds",
            query={
                "filter[app]": app_id,
                "filter[version]": build_no,
                "filter[preReleaseVersion.version]": version,
                "limit": "1",
            },
        )["data"]
        if datos:
            estado = datos[0]["attributes"].get("processingState")
            print(f"Build {version} ({build_no}): {estado}", flush=True)
            if estado == "VALID":
                build = datos[0]
                break
            if estado in {"FAILED", "INVALID"}:
                sys.exit(f"Apple rechazó el build: {estado}")
        else:
            print(f"Build {version} ({build_no}) todavía no aparece; espero…", flush=True)
        time.sleep(60)
    if not build:
        sys.exit(f"El build no quedó listo en {espera} min")

    if build["attributes"].get("usesNonExemptEncryption") is None:
        # Cumplimiento de exportación: la app solo usa HTTPS del sistema.
        c.call("PATCH", f"/builds/{build['id']}", body={
            "data": {"type": "builds", "id": build["id"], "attributes": {"usesNonExemptEncryption": False}}})
        print("Cumplimiento de exportación: sin cifrado propio")

    # 2. Versión de App Store (crea, reusa o renombra la editable)
    versiones = c.call(
        "GET", f"/apps/{app_id}/appStoreVersions",
        query={"filter[platform]": "IOS", "limit": "20"},
    )["data"]
    ver = next((v for v in versiones if v["attributes"]["versionString"] == version), None)
    if ver and ver["attributes"].get("appStoreState") not in EDITABLE:
        estado = ver["attributes"].get("appStoreState")
        if estado in {"WAITING_FOR_REVIEW", "IN_REVIEW"}:
            print(f"La versión {version} ya está en revisión ({estado}).")
            return
        sys.exit(f"La versión {version} ya existe en estado {estado}; usa un número nuevo")
    if not ver:
        editable = next((v for v in versiones if v["attributes"].get("appStoreState") in EDITABLE), None)
        if editable:
            ver = c.call("PATCH", f"/appStoreVersions/{editable['id']}", body={
                "data": {"type": "appStoreVersions", "id": editable["id"],
                         "attributes": {"versionString": version}}})["data"]
            print(f"Reuso la versión editable y la renombro a {version}")
        else:
            ver = c.call("POST", "/appStoreVersions", body={
                "data": {"type": "appStoreVersions",
                         "attributes": {"platform": "IOS", "versionString": version},
                         "relationships": {"app": {"data": {"type": "apps", "id": app_id}}}}})["data"]
            print(f"Versión {version} creada")
    ver_id = ver["id"]

    # 3. Build y novedades
    c.call("PATCH", f"/appStoreVersions/{ver_id}/relationships/build",
           body={"data": {"type": "builds", "id": build["id"]}})
    print(f"Build {build_no} ligado a {version}")
    locs = c.call("GET", f"/appStoreVersions/{ver_id}/appStoreVersionLocalizations")["data"]
    for loc in locs:
        c.call("PATCH", f"/appStoreVersionLocalizations/{loc['id']}", body={
            "data": {"type": "appStoreVersionLocalizations", "id": loc["id"],
                     "attributes": {"whatsNew": whats_new}}})
        print(f"Novedades en {loc['attributes'].get('locale')}")

    # 4. Envío a revisión (reusa un envío abierto si lo hay)
    abiertos = c.call("GET", "/reviewSubmissions", query={
        "filter[app]": app_id, "filter[platform]": "IOS",
        "filter[state]": "READY_FOR_REVIEW,UNRESOLVED_ISSUES"})["data"]
    if abiertos:
        envio = abiertos[0]
    else:
        envio = c.call("POST", "/reviewSubmissions", body={
            "data": {"type": "reviewSubmissions", "attributes": {"platform": "IOS"},
                     "relationships": {"app": {"data": {"type": "apps", "id": app_id}}}}})["data"]
    try:
        c.call("POST", "/reviewSubmissionItems", body={
            "data": {"type": "reviewSubmissionItems", "relationships": {
                "reviewSubmission": {"data": {"type": "reviewSubmissions", "id": envio["id"]}},
                "appStoreVersion": {"data": {"type": "appStoreVersions", "id": ver_id}}}}})
    except AscError as exc:
        if exc.code != 409:
            raise
        print("La versión ya estaba en el envío")
    c.call("PATCH", f"/reviewSubmissions/{envio['id']}", body={
        "data": {"type": "reviewSubmissions", "id": envio["id"], "attributes": {"submitted": True}}})
    estado = c.call("GET", f"/appStoreVersions/{ver_id}")["data"]["attributes"].get("appStoreState")
    print(f"Listo: {version} ({build_no}) enviada a revisión. Estado: {estado}. "
          "Se publica sola cuando Apple la apruebe.")


if __name__ == "__main__":
    try:
        main()
    except AscError as exc:
        sys.exit(str(exc))
