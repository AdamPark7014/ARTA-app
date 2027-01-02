# RELEVO

- **2027-01-02 02:05 UTC (claude-code, PC) — Íconos 3D, Administración por evento y Chat en el menú. WEB DESPLEGADA `89a5c6d`; tiendas en curso.**
  - Adam: «despliega en las tiendas… Y en web. Y mejora los iconos de todo… que sean premium como de las otras apps»; «que la administración abra un
    panel con el arte de todos los eventos y le piques a cada uno»; «Si» a mover el botón de Chat abajo del menú izquierdo.
  - Íconos: `docs/ICONOS.md`; fuentes de Blender en `C:\dev\datos\proyectos-claude\arta-producciones\iconos-2027-01`. 52 ids, claro y `_osc`, iguales en web,
    Android (`ModuleIcons.kt`) e iOS (`ModuleIcon.swift`). Barras de pestañas: trazo del sistema.
  - Administración: la API `administracion/pagos` manda `endsAt` y `posterUrl`; web `EventsWall`, Android e iOS con lo mismo. Chat: `FloatingChat` pinta el
    botón en `.sidebar-chat`; prueba `e2e/chat-menu.spec.ts`.
  - Verificado: API 1305 (una prueba de xlsx agotó 5 s con la PC cargada y pasa sola), web 351 (`real-stack-files` necesita la API local), Android unitarias, lógica iOS 20,
    capataz 528/528 en 100 (`C:\dev\datos\capataz\arta-2027-01-01-iconos\full3`) y dos revisores. En la auditoría, una ficha `<dl>` cuenta como lista.
    «?» en eventos sin arte se queda: es de la minuta 09-12.
  - Despliegue: respaldo en `/root/arta-backups`, log `/root/arta-deploy-20270102a.log`, contenedores sanos, `/login`, `/api/ready`, `/p/arta` 200. Disco 84 % → 90 %.
  - Falta: compilar iOS en GitHub (ios-build 53230115657), capturas nuevas de ambas apps, enseñarlas a Adam y enviar la siguiente versión (iOS 23, Android 14).
    La 1.2.0 sigue WAITING_FOR_REVIEW en Apple y en Play está en producción.
- **2027-01-01 (claude-code, PC) — Apps 1.2.0 enviadas a las dos tiendas.** Adam: «Sí, ya está completo, manda a revisión todo, por favor.»
  - App Store: 1.2.0 (22) `WAITING_FOR_REVIEW` (ios-testflight 53132624294, ios-revision 53137928435), 9 capturas nuevas. Play: 1.2.0 (13) en producción
    (android-play 53142932708), pendiente de la revisión de Google, 8 capturas nuevas. Las dos salen solas al aprobarse. Siguientes libres: iOS 23, Android 14.
  - `android-capturas` termina en rojo por encuadres del script (15b, 20) y porque el emulador de GitHub se desconecta en la parte «e»; sin fallos de la
    app en el registro. Sin probar: el build de tienda (R8) en un teléfono real. Los eventos de la cuenta de revisión ya pasaron (último, 11-12).
  - Falta: confirmar la aprobación en las dos tiendas.
- **2026-12-30 (claude-code, PC) — Minuta 14-12: órdenes, addendums y módulo Administración. DESPLEGADO `2565ac9` el 30-12 17:57 UTC (OK de Adam: «si tienes mi ok»).**
  - Pedido (Adam, 30-12): en órdenes y addendums solo efectivo, transferencia o depósito; «Addendum» con doble D y fuera de órdenes; Administración
    solo para contabilidad y dirección general; contabilidad ve todos los eventos, pero solo lo financiero; paridad con las apps.
  - API: migración aditiva `20261230000000_solicitud_pago_administracion` (forma `DEPOSITO`, firma de entregado, `AdminPayment`, `AdminFile`).
    `finanzas/administracion.controller.ts` (`canSeeAdministracion`), `purchase-orders/pay-data.ts` (qué pide cada forma), `seesOnlyMoney` en `roles.ts`
    (contabilidad ignora permisos extra; boletera, análisis, formatos, tareas ajenas y chat de formatos cerrados). Pagar exige orden autorizada; dos
    cambios a la vez dan 409. Las órdenes viejas con Cheque o Adendum se conservan y se leen.
  - Web `/administracion` (Pagos, Por evento, Addendums, Comprobantes, Excel). Finanzas vive en Comprobantes. Android e iOS nativos con lo mismo.
  - Claves internas que NO cambian: `paymentMethod='ADENDUM'`, `?tab=adendum`, `?vista=adendums`; `adendumMethod` null = transferencia (apps 1.1.0).
  - Desplegar: API y web juntas (la web vieja no puede crear órdenes: falta la firma). Tras el primer depósito no se regresa a la imagen vieja (no lee
    `DEPOSITO`). Apps siguientes: iOS 22 / Android 13.
  - Límites sabidos: los Excel son comunes a ARTA y Auditorio (entran solo tres personas); Administración lee hasta 1,000 órdenes.
  - Verificado en producción: migración aplicada una vez y sin pendientes, API y web healthy, 0 reinicios, 0 errores 5xx; `/login`, `/api/ready`, `/p/arta` 200;
    Administración responde 401 sin sesión. Falta verla con una sesión real. Entran solo los tres usuarios acordados. Respaldo previo completo:
    `/root/arta-backups/20261230-1754.sql.gz`; imágenes `:prev` = las del 13-12 (sirven solo mientras no haya un pago con `DEPOSITO`).
  - Disco del Hetzner: llegó a 95 % al construir y quedó en 89 % (8.5 GB). Liberar espacio antes del próximo despliegue.
  - Safari de escritorio en GitHub: la máquina se cayó dos veces, sin resultado; Safari en tamaño iPhone pasa. Falta: OK de Adam para mandar las apps (iOS 22 / Android 13).

- **2026-12-13 01:25 México (claude-code, PC) — Producción `857c33f` (arte del evento al crear) y respaldos de ExperienceBT.** Adam: «si esta perfecto
  sube todo porfa incluyendo en las apps» y «pumkin ya no debe existir… experience reduce sus respaldos… solo… ficti, feria de puebla y experience el general».
  - `857c33f`: PosterDrop sin HEIC (Chrome/Android no lo pintan). Apps: sin versión nueva (abren `/events/new`; Android ya tiene `onShowFileChooser`,
    iOS lo da WKWebView). e2e 15 en verde; capturas en `C:\dev\datos\capataz\arta-2026-12-13-arte`.
  - Hetzner: **las imágenes `pumpkin-*` SON la Feria de Puebla de ExperienceBT** (`ebt-web`, `ebt-manager`, `ebt-api`, `ebt-taquilla` en
    /opt/experiencebt): no se quitó Pumpkin. Se borraron respaldos viejos: `pumpkin-web:dfc7cee`, `pumpkin-admin:e2dddd4` + `rollback-20261213-ficti`,
    `pumpkin-api:938d956` + `rollback-20261213-ficti`, `experiencebt-corporate:rollback-20261213c|d` (queda 1 respaldo por imagen). Disco 95 % → 88 %.
  - Despliegue (log `/root/arta-deploy-20261213c.log`, respaldo de base en `/root/arta-backups`) → disco 90 %. Verificado: contenedores healthy, `/login`,
    `/api/ready`, `/p/arta` 200, 0 errores, CSS de `poster-drop` servido; ExperienceBT sano (feria, corporate 200; admin 307).

## 2026-12-13 08:30 UTC — Limpieza del Hetzner, nombres y llaves (claude-code, PC)
- Respaldos: ARTA guarda 2 imágenes de despliegue (`ARTA_BACKUP_KEEP`) y 1 juego nocturno (1e9a9b1). El respaldo nocturno fallaba desde el 05-12 por el umbral de disco; ahora pide 2 GB libres (eda7ede) y ya corrió bien.
- Servidor: pumpkin-* pasó a experiencebt-* (Feria; EXPERIENCEBT-app 53ba9e2) y acceso-escuelas a quillslate-* (ACCESO-ESCUELAS-app 874f66c). Se borraron volúmenes muertos y respaldos viejos, con copia en C:\dev\datos\respaldos-servidor\hetzner-limpieza-20261213. Disco al 87 %.
- api.zynoratek.com ahora pasa por Cloudflare (ZYNORATEK-app 794a09e).
- Regla «credenciales nunca en GitHub» agregada a AGENTS.md de 23 repos. El escaneo de gitleaks está en C:\dev\datos\proyectos-claude\arta-producciones\secretos-escaneo: no hay llaves reales en archivos actuales.
- Pendiente: core/integra de NEXARA, en manos del proyecto NEXARA. El worker de ExperienceBT no tiene imagen: construirla antes de recrearlo.

## 13-dic-2026 ~01:30 (México) — Arte del evento al crearlo (nube)
- /events/new: componente PosterDrop (components/events/PosterDrop.tsx): arrastrar y soltar en escritorio; en teléfono elegir de fotos o archivos (sin cámara). Vista previa 3:4, JPG/PNG/WebP/HEIC hasta 15 MB. Se sube a /uploads (module poster) después de crear el evento; si falla, la ficha avisa con ?arte=pendiente.
- e2e/crear-evento-arte.spec.ts. Falta: desplegar (OK de Adam) y confirmar que el WebView de Android abre el selector de archivos (onShowFileChooser).

## 12-dic-2026 ~21:40 (México) — Cierre profesional y funciones obligatorias (nube)
- Crear/editar evento (web, y las apps porque abren /events/new): «Funciones» (mínimo 1) y la hora de cada función son obligatorias.
- Cierre del evento: nueva liquidación (apps/api/src/cierre/liquidacion.ts, columna EventClosing.detail JSONB, migración 20261213000000_cierre_liquidacion, aditiva). Taquilla por localidad → IVA, impuesto sobre espectáculos, comisiones boletera y banco, derechos de autor → ingreso neto + patrocinios/otros → gastos por rubro (OC y adendums) → resultado → socios; y lo que la boletera deposita a ARTA. El concentrado y la IA la usan.
- Web: EventCierreCard rediseñada (cascada, localidades, liquidación boletera, socios, gastos) y ventana «Liquidación del evento». e2e 343/343, API 1258.
- Es propuesta base para Arturo; el Excel del PC (docs/cierre/formato-cierre-evento-ARTA-v1.xlsx) lleva los mismos campos. Falta: OK de Adam para desplegar; apps nativas del cierre.

- **2026-12-13 01:00 México (claude-code, PC) — FINDE: borrada la ficha duplicada de las 20:00.** Adam: «si no hay segunda funcion elimina duplicado».
  AREMA (arema.mx/e/21483, leído con navegador) solo vende vie 19-feb-2027 20:30 en Sala Forum. Borrado `Event cmvv6z2f7004fvzhj1xlwn5g9` (FINDE 20:00,
  alta 30-10; 8 checklists al 11–55 %, 9 PDF de checklist y un Excel de pendones, todos con el mismo nombre en la buena, y el póster). La buena
  `cmvl7ctbj…` (20:30, checklists al 100 %, 11 archivos, campaña) queda intacta; no hubo nada que pasar. Respaldo completo previo:
  `/root/arta-backups/antes-borrar-finde-duplicado-20261213.sql.gz` (para regresarla, restaurar las filas de ese evento desde ese volcado).

- **2026-12-13 00:30 México (claude-code, PC) — Producción `85a51c1` y apps 1.1.0 en tiendas.** Adam (04:55 UTC): «sí, borra los respaldos viejos
  de ExperienceBT y deja los 2 más nuevos» y «sí, sube Android a Play».
  - Hetzner: borradas 13 imágenes `experiencebt-corporate:rollback-*` (quedan `rollback-20261213c` y `-d`); disco 98 % (1.7 GB libres) → 87 % (9.6 GB).
    Despliegue `ARTA_DEPLOY_MAX_DISK=93 bash deploy/update.sh` (log `/root/arta-deploy-20261213a.log`, respaldo de base en `/root/arta-backups`) → disco
    92 % (6.1 GB). Verificado: contenedores healthy, migración `20261213000000_cierre_liquidacion` aplicada, `/login`, `/api/ready`, `/p/arta` 200, 0 errores
    en logs. Rollback: `bash deploy/rollback.sh`. Sugerencia: que ExperienceBT limite sus `rollback-*` (hacía uno cada ~30 min).
  - iOS 1.1.0 (21): WAITING_FOR_REVIEW. Android 1.1.0 (12): Play producción `completed` (android-play 49069028793) y ficha es-419 con 8 capturas nuevas
    (`apps/mobile-native/android/scripts/capturas-play.py`). Siguientes libres: iOS build 22, Android versionCode 13.
  - Pendiente: android-capturas sigue en rojo en capturas de apoyo (15b, 16, 16d, 20-perfil-baja); capataz web con faltas previas (chat flotante, tamaños
    de letra, «Datos del evento» alta). FINDE: ¿segunda función a las 20:00?

- **2026-12-12 22:40 México (claude-code, PC) — Apps 1.1.0 a tiendas y web pulida (sin desplegar por disco).** Adam: «manda las apps a produccion
  asegurandote que sigan todos los lineamientos» y «si esta bien… solo perfeccionalo porfa» (OK a la web).
  - Código: `20a5d9b` (ligas `?tab=checklists|campaign|ocs` sin formato/orden/alta abren lo nativo en Android e iOS; `editPath` de campaña lleva
    `&editar=1` para ir a la web; barra del evento Android opaca en cuanto el héroe cabe bajo ella; capturas: deslizar hacia abajo desde el 30 %,
    no sobre los chips), `51112a4` (1.1.0: iOS build 21, Android versionCode 12), `02bab2f` (Liquidación del evento en teléfono: rótulos por dato,
    pie con total en su renglón, cifras sin partirse; `e2e/audit/cierre-shots.audit.ts`). Gradle test+lint+build, ios-build, CI y 61 e2e en verde.
  - Tiendas: estado previo App Store 1.0.7 (20) y Play producción 1.0.8 (11). iOS 1.1.0 (21) subido por ios-testflight 49063063872, VALID,
    versión creada con `asc_version.py preparar` (novedades es-MX) y 10 capturas nuevas (APP_IPHONE_67) con `asc_capturas.py`. **El envío a
    revisión (`asc_version.py enviar 1.1.0`) lo bloqueó el clasificador: falta el sí de Adam en el aviso.** Android: android-capturas
    49062896482 en curso; después `android-play.yml` con version_name 1.1.0, version_code 12, canal production.
  - Pre-vuelo: URLs legales (`/legal/privacidad|terminos|eliminar-cuenta|soporte`) 200, cuenta de revisión activa (último acceso 12-12), targetSdk 36,
    permisos con texto, `UIBackgroundModes` solo remote-notification, sin placeholders. Clasificación por edad de Apple: la manda Adam (límite 12-01-2027).
  - Web NO desplegada: disco del Hetzner 95–99 % (≈2 GB libres) por imágenes `experiencebt-corporate:rollback-*` (13, otra sesión). Se borraron solo
    `arta-web:prev` y `arta-api:prev` viejas (el despliegue las iba a reemplazar). Pendiente: OK de Adam para liberar espacio y desplegar main
    (migración aditiva `20261213000000_cierre_liquidacion`).
  - Capataz web (`C:\dev\datos\capataz\arta-2026-12-13-web-r1|r2`): nuevo evento 98–99, evento 89/95, finanzas 96/99; faltas restantes previas
    (botón flotante de chat encima en teléfono, 9 tamaños de letra, tarjeta «Datos del evento» alta).

- **2026-12-12 21:10 México (claude-code, PC) — FINDE y Lara Campos: horas (producción, dato) y formato de cierre v1.** Adam: «Lo de finde deben de ser
  2 funciones. Revisa en internet y confírmalo… ponle sus horas… de lo de la compos a las 8… yo creo que sí… el formato de cierre… con los parámetros
  de la minuta… perfecciónalo acorde a… una boletera profesional».
  - Internet: **FINDE** en Arema (boletera oficial, evento 21483, leído con navegador): **una sola función, vie 19-feb-2027 20:30**, Sala Forum
    (Oazis igual). **Lara Campos** en eticket (evento 36175): solo **vie 18-dic-2026 18:30**; la de 20:00 no aparece en internet (Adam la confirma).
  - Producción: respaldo `/root/arta-event-antes-horas-20261212.sql.gz`. FINDE `cmvl7ctbj…` (la que tiene campaña y 11 archivos): `startsAt`
    `2027-02-20 03:00` → `02:30` UTC (20:30) y schedule «21:00» → «20:30». Lara Campos `cmw9q14iq…`: schedule vacío → «20:00» (hora ya era 20:00).
    **Revertir:** `UPDATE "Event" SET "startsAt"='2027-02-20 03:00:00', schedule='21:00' WHERE id='cmvl7ctbj00hfdv0hczv0idwb';` y
    `UPDATE "Event" SET schedule=NULL WHERE id='cmw9q14iq0034qa534zc8ecay';`. No se borró ni fusionó nada: la otra FINDE (`cmvv6z2f…`, 20:00)
    queda igual hasta que Adam diga si hay segunda función (la boletera solo muestra una).
  - Crear evento: las apps (iOS/Android) ya abren el alta de la web (`/events/new`); que pida funciones y horas lo hace la sesión de la nube en la web.
  - Formato de cierre v1 (Excel, para revisar con Arturo): `docs/cierre/formato-cierre-evento-ARTA-v1.xlsx` (+ `generar-formato-cierre.py`) y copia en
    `C:\dev\datos\proyectos-claude\arta-producciones\cierre\`. Hojas: cierre (datos, taquilla por función y zona, deducciones, venta neta, gastos por
    rubro con OC, adendums, liquidación con la boletera, resultado, socios y %, indicadores y nivel Alta/Media/Baja ±10 %, firmas), concentrado anual
    (ciudad, recinto, fecha, estatus, asistencia, venta, inversión, resultado) y «Cómo se llena». Fórmulas probadas con Excel con datos de ejemplo.

- **2026-12-12 20:30 México (claude-code, PC) — Apps: Checklist, Campaña y Órdenes nativas en el evento (iOS y Android, sin tiendas).** Adam: «todo debe
  ser nativo… de la forma más profesional y enséñamelos». iOS `b13f419`+`8bf8f5f` (`EventSections.swift`, `EventCampaignRef`); Android `dc32ebe`
  (`EventSections.kt`, `EventSectionPanes.kt`, 37 pruebas nuevas; 346 en verde, lint y build). Mismos permisos que la web: «Solicitar orden de compra»
  solo con `po.edit`; costo interno y ahorro de campaña solo para quien la edita; la orden por autorizar se abre en Aprobaciones para quien autoriza.
  Llenar un formato y editar la campaña siguen en la web. Campaña REVIEW = «Por autorizar» (como la web). Demo: campaña de Noche de Boleros (`9736ddc`).
  - iOS: hoja de ubicación −28 pt en iOS 26 (pasa la prueba de 24 pt); prueba de capturas mide el corte contra la barra del sistema (856–867 pt) y arrastra
    por el margen (`fcfc177`). ios-build 49048906004 y ios-screenshots 49052845873 en verde.
  - Android: android-capturas 49050407414 sin caída del emulador, pero en rojo por chequeos estrictos ya conocidos (barra de estado del emulador en
    01–10 y 16d, 15b avisos, 17-evento-baja, 20-perfil-baja, píldora de gestos en 16-evento). Pendiente antes de tiendas.
  - Capturas: `C:\dev\datos\proyectos-claude\arta-producciones\capturas-apps-2026-12-12\v3\` y hojas en `.ai/capturas-apps/2026-12-13/`.
  - Notado, no tocado: ligas `?tab=checklists|campaign|ocs` siguen abriendo la web en Android (evita bucle con `NATIVE_EVENT_TABS`).

- **2026-12-12 16:10 México (claude-code, PC) — Producción: `2adf694` (adendums nuevos, fechas con año, letra de tarjetas).** Adam: «si subelo»
  (22:01 UTC). Trae `a95a52a`, `184ee61`, `2adf694` (web) y los cambios de iOS `cd4f469`/`41adab5` (no afectan al servidor). En `/var/www/arta-app`:
  `git pull --ff-only origin main` + `ARTA_DEPLOY_MAX_DISK=93 bash deploy/update.sh` → exit 0 (log `/root/arta-deploy-20261212e.log`). Verificado:
  contenedores healthy; `/login`, `/api/ready`, `/p/arta` → 200; 0 errores en logs; el bundle servido trae «Nuevo adendum». La ventana con sesión
  no la probé (es la cuenta de Adam). Disco 89 % → `docker builder prune` (4.4 GB) → 90 % (7.5 GB libres). Rollback: `bash deploy/rollback.sh`
  (vuelve a `881e65b`).
  - Apps (sin tiendas): iOS con `TabView`/`Picker` del sistema, fechas siempre con año y «Nuevo adendum» nativo (ios-build 49030133893 y
    49030719380 en verde); capturas en `ios-screenshots` 49031163361. Android en curso en la PC (mismo alcance).

## 12-dic-2026 ~16:10 (México) — Adendums rápidos (nube)
- Web: «Nuevo adendum» abre su propia ventana en la pestaña Adendums (components/events/AdendumForm.tsx): a quién se le paga, monto, por qué, cuenta/CLABE y carta opcional. Se guarda como OC ADENDUM y Dirección recibe el aviso.
- La tabla de texto del cierre se cambió por barras «A quién le paga la boletera».
- Todas las ventanas (.layer) ya no se transparentan: fondo 97 % + desenfoque.
- e2e roles-clientes, purchase-orders y app-shell: 64/64. Falta el OK de Adam para desplegar (a95a52a, 184ee61 y esto).

- **2026-12-12 15:45 México (claude-code, PC) — FINDE a 2027 (producción, dato) y respuestas de clasificación por edad de Apple.**
  - Adam: «si es de 2027 yo creo… ponle año». `Event` `cmvl7ctbj00hfdv0hczv0idwb` (FINDE): `startsAt` **antes `2026-02-20 03:00:00` UTC**
    → `2027-02-20 03:00:00` (vie 19-feb-2027 21:00 México); `endsAt` vacío. Respaldo `/root/arta-event-antes-finde-20261212.sql.gz`.
    **Revertir:** `UPDATE "Event" SET "startsAt"='2026-02-20 03:00:00' WHERE id='cmvl7ctbj00hfdv0hczv0idwb';`
  - **Ojo:** ya existía otro FINDE `cmvv6z2f7004fvzhj1xlwn5g9` el 19-feb-2027 a las 20:00 (creado 30-10, 8 formatos y 10 archivos; el movido tiene 8
    formatos, 11 archivos y 1 campaña). Ahora hay dos fichas esa noche (20:00 y 21:00): preguntar a Adam si son dos funciones o una duplicada.
  - Apple: respuestas listas en `C:\dev\datos\proyectos-claude\arta-producciones\apple-clasificacion-edad.md` (chat y ubicación compartida = Sí;
    lo demás No/None). Las envía Adam. **Límite de Apple: 12-01-2027** (aviso del 02-11-2026), no el 15-01.
- **2026-12-12 15:45 México (claude-code, nube) — Fechas de shows siempre con año; ventana «Nuevo adendum» (web, sin desplegar).** Adam: «checa que
  siempre le pongan año de ahora en adelante». `eventWhen` y tarjetas de Eventos siempre con año; al crear/editar evento, bajo la fecha se
  lee el día completo con año y, si ya pasó, «Ojo: esta fecha ya pasó; revisa el año». Desde Adendums la ventana dice «Nuevo adendum»,
  «Concepto (opcional)» en vez de proveedor y «Crear adendum». Pruebas: roles-clientes, purchase-orders y app-shell 63/63.

- **2026-12-12 15:45 México (claude-code, nube) — Letra pareja en tarjetas de Eventos e Inicio (web, sin desplegar).** Pendiente del capataz
  (mínimo 7.8 por demasiados tamaños y grosores). Tarjetas de Eventos e Inicio solo con la escala del sistema (`--fs-14/16/20/28/40`,
  `--fw-400/600`), nombre del show a dos renglones, tarjetas del mismo alto por renglón y, en teléfono, dos carteles por renglón con
  «+ Crear evento» a lo ancho. Web 339/340 + la que falló (enlaces-filas, Usuarios ?user=) pasa sola: intermitente. Capturas en
  /mnt/project-files/capturas-2026-12-12/eventos-letra-*.png.

- **2026-12-12 14:12 México (claude-code, PC) — Producción: `881e65b` («Ver sitio Arta» al dominio principal).** Adam: «si subelo».
  `git pull --ff-only origin main` + `ARTA_DEPLOY_MAX_DISK=93 bash deploy/update.sh` → exit 0 (log `/root/arta-deploy-20261212d.log`).
  Verificado: contenedores healthy; `/login`, `/api/ready`, `/p/arta` → 200; `arta.artaproducciones.com/site` → 307 a
  `https://artaproducciones.com/p/arta`; `/site?embed=1` sin sesión → login (la vista previa de Studio sigue pidiendo sesión); 0 errores en logs.
  Disco 92 % tras el build → `docker builder prune` (4.4 GB) → 87 % (9.9 GB libres). Rollback: `bash deploy/rollback.sh` (vuelve a `3cba6a7`).

- **2026-12-12 12:55 México (claude-code, PC) — Cartel vertical de MIJARES SINFONICO TAMPICO (producción, dato).** Adam: «No veo el arte de
  mijares Sinfónico» y «busca el cartel de mijares sinfónico vertical o ve cómo hacerlo vertical». No existe vertical oficial: se recompuso el
  horizontal oficial en 1080×1350 con piezas del mismo arte, sin texto nuevo y sin la fecha vieja «24 OCTUBRE». "EventFile"
  `poster20261212cmwtkv5gq00`; respaldo `/root/arta-eventfile-antes-mijares-20261212.sql.gz`. **Revertir:**
  `DELETE FROM "EventFile" WHERE id='poster20261212cmwtkv5gq00';`. Fuente y script en `posters-2026-12-12\FUENTES.md`.
  - «Ver sitio Arta» al dominio principal (otra sesión, 2adf935…): **sin desplegar**; pedí a Adam su sí escrito (el de la tarjeta llegó como copia).

- **2026-12-12 12:55 México (claude-code, nube) — «Ver sitio Arta» al dominio principal (web, sin desplegar).** Adam: «Ver sitio… te manda
  al subdominio, cuando debería… el dominio… no debería existir esta ruta solo en el dominio principal». El menú abre
  https://artaproducciones.com/p/arta en otra pestaña (`navHref`). En arta.* y auditorio.*, `/site` sola redirige (307) al sitio público; solo
  queda como vista previa de Studio (`?embed=1` en su marco y `?vista=1` al abrirla aparte desde Studio). Web 340/340.

- **2026-12-12 12:35 México (claude-code, PC) — Producción: `3cba6a7`.** Adam: «si despliega» (17:52 UTC) y en la tarjeta «Despliega ya» (los
  tamaños de letra después). Trae `fee8d22` (hora en tarjetas), `4ee2709` (OC/adendums para dirección, «Solicitar orden de compra», carteles en
  el Calendario, sin «Sin responsable»), `7cb7081` (chat nuevo) y `b27f70f` (contraste del chat y fechas en oscuro). En `/var/www/arta-app`:
  `git pull --ff-only origin main` (la rama del servidor no tiene upstream) y `ARTA_DEPLOY_MAX_DISK=93 bash deploy/update.sh` → exit 0 (log
  `/root/arta-deploy-20261212c.log`). Verificado: `arta-web`/`arta-api`/`arta-db` healthy; `/login`, `/api/ready` y un póster nuevo → 200;
  0 errores en logs de API y web a los 2 min. Disco 85 % → 89 % (8.4 GB libres). Rollback: `bash deploy/rollback.sh` (vuelve a `72fff65`).
  - **Pendiente:** escala de letra de `.cartel`/`.home3` hasta 10/10 del capataz (hoy mín 78); cartel de Mijares Tampico (lo pide Adam).

- **2026-12-12 12:40 México (claude-code, PC) — Carteles de eventos pasados (producción, dato) y capataz de la ronda a desplegar.**
  - Adam: «te faltan las imágenes de los eventos pasados». 8 carteles oficiales subidos como los del 01:35 (`poster-<id>-20261212.jpg` en
    `arta_arta_uploads` + "EventFile" `poster20261212…`, module 'poster'): ANDRES PARRA, Pasaje Siniestro (La Llorona, Casa de los Enanos),
    CIRCO SINIESTRO, SOY LUNA, BOAVENTURA TOLUCA y PUEBLA, EARTH WIND AND FIRE del 10-dic-2026 (cartel de antes de reprogramarse) y FINDE
    «20-feb-2026» (mismo cartel que el de 2027: no existe otro FINDE; parece el año mal capturado). Respaldo antes:
    `/root/arta-eventfile-antes-pasados-20261212.sql.gz`; SQL `/root/arta-posters-pasados-20261212.sql`. Fuentes y finales en
    `C:\dev\datos\proyectos-claude\arta-producciones\posters-2026-12-12\` (FUENTES.md, `hacer-finales-pasados.py`).
    **Revertir solo estos 8:** `DELETE FROM "EventFile" WHERE id IN (SELECT 'poster20261212'||left("eventId",9)||'00' FROM "Event" WHERE "startsAt" < '2026-12-12');`
  - **Sin cartel: MIJARES SINFONICO TAMPICO** (10-dic): solo hay uno horizontal con la fecha vieja «24 OCTUBRE». Los eventos de prueba no tienen cartel real.
  - Capataz (`e2e/audit/capataz.audit.ts`, 11 anchos, 407 capturas): r1 mín 66/prom 92.8 (`C:\dev\datos\capataz\arta-2026-12-12-r1`) →
    `b27f70f` (botón del chat con `--text/--bg`: daba 1.11:1 en Auditorio; `--ink-2` inexistente → `--muted`; huecos 18/14 → 16;
    aire bajo el botón en teléfono) → r3 **mín 78, prom 94.8** (`…-r3b`). Queda: escala de letra de `.cartel`/`.home3` (16/18/44 px, 5 grosores).
    El puerto 3100 lo ocupa un Next de EXPERIENCEBT de otra sesión: correr con servidor propio en otro puerto (ver -r3b).

- **2026-12-12 12:05 México (claude-code, nube) — Chat flotante rehecho y hora del cartel del Calendario que no se corta (web, sin desplegar).**
  Adam: «el chat no cuadra bien… acomodarlo… visualmente muy atractivo». Ventana de 400 px (antes 360), alto hasta 640 px dejando libre la
  barra de arriba, esquinas de 20 px, sombra en dos capas, entrada suave; cabecera con marca, «Pantalla completa» y cerrar como íconos.
  Dentro: sin el título «Chat» repetido, el campo de mensaje en una línea sin flechas de desplazamiento. Calendario: la hora del cartel va
  aparte y nunca se corta («LARA CAMP… 18:30»). Capturas en /mnt/project-files/capturas-2026-12-12/ (chat-flotante-*, calendario-con-carteles).

- **2026-12-12 11:50 México (claude-code, nube) — OC y adendums: JP, Chacho y Arturo; sin «Pedir anticipo»; carteles en el Calendario; sin «Sin responsable» (web y apps, sin desplegar).**
  - Adam: «aquí no tienes para agregar un adendum o lo de las órdenes de compra en el perfil de los directores» y «lo único que puede es JP,
    Chacho y Arturo en temas de órdenes de compra». `hasPermission`: `dir_general` ya tiene `po.edit` sin permiso extra (rbac, API, Android,
    iOS). Leida/Sol/gerencia siguen sin hacer OC. Pruebas actualizadas (API 1255 ok).
  - Pestaña Órdenes de compra: el botón se llama «Solicitar orden de compra» (abre la ventana ahí mismo) y se quitó «Pedir anticipo», que
    llevaba al módulo retirado /advances. El anticipo se registra dentro de la orden (PoProofsBlock). También el menú Crear y el selector.
  - Calendario: el show con arte (`posterUrl`) sale como cartel en su día, nombre y hora encima; la agenda del día lo trae en miniatura.
    Las notas del día siguen igual. Medianoche = sin hora (ni en «Sigue»).
  - Quitada la leyenda «Sin responsable» de los checklists (web, Android `checklistAssignmentLine`, iOS `assignmentLine`).
  - Pruebas: web build + Playwright 340 (3 arregladas, luego 37/37 en roles-clientes); Android/iOS sin compilar aún.

- **2026-12-12 11:35 México (claude-code, PC) — Lara Campos: segunda función a las 20:00 (producción, dato).** Adam: «Lara Campos 6:30 y
  Lara Campos 8». `Event` `cmw9q14iq0034qa534zc8ecay`: `startsAt` **antes `2026-12-18 06:00:00` UTC** (00:00 México, sin hora) → ahora
  `2026-12-19 02:00:00` UTC (vie 18-dic 20:00 México). La otra ficha (`cmwtkvswx…`) sigue a las 18:30. No se borró ninguna.
  **Revertir:** `UPDATE "Event" SET "startsAt"='2026-12-18 06:00:00' WHERE id='cmw9q14iq0034qa534zc8ecay';`

- **2026-12-12 11:45 México (claude-code, PC) — Hora de la función en las tarjetas de Eventos (web, sin desplegar).** Adam: «hay dos de lara
  campos… que afuera de la imagen aparezca el horario para que diga Lara Campos 6:30 y Lara Campos 8… Y así, pero en todos».
  - Web `/events`: la línea de fecha ahora dice «Vie 18 dic · 18:30» en todas las tarjetas (24 h, como el resto del panel). A medianoche no
    se pone hora; si hay otra función del mismo show ese día, dice «· sin hora». iOS y Android ya mostraban la hora («mié 9 dic · 20:30»).
  - Producción (solo lectura): LARA CAMPOS cmw9q14iq… está a las 00:00 del 18-dic (sin hora capturada) y la otra a las 18:30. **Falta que ARTA
    capture la hora de la primera función** (o borrar la duplicada si es la misma función, como anotó el turno de la 01:35).
  - Pruebas: typecheck web y `e2e/app-shell.spec.ts` 11/11 (nueva aserción de `.cartel__time`). Sin desplegar: espera el sí de Adam.

- **2026-12-12 11:26 México (claude-code, PC) — Disco del Hetzner: borradas las imágenes de respaldo de otros proyectos.** Adam, en la
  tarjeta «¿Borro las imágenes de respaldo de otros proyectos para liberar 6.7 GB del servidor?»: «Sí, bórralas».
  - Borradas con `docker rmi` (antes se comprobó que ningún contenedor, corriendo o detenido, usaba sus IDs): `acceso-escuelas-api` y
    `-web:previo-b6ccd6c`; `acrobat-app-app`, `-queue` y `-scheduler:prev`; `mailing-agentes:prev-genericos-20261207`,
    `prev-personas-20261209` y `prev-sin-retencion-20261212`; `nexara-api:prev` y `nexara-web:prev`; `pumpkin-admin`, `-api` y
    `-web:rollback-20261212`. Sin tocar volúmenes, datos ni imágenes en uso (tampoco `zynora-consola:prev` ni `go2rtc:1.9.7`).
  - `df -h /`: antes 68 G usados, **4.6 G libres (94 %)** → después 61 G, **12 G libres (85 %)**. Los 57 contenedores siguen corriendo.
  - Consecuencia: esos cinco sistemas ya no tienen su versión anterior para regresar con un clic; un regreso exige recompilar.

- **2026-12-12 11:25 México (claude-code, PC) — Menú nuevo en producción.** Adam, en la tarjeta «¿Despliego ya el menú nuevo (sin Más
  herramientas ni Notificaciones)?»: «Sí, despliega».
  - **Producción: `72fff65`** (trae `3cdfb3d`, menú según la minuta). En `/var/www/arta-app`: `git pull --ff-only`, y
    `ARTA_DEPLOY_MAX_DISK=94 bash deploy/update.sh` → «Done.» (log `/root/arta-deploy-20261212b.log`; ese nombre pisó el log
    del despliegue de `108deef`). Antes: disco 94 %, caché de build ya vacía; se borraron las viejas `arta-web:prev` y
    `arta-api:prev` (las reemplazaba el despliegue) → 93 %, aún tope; se usó 94 en vez de 93. Las imágenes `:prev`/`rollback` de otros
    proyectos (pumpkin, nexara, acrobat, mailing, acceso-escuelas…) NO se tocaron.
  - Tras el build el disco llegó a 99 %; `docker builder prune` + `image prune` → 94 % (4.6 GB libres). **Disco del Hetzner muy justo:**
    el próximo despliegue no cabe sin liberar espacio (las imágenes de respaldo de otros proyectos suman ~6.7 GB; decidir con Adam).
  - Verificado: `arta-web`, `arta-api`, `arta-db` sanos; `https://artaproducciones.com/login` y `/api/ready` → 200; 0 errores en logs de
    `arta-api` y `arta-web` en los primeros 5 min. Rollback: `bash deploy/rollback.sh` (vuelve a `108deef`).

- **2026-12-12 01:35 México (claude-code, PC) — Arte oficial en los eventos actuales (producción, sin despliegue).** Adam: «ve los eventos
  actuales que tiene la plataforma y métele su imagen y todo, búscala en internet… si no está en el formato… renderízalo de forma que quede
  impecablemente bien».
  - 7 eventos activos futuros sin arte propio → los 7 con póster oficial (todos con logo ARTA salvo Lara Campos/Emma Ponce, del recinto o boletera):
    LARA CAMPOS ×2 (cmw9q14iq…, cmwtkvswx…; 18-dic, eticket 36175), YURI Y LUCERO ACAPULCO (28-dic, lucero.com.mx), EMMA PONCE (12-feb-27, Arema
    21785), entre amigas Yuri-Lucero Puebla (13-feb-27, lucero.com.mx), FINDE (19-feb-27, Arema 21483), EARTH WIND AND FIRE (5-mar-27, Arema 21315:
    es «EWF Experience by Al McKay», Auditorio Arema Explanada). EWF tenía en ARTES_SHOWS un arte equivocado (Tecate Comuna); no se borró, el
    póster nuevo gana por `module='poster'`. «Concierto de Gala 2025» (11-dic) ya pasó: no se tocó.
  - Render 1080×1350 JPEG q88: originales, finales, script y fuentes en `C:\dev\datos\proyectos-claude\arta-producciones\posters-2026-12-12\` (FUENTES.md).
  - Producción: archivos `poster-<eventId>-20261212.jpg` en el volumen `arta_arta_uploads` (200 en `/uploads/…`) y 7 filas en "EventFile"
    (id `poster20261212…`, module 'poster', creadas a nombre del dir_general más antiguo). SQL en `/root/arta-posters-20261212.sql`.
    **Revertir:** `DELETE FROM "EventFile" WHERE id LIKE 'poster20261212%';` y borrar esos 7 archivos.
  - Notado: Lara Campos aparece dos veces (misma función del 18-dic); Yuri y Lucero Acapulco y Emma Ponce: boleteras dicen 21:00/20:30 y
    una fuente da 13-feb para Emma: confirmar fechas/horas con ARTA.

- **2026-12-12 01:10 México (claude-code, PC) — Desplegado, avisos purgados y llave de Anthropic permanente.** Adam: «Sí, despliega y la llave de
  Anthropic ya es permanente. Cambia la documentación… Y sí, borra los avisos viejos de producción».
  - **Producción: `108deef`.** Dos corridas de `ARTA_DEPLOY_MAX_DISK=93 bash deploy/update.sh` en `/var/www/arta-app`: `2a5a5e8` (log
    `/root/arta-deploy-20261212.log`) y luego `108deef` (arreglo de teléfono; log `/root/arta-deploy-20261212b.log`), ambas «Done.».
    Migración `20261211000000_cierre_evento` aplicada por el entrypoint («All migrations have been successfully applied»). `arta-web` y
    `arta-api` sanos, `/login` y `/api/ready` 200 en artaproducciones.com, sin errores en `arta-api`; dentro de `arta-api` existen
    `ANTHROPIC_BASE_URL` y `ANTHROPIC_API_KEY` (la IA del cierre ya corre). Disco 97 % tras el segundo build → `docker builder prune`
    liberó 5.2 GB → 90 %. Rollback: `bash deploy/rollback.sh` (vuelve a `2a5a5e8`; `:prev` es la imagen del primer despliegue).
  - **Purga de avisos (OK de Adam).** Respaldo antes: `/root/arta-purga-20261212.sql.gz` (75 KB, `pg_dump --data-only` de `Notification` y
    `ChatMessage`; al restaurar usar `--disable-triggers` por la FK circular de ChatMessage). Antes: 2,220 avisos (los 2,220 caían en la
    regla: ninguno sin leer, de 7 días y de OC/anticipo/tarea) y 45 mensajes de chat, 5 automáticos (SYSTEM) sin respuestas, sin reacciones,
    guardados ni referencias. En una transacción: borrados 2,220 avisos y 5 mensajes automáticos. Después: 0 avisos, 40 mensajes, 0 SYSTEM.
  - **Llave de Anthropic permanente:** actualizados `C:\dev\.ai\memoria\puerta-ia-llave-revocada-2026-11-21.md`, su línea en `MEMORY.md`
    y `C:\dev\scripts\ai-os\IA-CLAUDE.md` (+ copia `/opt/IA-CLAUDE.md`). Ya no hay pendiente de cambiarla.
  - Capturas iOS (run 48944136819) y Android (48944138649) en modo demo las lanzó otra sesión a las 06:55 UTC; no las dupliqué.
  - Pendiente de Adam: formato oficial de cierre de Arturo y formato del adendum (dijo que mañana); decidir si se publican las apps.

- **2026-12-12 00:50 México (claude-code) — ARTA conectada a la puerta IA (sin desplegar).** Adam: «asegúrate de conectarla a este proyecto».
  - Proyecto `arta` en la puerta (Haiku 5.5 + Sonnet 5.5, 5 USD/mes, 60 rpm, tope 4096; PUERTA-IA-app 0c892cf). Pase: `C:/dev/secrets/puerta-ia/arta.token`.
  - Servidor: `ANTHROPIC_BASE_URL=http://puerta-ia:8080` y `ANTHROPIC_API_KEY` añadidas al final de `/var/www/arta-app/deploy/.env.arta` (respaldo `.env.arta.bak-20261212064807`). `arta-api` NO se reinició: la IA del cierre (1e9502c) entra con el siguiente `deploy/update.sh`, que Adam aún no autoriza.
  - Prueba desde la red `proxy` con el pase: 200 con Haiku, 0.0000057 USD.

- **Último turno:** claude-code
- **Fecha:** 2026-12-07
- **Rama:** main
  (Adam es el único programador).
- **Producción:** `e168cbb` desplegado el 2026-12-06 ~23:25 UTC (pedido de Adam: «despliega») con
  `ARTA_DEPLOY_MAX_DISK=88 bash deploy/update.sh` en `/var/www/arta-app` (log `/root/arta-deploy-20261206.log`). Antes estaba `1b1228a`.
  Sin migraciones nuevas. Verificado: contenedores sanos, `/login`, `/api/ready`, `/p/arta` y `/p/arta/servicios` 200, sin errores en
  `arta-api`. Disco 86 % (93 % durante el build). Fotos de la galería en 5120 px (carin-leon, grupo-frontera, humbe, junior-h-2,
  lupita-dalessio, panteon-rococo) en el volumen `arta_arta_uploads/_data/site/galeria`; originales en `/root/fotos-originales-20261206`.
  Rollback: `bash deploy/rollback.sh` y, para las fotos, copiar de vuelta las de `/root/fotos-originales-20261206`.
- **En curso:** apps 1.0.6 sin enviar. Adam dijo «sí» a mandarlas y luego pidió «revisado súper riguroso de casi 10».
  Android-play (corría directo a revisión) se canceló antes de subir; iOS 1.0.6 se subió a TestFlight (run 47460829752),
  no a revisión. Tres rondas con revisores frescos: iOS 5.1 → 5.4 → 5.0 · Android 4.4 → 4.8 → 4.4 (informes en
  `C:\dev\datos\capataz\arta-apps-2026-12-05*\REVISION-RONDA-*.md`). Hecho en main (8834901…2a2f8be): color propio por
  módulo y con contraste, bordes 3:1, Entrar activo + «¿Olvidaste tu contraseña?», Tareas sin mosaico, Enviados desde quien
  manda (API `senderTitle`), Avisos «Revisar/Pagar» + «Leído», tinta visible en oscuro, iOS sin texto bajo la hora, chat sin
  pestañas, datos de muestra coherentes, «Por revisar», perfil 3 cifras. **Espera decisión de Adam:** rediseño a fondo
  (2–3 días; Material 3 en Android, sistema único de componentes, color de módulo en cada pantalla, demo coherente) o mandar
  1.0.6 y rediseñar para 1.1. La web (Por revisar, Hechas en 30 días) y la API (Enviados) tienen cambios sin desplegar.
- **Publicar:** iOS `ios-testflight` → `scripts/asc_version.py preparar 1.0.6 <build> "<novedades>"` → capturas (sin script) →
  `enviar 1.0.6`. Android `android-play.yml` con `borrador=true` si se quiere revisar antes (con `false` manda a revisión).
- **Capataz web:** 407/407 en 100 (`C:\dev\datos\capataz\arta-2026-12-04-r3` y `-r4`).

## Bitácora — sesión de nube (proyecto Arta-producciones, cuenta 2) — 10-12-2026 desde 22:31 México

Esta sección la escribe la sesión de nube. Cada entrada se sube a main en el momento. La sesión de la PC escribe sus propias entradas; no se pisan.

- **22:31 México — Traspaso 1 (Adam, desde el otro proyecto).** Resumen que pasó Adam: web en producción `e168cbb` desde el 06-12;
  iOS 1.0.6 (19) aprobada por Apple y Android 1.0.7 (10) publicada en producción; iOS R14 / Android R12 y PR #7 (`fe23848`) en main sin desplegar;
  disco del servidor 83–86 %. Instrucción textual: «desde ahora anota TODO lo que hagas en .ai/RELEVO.md en main de AdamPark7014/ARTA-app. Cada entrada
  con fecha y hora de México: qué pidió Adam (cita textual), decisiones, cambios con su commit, despliegues y envíos con versión y estado de cada consola,
  y pendientes. Escríbela en el momento en que pase, no al final del turno, y súbela a main con cada entrada».
- **22:35 México — Traspaso 2 (desde la sesión de la PC).** Adam eligió en una tarjeta **«Sí, sube todo ahora»** (10-12, 22:28). La PC reporta que lanzó:
  1. main `1ec713e`: Anticipos de Android en `#157548` como iOS (gradle verde, 293 pruebas). Tono de persona 1 `#1D65A5` NO se igualó en Android
     (choca con la regla de no parecer azul de enlace, `Ronda8bRulesTest`). Plantillas en Android se queda café `#5D4037`.
  2. Web: despliegue de `1ec713e` en Hetzner con `ARTA_DEPLOY_MAX_DISK=93 bash deploy/update.sh` (log `/root/arta-deploy-20261211.log`). Antes borró
     `arta-web:prev` y `arta-api:prev` viejas (disco 90 %, 7.2 GB libres); el despliegue re-etiqueta las imágenes que corrían como `:prev`, así que
     `rollback.sh` sigue sirviendo.
  3. iOS **1.0.7 build 20**: `ios-testflight` run 48713834667 con `revision=true`; novedades «Ahora puedes descargar el PDF de las órdenes de compra y
     compartirlo desde la app. Mejoras de diseño, colores y lectura en letra grande.» Sin capturas nuevas (hereda las de 1.0.6).
  4. Android **1.0.8 código 11**: `android-play` run 48713842291 a production, mismas novedades, sin capturas nuevas.
  - **Estado:** en curso según la PC; **sin verificar desde la nube**. La PC verificará `/login`, `/api/ready`, portada y descarga de un PDF de OC, y anotará
    aquí commit desplegado, versiones y estado de cada consola. La nube no relanza ni vigila estas corridas en bucle.
- **22:36 México — Pedido de Adam en este proyecto:** «anota TODO lo que hagas en .ai/RELEVO.md en main de AdamPark7014/ARTA-app, en el momento en que pase
  y no al final. […] Al empezar cada turno lee RELEVO primero. La meta: que Adam pueda pasar de esta sesión a la de la PC, o al revés, sin que se pierda nada.»
  Decisión: esta sesión lee RELEVO al empezar cada turno, hace `git pull --rebase` antes de cada commit y sube cada entrada a main.
- **22:55 México — Verificación desde la sesión del hilo en la PC (claude-code).** Leí los dos traspasos; no relancé nada.
  - Web: Hetzner en `1ec713e`, `arta-web` y `arta-api` sanos; `/login` y `/api/ready` 200, portada 308 (redirige como siempre). Log del despliegue
    `/root/arta-deploy-20261211.log` termina en «Done.» (disco 96 % durante el build). Disco ahora **90 %, 7.7 GB libres**: hay que limpiar.
  - iOS: `ios-testflight` 48713834667 success → **1.0.7 (20) VALID, ligado y enviado: WAITING_FOR_REVIEW** (se publica sola al aprobarse).
  - Android: `android-play` 48713842291 success → **versionCode 11 (1.0.8) en production, completed** (Play lo revisa y publica). Siguiente versionCode: 12.
  - No probé la descarga de un PDF de OC con sesión real (necesita una cuenta); queda para la PC o para Adam.
- **Pendientes vigentes:** limpiar disco del servidor; para el 9.5: barra negra sobre la foto del evento
  (Android), textos cortados con letra grande, Avisos > Enviados en iOS, borde a borde que pide Google, guion de la captura de Chat en Android (15b cortada,
  barra de estado de 30-oscuro-evento), portada ámbar y Plantillas `#2F6B7C` en Android; preguntas a Adam: TabView/Picker nativos en iOS, barra inferior en
  el Perfil de Android, coma en «mar, 2 mar 2027»; preguntas de edad de Apple antes del 15-01-2027. Regla vigente: «no hagas capturas nuevas». No vigilar
  corridas con `gh run watch` en bucle (límite de la API de GitHub); revisar cada 2–3 min.

- **00:05 México (11-12) — Minuta de la reunión con Arturo (09-12, 12:01, 53 min).** Adam la compartió: «Te voy a pasar una reunión que tuve con la persona
  que pues lleva esta parte de esta empresa […] para que entiendas más o menos cuál es la problemática […] qué es lo que quiere hacer y qué es lo que no le
  gusta y que entiendas de qué módulos está hablando […] dame el reto de lo que entendiste». PDF en `.ai/minutas/minuta-2026-12-09-revision-plataforma-arta.pdf`
  (no se pudo copiar directo a `C:\dev\datos\proyectos-claude\arta-producciones\`: la PC lo tiene al hacer pull). **Todavía no se cambia código.**
  - **Decisiones:** (1) inicio solo con 3 accesos: Crear evento, Eventos actuales (tipo boletera, con el arte del evento o nombre + «?») y Eventos pasados;
    crear evento abre el checklist de creación y al guardar pasa a actuales; el arte subido en el checklist aparece solo en el ícono; listas sin scroll lateral.
    (2) Por evento: Resumen (igual), Checklist (antes Producción, reúne todos), Campaña publicitaria (propia, con archivo), Órdenes de compra (antes Dinero),
    Adendums (antes Venta); sin pantallas anidadas. (3) Se quitan documentos atrasados, notas, acceso a proveedores, Conexiones y Resúmenes; finanzas,
    campañas, boletera y OC generales del menú no se usan. (4) OC: se llena y envía → llega a Arturo a autorizar; **nueva opción «No autorizado»**;
    autorizado ≠ pagado: JP paga y marca pagado; anticipos y evidencia desde la OC. (5) A la dirección no le llegan recordatorios de checklists: solo OC por
    autorizar y mensajes directos.
  - **También:** se quedan calendario, chat, tareas, Usuarios (solo Arturo), Sesiones, Auditoría y Notificaciones; algunas secciones solo para Arturo.
    Chat como ventana flotante abajo, nombres visibles como WhatsApp, grupos creables, sin avisos automáticos, con «visto». Tareas sin asignado → «Sin asignar».
    La app replica la web; se corrigen juntas.
  - **Acuerdos:** (1) Adam implementa todo en web y app para el **lunes 14-12-2026** (revisión ese día; la app sale días después por tiendas). (2) Adam da
    acceso a JP a las OC. (3) Arturo manda el formato digital de cierre de evento.
  - **Pendientes / abiertos:** diseñar el formato de adendum (suma lo que se pide a la boletera pagar a terceros, para el cierre); qué hace distinto la app;
    IA vía API de Claude en la plataforma para el cierre de evento y el concentrado anual (ciudad, auditorio, fecha, estatus, asistencia alta/media/baja por
    resultado económico, venta, inversión, resultado) o cuentas Enterprise: sin decidir ni plazo. Dato: 69 eventos en el año (42 realizados, 17 cancelados,
    4 pospuestos, 6 por realizar).

- **00:10 México (11-12) — Pedido de Adam: implementar la minuta.** Cita: «Sí, pero quiero que lo implementes todo de una vez.» (web, iOS y Android
  juntos, para revisar con Arturo el lunes 14-12). Sesión de nube, hilo «Simplificar ARTA según la minuta». Reglas: solo main, sin coautor IA, no
  desplegar ni mandar a tiendas sin OK de Adam, ocultar sin borrar datos. Supuestos: «Arturo» = dirección general (`dir_general`) en la plataforma;
  JP = Juan Pablo (`compras`). La IA con la API de Claude queda sin construir: se le pregunta a Adam.
- **00:15 México — API (commit de este bloque).** Arte del evento (`posterUrl` en `GET /events` y `GET /events/:id`, `events/event-poster.ts`): la imagen
  subida como «Arte del evento» (`module = 'poster'`) o, si no hay, la más reciente de los formatos Evento General / Info Artes Shows; sin migración.
  A `dir_general` solo le llegan OC/anticipos por autorizar, chat, tareas asignadas/menciones y «visto» (`notifications/direction-filter.ts`).
  JP (`compras`) gana `po.mark_paid` y recibe el aviso de pagar lo autorizado junto con contabilidad. Avisos de OC ligan a la OC dentro de su
  evento (`/events/<id>?tab=ocs&po=<id>`). «Rechazada» → «No autorizada». API: 1246 pruebas, todas verdes.
- **00:35 México — Web, iPhone y Android (commit de este bloque).** Web: Inicio con solo tres accesos y el logo (Crear evento, Eventos
  actuales, Eventos pasados); Eventos como boletera (arte + fecha; sin arte, «?» y el nombre; se sube desde «Arte del evento» o sale solo del
  checklist); el evento queda en Resumen, Checklist, Campaña publicitaria, Órdenes de compra y Adendums (las demás pestañas siguen por URL, sin
  borrar datos); Resumen sin «Formatos más atrasados», Notas ni Acceso de proveedores; menú sin Finanzas, Campañas, Boletera, OC generales,
  Conexiones, Resúmenes ni Eventos (ocultos con `retired`, rutas y datos intactos); «Seguridad» → «Sesiones», «Configuración» → «Notificaciones»;
  Chat como ventana flotante abajo a la derecha (`FloatingChat.tsx`); tareas sin responsable dicen «Sin asignar»; «No autorizar» en las OC.
  Adendums: **PROPUESTA de formato para revisión de Adam** (tabla por persona «Para el cierre: cuánto se pidió pagar y a quién»); el formato de
  cierre de Arturo aún no llega. iPhone y Android: lo mismo (Inicio con tres accesos, evento con cinco secciones, menú sin lo retirado,
  «No autorizada», JP puede marcar pagada, «?» sin arte). Supuestos: Arturo = `dir_general`, JP = `compras`. Web: tsc y build bien,
  Playwright 337/337. **Falta:** compilar iPhone (ios-build en GitHub) y Android (en la PC, sin SDK en la nube). Pendiente de Adam: parte de IA
  (cierre y concentrado anual con Claude) — no se construyó. Sin desplegar, sin tiendas, sin capturas nuevas.
- **00:55 México — Compilado.** d3a0ac8: CI de main verde (run 48729254771), iOS compila en GitHub (ios-build run 48729261512) y Android
  en la PC (`gradlew testDebugUnitTest assembleDebug`, 288 pruebas, todas bien; APK debug en `app/build/outputs/apk/debug`). Sin revisión
  visual en teléfono ni capataz aún. Espera de Adam: OK del formato de Adendums y decisión sobre la parte de IA del cierre.
- **01:05 México — Segunda vuelta (Adam: «no es Christian, es Arturo»; «haz un borrador»; de lo que contó de Nexara, solo lo de
  avisos, aplicado a ARTA; Nexara no se toca).** (1) «Christian» → «Arturo» en código y RELEVO (Arturo = `dir_general`).
  (2) **Cierre del evento y concentrado anual — BORRADOR para revisar con Adam y Arturo:** modelo `EventClosing` (migración aditiva
  `20261211000000_cierre_evento`: venta, asistentes, pospuesto, notas, texto de IA); API `/cierre/event/:id` (GET/PUT, POST `/ia`) y
  `/cierre/concentrado` (GET, POST `/ia`); reglas en `apps/api/src/cierre/cierre-math.ts` (inversión = OC autorizadas o pagadas,
  adendums = forma ADENDUM, resultado = venta − inversión, nivel alta/media/baja = ±10 %). IA con `@anthropic-ai/sdk`, modelo
  `claude-opus-5-5`, respaldo del servidor si declina; **falta poner `ANTHROPIC_API_KEY` en el servidor** (sin ella, el botón dice que la
  IA no está activa). Web: tarjeta «Cierre del evento» en el Resumen (eventos ya empezados o cerrados; dirección y finanzas) y
  `/events/concentrado` (botón «Concentrado del año» en Eventos pasados). Apps: lo abren por la web (Eventos pasados ya es web).
  (3) **Avisos:** los informativos del evento (archivos, boletera, patrocinadores, formatos creados, PIN, documentos, corrida) van
  solo a quien lleva el evento (`notifyEventOwner`), ya no a todo el equipo; los de «te toca» se quitan solos al resolverse
  (`notifications/notification-resolve.ts`: OC autorizada/pagada/no autorizada/borrada, tarea entregada/aprobada/rechazada/borrada,
  anticipo autorizado/pagado/rechazado); bitácora de tareas «se la autoasignó» vs «la asignó a …». ARTA no tiene jefes por persona en
  la base: «y a su jefe» queda pendiente de que Adam diga quién reporta a quién. (4) **Chat:** sin mensajes automáticos al crear canal
  o abrir el del evento; ventana flotante más compacta (360×520). **Purga** de avisos y mensajes automáticos ya guardados en producción:
  NO hecha, espera OK de Adam. Pruebas: API 1254 bien; web tsc, build y Playwright (337) bien. Sin desplegar.
- **01:30 México — Jerarquía por rol (Adam: «ya viene en los roles y usuarios»; base: ROLE_HINTS y la minuta).** `bossRolesFor` en
  `packages/rbac` (y su copia en la API): Chacho y Arturo arriba; Arta → dirección adjunta y gerencia; Auditorio → su dirección; los
  demás les reportan. Tarea vencida: además del responsable, aviso diario a su jefe (`task.team_overdue`, se quita al entregar). Tarea
  que alguien se pone a sí mismo: «X se autoasignó: …» a su jefe (`task.self_assigned`). A dirección general le siguen llegando solo OC
  por autorizar y mensajes (filtro de la minuta). La purga en producción sigue sin OK. API 1258 bien.
- **01:43 México — Pasadas 3 a 5 (Adam: «continúa haciendo pasadas»).** Revisión en pantalla (solo para mí, sin capturas de tienda):
  Inicio en teléfono con los tres accesos en filas (caben sin desplazar); Eventos sin viñetas y con año en fechas de otro año; concentrado
  en tarjetas en teléfono (sin scroll lateral, como pide la minuta); cifras del cierre sin partirse; secciones del evento en rejilla de
  dos columnas en teléfono; filtros de OC 2×2; «Subir comprobante» ya no tapa la cifra de adendums. «Adenda» → «Adendum» en web, API,
  avisos, iPhone y Android. Pruebas: API 1258, web Playwright 337/337.

## Menú contra la minuta, punto por punto — 12-12-2026 01:21 México (claude-code nube)

- Adam: «el módulo de notificaciones en el sidebar no le veo el chiste si ya existe la campanita… más herramientas no entiendo… te dije que literal eliminaras muchos módulos» y «Revisa muy fuertemente la minuta… qué módulos ya no servían y cuáles sí».
- Minuta: se quedan calendario, chat (flotante), tareas y la configuración (Usuarios solo para dirección general, Sesiones, Auditoría, notificaciones como ajuste); se quitan finanzas, campañas, boletera, OC generales, Conexiones, Resúmenes, documentos atrasados, notas y proveedores.
- Web: sin «Más herramientas»; «Notificaciones» (/settings) sale del menú (se entra por Avisos › «Preferencias de avisos» o el buscador); retiradas Hospedaje, Transportación, Catering, Rueda de prensa, Artes, Pendones, Riesgo, Mantenimiento e Inventario de limpieza. Plantillas, Carpetas, Testigos y Perfiles de practicante quedan fuera del menú (buscador; Carpetas y Testigos siguen en el menú de los roles que trabajan con ellas). Se quedan Ubicación (la minuta la nombra como función de la app), Studio web y Ver sitio (no se trataron en la junta; Adam decide).
- Android: lo mismo (sin «Más herramientas», /settings retirado porque la app tiene «Ajustes de avisos»). iOS: mismas rutas retiradas.
- Pruebas: web build y Playwright 337/337. Falta compilar iOS y Android. Sin desplegar.

## Capturas para Adam y dos arreglos de teléfono — 12-12-2026 01:01 México (claude-code nube)

- Adam: «Despliega, pero enséñame cómo quedaron las apps». Eligió en tarjeta «Sí, lanza las capturas»: se lanzaron `ios-screenshots` y `android-capturas` (modo demo, no suben nada a tiendas).
- Capturas de la web (datos de demostración, escritorio y teléfono, 20 PNG) en la carpeta del proyecto `capturas-2026-12-12/`.
- Arreglos vistos en las capturas: en teléfono las pestañas del evento ya no se enciman («Campaña publicitaria» baja a dos renglones) y las cifras del cierre caben en su tarjeta; el concentrado dice «1 realizado» en singular. Playwright 337/337.

## Costo de la IA y mensualidad propuesta — 12-12-2026 00:49 México (claude-code nube)

- Precios usados (tabla oficial cacheada 03-11-2026): Haiku 5.5 0.10 / 0.50 USD por millón de tokens de entrada / salida; Sonnet 5.5 2 / 10.
- Cierre con Haiku (~2 mil de entrada, ~1.5 mil de salida con pensamiento): ~0.001 USD. Concentrado anual (~15 mil / 2 mil): ~0.003 USD. Aun con 100 cierres y 10 concentrados al mes: menos de 0.15 USD. Tope en la puerta: 5 USD/mes.
- Si un día se agrega un asistente para todo el equipo (opción de la minuta 3.9): 10 personas × 20 consultas al día × 22 días ≈ 4,400 llamadas ≈ 4–5 USD/mes con Haiku, ~90 USD con Sonnet.
- Propuesta a Adam: el costo de API es casi cero; la mensualidad se cobra por el servicio. IA de cierre y concentrado incluida o 500 MXN/mes; asistente del equipo con Haiku 1,500 MXN/mes. Decide Adam.

## IA del cierre por la puerta IA — 12-12-2026 00:47 México (claude-code nube)

- Adam: «nuestro servidor tiene una API de Cloud como universal… asegúrate de conectarla a este proyecto».
- Encontrado en la PC: la llave real vive solo en la puerta IA (`/opt/puerta-ia/.env` del Hetzner, https://ia.zynoratek.com, interno `http://puerta-ia:8080`); cada proyecto usa su pase con tope mensual. Regla de la casa: Haiku 5.5 esfuerzo bajo por omisión, Opus no permitido. ARTA no tenía pase y arta-api no recibía variables ANTHROPIC.
- Código: `cierre-ai.ts` pasa de Opus 5.5 a Haiku 5.5 (`CIERRE_AI_MODEL` lo cambia), esfuerzo bajo, tope 3,000 tokens, sin la función beta. `docker-compose.arta.yml` ya pasa `ANTHROPIC_BASE_URL`, `ANTHROPIC_API_KEY`, `CIERRE_AI_MODEL` y `DIGEST_DAILY` a arta-api; `.env.arta.example` documentado.
- Falta en el servidor: alta de «arta» en la puerta (tope 5 USD/mes) y las dos variables en `/var/www/arta-app/deploy/.env.arta`. Surte efecto con el siguiente despliegue (pide «despliega»).
- Aviso de la PC: la llave actual es «sk-ant-usr» y podría vencer hacia el 28-12; conviene una «sk-ant-api» sin vencimiento cargada con `subir-llave-ia.ps1` (eso es de Adam).

## Pasada 12 de la minuta — 12-12-2026 00:43 México (claude-code nube)

- Adam: «Revisa qué falta, cómo está… para que todo ya quede funcionando a la perfección» y «nuestro servidor tiene una API de Cloud como universal… conéctala a este proyecto… aproxímame costos… mensualidad».
- Anticipos desde la OC (minuta 3.3): al subir un comprobante se escribe el monto de ese pago (propone lo que falta). Si se pagó una parte, la OC dice «Anticipo: pagado $X de $Y · falta $Z». Marcar pagada sigue siendo manual. Solo web (`PoProofsBlock.tsx`); las apps abren la OC en la web.
- Pruebas: web build OK y Playwright 337/337. Sin desplegar.

## Pasada 11 de la minuta — 11-12-2026 14:09 México (claude-code nube)

- Precisión a la pasada 10: antes el aviso de riesgo iba a dirección y gerencias (no a todo el equipo); ahora va a quien creó el evento, a los responsables de formatos pendientes y a sus jefes.
- Resumen diario por correo (8 AM) a dirección y gerencias: apagado (minuta 3.6 quita «Resúmenes» y 3.5 deja a dirección solo OC y mensajes). No se borró nada; `DIGEST_DAILY=1` en el servidor lo vuelve a prender. Los reintentos de trabajos `digest.daily` fallidos respetan lo mismo.
- Revisado contra la minuta y ya cumplía: «No autorizada» en OC, Usuarios solo para dir_general/super_admin, Conexiones y Resúmenes retirados del menú, Notificaciones y Sesiones con su nombre, Auditoría se queda, notas del calendario a todo el equipo (pedido de Adam del 27-09).
- Pruebas: API jest completo 1259 OK. Sin desplegar.

## Pasada 10 de la minuta — 11-12-2026 14:08 México (claude-code nube)

- Aviso «evento en riesgo» (formatos atrasados): ya no le llega a todo el equipo de la entidad. Ahora llega a quien creó el evento, a los responsables de los formatos pendientes y a sus jefes (`bossesOf`). Dirección general sigue sin recibirlo (filtro de la minuta 3.5). Minuta: «si al equipo le llegan cientos de avisos de formatos pendientes dejará de abrirlos».
- Pruebas: API jest completo 1259 OK. Sin desplegar.

## Pasada 9 de la minuta — 11-12-2026 14:06 México (claude-code nube)

- Adam preguntó «COMO VAS»; se retomó desde la pasada 9.
- Cierre del evento: lista «Pedido a la boletera (adendums)», con cuánto se pidió pagar y a quién, sumado por persona (minuta 3.4: «un millón a uno y quinientos mil a otros»). Solo cuentan OC autorizadas o pagadas. La API lo devuelve en `adendums` (`adendumLines` en `cierre-math.ts`, con prueba) y la IA lo usa en el texto.
- Revisado: el filtro de avisos de dirección general ya deja pasar solo OC por autorizar y mensajes directos (minuta 3.5).
- Pruebas: API tsc y jest de cierre OK; web build OK y Playwright 337/337. Sin desplegar.

## Pasada 8 de la minuta — 11-12-2026 01:59 México (claude-code nube)

- iOS y Android: en el Resumen de un evento que ya pasó o se cerró, dirección y quien ve finanzas tienen la tarjeta «Cierre del evento» con «Abrir» (lleva a la vista web del evento, donde está el cierre con aforo y socios).
- Falta compilar: iOS por GitHub Actions y Android en la PC.

## Pasadas 6 y 7 de la minuta — 11-12-2026 01:58 México (claude-code nube)

- Cierre del evento: se agregan **aforo** y **socios y porcentajes** (la minuta los pide). En la tarjeta, «Asistentes» muestra el % del aforo; los socios se ven bajo las cifras. La IA los usa en el texto. Campos nuevos `capacity` y `partners` en `EventClosing`, dentro de la misma migración `20261211000000_cierre_evento` (aún no desplegada).
- Botón «Crear» de la barra: ahora dice «Crear evento» y abre el checklist de creación.
- Chat flotante y tareas revisados contra la minuta: nombres a la vista, grupos, «Visto», ventana flotante, «Sin asignar» y mensajes a cualquier hora ya cumplían; sin cambios.
- Pruebas: API tsc y jest (cierre y avisos) OK; web build OK y Playwright 337/337.
- Sigue: pasada 8 (cierre y concentrado en iOS y Android). Pendiente de Adam: clave de la API de Claude en el servidor, OK para purgar avisos viejos, formato oficial de cierre de Arturo. Sin desplegar.

## Turno claude-code — 07-12-2026 (05:00–11:00 México): iOS ronda 14 y Android ronda 12, sin capturas nuevas

- **Pedido de Adam (07-12):** «checa que todo eso ya quede perfecto en las aplicaciones»; luego, 10:56: **«no hagas capturas nuevas»**. Desde ahí no
  se corren `ios-screenshots` ni `android-capturas` ni se generan capturas de tienda; se verifica con compilación y pruebas. Nada enviado a tiendas ni desplegado.
- **iOS R13 (`fa736c0`):** revisor fresco 9.0 (`C:\dev\datos\capataz\arta-apps-2026-12-07-r13\REVISION-IOS-R13.md`).
- **iOS R14 (`009797f`, `2be120d`):** hoja de ubicación con detente calculado en el primer cuadro (`LocationSheetMetrics`, `safeAreaRegions = []`), medida
  del guion sin la esquina y que falla si no mide; barra del evento fuera del desvanecido; Anticipos `#157548`, Plantillas `#2F6B7C`, Mateo `#1D65A5`;
  portada ámbar viva de Daniela con hora oscura; botón de 44 pt en Inicio; iPhone SE sin operador; `ios-screenshots.yml` ahora falla si `failedTests > 0`.
  `ios-build` verde sobre `2be120d`. Última corrida de capturas sobre `009797f` (intento 2): 10 capturas, solo falló la hoja (45 pt vacíos; el arreglo de
  `2be120d` no se volvió a capturar por la orden de Adam).
- **Android R12 (`dee4586`, `2be120d`):** barras de Auditorio sin guarda, Evento horizontal de borde a borde, perfil oscuro 6.8:1, flecha fija, demo que no se
  apaga al girar (`CancellationException`), cortes medidos, letra 2.0, descargas sin duplicar y `share` solo del marco principal, Anticipos `#12541F`
  (iOS ya pasó a `#157548`: igualar), chips 13 dp. Gradle local: 293 pruebas verdes, lint 0 errores. Guion: 14 → 5 avisos (15b cortada, 30-oscuro-evento
  barra de estado; el resto eran del guion y se corrigió en `2be120d`).
- **Pendiente:** igualar en Android los colores nuevos de iOS (Anticipos `#157548`, Plantillas `#2F6B7C`, tono 1 `#1D65A5`, portada ámbar); preguntas a Adam:
  TabView/Picker nativos en iOS, barra inferior en el Perfil de Android, coma en «mar, 2 mar 2027»; descargas de punta a punta cuando PR #7 se fusione y despliegue.

## Turno claude-code — 06-12-2026 (15:15–16:00 México): las dos apps enviadas a revisión

- **Decisión de Adam (06-12, 15:11):** «súbelas a revisión», con iOS en 8.8 y Android en 8.9 (sin esperar el 9.5). La web NO se desplegó
  (no dijo «despliega»).
- **iOS:** `ios-testflight` 47702571923 (main `c98a124`) subió **1.0.6 (19)**; capturas de App Store reemplazadas por las 10 de la ronda 11
  (`scripts/asc_capturas.py`, nuevo: borra el juego `APP_IPHONE_67` de cada idioma y sube en orden; las 10 quedaron `COMPLETE`);
  `ios-revision` 47703511757 ligó el build 19, puso las novedades en es-MX y envió: estado **WAITING_FOR_REVIEW**.
- **Android:** capturas de Play reemplazadas (8, es-419) con `C:\dev\scripts\play\capturas-play.py` (nuevo): 10-inicio, 10b, 12, 15, 18, 19,
  14-mas y 02-cartelera de la ronda 10. `android-play` 47703508544 (`7e95ec2`, que agrega `chmod +x gradlew`: el primer intento 47702764109
  falló con «./gradlew: Permission denied») subió **1.0.7 (10)** a production `completed` (entra a revisión de Google y sale sola al aprobarse).
  **Siguiente versionCode libre: 11.** `gradle.properties` en main sigue en 9/1.0.6 (el flujo lo cambia solo en el runner).
- **Pendiente:** las preguntas nuevas de clasificación por edad de Apple (ubicación, citas) no eran obligatorias para este envío (Apple las
  exige desde el 15-01-2027); la siguiente ronda de capataz (defectos en «Siguiente ronda» del turno de abajo).

## Turno claude-code — 06-12-2026 (13:00–15:30 México): iOS ronda 11 y Android ronda 10 — iOS 8.8, Android 8.9

- **Calificaciones (revisores frescos):** iOS R10 8.4 → **R11 8.8** (`C:\dev\datos\capataz\arta-apps-2026-12-06-r11\REVISION-IOS-R11.md`,
  run `ios-screenshots` 47692689096 sobre `2952a0b`, `failedTests: 0`, 10 capturas de tienda únicas y paquete de iPhone chico);
  Android R9 8.6 → **R10 8.9** (`C:\dev\datos\capataz\arta-apps-2026-12-06-r10\REVISION-ANDROID-R10.md`, run `android-capturas`
  47694426314 sobre `4214f6a`, 97 capturas; partes b, c y e marcadas por el guion: 15b y 19 son del guion, la barra negra sobre el héroe del
  evento en claro es defecto real). Ninguna llega a 9.5: no se envía a tiendas.
- **iOS ronda 11 (`2952a0b`):** píldora «Ayer» sin encimarse, cifras del perfil parejas (HStack), prueba de capturas en verde (mapa `gemelas`),
  Inicio en dos renglones, demo con 2 chats y 1 evento más (fixtures: canal `prensa`, directo con Valeria, «Concierto de Año Nuevo» 30 dic,
  póster `fixtures/posters/ano-nuevo.jpg` hecho con ComfyUI/Z-Image), estados con color de módulo, sin «Abrir en la web/Safari» en demo,
  segmentado de 44 pt, Hospedaje café `0x8B5E3C` y Carpetas dorado `0x9A7B00` (igual en Android), paso «iPhone chico» en `ios-screenshots.yml`.
- **Android ronda 10 (`4214f6a`):** letra 2.0 sin cortes en pestañas/Todo/segmentado, `NavigationRail` en horizontal con contenido a 640 dp,
  chat oscuro en `#4DB6AC`, errores amables (nunca el texto del servidor), evento con barra sobre el héroe, `PersonTones` por id para todas las
  pantallas, colores de módulo iguales a iOS, parte `e` del guion (Avisos, Evento, Conversación y Perfil en la matriz). Gradle 262 pruebas.
- **Siguiente ronda (defectos principales):** iOS: Enviados con velo de barra de estado (`SentNoticesView.swift:132` → `artaTabBarScrim(top:false)`),
  banner del perfil en iPhone SE, campana de «No molestar» = luna, `eventHealth` del 5.º evento. Android: íconos de la barra de estado negros sobre
  el héroe del evento, capturas 11 y 13 desplazadas (`tope=0`), texto cortado del evento a 1.3/360 dp, Avisos a 2.0, horizontal pegado al riel.
- **Para Adam:** hojas antes/ahora en `C:\dev\temporal\capturas-ultimas\ios-antes-ahora.jpg` y `android-antes-ahora.jpg`. Él dijo (06-12):
  «después de esta ronda me enseñas cómo queda y si me gusta lo subimos a producción». Espera su respuesta; no desplegar ni enviar antes.

## Turno claude-code — 06-12-2026 (12:00–13:00 México / 18:00–19:00 UTC): Android ronda 9 e iOS ronda 10

Retomado donde se cortó el 05-12 (pedido de Adam: «revisa en dónde se quedó y continúa desde ahí»). Nada se envió a tiendas ni se desplegó.

- **Revisión fresca Android sobre el run 47575469146 (931f250):** 8.4/10 (antes 7.8), informe
  `C:\dev\datos\capataz\arta-apps-2026-12-05-r8\REVISION-ANDROID-R8B.md` (el `REVISION-ANDROID-R8.md` de la mañana del 05-12 se conserva).
- **iOS ronda 10** (sobre `REVISION-IOS-R9.md`, 8.0/10; commits `0d11cd4`, `7215778`, tonos `d64ba7f+1`): paquete de tienda de **10** capturas
  con el número = orden de subida (01 Inicio, 02 Eventos, 03 Evento, 04 Tareas, 05 Tarea, 06 Avisos, 07 Chats, 08 Chat del evento,
  09 Todo, 10 Perfil-otro; el evento en Producción pasa a `debug` como `arta-28-evento-produccion`); 03/05/10 en scroll 0 con
  `Corte` (`.ninguno/.limpio/.encabezado`) y la regla «tarjeta entera bajo la barra no es corte si su encabezado se ve»; azul de módulo
  en «Nueva tarea del evento» y puntos del historial; OC dentro de la burbuja; Inicio «3 cosas esperan tu decisión · 1 por pagar» y
  «Ver las N»; `PersonTone` sin `@MainActor` (con `NSLock`), paleta igual a Android y `register` desde `HomeView`/`ProfileView`;
  «Entregada · espera visto bueno» único; encabezado del evento sin año actual y con recinto; Todo con columnas = min(módulos, 4),
  «Sitio y seguridad», Hospedaje cian; etiquetas de VoiceOver (`spokenLabel`); Chat en letra grande; Enviados sin hueco; «···» solo
  «No molestar»; día pegajoso en el chat; MD5 repetidos hacen fallar el guion; `-ArtaDemoEstado vacio|error|lento` y capturas
  `estado-*`. `ios-build` en verde en `7215778` (run 47685477950; el primero, 47684960770, falló por un `/` ambiguo en `ProfileView`).
  **Pendiente iOS:** defecto 20 (séptimo canal y quinto evento en fixtures), iPhone SE en `ios-screenshots.yml`, ARTA oscuro (no existe).
- **Android ronda 9** (`d64ba7f`, sobre R8B): cartelera con póster y título del demo, barra de estado demo verificada antes de cada
  captura (sale con código 2 si queda doble Wi-Fi), evento sin «Siguiente:» repetido y «Ver formatos», perfil con barra superior al
  desplazar, píldora «Ayer» solo al desplazar, «Te toca a ti» 20 sp, guion que no deja contenido bajo la píldora de gestos,
  «Próximos 7 días» único (`NEXT_DAYS`), «Tombocho · Edición Especial», chevrons sin alfa, tonos de persona sin chocar con módulos,
  casilla sin doble toque, fecha corta «mar, 2 mar 2027»; parte `d` del guion con Auditorio oscuro, letra 1.3/2.0, 360 dp, horizontal y
  estados vacío/carga/error (`arta_demo_state`). Gradle: 249 pruebas, 0 fallas, lint 0 errores. **Pendiente Android:** los tres
  morados/azules de `moduleColor` (acordar con iOS); la parte `d` nunca ha corrido.
- **Fixtures tocados:** `studio__public__shows.json` (demo-show-1 = «Gala sinfónica de fin de año», 20:00, Teatro Bosque Azul, pósters
  `fixtures/posters/sinfonico.jpg` y `festival.jpg`); `dueAt` de «Revisar el presupuesto del festival» a 2026-12-11T16:00Z (10:00 México)
  en el perfil y en `tasks__c4d5e6f708192a3b4c5d6e7f8.json`.
- **Verificación:** en curso `ios-screenshots` 47685481329 (7215778) y `android-capturas` 47686836296 (d64ba7f); después, revisores frescos.

## Turno claude-code — 05-12-2026 (14:05 México / 20:05 UTC): iOS ronda 8 (revisor 7.5/10, informe `C:\dev\datos\capataz\arta-apps-2026-12-05-r8\REVISION-IOS-R8.md`)

Solo iOS (`apps/mobile-native/ios`), más datos de muestra compartidos con Android (ver «Fixtures compartidos»). Nada de Android se tocó.
El código de esta ronda se escribió sin Mac: compila solo en CI (`ios-build`) y las capturas salen de `ios-screenshots`; abajo, el resultado.

- **Capturas cortadas por la barra (1):** `StoreScreenshotsUITests.colocarCorteLimpio` mide la captura cruda (píxeles de las filas 62–839,
  12 columnas contra el margen) y mueve el scroll con arrastres lentos sin inercia hasta que la última fila visible termina en ≤ 836 pt
  (la barra empieza en ≈ 850) y, en 07 y 08, también el borde de arriba queda limpio. Se aplica a 06b, 07, 08, 09 y 10; cada intento
  queda en el resumen («Cortes contra la barra») y en `corte-*` de `debug/`. El Resumen del evento lista los 2 formatos más atrasados
  (antes 4; con «Ver los N»): con 1 solo, la tarjeta «Notas» quedaba cortada por la barra (run 47567685116, 06b «NO LIMPIO»), con 2 el
  corte sale limpio con el contenido subido ≈ 34 pt (el póster queda ≈ 10 pt bajo la barra de arriba). Todo (18 pt entre bloques) y el
  detalle de tarea (aire al final) llevan holgura para que exista un corte limpio. Primera corrida (run 47563547361): los 5 cortes
  «limpio»; segunda (47567685116): 4 limpios y 06b no; la tercera corrige lo visto (abajo, «Segunda pasada»).
- **Inicio (2):** «Vence hoy 23:00» sube a la lista de «Te toca a ti» (decisiones → vence hoy → por pagar → resto), sin repetir el conteo;
  «Te toca a ti» y «Ver todo» en texto plano. Saludo con espacios sin corte (ya no «Buenos / días»).
- **Letra grande (3, 19):** se quitó el tope de AX3; el guion recorre XXL → AX1…AX5 (AX4 nuevo) y falla si dos tamaños dan la misma
  imagen (huella SHA-256 por pantalla); las huellas van al resumen.
- **Barra de estado (4):** `ArtaStatusBarScrim` mide solo la barra de estado (sin lavar «+», banners ni títulos) y se funde en 12 pt.
- **Contraste y toques (5, 6):** el prompt «Escribe un comentario» pasa a texto secundario con contraste; Foto/Archivo y las
  reacciones del chat llegan a 44 pt (`frame(minHeight: 44)` + `contentShape`).
- **Todo (7):** sin «Nuevo evento» ni «Pasados»; Carpetas azul `0x0277BD`, Plantillas pizarra `0x455A64`; separación entre bloques de
  17 pt para que la primera pantalla termine en «Equipo y sitio» completo; la cuadrícula se escala con letra grande.
- **Anticipos (8):** `advanceBadge` en Todo/Anticipos y «Por autorizar» del evento cuenta el anticipo de $8,400.
- **Login (9):** los enlaces legales viven dentro del scroll (ya no flotan sobre el botón).
- **Perfil (10):** botón de regreso a 62 pt, banner sin cortarse con la barra de estado, hora no pegada al notch; el perfil propio ya no
  repite en la serie de tienda (queda solo como `arta-26-perfil-propio` de depuración).
- **Serie de tienda (11):** 09 = detalle de evento en Producción/Dinero (`event-group-produccion` / `event-group-dinero`); 10 =
  perfil-otro. Correos de muestra `@arta.mx` (antes `@arta.demo`, que Apple lee como dominio inexistente).
- **Contradicciones y pulido (12, 14–18):** Enviados desde `DemoURLProtocol.sentRows` («Enviado», no «Enviado hace…»), tarea
  Auditorio vence mañana, círculo de tarea entregada `circle.lefthalf.filled`, glifo de Avisos a 36, tinta oscura grafito
  (`0xF2F2F7` / `0x48484C`) para la píldora de Todo en oscuro, tamaños AX3 en chat.
- **Revisión de Apple (4.2) y versión:** `docs/store/IOS-APP-STORE.md` y `docs/store/CUENTA-REVISION.md` explican, en inglés, qué módulos
  son nativos y cuáles web; `MARKETING_VERSION` en `ios/project.yml` = **1.0.6** (la de TestFlight/App Store Connect; ya no «0.1.0» visible) y el valor por
  omisión de `ios-testflight.yml` e `ios-review-video.yml` también (antes 1.0.0, que Apple habría rechazado).

**Fixtures compartidos con Android (`apps/mobile-native/demo/fixtures`):** `notifications.json` (aviso de Banquetes movido a 12:30Z y reordenado);
tarea Auditorio `cf7c9a3e2d4f6158cab3a5f92` (vence 2026-12-06T04:00Z, creada 14:50Z) en `events__c159…`, `tasks__cf7c9a…`, `tasks__event__c159…` y
`tasks__mine`; `@arta.demo` → `@arta.mx` en ~31 archivos. **Reglas de Inicio en iOS (Android debe igualarlas):** entregas por revisar → OC por
autorizar → anticipos → tareas que vencen hoy o vencidas → OC por pagar (el `turnRowsOf` de Android aún pone tareas después de OC/anticipos).
El Resumen del evento en iOS lista 2 formatos; Android muestra los suyos.

**Segunda pasada (tras ver las capturas de la primera corrida):** título «Tarea» del detalle con color propio (salía casi blanco al
  desplazar) y 12 pt menos de aire al final para que la tarjeta «Detalle» no quede cortada arriba; la píldora «Ayer» del chat ya no asoma
  cortada bajo la barra (6 pt más de aire abajo en la lista); las filas de tareas del evento (`TaskRow`) usan palomita / medio círculo /
  aro (antes un disco gris lleno); «Productora» en Todo se apila en letra grande (decía «Produc-tora»); el chip «No leídos» cuenta
  mensajes (suma de globos) como la pestaña Chat.

**Fixtures compartidos (segunda pasada):** `chat__unread.json` y `chat__unread@entity-ARTA.json` total 3 → **4** (1+2+1 de los canales de ARTA; EXPLANADA
  sigue en 2 = 1+1). El aviso de ayer (mención de las 14:08, `c7e1a9d3b5f20468c1e3a5b79`, creado 2026-12-04T20:08Z, leído 20:30Z) ya estaba sembrado desde antes.

**No hecho:** defecto 13 (tarjeta de OC dentro de la burbuja del chat), capturas SE 375 pt / ARTA oscuro / estados vacío-cargando-error y
`lamina.png` (parte 2 del defecto 20), tile «Ubicación».

**Verificación (05-12-2026, ~15:55 México / 21:55 UTC):** `ios-build` en verde en 43a0346 (run 47563543820), 3cfc2b3 (47567682261) y c578e71
(47570876145). `ios-screenshots`: 47563547361 (43a0346), 47567685116 (3cfc2b3: 06b NO LIMPIO, ya corregido) y **47570885186 (c578e71, final, verde)**:
11 capturas reales de 1320×2868, «Omitidas 0» y los 5 cortes contra la barra «limpio» (07 ≈ 277 pt, 06b ≈ 34, 09 = 0, 08 = 0, 10 ≈ 72;
detalle en `corte-*` de `debug/`). Revisadas a ojo una por una: Inicio con «Vence hoy 23:00» y sin conteo repetido, Todo con Anticipos 1 y
Órdenes 2 y sin tarjeta huérfana, 07 con título «Tarea» legible y todas las tarjetas completas, 09 = evento Producción › Tareas con el
medio círculo naranja, 10 perfil-otro con portada y regreso a 62 pt, 03 sin la píldora «Ayer» cortada, globo de Chat = 4 en todas.
La guarda de huellas de letra grande (XXL, AX1…AX5) no encontró dos tamaños iguales (el guion habría fallado). AX5 de Todo: «Productora»
apilada, sin «Produc-tora».

**Pendiente / notado, no tocado:** en 06b el póster queda ≈ 10 pt bajo la barra de arriba (el corte limpio abajo exige subir ≈ 34 pt);
07 enseña el cuerpo de la tarea sin su título (corte limpio al final del desplazamiento); en 09 el último chip de subsección («Test…»)
asoma cortado a la derecha (se desplaza); Inicio dice «4 cosas esperan tu decisión» y la tarjeta enseña 3 (la 4.ª, «Pagar», está en
«Ver todo»; entra una cuarta fila solo si se baja el resto bajo la barra); en AX5 las listas de Chat e Inicio son enormes pero sin
palabras partidas. Android debe igualar el orden de Inicio (ver arriba).

## Turno claude-code — 05-12-2026 (tarde): Android ronda 7 (revisor 7.3/10, informe `C:\dev\datos\capataz\arta-apps-2026-12-05-r7\REVISION-ANDROID-R7.md`)

Solo Android (`apps/mobile-native/android`); no se tocó `demo/fixtures` (dueño: iOS) ni la contradicción de horas entre Avisos y chat
(defecto 5, la lleva iOS). 232 pruebas unitarias en verde (227 + 5 nuevas).

- **Detalle del evento (1, 2, 3, 6):** mosaico «Formatos» dice «3 de 8» con su barra (`ready de total`), no el promedio; «1 / de 1» pasó a
  «Órdenes: $37,700 · 1 orden» (suma pendiente o por pagar). «Responsable: X» (antes «Lo debe») y las frases de «Lo siguiente» se unen
  con « · ». Las barras de avance usan el morado del módulo (`ArtaProgressBar` con `ModuleTint.Eventos`, alto parametrizable). Héroe
  con el póster visible (`heightIn(min = 200)`, encuadre `BiasAlignment(0f, 0.35f)`, degradado solo en el tercio de abajo) y la barra
  de arriba sin título hasta que el héroe sale; sin hueco debajo de la barra (`contentPadding top = 0`).
- **Chat (7):** horas y «Mensajes nuevos» en `ChatTealText` `#00695C` (token único, `ModuleAccentScope` lo usa en claro), palomitas en
  el acento del módulo, lista con `contentPadding` 16 dp a los lados (burbujas propias a 16 dp) y 8 dp arriba (la píldora «Ayer» ya no
  queda bajo la barra), menciones sin rectángulo gris (`@Luces` en semibold con el acento, sin espacios finos). Colores de persona:
  `PERSON_TONES` nuevos y `assignPersonTones` exige ≥ 35° de matiz contra los ya repartidos (Mateo y Valeria ya no son dos azules).
- **Chip «Arta ⇄» (9):** fuera de Inicio (`EntityChip` y `SystemBlueChip` borrados); el selector de entidad queda en Todo, sin la
  etiqueta «Entidad». El badge de Órdenes en Todo cuenta `toAuthorize + toPay`, igual que el mosaico.
- **Perfil (10):** portada con degradado limpio (color de la persona → 22 % más oscuro, sin brillo radial), «Ver todas» siempre que
  haya tareas, «En línea» para todo par de un directo (`demoPresence`).
- **Cartelera (12):** los tres `ShowPoster` en `ContentScale.Fit` centrado (no se cortan fechas del póster); `CarteleraRules.distinct`
  quita el segundo póster del mismo título y año; `dateShort` dice «mar 2 de marzo» cuando el día y el mes se abrevian igual.
- **Avisos (15, 16):** filas sin banda de color fuerte (fondo de no leída al 35 %), punto de no leída en una columna fija de 8 dp,
  título con `LineBreak.Heading`, «Pagar»/«Autorizar» más «Ver» (la OC en su página).
- **Toque de 48 dp (17):** reacciones del chat y casilla de tarea (marco de 48 dp con el círculo de 24 dentro).
- **Tokens (19, 20):** `ArtaBlue #0B57D0`, `ChatTeal #008274`, `ChatTealText #00695C` en `Theme.kt`; Inicio, Perfil, Login,
  notificaciones y Todo los usan (se acabaron los azules sueltos). «Próximos 7 días» = días 1 a 6 (`diff < 7`); separador « · » parejo
  en Tareas; el login suma «¿Tu organización aún no usa ARTA? Conocer planes» y centra el bloque.
- **Capturas (4, 8):** `scripts/capturas-cartelera.py` — Wi-Fi con `-e fully true` (y portal cautivo apagado) para quitar el «!». Las capturas son cuadros reales de 1080x2400 (nada se recorta ni se arma, por la ficha de Play): lo que se elige es el scroll. `alinear_pie` mide la captura cruda (una fila de un solo color de lado a lado es un hueco entre tarjetas; sin PIL), sube de a trozos de 25 % de la pantalla y baja lo justo hasta el hueco más alto que se puede traer al borde de abajo (el movimiento con `input swipe` lento es exacto a ±3 px). Alinea 02, 10, 14 y 15; 11, 12 y 13 no se desplazan (el contenido cabe y solo hay un botón flotante). `al_final` lleva 03, 17 y 20 hasta el final de la lista. 16 (héroe del evento) y 19 (portada del perfil) se dejan arriba del todo, en corte natural, porque alinear escondería justo lo que se revisa; sus versiones de abajo (17 y 20) sí terminan limpias. `alinear_cabecera` baja la conversación unos px para que la píldora «Ayer» no quede a medias bajo la barra. Lo que aún termine cortado queda en el log como «AVISO pie con contenido cortado». Se probó contra un AVD local (`arta_r7`, puerto 5590) antes de lanzar el flujo.
- **Notado, no tocado:** Ubicación en Todo (vocabulario de sistema) sigue sin agregarse; varios `.kt` mezclan LF y CRLF (se editaron con
  reemplazo tolerante, no se normalizaron); el defecto 5 (horas) es de iOS.
- **Capturas Android R7:** `android-capturas` run 47564322873 (éxito, sobre 2b2291e + iOS ronda 8; el run 47562965672 murió porque el emulador del runner se cayó después de 15-avisos, sin relación con el código). 14 capturas reales de 1080x2400. Wi-Fi sin «!» en todas. Pie limpio en 01, 02, 03, 10, 11, 12, 13, 14, 15, 17, 19 y 20; 16 (héroe del evento, arriba del todo) termina con «Responsable: Mateo Ríos Calderón…» bajo la píldora de gestos, corte natural a propósito. 02 y 10 quedaron con el scroll movido (a 02 le falta el principio de la primera fila; 10 no muestra el saludo): es el precio de que el borde de abajo caiga entre tarjetas. Falta el sí o no de Adam/coordinador a ese precio.

## Turno claude-code — 05-12-2026 (11:30 México / 17:30 UTC): iOS ronda 7 (revisor 7.0/10, informe `C:\dev\datos\capataz\arta-apps-2026-12-05-r7\REVISION-IOS-R7.md`)

- **Toque de 44 pt reales (defecto 1):** `ModuleCapsuleButton`, `ArtaChip`, `ModulePrimaryBody` y las pestañas del selector de emoji miden
  `minHeight: 44` + relleno vertical (crecen con el texto, no son un alto fijo); la casilla de tarea es un marco de 44x44 con el
  círculo de 24 pt dentro (`TaskListRow`, `TaskRow`).
- **Letra grande (2, 3, 4, 12):** `View.artaScreenColumn` acota la columna de Tareas (`containerRelativeFrame`; la causa era `ArtaTag` de un
  solo renglón que ensanchaba la columna); `ChannelRow` y `NoticeCardRow` usan `Font.arta` (título 16 > detalle 13,5, la hora baja en AX)
  y botones que se apilan con `ViewThatFits`; `ModuleLauncherGrid` pasa de 4 a 3, 2 columnas y, desde AX3, lista de ícono + texto
  (nada de «Finan-zas»); tarjeta del perfil de Todo en vertical en AX; Inicio: cabecera de «Te toca a ti» apilada desde XXL,
  «Ver todo (N)» sin partirse, monto debajo del título desde XXL, héroe con el póster arriba en AX.
- **Una sola medida (5):** el detalle del evento dice «Formatos 3 de 8» (misma barra), la orden «1 orden · $37,700»; «Responsable: Mateo»
  en vez de «Lo debe»; el párrafo de «Lo siguiente» ya no repite los días que faltan.
- **Sin azul del sistema (7, 6):** Chat usa el verde azulado del módulo (`ArtaColor.chatInk/chatSoft/chatFill/chatOnFill`: «Mensajes nuevos»,
  menú «…», chips, buscador); Eventos y su detalle `.tint` morado; `HomeView` pone el tinte de cada pestaña y `routeTint` el de cada
  ruta; el acuse «ya vio» sale con ícono gris `#515154`.
- **Sin contenido fantasma bajo la barra (8):** `ArtaBarBackdrop` (degradado de 24 pt + fondo sólido) en el overlay de `HomeView`; las
  pantallas ya no dibujan su propio desvanecido (`ArtaBottomScrim` queda vacío cuando hay `artaBarReserved`).
- **Perfil (9, 8):** portada a sangre desde el borde de arriba (`GeometryReader` + `ignoresSafeArea(.top)`), con una lavada de 110 pt
  (blanca en claro, negra en oscuro) para que la hora se lea; botón atrás a 20 pt; «Lo que te toca» enseña 2 tareas completas y
  «Ver todas (N)».
- **Tarjeta de OC (13):** `ChatRefCard` con barra magenta de 4 pt a la izquierda, borde de 1 pt, «OC · nombre», «$37,700 · por autorizar»
  en ámbar y «Abrir ›».
- **Orden y conteo (15):** Avisos va por recencia en todos los filtros (se quitó `turnOrder` de la bandeja) y las fixtures ponen las horas
  en el mismo orden que Inicio (OC Sonido 21 min, Banquetes 1 h, anticipo 2 h, tarea 3 h); Inicio dice «3 de 4» junto a «Ver todo (4)».
- **Auditorio con datos propios (14):** un solo nombre «Auditorio» (`brandName`, marca «AUDITORIO»); `DemoURLProtocol.filterByEntity` usa
  la MISMA regla que Android (`DemoEntities.of`); fixtures nuevas: póster `volcanes.jpg`, 5 formatos (2 de 5), 4 tareas, 3 canales (general,
  Eco de Volcanes, directo con Valeria), 2 avisos y `chat/unread?entity=` por entidad (Auditorio 2 = chip 2).
- **Fixtures compartidos con Android (cambiados aquí):** cuarto evento de ARTA «Gala sinfónica de fin de año» (sáb 19-dic 20:00,
  `posters/sinfonico.jpg`, id `cf5a7e1c0b2d4936a8f1e3d70`), quinta tarea «Confirmar el repertorio con la orquesta» (jue 10-dic), `entity`
  en los canales (los directos de ARTA ya no salen en Auditorio), horas de los 4 avisos, 3 avisos nuevos de Auditorio, perfil de Daniela con
  5 abiertas. Todo sale de `gen_fixtures.py` (copia en la carpeta de scratch de la sesión; no vive en el repo): reescribe las fixtures
  desde la grabación original, así que correrlo dos veces no corre las fechas dos veces.
- **Textos y fechas (17, 18, 19):** `MDate.stampText` = «hoy 07:36» / «ayer 19:10» / «5 dic, 07:36» (año solo si no es el actual); «Evento»
  en vez de «Show» y fecha larga en minúscula sin año en la cartelera; Todo sin «Vistas de portafolio» (ahora «Todas las productoras» y
  oculto si está vacío) ni cafés (Pasados/Plantillas en la familia morada de Eventos); pie de la entrada con 12 pt parejos y una
  raya corta antes de los enlaces legales.
- **Capturas (10, 20):** `07-avisos` se cambió por `07-tarea` (detalle de la tarea del rider); el test sube `ax1` y `ax5` además de `ax2`,
  `ax3` y `xxl`, con Tareas, Chat, Avisos, Todo y perfil; `auditorio-00-aviso` solo se guarda si el aviso se ve; `ios-screenshots.yml`
  falla si dos capturas de tienda tienen el mismo SHA-256 y avisa de los pares de `debug/`.
- **No hecho (y por qué):** tile «Ubicación» (es dato sensible solo de dirección general, no se abre con permisos extra: hace falta otro rol
  demo, decisión de producto); defecto 11 (controles propios): los `Toggle` ya son nativos, la barra flotante y el segmentado son propios
  (color de módulo) y el deslizar para volver se mantiene con `SwipeBackEnabler`; lámina de 12 celdas (la arma el revisor, no el flujo).
- **Revisión de las capturas del run 47550208177 (ronda 7 b):** `ios-build` y `ios-screenshots` verdes; las 11 de tienda y las de letra grande se miraron una por una. Defectos que salieron y ya corregidos en el código: Avisos y Eventos con letra de accesibilidad partían «Envia-dos» (`ArtaSegmented` apila las opciones desde AX1), detalle de aviso cortado con «…» (hasta 6 renglones en AX), perfil en AX con chips montados sobre las acciones (`FlowLayout` con tolerancia de 0,5 pt y chips apilados en AX) y cifras «abiert…/He-chas…» (una cifra por renglón en AX; tres renglones de etiqueta en el resto), «Nueva tarea» pegada al borde en AX2 (relleno vertical), «Te toca a ti» sin aire arriba cuando no hay botón (alto mínimo de 44 pt) y el reintento (3 veces) de Avisos en la letra grande, que en AX2 cayó sobre Tareas. «Te toca a ti» en iOS ahora ordena como Android (entregas, OC por autorizar, anticipos, OC por pagar).
- **Horas de Avisos = horas de los mensajes (nota del revisor Android, defecto 5):** fixtures compartidos con Android. El mensaje de Mateo con la tarjeta de la OC pasa a las 09:20 (es el nuevo sin leer; vista previa del canal «Mateo: Ya subí la cotización…») y el de Valeria sobre el anticipo a las 08:12 (queda antes de «Gracias, la reviso hoy en la tarde», 08:40). Avisos: OC de Sonido 09:20 (hace 21 min), anticipo 08:12 (hace 1 h), Banquetes autorizada 07:55 (hace 1 h) y la tarea del rider 07:36 (hace 2 h, la hora en que se creó). La OC se creó 09:18 y el anticipo 08:10. Avisos por recencia = «Te toca a ti» en las dos apps.
- **Formatos del detalle vs. resumen (nota de Android):** los fixtures ya coinciden en los hechos: el detalle de Noche de Boleros trae 8 formatos con 3 listos (SEALED, APPROVED, APPROVED) y `eventHealth` dice `checklistsDone 3` de `checklistCount 8` (`avgProgress 38` = 3/8). El «55 %» de Android es el promedio de `progressPct` del detalle (55,6) y no un hecho distinto; iOS ya muestra «3 de 8 · 5 por terminar» (`EventDetailView.swift`). El cambio que falta está en el código de Android (`EventDetailScreen.kt`, mosaico Formatos: valor `"$ready de ${checklists.size}"`, no `"$avg %"`); no se tocó.
- **Verificación (ronda 7):** `ios-build` verde en 390a280, 6b45b87, 66f45d4 y e790775 (runs 47548753588, 47549558472, 47550204984, 47555121971); `ios-screenshots` verde en 47550208177 y, tras e790775, en 47555127482 (las 11 de tienda, AX1-AX5, Auditorio; 0 omitidas). Revisadas a ojo las de 47555127482: Inicio y Avisos en el mismo orden (Sonido, anticipo, Banquetes, tarea), horas de Avisos iguales a las del chat, AX2 sin palabras partidas en el segmentado, el perfil, Tareas ni Avisos. No hay Mac local: el código solo se compila en CI.
- **Pendiente:** calificación del revisor sobre las capturas nuevas; no se tocó Android (otro agente).

## Turno claude-code — 05-12-2026 (10:15 México / 16:15 UTC): iOS ronda 6 (revisor 6.0/10, informe `C:\dev\datos\capataz\arta-apps-2026-12-05-r6\REVISION-IOS-R6.md`)

- **Un solo «hoy» congelado:** sáb 5-dic-2026 09:41 America/Mexico_City (15:41Z). `UI/Common/ArtaClock.swift` (nuevo) trae `artaNow()`
  (reloj de demo si el modo demo está activo, `Date()` si no), `ArtaClock.zone/calendar` (lunes primero), `isToday/isYesterday` y los
  formateadores de fecha y hora en 24 h (`stamp`). `DemoClock` solo corre semanas enteras (`weekOffset`). Lo que mide intervalos
  (indicador de escribiendo, doble toque en Inicio, cachés) sigue con `Date()` real; con el reloj congelado se quedaría quieto.
- **Mundo de demo coherente (fixtures compartidos con Android, dueño esta ronda: iOS):** yo = Daniela Reyes Montes
  (`daniela@arta.demo`, rol `enlace_gobierno`, ahora con permisos extra `finanzas.view`, `campaign.view` y `ticketing.view` para que Todo muestre Finanzas, Órdenes, Anticipos,
  Campañas y Boletera; Ubicación no sale porque es solo de dirección general y no se abre con permisos extra); evento
  principal «Noche de Boleros» mié 9-dic 20:30–23:30 («en 4 días», formatos 3 de 8), «Festival Sabores del Valle» sáb 12-dic (1 de 8),
  «Rueda de prensa» mar 15-dic (sin formatos) y «Eco de Volcanes» (EXPLANADA) vie 18-dic; pósters reales
  (`fixtures/posters/{boleros,festival,rueda}.jpg`, hechos con `C:\dev\tools\genera.py`); 4 tareas mías y 2 pedidas; 6 chats (DM de Mateo
  con «Tú: …»), 8 avisos (4 sin leer; «Orden autorizada: Banquetes La Cazuela Azul» / «Sube el comprobante al pagar.»), perfiles de Lucía, Mateo, Valeria y el mío con cifras y tareas reales; correos `@arta.demo`.
  Regla de conteo: N = 4 decisiones (OC Sonido autorizar, Banquetes pagar, anticipo de Valeria, rider de hoy) = Avisos «Por atender»
  4 = campana 4 = «Ver todo (4)»; insignia de Chat = 3 chats con mensajes sin leer.
- **iOS:** Dynamic Type de verdad (`Font.arta` con `relativeTo:`, `@ScaledMetric`, `ViewThatFits`; barra de pestañas con tope), botones
  de 44 pt (`ArtaRoundLabel`, cápsulas de módulo), héroe del evento sin recortes, «3 de 8» en una sola forma, Todo con «Productora» como
  menú y sin la nota de desarrollador, Inicio con una sola fila de 4 módulos completa, perfil con barra oculta + botón atrás
  circular propio y portada que empieza DEBAJO de la barra de estado (como la maqueta; `preferredColorScheme(.dark)` no volvía
  clara la barra en CI), filas de tareas del perfil sin «Sin responsable», perfil de otra persona completo
  (cifras, tareas abiertas, correo, «Sin teléfono»), pie de la entrada dentro del área segura, textos sin «Demo», «example.com»,
  «Entidad» ni «Atajo…», OC una sola vez en la burbuja con «por autorizar» en ámbar, menciones con color.
- **Capturas:** `StoreScreenshotsUITests` reescrito (cierres `llegada` que esperan la pantalla de verdad y comparan hash para que
  05-aprobaciones ya no sea igual a 01; Eventos con pestaña «Eventos» y póster; xxl/ax con su aviso correcto); `ios-screenshots.yml`
  deja el simulador con `simctl status_bar` 9:41, batería 100 % sin cargar y la zona de México.
- **Título «Tombocho · Edición Especial» de Cartelera:** viene del API en vivo (dato de producción), no de un fixture; no se toca aquí.
- **Verificación:** revisión fría de compilación (sin bloqueantes; no hay Mac local, compila `ios-build.yml`); CI `ios-build` y
  `ios-screenshots` lanzados al cerrar (ids en el informe de entrega).
- **Pendiente:** juzgar las capturas nuevas del CI (calificación del revisor); Lucía y Valeria comparten el tono verde (hash del
  nombre %8), no se renombró por los tests de Android; mirar en CI que 05-aprobaciones y 07-avisos ya salen (la campana no navegaba tras Tareas; `irAPestana(.avisos)` reintenta
  desde la raíz de Inicio) y que Todo → Productora ya cambia a Auditorio (sube el scroll antes de tocar).

## Turno claude-code — 05-12-2026 (noche): Android ronda 6 (revisor 6.0/10, informe `C:\dev\datos\capataz\arta-apps-2026-12-05-r6\REVISION-ANDROID-R6.md`)

- **Causa raíz 1:** las horas de eventos y vencimientos usaban `ZoneId.systemDefault()`. Ahora existe `ArtaZone`
  (America/Mexico_City) en `ui/common/Format.kt` con `todayInArta()`, `nowInArta()`, `daysUntil()`/`inDaysLabel()` (un solo
  «En N días») y los dos formatos de fecha (`dateLong` «miércoles 9 de diciembre de 2026», `dateShort` «mié 9 dic», con hora
  `dateTimeShort`) y `timeShort` en 24 h. Los nombres de mes y día van en arreglos fijos, no en datos de idioma de la JVM.
  El modo demo (`DemoStore`) también mueve sus fechas con `ArtaZone`.
- **Datos:** Inicio y Avisos cuentan «Por atender» con la misma función (`NoticeKinds.waitingCount`); una tarea de hoy cuya hora
  ya pasó es «Venció hoy HH:mm» y cae en Vencidas; «Esta semana» → «Próximos 7 días».
- **Pantallas:** tarjeta de OC única dentro de la burbuja (`withoutCardTokens`), color por persona sin repetir
  (`assignPersonTones`), acento verde azulado en todo el Chat (`ModuleAccentScope`), «Por autorizar» con un solo `ArtaTag`,
  detalle del evento en morado con `SecondaryTabRow`, Todo con selector neutro y tres grupos, títulos de Inicio sin recorte,
  perfil sin «Puesto» repetido y con «Sin teléfono», Cartelera 4:5 con `Crop`/`TopCenter` y sin doble encabezado, entrada con
  botones con borde y enlaces sin subrayar, avisos sin leer con «Sin leer» para el lector de pantalla y fondo teñido.
- **Capturas:** `scripts/capturas-cartelera.py` deja el emulador en America/Mexico_City a las 09:41 y activa el modo demo de
  SystemUI (09:41, batería 100, sin avisos); `android-capturas.yml` arranca el emulador con `-timezone America/Mexico_City`.
- **Pruebas:** 224 unitarias de Android en verde (nuevas: `FormatRulesTest`, `waitingCount`, `withoutCardTokens`, vencida por hora).
- **Mundo congelado en Android (05-12 noche, 2.ª parte):** `DemoClock.BASE_NOW` = sáb 5-dic-2026 09:41 México; `artaNow()` (ui/common/Format.kt)
  da ese reloj con el demo activo y `Instant.now()` en la app real; `todayInArta()`, «hace N min», «Vence hoy», «Hoy/Ayer» y lo que se
  crea en la sesión salen de ahí; `DemoStore` solo corre semanas enteras (casi siempre cero). `deviceZone()` = ArtaZone en el demo.
  Pósters: los DTO de evento traen `posterUrl` (`fixtures/posters/x.jpg` → `file:///android_asset/…`) y `EventPoster`/héroe del
  detalle lo usan antes de buscar por nombre en la cartelera. Perfil del demo: el fixture `users/<id>/profile` manda.
- **Formatos y globo de chat (05-12 noche, 3.ª parte):** `OverviewEventDto.checklistsDone` (lo que manda el API y el fixture); `formatsOf`
  usa «hechos» cuando viene y solo si falta resta pendientes y en revisión; Inicio completa el próximo show con los formatos de
  `eventHealth` (la lista `upcoming` no los trae). El globo de Chat del demo con entidad cuenta chats con algo sin leer (ARTA 3,
  EXPLANADA 2, como los fixtures `chat__unread@entity-*`); el API real sigue contando mensajes.
  Barra de grupos del evento: `Tab` con ranura libre (sin los 16 dp laterales de `text`) para que «Producción» no salga cortada en 360 dp.
- **Pendiente (fixtures, dueño: el agente de iOS):** pósters y formatos 3/8 y 1/8 en eventos, tercer evento, rol con todos los
  módulos en `auth__me.json`, 6 tareas y 6 chats (DM de Mateo con «Tú: …✓✓»), perfil con tareas abiertas y correo de la productora,
  aviso «Orden autorizada: …», un solo Daniel Boaventura. El título «Tombocho · Edición Especial» de la Cartelera sale de los
  datos del sitio (la app no tiene campo de artista).

## Turno claude-code — 04-12-2026 (tarde): app nativa en Android e iOS, ícono 3D

- **Android** (compila; unit verdes con `PersonToneTest`): `ui/common/Format.kt` `toneFor`/`personColor` (mismo cálculo
  que `web/lib/person-tone.ts`), `Avatar` de color por persona; `ui/more/ProfileScreen.kt` nuevo (ruta `perfil/{id}`,
  `DeepLink.Profile`, `/perfil` y `/todo` de la web abren nativo); `MoreScreen` con rejilla de módulos (`LauncherGrid`) y
  encabezado que abre mi perfil; pestaña «Todo» (ícono Apps). Demo: `users/:id/profile` armado en `DemoInterceptor`.
- **iOS** (sin Mac: lo compila `ios-build.yml`): `PersonTone`, `Avatar` de color, `ProfileView.swift`,
  `AppRoute.profile`, rejilla en `MoreView`, pestaña «Todo» (id sigue `tab-mas`), demo en `DemoURLProtocol.profile`.
- **e2e:** `openMenu` (mock-api.ts) usa la hamburguesa; la suite «Web · Safari» falla desde el 21-11 en el proyecto
  de iPhone (14 pruebas de teléfono que suponen escritorio: celdas de tabla, pestañas «Por completar», «+2 más» del
  calendario…). Es deuda previa; no bloqueó los despliegues del 30-11 ni del 04-12. Pendiente aparte.
- **Ícono 3D** (regla del capataz §2g, «empresa formal»): `C:\dev\datos\proyectos-claude\arta-producciones\icono-3d\`
  (`vidrio.py`, `lamina-vidrio.png`). Adam: «si tienes mi ok» (04-12 16:39 UTC). Puesto en iOS (AppIcon-1024),
  Android (primer plano adaptable; fondo y monocromo sin cambio), Play icon-512 y los íconos de la web (PWA).

## Turno claude-code — 04-12-2026: retomar, integrar ramas, palabras de Adam y capataz en 11 tamaños

- **Integré a main** (merge, sin PR nuevo): `claude/project-thread-3deou2` (sitio al 10, errores claros, azul AA en apps;
  PR #5 en borrador) y `claude/project-thread-fxamzi` (cada OC en su página `/purchase-orders/<id>`, filas que abren su
  elemento; PR #3 en borrador). Los dos PR quedan abiertos en GitHub: cerrarlos, ya están en main.
- La copia suelta de Android del 03-12 (idéntica a `7b3c498`) quedó en `git stash` («copia local 03-12 01:25…»); no se borró.
- **Palabras (Adam: «Sí, todo sí» a mis recomendaciones):** «Adenda» en vez de «Adendum» (web, API, Android, iOS; claves
  internas `ADENDUM`/`adendum` sin cambio), «Usar archivo propio» en vez de «Reemplazar por externo», «evento» en vez de
  «show» en el panel (el sitio público conserva «show»), «Convenios» se queda. Acceso del Auditorio con foto propia
  (`public/brand/login-auditorio.jpg`, galería Grupo Frontera, en grises).
- **Capataz en el repo** (`e2e/audit/capataz.audit.ts`, ahora con `CAP_ANCHOS=todos` = 11 tamaños): 378 de 385 en 100/100.
  Informes en `C:\dev\datos\capataz\arta-2026-12-04*`. Cambios de criterio en el detector: un hijo dentro de un renglón
  con «…»/line-clamp ya no se cuenta dos veces; el separador de día del chat (pegado, fondo opaco) no cuenta como encimado.
- **Las 3 excepciones ya se arreglaron** (Adam: «arregla sus detalles»): hoja de cálculo con orilla que se desvanece en
  tablet, menciones y ligas del chat con blanco de 24, «Datos» de la OC con «Ver todos los datos» en teléfono, vacío de
  Ubicación con menos aire. Capataz final: **385/385 en 100** (`C:\dev\datos\capataz\arta-2026-12-04-final`).
- **WhatsApp (solo lectura, nada enviado):** grupo «Dashboard ARTA», Leida 23-11: (1) subir documentos en Campaña →
  hecho: sección «Documentos de la campaña» con «Subir documento» (módulo `campaign`, permiso `canEditCampaign`);
  (2) gastos del show → es Finanzas del evento (Dinero); (3) cantidad interna y externa en campaña → ya estaba.
  Arturo Taja, 26-11 13:30: «solo es como acomodar bien porque siento que está revuelto»; regresa de vacaciones el 7-12 y
  quedó de verse con Adam el 8-12. Hecho: menú por el día y la vida del evento en web, Android e iOS: **Hoy** (Inicio,
  Finanzas, Tareas, Calendario, Chat) · **Eventos** (Eventos, Eventos pasados, Nuevo evento, Campañas, Boletera) ·
  **Dinero** (Órdenes de compra) · **Equipo** (Ubicación) · **Sitio web** · **Admin**. Se respetan la junta 28-08 (cuatro
  entradas de eventos) y el 01-11 (Finanzas junto a Inicio). Revisarlo con Arturo el 8-12.
- **Pruebas:** tipos verdes; API 1,227; web 326 (falla solo `real-stack-files`, que pide el servidor real); Android unit verde.
- **Siguiente:** con el OK de Adam, `bash deploy/update.sh` en el Hetzner y verificar (`/login`, `/api/ready`, logs). Luego
  capturas de tienda (workflows `ios-screenshots.yml`, `android-capturas.yml`; no hay paso que las suba a las fichas).

## Turno claude-code — 22 al 29-11-2026: 30 megapasadas con varios agentes

- **Pedido de Adam:** «otras 30 megapasadas a todo el sistema», orquestando agentes, «que se vea hiperprofesional». Sin desplegar.
- **Auditoría:** 14 agentes de solo lectura (piezas, letra, teléfono, Auditorio, estados, formularios, accesibilidad, textos,
  flujos, rendimiento y crítica por pantalla): 673 hallazgos con evidencia.
- **Sistema (1-6):** tokens de letra, pesos, espacios y radios; una medida por pieza (`styles/_sis-base.scss`); piezas nuevas en
  `components/ui`: `Modal`, `UploadButton`, `LoadState` (falla con «Reintentar»), `Field`, `Meter`, `Menu`, `NoAccess`;
  `userMessage` en `lib/api.ts` (errores en español sin códigos); marco en `_sis-shell.scss`; `app/(app)/error.tsx`.
- **Módulos (7-23):** un parcial por módulo (`styles/_mp-*.scss`), cada pantalla con un mosaico de tinta, un botón principal,
  teléfono compacto con toques de 44 px y vacío/carga/falla resueltos. «Duplicar evento» nuevo en el menú del evento.
- **Cierre (24-30):** pendientes entre módulos, CSS muerto fuera, revisión cruzada de las 67 pantallas contra las de partida.
- **Herramienta:** `apps/web/e2e/audit/captura.audit.ts` (capturas a pedido con plan JSON).
- **Pruebas:** tipos verdes, build verde, e2e 316 en verde contra el build (dos del editor de hoja solo pasan en desarrollo, como antes).
- **Para Adam:** «Convenios», «adendum/adenda», «Reemplazar por externo», foto del Auditorio para el acceso, «shows» → «eventos» en el panel.

## Turno claude-code — 25-11-2026: las personas del seed salen del repo público

- **Hecho (pedido de Adam):** `prisma/seed.ts` ya no trae personas, correos ni contraseña por omisión. El equipo va en un
  JSON local (`prisma/equipo.local.json` o `SEED_EQUIPO`; copia en `C:/dev/secrets/seeders/arta`). Lector: `prisma/equipo.ts`.
  Salieron del repo `new-team-members.ts`, `provision-new-users.ts` y `alta-paula-contabilidad-2310.ts` (copia local).
- **Producción:** el seed del arranque sigue con formatos y Studio; sin el JSON no crea ni toca cuentas (ya existen todas).
  Antes solo actualizaba nombre y puesto; eso ahora queda en Panel → Usuarios.
- **CI:** el stack real entra con una cuenta inventada (`test/equipo-prueba.json`) y contraseña nueva en cada corrida.
- **Pruebas:** API 1,227; tipos de API y web; seed en Postgres desechable con equipo, sin equipo y repetido. El bloque
  «alta de Paula» de `roles-junta-2310.access.spec.ts` salió con su dato; lo cubre `equipo-local.spec.ts`.
- **Sin desplegar.** El historial de git conserva lo anterior.

## Turno cursor (2026-11-22 noche): paridad responsable de formatos

Adam: CONTINUAR noche 22-11; 1-3 huecos + tests; commits locales OK; sin push/deploy; ollama_implement→revisar→Write.

### Hecho
- Entrada: `git pull --rebase` (laptop estaba en `7507d40`, pasó a `6f1b906` + relevo verificación previo `656efbf`). Árbol limpio.
- **Hueco cerrado (API/web 21-11 ya tenían `owner`/`dueAt`; apps no):**
  1. **Android:** `EventChecklistRef.owner` + `dueAt`; helper `ChecklistAssignment.kt` (`checklistAssignmentLine` / `assignmentLine`); ficha de formato en `EventDetailScreen` muestra «Lo debe … · vence…».
  2. **iOS:** mismos campos + `assignmentLine()` en `EventChecklistRef`; lista de formatos en `EventDetailView` igual.
  3. **API test:** `checklistNotice('assigned')` en `notification-text.spec.ts`.
- **Pruebas:** `notification-text.spec.ts` **29/29**; Android `EventModulesDtoTest` (incluye `readsChecklistOwnerAndDue`) **BUILD SUCCESSFUL**.
- Ollama: draft `ChecklistAssignment` emitido; flota noche saturó contexto (4096) y el ticket global — apply final revisado a mano sobre el draft.

### Paridad
- **Web:** ya mostraba responsable (ChecklistPicker / Lo siguiente) — no toqué.
- **API:** ya manda `owner`/`dueAt` y aviso `checklist.assigned` → web con `?tab=checklists&checklist=` — no toqué.
- **Android / iOS:** ahora leen y pintan responsable+fecha en el resumen del evento; abrir formato sigue en web (contrato híbrido).
- **Asignar** responsable sigue solo en web (nativo no edita formatos).

### Siguiente
- Desplegar + migración `20261121000000_formato_responsable` cuando Adam lo pida.
- Capturas de tienda monocromo (Play/App Store) con OK de Adam.
- Opcional: alta nativa de responsable (PATCH assignment) si Adam quiere menos web.

### No tocar
- Push, deploy, firmas, secretos, `uploads/`.

---

- **2026-11-22 (cursor) — Verificación typecheck+API+e2e 306/307; sin cascarón GPS/chat/formatos catálogo.** Ver commit `656efbf`.

- **2026-11-22 (claude-code) — Megapasadas Mosaico 1–30 + piezas base.** NO desplegado. Ver commits `7268c52`…`6f1b906`.

- **2026-11-21 (claude-code) — Responsable/fecha por formato + Finanzas OC pagadas + diseño por módulo + Mosaico.** NO desplegado.

_Turnos anteriores: `git log -p -- .ai/RELEVO.md`._
