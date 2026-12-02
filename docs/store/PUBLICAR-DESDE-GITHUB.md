# Publicar apps desde GitHub (regla para todos los proyectos)

**Regla (Adam, 02-12-2026):** toda app móvil de cualquier proyecto (ARTA, NEXARA,
Finanvoz, Ágora y las que vengan) se compila, se sube y se manda a revisión **desde
GitHub Actions con las llaves guardadas como secretos del repo**. Nadie entra a App
Store Connect ni a Play Console para publicar. Las consolas solo se usan para lo que
la API no puede: crear una app nueva y su ficha la primera vez.

Y nada sale a tiendas sin que el capataz la apruebe (ver `docs/diseno` y la memoria
del capataz).

## Los dos flujos

| Tienda | Flujo | Qué hace |
|---|---|---|
| App Store | **iOS · TestFlight** (`ios-testflight.yml`) con `revision = true` | Compila, firma, sube a TestFlight, espera el procesado, crea la versión, liga el build, pone las novedades y la manda a revisión |
| App Store | **iOS · enviar a revisión** (`ios-revision.yml`) | Lo mismo, pero con un build que ya está en TestFlight |
| Google Play | **Android · Google Play** (`android-play.yml`) | Compila el AAB firmado, revisa que no sea de debug y lo sube al canal elegido; producción entra a revisión |

Se corren desde GitHub > Actions > el flujo > «Run workflow», siempre en `main`
(AGENTS.md: despliegue solo desde main). Cuando Apple o Google aprueban, se publica sola.

## Llaves (una vez por repo)

| Secreto | De dónde sale | Lo carga |
|---|---|---|
| `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID`, `APP_STORE_CONNECT_PRIVATE_KEY` | Llave de API de App Store Connect (Usuarios y acceso > Integraciones), rol Admin. En la PC de Adam: `C:\dev\secrets\arta-ios\` | `scripts\subir-secretos-ios.ps1` |
| `BUILD_CERTIFICATE_BASE64`, `P12_PASSWORD` | Certificado de distribución del equipo | `scripts\subir-secretos-ios.ps1` |
| `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | La llave de subida (`.jks` + `key.properties`) de esa app | `scripts\subir-secretos-android.ps1` |
| `PLAY_SERVICE_ACCOUNT_JSON` | Cuenta de servicio `arta-play-publisher@nexara-app`, administradora de toda la cuenta de Play. En la PC de Adam: `%USERPROFILE%\.claves\play-publisher.json` | `scripts\subir-secretos-android.ps1` |

Los scripts leen los archivos de la PC y los guardan con `gh secret set` sin
imprimirlos. Para otro repo: `-Repo AdamPark7014/<repo>` y la carpeta de esa app.
Las llaves de Apple y de Play son de cuenta: sirven para todas las apps.

## Llevarlo a otro proyecto

1. Copia `.github/workflows/{ios-testflight,ios-revision,android-play}.yml`,
   `scripts/asc_signing.py`, `scripts/asc_enviar_revision.py`,
   `apps/mobile-native/android/scripts/subir-play.py` y los dos `subir-secretos-*.ps1`.
2. Cambia el bundle id / paquete (`com.artaproducciones.ops`) y las rutas del proyecto.
3. Carga los secretos con los dos scripts.
4. La **primera** versión de una app nueva sí va a mano (crear la app en cada consola, la
   ficha y, en Play, la primera subida que activa la firma de apps). De ahí en adelante, flujos.

## Si falla

- iOS «El build no quedó listo»: Apple tardó más de 60 min en procesarlo; corre
  «iOS · enviar a revisión» con ese build más tarde.
- iOS «ya existe en estado READY_FOR_SALE»: esa versión ya salió; usa un número nuevo.
- Android «version code already used»: deja `version_code` vacío (toma el siguiente) o súbelo.
- Android 403: la cuenta de servicio perdió acceso en Play Console > Usuarios y permisos.
- Más detalle de Play: `PLAY-API.md`. De App Store: `IOS-APP-STORE.md`.
