# RELEVO

- **Último turno:** claude-code
- **Fecha:** 2026-12-04
- **Rama:** main
  (Adam es el único programador).
- **Producción:** sigue `a888397` (30-11). En main sin desplegar: todo lo del 02-12 (capataz rondas 8-10, ficha del evento en
  apps, publicar desde GitHub), las ramas integradas hoy y las rondas del capataz de hoy. Adam dijo «Sí, todo sí» a desplegar
  tras el 10/10; quedan 3 excepciones pendientes de su OK (ver abajo).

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
- **Excepciones que pido a Adam:** hoja de cálculo de Finanzas en tablet (desplaza de lado, como Excel), menciones y ligas
  en línea del chat en 2K/ultrawide (<24 px), tarjeta «Datos» de la OC en 430 y vacío de Ubicación en 360 (>30 %).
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
