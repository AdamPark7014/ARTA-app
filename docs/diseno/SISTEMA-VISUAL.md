# Sistema visual ARTA y Auditorio (aprobado por Adam, 11-10-2026)

> **Rediseño del 02-11-2026** (Adam: «dale un rediseño de 360 grados a todo el sistema»). Cambia sobre lo de abajo, en `styles/_noche.scss` y los tokens de `globals.scss`:
> menú lateral de noche con el logo blanco; **Inter Tight e Inter** en lugar de Nunito, como el sitio; títulos y cifras con peso 600, no 300; **sin mayúsculas forzadas** en etiquetas, tablas y estados. Lo demás sigue igual: papel, tinta, píldoras y un solo color de acento.
> **Apps:** Android con Inter e Inter Tight (`res/font`, variables); iOS con SF Pro, sin el diseño redondeado. Mismos pesos y mismas etiquetas en frase. La cartelera va en cuadrícula de dos columnas, con el póster entero sobre su propio color.

Referencia visual exacta: `docs/diseno/propuesta-arta-auditorio.png` y su HTML
`docs/diseno/propuesta-arta-auditorio.html` (abrirlo en el navegador). Pedido de Adam: blanco, grises y negro
en los dos, pero **opuestos**: ARTA claro y redondeado, Auditorio oscuro y recto. «Hiper profesional en la
implementación, con letras redondeadas amigables».

## Principios

- Monocromo: nada de azul, violeta ni dorado en la interfaz. El acento de ARTA es negro tinta; el de
  Auditorio, plata metálica.
- Opuestos: ARTA = papel y tinta, esquinas redondeadas, botones píldora, sombras suaves. Auditorio = negro
  profundo con brillo de reflector arriba, plata, esquinas rectas (4–6 px), líneas finas.
- Profesional: grilla de 4 px, espaciado constante, cifras con números tabulares, estados claros (relleno =
  requiere acción, contorno = informativo), foco visible, contraste AA, vacíos y cargas con el mismo estilo.
- Densidad de herramienta de trabajo: barra superior con buscador, menú por secciones con contadores.

## Tipografía

- Interfaz: **Nunito** (web y Android; Google Fonts, OFL), pesos 300–800. En iOS: la del sistema en diseño
  redondeado (**SF Pro Rounded**: `.fontDesign(.rounded)`).
- Logo ARTA: la imagen real `apps/web/public/brand/arta-logo-ink.png` (negra) en claro. Si se compone en texto:
  Outfit 900, `letter-spacing -2px`.
- Logo Auditorio: «EXPLANADA» en Outfit 800, `letter-spacing 1.5px`, relleno con el degradado plata; debajo
  «AUDITORIO AREMA» en etiqueta.
- Escala:
  - Saludo/título de pantalla: 30 px, peso 300, con el nombre en 600 («Buenos días, **José Luis**»).
  - Título de panel: 13.5–15 px, 600.
  - Cuerpo: 13–14 px, 400–500.
  - Etiqueta (cap): 10–11 px, 600, MAYÚSCULAS, `letter-spacing 1.6px`.
  - Cifra de tarjeta: 34 px (móvil 28), peso 300, `font-variant-numeric: tabular-nums`.
  - Horas y montos: tabulares.

## Tokens

| Token | ARTA (claro) | Auditorio (oscuro) |
|---|---|---|
| fondo | `#f7f6f3` | `#08080a` + `radial-gradient(560px 320px at 62% -12%, rgba(199,204,212,.14), transparent 70%)` |
| superficie (tarjeta) | `#ffffff` | `linear-gradient(180deg, rgba(255,255,255,.03), rgba(255,255,255,.012))` (sólido `#111114`) |
| superficie suave (menú, inputs) | `#fcfbf9` | `rgba(255,255,255,.035)` |
| segmentado (fondo) | `#efede8` | `rgba(255,255,255,.035)` + borde `rgba(255,255,255,.06)` |
| texto | `#0c0c0d` | `#f2f2f4` |
| texto secundario | `#55555c` | `#a1a1aa` |
| texto terciario | `#8b8b92` | `#85858e` |
| línea | `rgba(12,12,13,.07)` | `rgba(255,255,255,.07)` |
| línea fuerte | `rgba(12,12,13,.12)` | `rgba(255,255,255,.12)` |
| acento (acción principal) | `#0c0c0d` | `linear-gradient(135deg,#f1f3f6 0%,#c7ccd4 55%,#9aa1ac 100%)` (sólido `#c7ccd4`) |
| texto sobre acento | `#ffffff` | `#0a0a0b` |
| sombra tarjeta | `0 1px 2px rgba(12,12,13,.04), 0 10px 26px rgba(12,12,13,.05)` | `inset 0 1px 0 rgba(255,255,255,.05)` |
| radio tarjeta | 16 px | 6 px |
| radio control (botón, chip, estado) | píldora (999 px) | 4 px |
| radio ítem de menú | 10 px | 4 px |
| peligro / ok / aviso | `#b42318` / `#067647` / `#b54708` | `#f97066` / `#47cd89` / `#fdb022` |

Los colores semánticos solo en errores y alertas reales, nunca de decoración.

## Componentes (web)

- **Menú lateral** (228 px): logo, switch Arta | Auditorio (segmentado; la opción activa en ARTA es blanca
  con sombra, en Auditorio plata), grupos «Operación» y «Equipo» con etiqueta, ítems con ícono de línea 16 px
  y contador a la derecha. Activo: ARTA fondo negro/texto blanco; Auditorio plata/texto negro.
- **Barra superior** (58 px): buscador (Ctrl K) que lleva a lo que ya busca el menú, campana de avisos y
  avatar con iniciales. Línea inferior fina.
- **Tarjeta de cifra**: etiqueta, cifra grande, detalle en terciario y, si aplica, barra de avance de 3 px.
- **Panel**: título 600 + acción «Ver todo» en terciario; filas separadas por línea fina.
- **Línea de tiempo**: hora tabular, punto (relleno = hecho/en curso, contorno = pendiente), título y detalle.
- **Estado**: «lleno» (requiere acción) = acento con su texto; «borde» = contorno de línea fuerte con texto
  secundario. MAYÚSCULAS 10.5 px.
- **Botones**: primario = acento; secundario = superficie con borde de línea fuerte.
- **Formularios**: campos de superficie con borde línea fuerte, foco con anillo de 2 px del texto al 15 %.
- **Tablas y hoja de formatos**: encabezado en etiqueta, filas con línea fina; en ARTA fondo blanco, en
  Auditorio superficie oscura.

## Apps (iOS y Android)

- ARTA en modo claro y Auditorio en oscuro, según la entidad activa (el doble toque en Inicio cambia todo).
- Mismos tokens; tarjetas 16 px vs 6 px; botones píldora vs 4 px; barra de pestañas con línea fina superior.
- Inicio: saludo, dos tarjetas de cifra, «Hoy» como línea de tiempo y la lista de pendientes.
- Aviso al cambiar de entidad: en ARTA, píldora negra; en Auditorio, plata con texto negro.

## Implementación web (11-10-2026)

- Tokens en `apps/web/styles/globals.scss`, bajo `[data-entity='ARTA']` y `[data-entity='EXPLANADA']`. El atributo
  va en `<html>` (script inicial en `lib/entity-theme.ts` y `useEntityTheme` en el marco), así que modales,
  menús y avisos heredan el tema. `:root` sigue oscuro solo para el sitio público y el portal de proveedores.
- Nombres: `--bg`, `--card-bg` (superficie de tarjeta), `--bg-elev` (superficie opaca), `--bg-soft`, `--seg-bg`,
  `--text`, `--muted` (secundario), `--text-3` (terciario), `--line`, `--line-strong`, `--line-field`,
  `--accent` / `--accent-fill` / `--on-accent`, `--danger` / `--ok` / `--warn`, `--radius-lg` (tarjeta),
  `--radius-ctl` (botón, chip, estado), `--radius-item` (menú), `--shadow-card`, `--hover`, `--ring` (foco).
- Contraste AA verificado por DOM en las dos entidades. Dos ajustes respecto a la tabla: el terciario de ARTA
  es `#6b6b73` (el `#8b8b92` da 3.4:1 sobre blanco) y el del Auditorio `#8a8a93` (bajo el reflector el
  `#85858e` quedaba en 4.4:1).
- Letra: Nunito variable y Outfit 800/900 con `next/font` (se sirven desde el propio dominio).
- La hoja de formatos (`.fsheet`) y los editores de hoja y documento siguen siendo papel claro en los dos temas.

## Sin cortes (pulido web, 11-10-2026)

Pedido de Adam: «tiene muchos cortes no agradables». Reglas (estilos en `apps/web/styles/_pulido.scss`, que va al
final de `globals.scss`; comportamiento en `components/app-shell/useShellPolish.ts`):

- Títulos y detalles pasan a **dos renglones** (`line-clamp: 2`) en vez de cortarse en uno: filas de Inicio, línea
  de tiempo, tarjetas de evento y de anticipo, formatos, tareas, archivos. Un solo renglón con «…» solo en filas
  densas (vista previa del chat, responsables, título de la barra) y siempre con el texto completo en `title`
  (lo pone el hook; cualquier otro texto o campo cortado lo recibe al pasar el cursor).
- Listas, pestañas y tablas con scroll propio se **desvanecen** en el borde por donde sigue el contenido, y solo
  cuando de verdad desbordan (`data-fade-x` / `data-fade-y`). Nunca un ítem partido a la mitad con borde duro.
- Rejillas de una columna con `minmax(0, 1fr)`: ninguna tira o tabla ensancha la pantalla (a 1280 px el evento se
  salía por la derecha).
- Tarjetas de una fila con la misma altura y el detalle abajo; cifras grandes que se ajustan al ancho
  (`container-type`), tabulares.
- Menú lateral más compacto en laptops bajas (`max-height: 800px`); pie con nombre corto (nombre + primer
  apellido) y puesto en dos renglones.
- Barra superior sin línea arriba; la línea y una sombra suave aparecen al bajar (`html[data-scrolled]`).
- Entrada del contenido en 180 ms y nada de movimiento con «reducir movimiento».
- Recorrido de comprobación: `npx playwright test -c playwright.audit.config.ts` (en `apps/web`, con el panel en
  el puerto 3100) revisa todas las pantallas en las dos entidades a 1536×730, 1536×864, 1280×720 y 390×844:
  texto cortado, recortes, scroll lateral, controles encimados y contraste. Datos de prueba en
  `e2e/support/rich-fixtures.ts`.

## Acabado (12-10-2026)

Estilos en `apps/web/styles/_acabado.scss`, que va después de `_pulido.scss`. Reglas:

- **Encabezado de pantalla**: el mismo `PageHeader` en todas (título, una línea de detalle, acciones a la
  derecha). Dentro de un evento, cabecera compacta (estado, nombre, fecha, hora y lugar en una línea que se
  acorta; «Editar datos» y «Más») y las pestañas pegadas arriba al bajar. El menú «Más» abre hacia dentro de la
  pantalla, nunca la ensancha.
- **Un relleno por fila**: como mucho un elemento lleno (la acción principal) por fila o barra; lo demás es
  contorno o texto. Lo destructivo va discreto y siempre con confirmación. Botones de sección («Agregar formato»)
  en el encabezado de la sección, no sueltos debajo.
- **Campos**: los del sistema (superficie suave, borde de línea fuerte, foco con `--ring`), sin estilos propios
  por pantalla.
- **Color solo en alertas**: las cifras de mosaicos y tarjetas van en el color del texto; si algo requiere
  atención, lo dice un punto de 6 px junto a la etiqueta (`--warn`) o un texto pequeño, nunca la cifra en color.
- **Chat sin slugs**: los canales de evento se leen por su nombre (el tema del canal o el nombre del evento, nunca
  `gira-sinfonica-2026`); el `#` solo en canales generales (`channelLabel` / `channelDisplayName` /
  `channelWhere`). Igual en la lista, búsqueda, guardados, hilos, el selector rápido y los avisos del navegador.
- **Tablas en el teléfono** (≤ 640 px): las tablas con `dtable--cards` pasan a tarjetas (una por fila; el evento
  ocupa el ancho, montos a la derecha con su etiqueta en `data-label`, la acción abajo a la derecha). Órdenes de
  compra y Campañas ya lo usan.
- **Calendario en el teléfono**: shows y notas son barras sin texto; el detalle vive en «Ver lista».
- **Acceso**: pantalla partida (marca a la izquierda, formulario a la derecha; en el teléfono la marca arriba).
  El fondo de la marca lleva líneas de 1 px casi imperceptibles: arcos en ARTA, diagonales en el Auditorio.

## Barrido premium (01-11-2026)

Pedido de Adam: «todo muchísimo más premium, hasta las notificaciones». Mismos tokens y las mismas reglas; lo que se
agregó vive en `apps/web/styles/_premium.scss` (última palabra de la cascada) y `_safari.scss`.

- **Preguntas**: nada de `confirm`/`prompt` del navegador. `askConfirm` y `askPrompt` (`components/ui/AskDialog.tsx`):
  con el tema de la entidad, el botón dice lo que va a pasar y Cancelar cancela. En el teléfono, hoja desde abajo.
  Solo «salir con cambios sin guardar» sigue con el nativo, porque tiene que contestar sin esperar.
- **Mensajes**: `FlashMessage` con `onDismiss` flota abajo y se cierra solo (los errores esperan); sin `onDismiss` es
  un estado de la pantalla y se queda en su lugar. Guardar no mueve nada.
- **Avisos**: ícono por categoría, lleno si espera algo de quien lo lee y contorno si es para enterarse. Grupos por
  día, filtros «Sin leer» y «Por atender», tarjeta en vivo arriba a la derecha, pantalla `/notifications`. Categorías y
  textos en `lib/notification-kinds.ts`, los mismos que usa el teléfono.
- **Buscar**: Ctrl K / ⌘ K busca eventos, tareas, OC, formatos, documentos, anticipos, personas y pantallas, sin acentos;
  antes de teclear enseña los próximos shows y tus tareas. `?` enseña los atajos y `g` + letra lleva a una pantalla.
- **Movimiento**: `--ease-out` y `--ease-spring`, 120–240 ms. Lo que se presiona lo dice (`scale(.975)`), lo que abre
  otra pantalla se levanta 2 px, cargas con brillo que pasa y línea de progreso al cambiar de pantalla. Nada de esto
  con «reducir movimiento».
- **Densidad**: dentro de un módulo del evento la cabecera cede lugar (`ev-hero--dense`); las barras de herramientas
  van en una línea; las cifras que filtran son compactas (`kpi-grid-dense`).
- **Teléfono**: módulos del evento como tira de pastillas, no un menú nativo.
- **Referencias**: el chip va en contorno aunque te toque actuar, porque va dentro del texto y un relleno grita; lo relleno
  es el botón de la tarjeta. Tarjeta: ícono, nombre, píldora de estado, monto, detalle, avance y caras.
- **Tareas**: los mosaicos son los filtros, con su cuenta; no hay otra fila repitiéndolos. Las filas se leen como texto y
  sus controles aparecen al pasar por ellas (con el dedo siguen a la vista). Tablero: una columna por estado.
- **Teléfono**: lo que se abre (buscador, avisos) ocupa la pantalla; un módulo del evento deja un renglón de cabecera; la
  cabecera del chat enseña el nombre y lo demás va en «Más».

## Sitio público (01-11-2026)

El sitio de Arta dejó el dorado: es tinta y papel como el panel, con más escala. Estilos propios en
`apps/web/styles/sitio.scss`; guía completa en `docs/SITIO-PUBLICO.md`.

- **Titulares:** Outfit 800/900 con tracking cerrado, la letra de la marca. **Texto:** Nunito. Las dos locales.
- **Motivo:** la «a» girada del pie corporativo (`public/brand/arta-motivo.svg`), en la portada, el menú del teléfono y contacto.
- **Pie:** mapa del sitio y las letras «arta» a todo lo ancho con una foto del show asomándose (`arta-wordmark.svg`).
- **Páginas:** cabecera con foto a color o tinta con el motivo, y migas. El menú marca dónde estás.
- **Fotos:** a color con un ajuste discreto (`--photo`), pedido de Adam el 01-11-2026; pósters tal cual; logos de aliados y mapa en un tono.
- **Foto de Nosotros:** recorte en arco, el de las letras de la marca.

## Diseño por módulo (21-11-2026, aprobado por Adam)

Todas las pantallas de módulo se arman igual (`styles/_modulos.scss`, al final de `globals.scss`):

1. **Una frase que dice qué pasa**, bajo el título, con la cifra en negritas (`PageHeader` → `lead`).
2. **Un solo botón principal** (relleno de tinta); lo demás en contorno.
3. **Una franja de cifras** (`FigureStrip`): una sola tarjeta y la primera cifra más grande (40 px contra 28).
4. **Listas agrupadas** por evento o por urgencia (`tr.grp-row`), con fechas como «mar 24 nov».
5. **Color solo para avisar**: rojo, ámbar y verde marcan estados; la espera se pinta pasada la semana.

En teléfono: barra inferior con cinco destinos (`BottomNav`) y las tablas se vuelven tarjetas (`dtable--cards`).
Maqueta: https://claude.ai/artifact/JHUC8N18Kg3w2V41yVXkX5

## Mosaico (21-11-2026, dirección elegida por Adam)

Adam vio tres direcciones (Editorial, Noche, Mosaico) y eligió Mosaico. Manda sobre lo anterior donde difieran.

- **Fondo y mosaicos:** fondo `#efeeea`; cada bloque es un mosaico blanco de 24 px de radio, sin borde ni sombra,
  separado 16 px del siguiente. En teléfono, 20 px de radio y 10 px de separación.
- **Un mosaico de tinta por pantalla:** el dato que manda va en negro con texto blanco (`--tile-ink`,
  `--tile-ink-fg`, `--tile-ink-muted`). En Inicio es el show que sigue; en los demás módulos, la primera cifra.
- **Navegación en píldora:** barra de arriba con la marca, los módulos de todos los días y «Más» para el menú
  completo. La píldora activa va en tinta. En teléfono, barra inferior flotante en píldora.
- **Gráficas dentro del mosaico:** barras, barra partida, anillo y tira de días, siempre en tinta; el rojo solo
  marca lo vencido. Ninguna gráfica inventa datos: si la API no manda el desglose, el mosaico muestra solo la cifra.
- **Títulos:** Inter Tight 600, hasta 42 px, interletra apretada.
- Estilos en `apps/web/styles/_mosaico.scss` (se importa al final).


## Megapasadas (22 al 29-11-2026)

Mosaico se volvió sistema: escala de letra 12/14/16/20/28/40 con pesos 400/500/600 en tokens, una sola medida de botón,
campo, píldora, segmentado, pestaña, mosaico, cifra y tabla (`styles/_sis-base.scss`), foco visible sobre tinta y en oscuro,
toques de 44 px en teléfono y el Auditorio con las mismas formas que ARTA, sin degradado. Ventanas con `Modal` (hoja desde
abajo en teléfono), subidas con `UploadButton`, falla de carga con `LoadState` y «Reintentar», nunca un «sin datos» cuando
falló. Cada módulo tiene su parcial `styles/_mp-<módulo>.scss`. Los botones no se apagan para validar: al enviar se marca el
campo con `aria-invalid` y el foco va al primero.
