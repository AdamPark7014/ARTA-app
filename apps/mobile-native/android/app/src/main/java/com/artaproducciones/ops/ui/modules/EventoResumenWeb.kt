package com.artaproducciones.ops.ui.modules

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.data.api.EventChecklistRef
import com.artaproducciones.ops.data.api.EventDetailDto
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.TABULAR
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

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
private val MX = ZoneId.of("America/Mexico_City")
private val EV_DAY = DateTimeFormatter.ofPattern("EEE, d 'de' MMM 'de' yyyy", Locale.forLanguageTag("es-MX"))

/** «mar, 8 de dic de 2026» (`eventDateLabel` de la web, sin puntos de abreviatura). */
internal fun eventDateWeb(iso: String?): String? =
    parseIso(iso)?.atZone(MX)?.let { EV_DAY.format(it).replace(".", "") }

private fun daysToEvent(iso: String?): Long? =
    parseIso(iso)?.atZone(MX)?.toLocalDate()?.let { ChronoUnit.DAYS.between(LocalDate.now(MX), it) }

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
    val whenText = when (days) {
        null -> null
        0L -> "El evento es hoy"
        1L -> "El evento es mañana"
        else -> "Faltan $days días para el evento"
    }
    var headline: String
    var detail: String? = null
    var label: String? = null
    var action: (() -> Unit)? = null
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
            val who = worst.owner?.fullName?.takeIf { it.isNotBlank() }?.let { "Lo debe $it" } ?: "Sin responsable"
            detail = listOfNotNull(
                "${if (todo.size == 1) "Es" else "El más atrasado:"} ${shortTitleWeb(worst.title)} ($pct %)",
                who,
                worst.dueAt?.let { dueLabel(it).replaceFirstChar { c -> c.lowercase() } },
                whenText,
            ).joinToString(". ")
            label = "Abrir formato"
            action = { openChecklist(worst) }
        }
        review.isNotEmpty() -> {
            headline = "${plural(review.size, "formato espera", "formatos esperan")} autorización"
            detail = whenText
            label = "Ver cuáles"
            action = { openFormats("revision") }
        }
        else -> {
            headline = "Formatos al día"
            detail = listOfNotNull(plural(ev.checklists.size, "formato terminado", "formatos terminados"), whenText).joinToString(". ")
        }
    }
    if (!seesFormats) { label = null; action = null }
    val extras = buildList {
        if (todo.isNotEmpty() && review.isNotEmpty() && seesFormats) {
            add(NextExtra(plural(review.size, "formato espera autorización", "formatos esperan autorización"), "Ver") { openFormats("revision") })
        }
        val poPending = ev.purchaseOrders.count { it.status == "PENDING_AUTH" }
        if (poPending > 0 && canAuthorizePo) {
            add(NextExtra(plural(poPending, "orden espera tu autorización", "órdenes esperan tu autorización"), "Revisar", openOrders))
        }
        val overdue = ev.tasks.count { it.status != "DONE" && it.isOverdue() }
        if (overdue > 0 && seesTasks) add(NextExtra(plural(overdue, "tarea vencida", "tareas vencidas"), "Ver", openTasks))
    }.take(3)
    return NextSteps(headline, detail, label, action, extras)
}

/** Encabezado de la web: el nombre a 28 y debajo cuándo, qué día y el horario. */
@Composable
internal fun EventWebHeader(ev: EventDetailDto, closed: Boolean) {
    val parts = listOfNotNull(eventDateWeb(ev.startsAt), ev.schedule?.trim()?.takeIf { it.isNotEmpty() })
    // El punto va pegado al dato anterior (espacio duro antes): nunca abre un renglón.
    val tail = parts.joinToString(" · ") { it.replace(' ', ' ') }
    val until = if (closed) "" else daysUntilLabel(ev.startsAt).takeIf { !it.startsWith("Hace") && it != "Ayer" }.orEmpty()
    val text = ArtaColors.Text
    val muted = ArtaColors.Muted
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            ev.name,
            style = TextStyle(fontSize = 28.sp, lineHeight = 34.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.4).sp),
            color = text,
            modifier = Modifier.semantics { heading() },
        )
        Text(
            buildAnnotatedString {
                if (until.isNotEmpty()) {
                    withStyle(SpanStyle(color = text, fontWeight = FontWeight.Medium)) { append(until) }
                    if (tail.isNotEmpty()) withStyle(SpanStyle(color = muted)) { append(" · ") }
                }
                withStyle(SpanStyle(color = muted)) { append(tail) }
            },
            style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontFeatureSettings = TABULAR),
        )
        if (closed) Text("Evento cerrado: solo lectura.", color = muted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp))
    }
}

/** Barra de grupos de la web: un riel gris con el grupo puesto en blanco. */
@Composable
internal fun EventGroupBar(groups: List<Pair<String, String>>, selected: String, onSelect: (String) -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 4.dp)
            .clip(RoundedCornerShape(13.dp))
            .background(ArtaColors.Surface2)
            .padding(3.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        groups.forEach { (key, label) ->
            val on = key == selected
            val bg = if (on) Modifier.shadow(1.dp, RoundedCornerShape(10.dp)).background(ArtaColors.BgElev, RoundedCornerShape(10.dp)) else Modifier
            Box(
                Modifier
                    .weight(1f)
                    .heightIn(min = 44.dp)
                    .then(bg)
                    .clip(RoundedCornerShape(10.dp))
                    .clickable(role = Role.Tab) { onSelect(key) }
                    .semantics { this.selected = on },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    label,
                    style = TextStyle(fontSize = 16.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Medium),
                    color = if (on) ArtaColors.Text else ArtaColors.Muted,
                    maxLines = 1,
                )
            }
        }
    }
}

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
                    .then(if (on) Modifier.background(ArtaColors.BgElev) else Modifier)
                    .clickable(role = Role.Tab) { onClick(i) }
                    .semantics { selected = on }
                    .padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    label,
                    style = TextStyle(fontSize = 16.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal),
                    color = if (on) ArtaColors.Text else ArtaColors.Muted,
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

/** El mosaico de tinta «Lo siguiente» (`NextStepsStrip`). */
@Composable
internal fun EventNextInk(steps: NextSteps, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(EvInk).padding(16.dp)) {
        Text("Lo siguiente", color = EvInkMuted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp))
        Text(
            steps.headline,
            color = Color.White,
            style = TextStyle(fontSize = 20.sp, lineHeight = 25.sp, fontWeight = FontWeight.SemiBold),
            modifier = Modifier.padding(top = 4.dp).semantics { heading() },
        )
        steps.detail?.takeIf { it.isNotBlank() }?.let {
            Text(it, color = EvInkMuted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp), modifier = Modifier.padding(top = 8.dp))
        }
        if (steps.actionLabel != null && steps.action != null) {
            Box(
                Modifier
                    .padding(top = 16.dp)
                    .fillMaxWidth()
                    .heightIn(min = 44.dp)
                    .clip(CircleShape)
                    .background(Color.White)
                    .clickable(role = Role.Button, onClick = steps.action),
                contentAlignment = Alignment.Center,
            ) {
                Text(steps.actionLabel, color = EvInk, style = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold))
            }
        }
        if (steps.extras.isNotEmpty()) {
            Column(Modifier.padding(top = 16.dp)) {
                steps.extras.forEach { x ->
                    Box(Modifier.fillMaxWidth().height(0.5.dp).background(EvInkLine))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(x.label, color = Color.White, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp), modifier = Modifier.weight(1f))
                        Box(
                            Modifier.widthIn(min = 44.dp).heightIn(min = 44.dp).clickable(role = Role.Button, onClick = x.onClick),
                            contentAlignment = Alignment.CenterEnd,
                        ) {
                            Text(x.cta, color = Color.White, style = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.SemiBold, textDecoration = TextDecoration.Underline))
                        }
                    }
                }
            }
        }
    }
}

/** Mosaico blanco de cifra de la web (`Tile`). */
@Composable
internal fun EventWebTile(label: String, value: String?, sub: String, warn: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Column(
        modifier
            .clip(RoundedCornerShape(14.dp))
            .background(ArtaColors.BgElev)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (warn) Box(Modifier.size(7.dp).clip(CircleShape).background(ArtaColors.Warn))
            Text(label, color = ArtaColors.Muted, style = TextStyle(fontSize = 15.sp), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Text(
            value ?: "—",
            color = if (value == null) ArtaColors.Muted else ArtaColors.Text,
            style = TextStyle(fontSize = 28.sp, lineHeight = 34.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = TABULAR),
        )
        Text(sub, color = ArtaColors.Muted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontFeatureSettings = TABULAR), maxLines = 2)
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
    Box(
        Modifier
            .heightIn(min = 44.dp)
            .clip(CircleShape)
            .then(if (outlined) Modifier.border(1.dp, ArtaColors.LineStrong, CircleShape) else Modifier)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, color = ArtaColors.Text, style = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.SemiBold))
    }
}
