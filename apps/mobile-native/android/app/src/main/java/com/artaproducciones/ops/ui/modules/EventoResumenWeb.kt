package com.artaproducciones.ops.ui.modules

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.data.api.EventChecklistRef
import com.artaproducciones.ops.data.api.EventDetailDto
import com.artaproducciones.ops.ui.common.ArtaZone
import com.artaproducciones.ops.ui.common.CONTENT_MAX_WIDTH_DP
import com.artaproducciones.ops.ui.common.cappedSp
import com.artaproducciones.ops.ui.common.dateLong
import com.artaproducciones.ops.ui.common.daysUntil
import com.artaproducciones.ops.ui.theme.ArtaActionButton
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaProgressBar
import com.artaproducciones.ops.ui.theme.EventPosters
import com.artaproducciones.ops.ui.theme.ArtaTag
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.TABULAR
import com.artaproducciones.ops.ui.theme.TagTone
import com.artaproducciones.ops.ui.theme.asText
import com.artaproducciones.ops.ui.theme.solid
import com.artaproducciones.ops.ui.theme.tinted

/*
 * Resumen del evento homologado con la web (`events/[id]/page.tsx`, `EventOverviewPanel`, `next-steps.ts`,
 * `EventTabBar`), igual que en iOS (`EventoResumenWeb.swift`): título a 28 con «En 6 días · mar, 8 de dic
 * de 2026 · 18:00 a 23:30», la barra Resumen | Producción | Dinero con sus módulos debajo, el mosaico de
 * tinta «Lo siguiente» y «Datos del evento» con la etiqueta arriba del dato.
 */

// En oscuro (Auditorio) la tinta sube a #2C2C2E: igual al fondo se perdía (revisión 05-12-2026).
private val EvInk: Color @androidx.compose.runtime.Composable get() = com.artaproducciones.ops.ui.theme.artaInk()
private val EvInkMuted = Color(0xFFB7B7BC)
private val EvInkLine = Color(0x29FFFFFF)
/**
 * «miércoles 9 de diciembre de 2026»: el formato largo único de la app (R6, defecto 16; antes «mié, 9 de dic de 2026»), en la
 * zona del evento ([ArtaZone]).
 */
internal fun eventDateWeb(iso: String?): String? =
    parseIso(iso)?.atZone(ArtaZone)?.let { dateLong(it.toLocalDate()) }

/** Días del hoy de la zona de los eventos al día del evento: la misma cuenta del encabezado y de Inicio ([daysUntil]). */
private fun daysToEvent(iso: String?): Long? =
    parseIso(iso)?.atZone(ArtaZone)?.toLocalDate()?.let { daysUntil(it) }

private fun plural(n: Int, one: String, many: String) = "$n ${if (n == 1) one else many}"

/** `shortTitle` de la web. */
internal fun shortTitleWeb(title: String?, max: Int = 48): String {
    val raw = (title ?: "Formato").trim()
    var t = raw.split(Regex("\\s[—–-]\\s|\\s\\(|:\\s")).first().trim().ifEmpty { raw }
    if (t.length > max) {
        val cut = t.take(max)
        val sp = cut.lastIndexOf(' ')
        t = (if (sp > 24) cut.take(sp) else cut).trimEnd(' ', ',', '.', ';') + "…"
    }
    return t
}

internal enum class ChecklistBucket { TODO, REVIEW, READY }

/** `checklistBucket` de la web. */
internal fun EventChecklistRef.bucket(eventDone: Boolean): ChecklistBucket = when (status?.uppercase()) {
    "SEALED", "APPROVED" -> ChecklistBucket.READY
    "REVIEW" -> ChecklistBucket.REVIEW
    else -> if (eventDone) ChecklistBucket.READY else ChecklistBucket.TODO
}

internal data class NextExtra(val label: String, val cta: String, val onClick: () -> Unit)

internal data class NextSteps(
    val headline: String,
    val detail: String?,
    val actionLabel: String?,
    val action: (() -> Unit)?,
    val extras: List<NextExtra>,
    /** El formato que «Lo siguiente» nombra en su detalle (el más atrasado): la lista de abajo no lo repite (R9, defecto 7). */
    val named: EventChecklistRef? = null,
)

/** `eventNextSteps` de la web. */
internal fun eventNextSteps(
    ev: EventDetailDto,
    closed: Boolean,
    canAddFormats: Boolean,
    seesFormats: Boolean,
    seesTasks: Boolean,
    canAuthorizePo: Boolean,
    openFormats: (ver: String?) -> Unit,
    openChecklist: (EventChecklistRef) -> Unit,
    openOrders: () -> Unit,
    openTasks: () -> Unit,
): NextSteps? {
    if (closed) return null
    val days = daysToEvent(ev.startsAt)
    if (days != null && days < 0) return null
    val todo = ev.checklists.filter { it.bucket(false) == ChecklistBucket.TODO }
    val review = ev.checklists.filter { it.bucket(false) == ChecklistBucket.REVIEW }
    // R7 (defecto 1): la cabecera ya dice «En 4 días»; el párrafo no lo repite.
    var headline: String
    var detail: String? = null
    var label: String? = null
    var action: (() -> Unit)? = null
    var named: EventChecklistRef? = null
    when {
        ev.checklists.isEmpty() -> {
            headline = "Este evento aún no tiene formatos"
            detail = "Los formatos son las hojas que llena cada área: producción, seguridad, hospitalidad. Elige de las plantillas los que lleva el evento."
            if (canAddFormats) { label = "Agregar formatos"; action = { openFormats("agregar") } }
        }
        todo.isNotEmpty() -> {
            val worst = todo.minBy { it.progressPct ?: 0.0 }
            val pct = (worst.progressPct ?: 0.0).toInt()
            headline = if (todo.size == 1) "Falta un formato: ${shortTitleWeb(worst.title)}" else "Faltan ${todo.size} formatos"
            val who = worst.owner?.fullName?.takeIf { it.isNotBlank() }?.let { "Responsable: $it" } ?: "Sin responsable"
            detail = listOfNotNull(
                "${if (todo.size == 1) "Es" else "El más atrasado:"} ${shortTitleWeb(worst.title)} ($pct %)",
                who,
                worst.dueAt?.let { dueLabel(it).replaceFirstChar { c -> c.lowercase() } },
            ).joinToString(" · ")
            label = "Abrir formato"
            action = { openChecklist(worst) }
            named = worst
        }
        review.isNotEmpty() -> {
            headline = "${plural(review.size, "formato espera", "formatos esperan")} autorización"
            label = "Ver cuáles"
            action = { openFormats("revision") }
        }
        else -> {
            headline = "Formatos al día"
            detail = plural(ev.checklists.size, "formato terminado", "formatos terminados")
        }
    }
    if (!seesFormats) { label = null; action = null }
    val extras = buildList {
        if (todo.isNotEmpty() && review.isNotEmpty() && seesFormats) {
            add(NextExtra(plural(review.size, "formato espera autorización", "formatos esperan autorización"), "Ver") { openFormats("revision") })
        }
        // R6 (defecto 5): la orden por autorizar ya la dice el mosaico «Órdenes de compra» de abajo (con su botón «Autorizar»);
        // aquí no se repite.
        val overdue = ev.tasks.count { it.status != "DONE" && it.isOverdue() }
        if (overdue > 0 && seesTasks) add(NextExtra(plural(overdue, "tarea vencida", "tareas vencidas"), "Ver", openTasks))
    }.take(3)
    return NextSteps(headline, detail, label, action, extras, named = if (seesFormats) named else null)
}

/**
 * Cabecera del detalle (R6, defecto 5): el evento con la identidad de su módulo. Si hay póster, va de fondo con un velo;
 * si no, el degradado morado de Eventos (`6A1B9A` → `8E24AA`). El título va encima en blanco (≥ 6:1 sobre el morado), y
 * debajo «En 4 días · miércoles 9 de diciembre de 2026» y el horario.
 */
@Composable
internal fun EventWebHeader(ev: EventDetailDto, closed: Boolean, bleed: Dp = 0.dp, compactHeight: Boolean = false) {
    androidx.compose.runtime.LaunchedEffect(Unit) { EventPosters.ensureLoaded() }
    val poster = EventPosters.modelFor(ev.name, ev.posterUrl)
    val day = eventDateWeb(ev.startsAt)
    val schedule = ev.schedule?.trim()?.takeIf { it.isNotEmpty() }
    val until = if (closed) "" else daysUntilLabel(ev.startsAt).takeIf { !it.startsWith("Hace") && it != "Ayer" }.orEmpty()
    // El punto va pegado al dato anterior (espacio duro antes): nunca abre un renglón.
    val dateLine = listOfNotNull(until.takeIf { it.isNotEmpty() }, day).joinToString(" · ") { it.replace(' ', ' ') }
    // R7 (defecto 7): con póster el héroe mide al menos 200 dp y el recorte se ajusta con el sesgo vertical; el velo oscuro cubre el
    // tercio inferior, donde va el texto. R9 (defecto 7): la barra de arriba (flecha y acción) flota sobre el héroe: el póster llega
    // hasta el borde de la pantalla y el héroe suma su alto (barra de estado y 56 dp de barra) para que el texto y las cabezas del
    // póster no queden debajo de ella.
    // R12 (defecto 2): en horizontal el cuerpo mide a lo más 640 dp pero el héroe va de borde a borde ([bleed] = lo que sobra a cada lado):
    // la barra de estado ocupa todo el ancho y sus íconos claros deben quedar sobre la foto, no sobre el papel (1.09:1). El texto sí
    // sigue a 640 dp, alineado con el cuerpo. En alto compacto (teléfono acostado) el héroe no pide los 200 dp de mínimo: ocupaba el 68 % del alto.
    Box(
        Modifier
            .bleedHorizontally(bleed)
            .fillMaxWidth()
            .background(Brush.linearGradient(listOf(ModuleTint.EventosDeep, ModuleTint.Eventos))),
    ) {
        if (poster != null) {
            coil.compose.AsyncImage(
                model = poster,
                contentDescription = null,
                contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                // R9 (defecto 7): sesgo hacia arriba (-0.35, antes 0.35): con el póster 3:4 el recorte bajaba a las guitarras y no
                // entraba ninguna cabeza del trío.
                alignment = androidx.compose.ui.BiasAlignment(0f, -0.35f),
                modifier = Modifier.matchParentSize(),
            )
            Box(
                Modifier.matchParentSize().background(
                    Brush.verticalGradient(
                        // R10 (defecto 1): velo de arriba más firme (55 %): los íconos claros de la barra de estado sobre un póster claro
                        // pasan de 4.5:1 y la flecha y la acción conservan su círculo translúcido.
                        0f to Color(0x8C120816),
                        0.18f to Color.Transparent,
                        0.5f to Color.Transparent,
                        0.72f to Color(0xB3120816),
                        1f to Color(0xE6120816),
                    ),
                ),
            )
        }
        Column(Modifier.fillMaxWidth()) {
            // El hueco de la barra: libra la barra de estado igual que ella (`statusBarsPadding` descuenta lo ya consumido).
            Spacer(Modifier.statusBarsPadding().height(EVENT_BAR_HEIGHT))
            Box(Modifier.fillMaxWidth().heightIn(min = if (poster != null && !compactHeight) 200.dp else 0.dp)) {
                Column(
                    Modifier
                        .align(Alignment.BottomCenter)
                        .widthIn(max = CONTENT_MAX_WIDTH_DP.dp)
                        .fillMaxWidth()
                        .padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        ev.name,
                        style = TextStyle(fontSize = 28.sp, lineHeight = 34.sp, fontWeight = FontWeight.SemiBold),
                        color = Color.White,
                        modifier = Modifier.semantics { heading() },
                    )
                    if (dateLine.isNotEmpty()) {
                        Text(dateLine, color = Color.White, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium, fontFeatureSettings = TABULAR))
                    }
                    if (schedule != null) {
                        Text(schedule, color = Color(0xFFF1E4F5), style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontFeatureSettings = TABULAR))
                    }
                    if (closed) Text("Evento cerrado: solo lectura.", color = Color(0xFFF1E4F5), style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp))
                }
            }
        }
    }
}

/**
 * Ensancha el elemento [amount] a cada lado del espacio que le dan (sin cambiar lo que ocupa en la lista): el héroe sale del relleno
 * horizontal de la lista y llega al borde de la pantalla. Con 0 no hace nada.
 */
internal fun Modifier.bleedHorizontally(amount: Dp): Modifier = if (amount <= 0.dp) this else layout { measurable, constraints ->
    val extra = amount.roundToPx()
    val width = constraints.maxWidth + extra * 2
    val placeable = measurable.measure(constraints.copy(minWidth = width, maxWidth = width))
    layout(constraints.maxWidth, placeable.height) { placeable.placeRelative(-extra, 0) }
}

/** Alto de la barra de arriba del detalle del evento (flecha y acción) sin la barra de estado: la que flota sobre el héroe. */
internal val EVENT_BAR_HEIGHT = 56.dp

/**
 * Barra de grupos del evento (R6, defecto 5): `SecondaryTabRow` de Material 3 con el indicador morado de Eventos (antes una
 * píldora gris hecha a mano). Resumen | Producción | Dinero | Venta.
 *
 * R10 (defecto 3): la letra crece con el sistema solo hasta [EVENT_TABS_FONT_CAP] (a 1.3 «Producción» salía «Producci…») y, si aun
 * así algún rótulo no cabe en su cuarto de ancho (360 dp, letra grande), la barra pasa a desplazarse con cada pestaña de su ancho:
 * nunca «…».
 */
@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
internal fun EventGroupBar(groups: List<Pair<String, String>>, selected: String, onSelect: (String) -> Unit) {
    val index = groups.indexOfFirst { it.first == selected }.coerceAtLeast(0)
    val purple = ModuleTint.Eventos
    val density = LocalDensity.current
    val labelSize = cappedSp(EVENT_TAB_FONT_SP, EVENT_TABS_FONT_CAP)
    val measurer = rememberTextMeasurer()
    // El mismo estilo base que pinta el `Text` (la familia del tema), para medir con las mismas anchuras.
    val baseStyle = androidx.compose.material3.LocalTextStyle.current
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val widthPx = constraints.maxWidth
        // El rótulo más ancho (el puesto va en seminegrita) contra su cuarto del ancho, menos el aire de 4 dp por lado.
        val fits = remember(groups, widthPx, density, labelSize, baseStyle) {
            val slot = widthPx / groups.size.coerceAtLeast(1) - with(density) { (EVENT_TAB_PADDING_DP * 2).dp.roundToPx() }
            val style = baseStyle.merge(TextStyle(fontSize = labelSize, fontWeight = FontWeight.SemiBold))
            groups.all { (_, label) -> measurer.measure(label, style, maxLines = 1).size.width <= slot }
        }
        val tabs: @Composable () -> Unit = {
            groups.forEachIndexed { i, (key, label) ->
                androidx.compose.material3.Tab(
                    selected = i == index,
                    onClick = { onSelect(key) },
                    selectedContentColor = purple.asText(),
                    unselectedContentColor = ArtaColors.Muted,
                ) {
                    // Ranura libre en vez de `text`: la de Material mete 16 dp a cada lado y en 360 dp «Producción» salía cortada.
                    Box(
                        Modifier
                            .then(if (fits) Modifier.fillMaxWidth() else Modifier.padding(horizontal = 8.dp))
                            .heightIn(min = 48.dp)
                            .padding(horizontal = EVENT_TAB_PADDING_DP.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            label,
                            style = TextStyle(fontSize = labelSize, fontWeight = if (i == index) FontWeight.SemiBold else FontWeight.Medium),
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }
            }
        }
        if (fits) {
            androidx.compose.material3.SecondaryTabRow(
                selectedTabIndex = index,
                containerColor = Color.Transparent,
                contentColor = purple.asText(),
                indicator = {
                    androidx.compose.material3.TabRowDefaults.SecondaryIndicator(Modifier.tabIndicatorOffset(index), color = purple.solid())
                },
                divider = { androidx.compose.material3.HorizontalDivider(color = ArtaColors.Line) },
                modifier = Modifier.padding(top = 4.dp),
                tabs = tabs,
            )
        } else {
            androidx.compose.material3.ScrollableTabRow(
                selectedTabIndex = index,
                containerColor = Color.Transparent,
                contentColor = purple.asText(),
                edgePadding = 0.dp,
                indicator = { positions ->
                    androidx.compose.material3.TabRowDefaults.SecondaryIndicator(
                        with(androidx.compose.material3.TabRowDefaults) { Modifier.tabIndicatorOffset(positions[index]) },
                        color = purple.solid(),
                    )
                },
                divider = { androidx.compose.material3.HorizontalDivider(color = ArtaColors.Line) },
                modifier = Modifier.padding(top = 4.dp),
                tabs = tabs,
            )
        }
    }
}

/** Tamaño base (sp) de los rótulos de la barra de grupos del evento y hasta cuánto crecen con la letra del sistema (R10, defecto 3). */
private const val EVENT_TAB_FONT_SP = 14f
internal const val EVENT_TABS_FONT_CAP = 1.15f
private const val EVENT_TAB_PADDING_DP = 4

/** Módulos del grupo puesto: texto gris y el puesto en una cápsula blanca, con su número. */
@Composable
internal fun EventSubTabs(items: List<Triple<String, Int, Boolean>>, onClick: (Int) -> Unit) {
    Row(
        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        items.forEachIndexed { i, (label, count, on) ->
            Row(
                Modifier
                    .heightIn(min = 44.dp)
                    .clip(CircleShape)
                    .then(if (on) Modifier.background(ModuleTint.Eventos.tinted(0.14f)) else Modifier)
                    .clickable(role = Role.Tab) { onClick(i) }
                    .semantics { selected = on }
                    .padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    label,
                    style = TextStyle(fontSize = 16.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal),
                    color = if (on) ModuleTint.Eventos.asText() else ArtaColors.Muted,
                    maxLines = 1,
                )
                if (count > 0) {
                    Text(
                        "$count",
                        style = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = TABULAR),
                        color = ArtaColors.Muted,
                        modifier = Modifier.clip(CircleShape).background(ArtaColors.Surface2).padding(horizontal = 6.dp, vertical = 1.dp),
                    )
                }
            }
        }
    }
}

/**
 * «Lo siguiente» (R6, defecto 5): tarjeta tonal clara del morado de Eventos (`F3E5F5`; en oscuro, un velo del morado) en vez de
 * la losa negra: es un estado vacío o un recordatorio, no lo más pesado de la pantalla. La acción es un `FilledTonalButton`
 * morado.
 */
@Composable
internal fun EventNextInk(steps: NextSteps, modifier: Modifier = Modifier) {
    val t = LocalArtaTokens.current
    val purple = ModuleTint.Eventos
    val card = if (t.isDark) purple.copy(alpha = 0.18f) else Color(0xFFF3E5F5)
    val strong = if (t.isDark) Color.White else Color(0xFF2B0B33)
    val soft = if (t.isDark) Color(0xFFD9C7DF) else Color(0xFF55345E)
    Column(modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(card).padding(16.dp)) {
        Text("Lo siguiente", color = purple.asText(), style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold))
        Text(
            steps.headline,
            color = strong,
            style = TextStyle(fontSize = 20.sp, lineHeight = 25.sp, fontWeight = FontWeight.SemiBold),
            modifier = Modifier.padding(top = 4.dp).semantics { heading() },
        )
        steps.detail?.takeIf { it.isNotBlank() }?.let {
            Text(it, color = soft, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp), modifier = Modifier.padding(top = 8.dp))
        }
        if (steps.actionLabel != null && steps.action != null) {
            androidx.compose.material3.FilledTonalButton(
                onClick = steps.action,
                // R9 (defecto 7): 40 dp como los demás botones de la pantalla (el área táctil de 48 dp la pone Material).
                modifier = Modifier.padding(top = 16.dp).heightIn(min = 40.dp),
                colors = androidx.compose.material3.ButtonDefaults.filledTonalButtonColors(
                    containerColor = if (t.isDark) purple.copy(alpha = 0.40f) else Color(0xFFE1BEE7),
                    contentColor = if (t.isDark) Color.White else Color(0xFF4A148C),
                ),
            ) { Text(steps.actionLabel, style = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.SemiBold)) }
        }
        if (steps.extras.isNotEmpty()) {
            Column(Modifier.padding(top = 12.dp)) {
                steps.extras.forEach { x ->
                    Box(Modifier.fillMaxWidth().height(0.5.dp).background(soft.copy(alpha = 0.35f)))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(x.label, color = strong, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp), modifier = Modifier.weight(1f))
                        androidx.compose.material3.TextButton(onClick = x.onClick) {
                            Text(x.cta, color = purple.asText(), style = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.SemiBold))
                        }
                    }
                }
            }
        }
    }
}

/**
 * Mosaico blanco de cifra de la web (`Tile`). R6 (defecto 11): lo que espera autorización lleva la etiqueta única «Por
 * autorizar» ([ArtaTag] ámbar) y, si quien lo ve puede decidir, un botón «Autorizar» en el color de Órdenes (magenta).
 */
@Composable
internal fun EventWebTile(
    label: String,
    value: String?,
    sub: String,
    warn: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
    progress: Float? = null,
    progressColor: Color = ModuleTint.Eventos,
    actionColor: Color = ModuleTint.Ordenes,
) {
    Column(
        modifier
            .clip(RoundedCornerShape(14.dp))
            .background(ArtaColors.BgElev)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        // R10 (defecto 3): el rótulo baja a un segundo renglón en vez de cortarse con «…» («Órdenes de co…» a 360 dp y letra 1.3).
        Text(label, color = ArtaColors.Muted, style = TextStyle(fontSize = 15.sp))
        // R7 (defecto 16): la etiqueta se separa 8 dp del título (antes lo tocaba).
        if (warn) Box(Modifier.padding(top = 4.dp, bottom = 4.dp)) { ArtaTag("Por autorizar", TagTone.Warn, softWrap = false) }
        Text(
            value ?: "—",
            color = if (value == null) ArtaColors.Muted else ArtaColors.Text,
            style = TextStyle(fontSize = 28.sp, lineHeight = 34.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = TABULAR),
        )
        Text(sub, color = ArtaColors.Muted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontFeatureSettings = TABULAR), maxLines = 2)
        // R8 (defecto 13): la barra va pegada bajo la cifra (antes se anclaba al pie y dejaba 97 dp de aire con el mosaico de
        // órdenes, que es más alto por su botón). R8b (defecto 3): ya no hay renglón extra («Siguiente: …» repetía «Lo siguiente»);
        // las dos tarjetas de la fila terminan en un botón anclado al pie (Autorizar en Órdenes, Ver formatos en Formatos).
        if (progress != null) ArtaProgressBar(progress, progressColor, Modifier.padding(top = 12.dp))
        if (actionLabel != null && onAction != null) {
            Spacer(Modifier.weight(1f))
            Spacer(Modifier.height(8.dp))
            ArtaActionButton(actionLabel, onClick = onAction, color = actionColor)
        }
    }
}

/** Fila de mosaicos del mismo alto. */
@Composable
internal fun EventTilesRow(content: @Composable (Modifier) -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).height(IntrinsicSize.Min),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) { content(Modifier.weight(1f).fillMaxHeight()) }
}

/** Tarjeta blanca con su título a 20 (`surface` de la web). */
@Composable
internal fun EventWebSurface(
    title: String,
    trailing: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(ArtaColors.BgElev)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                title,
                color = ArtaColors.Text,
                style = TextStyle(fontSize = 20.sp, lineHeight = 25.sp, fontWeight = FontWeight.SemiBold),
                modifier = Modifier.weight(1f).semantics { heading() },
            )
            trailing?.invoke()
        }
        content()
    }
}

/** «Datos del evento»: la etiqueta arriba y el dato debajo, con una línea entre renglones. */
@Composable
internal fun EventFactsList(facts: List<Pair<String, String>>) {
    Column {
        facts.forEachIndexed { i, (k, v) ->
            if (i > 0) Box(Modifier.fillMaxWidth().height(0.5.dp).background(ArtaColors.Line))
            Column(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(k, color = ArtaColors.Muted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp))
                Text(v, color = ArtaColors.Text, style = TextStyle(fontSize = 16.sp, lineHeight = 21.sp, fontFeatureSettings = TABULAR))
            }
        }
    }
}

/** Botón secundario de contorno (cápsula) para «Abrir aparte» y «Ver los N». */
@Composable
internal fun EventQuietButton(label: String, outlined: Boolean, onClick: () -> Unit) {
    // R7 (defecto 16): el enlace sin contorno va en el morado del módulo y termina en el margen de la tarjeta (el «15 %» de
    // abajo comparte el borde derecho); el de contorno conserva su cápsula.
    Box(
        Modifier
            .heightIn(min = 48.dp)
            .clip(CircleShape)
            .then(if (outlined) Modifier.border(1.dp, ArtaColors.LineStrong, CircleShape) else Modifier)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(start = 14.dp, end = if (outlined) 14.dp else 0.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            color = if (outlined) ArtaColors.Text else ModuleTint.Eventos.asText(),
            style = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.SemiBold),
        )
    }
}
