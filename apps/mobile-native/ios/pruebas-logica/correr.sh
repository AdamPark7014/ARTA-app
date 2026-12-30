#!/bin/sh
# Prueba en Docker las reglas de `ArtaApp/Data` que solo usan Foundation. Copia los archivos reales: aquí no hay duplicados.
set -e
ios="$(cd "$(dirname "$0")/.." && (pwd -W 2>/dev/null || pwd))"
MSYS_NO_PATHCONV=1 docker run --rm -v "$ios:/ios:ro" swift:5.10-jammy sh -c '
  mkdir -p /t/Sources/Logica && cp -r /ios/pruebas-logica/Package.swift /ios/pruebas-logica/Tests /t/ &&
  cp /ios/ArtaApp/Data/PayRules.swift /ios/ArtaApp/Data/Administracion.swift /ios/ArtaApp/Data/Rbac.swift /t/Sources/Logica/ &&
  cd /t && swift test'
