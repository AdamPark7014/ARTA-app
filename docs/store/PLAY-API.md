# Subir apps a Google Play con la API (cualquier app de la cuenta)

Desde el 02-12-2026 las apps de Android ya no se suben a mano en Play Console:
un script las sube con una cuenta de servicio. Sirve para ARTA y para cualquier
app de la misma cuenta de desarrollador (NEXARA, Finanvoz, Ágora UDLAP y las
que se creen después).

## Lo que ya existe (no repetir)

| Pieza | Valor |
|---|---|
| Cuenta de desarrollador de Play | NEXARA, id `6272333329478326909`, entrando con la cuenta de Google de Adam |
| Proyecto de Google Cloud | `nexara-app` (ahí se habilitó «Google Play Android Developer API») |
| Cuenta de servicio | `arta-play-publisher@nexara-app.iam.gserviceaccount.com` |
| Permisos en Play | Administradora de la cuenta: todas las apps, actuales y futuras |
| Llave JSON | Solo en la computadora de Adam: `%USERPROFILE%\.claves\play-publisher.json`. **Nunca en el repo, chat ni correo.** |
| Script | `apps/mobile-native/android/scripts/subir-play.py` |

## Guardar la llave en un lugar seguro (cualquiera puede hacerlo)

La llave es un archivo `.json` que Google Cloud descarga a la carpeta Descargas con un nombre
como `nexara-app-1a2b3c4d5e6f.json`. Quien la tenga puede publicar en todas las apps de la
cuenta, así que:

1. **Muévela, no la copies**, a la carpeta `.claves` de tu usuario, con el nombre fijo
   `play-publisher.json`. En Windows, en PowerShell:
   ```powershell
   $dir = "$env:USERPROFILE\.claves"
   New-Item -ItemType Directory -Force $dir | Out-Null
   $llave = Get-ChildItem "$env:USERPROFILE\Downloads\nexara-app-*.json" | Sort-Object LastWriteTime | Select-Object -Last 1
   Move-Item $llave.FullName "$dir\play-publisher.json" -Force
   icacls $dir /inheritance:r /grant:r "${env:USERNAME}:(OI)(CI)F"
   (Get-Content "$dir\play-publisher.json" | ConvertFrom-Json).client_email   # debe decir arta-play-publisher@…
   ```
   En Mac o Linux: `mkdir -p ~/.claves && mv ~/Downloads/nexara-app-*.json ~/.claves/play-publisher.json && chmod 600 ~/.claves/play-publisher.json`.
2. Revisa que ya no quede copia en Descargas ni en la papelera.
3. **Nunca** la subas al repo, a Drive, a un chat o a un correo. Si alguien más necesita subir
   apps desde otra computadora, se crea **otra llave** para esa computadora (Google Cloud >
   cuenta de servicio > Claves > Agregar clave > Crear clave nueva > JSON) en vez de pasar esta.
4. Si una llave se pierde o se filtra, bórrala en esa misma pantalla de Claves y crea otra.

## Subir una versión (lo de todos los días)

1. Compila el AAB firmado con la llave de subida de esa app. En ARTA:
   `pwsh -File apps\mobile-native\android\scripts\build-play-aab.ps1 -BumpVersionCode -VersionName 1.0.7`
   (sale en `Documents\ARTA-builds`). Cada versión necesita un `versionCode` mayor que el último que se subió.
2. Una vez por computadora: `pip install google-auth requests`.
3. Mira qué hay en cada canal:
   `python apps\mobile-native\android\scripts\subir-play.py --paquete com.artaproducciones.ops --ver`
4. Súbelo:
   ```
   python apps\mobile-native\android\scripts\subir-play.py ^
     --paquete com.artaproducciones.ops ^
     --aab "%USERPROFILE%\Documents\ARTA-builds\arta-1.0.7-10.aab" ^
     --canal production --notas "Qué cambió, en una o dos frases."
   ```
   Canales: `internal` (prueba interna), `alpha` (cerrada), `beta` (abierta), `production`.
   Opciones: `--porcentaje 20` para un lanzamiento escalonado en producción y `--borrador` para dejarlo
   listo en Play Console y lanzarlo a mano.
5. Play revisa la versión (de horas a un par de días). El estado se ve en
   Play Console > la app > Resumen de publicación.

## App nueva (lo que la API no puede hacer)

La API sube versiones de apps que **ya existen** en Play Console. Para una app nueva:

1. Créala a mano en Play Console (Crear app) y llena la ficha, el contenido de la app y las
   declaraciones (ver `PLAY-STORE.md` como ejemplo).
2. La **primera** subida se hace a mano en Play Console (prueba interna), porque ahí se activa
   la firma de apps de Play y se registra la llave de subida.
3. Desde la segunda versión, usa el script con el `--paquete` de la app. La cuenta de servicio
   ya tiene acceso porque es administradora de la cuenta, así que no hay que invitarla otra vez.

## Si algo falla

- **«No encuentro la llave»**: el JSON no está en `%USERPROFILE%\.claves\play-publisher.json`.
  Ponlo ahí o pasa su ruta con `--llave` o la variable `PLAY_JSON`.
- **403 / «The caller does not have permission»**: la cuenta de servicio perdió el acceso en
  Play Console > Usuarios y permisos, o la invitación es de hace menos de unos minutos
  (Google tarda en reconocerla, a veces hasta 24 h).
- **«APK specifies a version code that has already been used»**: sube el `versionCode`
  (`-BumpVersionCode`) y vuelve a compilar.
- **«changesNotSentForReview»**: el script ya reintenta; luego hay que presionar
  «Enviar cambios a revisión» en Play Console > Resumen de publicación.
- **Llave perdida o filtrada**: Google Cloud > IAM > Cuentas de servicio > arta-play-publisher >
  Claves: borra la vieja, crea una nueva (JSON) y guárdala en la misma ruta.

## iOS, para comparar

iOS se sube con GitHub Actions («iOS · TestFlight», `ios-testflight.yml`, desde `main`) con la
llave de App Store Connect guardada como secreto del repo. Mandar la versión a revisión de App
Store sigue siendo a mano en App Store Connect. Ver `IOS-APP-STORE.md`.
