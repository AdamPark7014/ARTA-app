package com.artaproducciones.ops.ui.modules

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Payments
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.data.api.EventSummaryDto
import com.artaproducciones.ops.data.api.OverviewDto
import com.artaproducciones.ops.data.api.OverviewEventDto
import com.artaproducciones.ops.data.api.TaskDto
import com.artaproducciones.ops.ui.notifications.noticeBodyMaxLines
import com.artaproducciones.ops.ui.theme.ArtaBlue
import com.artaproducciones.ops.ui.theme.ArtaActionButton
import com.artaproducciones.ops.ui.theme.ArtaDivider
import com.artaproducciones.ops.ui.theme.ArtaTile
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaIconTile
import com.artaproducciones.ops.ui.theme.ConceptIcon
import com.artaproducciones.ops.ui.theme.ArtaProgressBar
import com.artaproducciones.ops.ui.theme.ArtaTag
import com.artaproducciones.ops.ui.theme.EventPoster
import com.artaproducciones.ops.ui.theme.EventPosters
import com.artaproducciones.ops.ui.theme.FlatCard
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.TABULAR
import com.artaproducciones.ops.ui.theme.TagTone
import com.artaproducciones.ops.ui.theme.asText
import com.artaproducciones.ops.ui.theme.solid
import java.time.LocalDate
import java.time.ZonedDateTime

/*
 * Revisión 05-12-2026 (maqueta de Android aprobada por Adam): Inicio abre con el saludo, luego «Te toca a ti» con cada
 * pendiente en su fila y SUS botones en la misma tarjeta («Autorizar», «Aprobar», «Revisar» + «Ver»), el evento que sigue con
 * su póster y, abajo, solo los módulos que no están en la barra inferior. Los datos son los de siempre (ApprovalsData,
 * mis tareas, el resumen de `analytics/overview`); solo cambia cómo se ordenan y se pintan.
 */

internal fun greeting(now: ZonedDateTime): String = when {
    now.hour < 12 -> "Buenos días"
    now.hour < 19 -> "Buenas tardes"
    else -> "Buenas noches"
}

/** «3 cosas esperan tu decisión», «1 cosa espera tu decisión» o «Todo al día». */
internal fun waitingText(n: Int): String = when (n) {
    0 -> "Todo al día"
    1 -> "1 cosa espera tu decisión"
    else -> "$n cosas esperan tu decisión"
}

/** «Mateo Ríos Calderón» → «Mateo R.» (como en la maqueta: «la pidió Mateo R.»). */
internal fun shortWho(full: String?): String? {
    val parts = full?.trim()?.split(Regex("\\s+"))?.filter { it.isNotBlank() }.orEmpty()
    if (parts.isEmpty()) return null
    return if (parts.size == 1) parts[0] else "${parts[0]} ${parts[1].first().uppercaseChar()}."
}

/** Una fila de «Te toca a ti»: lo que es, su monto y sus botones. Sin [primary] la fila solo se toca. */
internal class TurnRow(
    val key: String,
    val icon: ImageVector,
    val tint: Color,
    val title: String,
    val detail: String?,
    val onClick: () -> Unit,
    val tag: Pair<String, TagTone>? = null,
    val amount: String? = null,
    val primary: String? = null,
    val see: (() -> Unit)? = null,
    /** Fila que decide dinero o entregas (cuenta para «Ver N más en Aprobaciones»). */
    val approval: Boolean = true,
)

/** Un renglón agregado del resumen web que las filas por elemento no cubren («Formatos por autorizar»…). */
internal class Turn(val key: String, val title: String, val count: Int?, val sub: String?, val onClick: () -> Unit)

private fun joinDetail(vararg parts: String?): String? = parts.filterNotNull().filter { it.isNotBlank() }.joinToString(" · ").ifBlank { null }

/**
 * «Te toca a ti» con cada pendiente en su fila, en el orden de iOS (R8): entregas por revisar, OC por autorizar, anticipos
 * por aprobar o pagar, mis tareas que vencen hoy o ya vencieron y, al final, las OC por pagar. Los botones llevan al mismo lugar donde se decide
 * (Aprobaciones con esa tarjeta abierta); «Ver» abre el detalle en su página.
 */
internal fun turnRowsOf(a: ApprovalsData?, p: ModulesPerms, myTasks: List<TaskDto>?, today: LocalDate, nav: ModuleNav): List<TurnRow> = buildList {
    a?.tasksToReview?.forEach { t ->
        val who = t.assigneePeople().firstOrNull()?.fullName?.let(::shortWho)
        add(
            TurnRow(
                key = "review-${t.id}", icon = ConceptIcon.Tarea, tint = ModuleTint.Tareas,
                // R6 (defecto 8): el título es el dato (la tarea), el tipo va en el subtítulo.
                title = t.title, detail = joinDetail("Entrega", who, t.event?.name),
                onClick = { nav.openTask(t.id) }, primary = "Revisar",
            ),
        )
    }
    a?.toAuthorize(p)?.forEach { o ->
        val r = o.row
        add(
            TurnRow(
                key = "po-${r.id}", icon = ConceptIcon.Orden, tint = ModuleTint.Ordenes,
                // R6: título = proveedor (nunca recortado por el importe); «Orden de compra» al subtítulo.
                title = r.vendorName?.takeIf { it.isNotBlank() } ?: poRubroLabel(r.rubro),
                detail = joinDetail("Orden de compra", r.eventName, r.createdBy?.let(::shortWho)?.let { "la pidió $it" }),
                amount = moneyShort(r.amount),
                onClick = { nav.openApproval(poId = r.id) },
                primary = "Autorizar",
                see = { nav.openWeb("/purchase-orders/${r.id}", "Orden de compra") },
            ),
        )
    }
    a?.actionableAdvances?.forEach { ad ->
        val toApprove = ad.advanceStatus == "PENDING"
        add(
            TurnRow(
                key = "advance-${ad.id}", icon = ConceptIcon.Anticipo, tint = ModuleTint.Anticipos,
                title = advanceTitle(ad.conceptLabel()),
                detail = joinDetail(ad.uploadedBy?.fullName?.let(::shortWho), ad.event?.name),
                amount = advanceAmountOrNull(ad.amount)?.removeSuffix(".00"),
                onClick = { nav.openApproval(advanceId = ad.id) },
                primary = if (toApprove) "Aprobar" else "Pagar",
                see = { nav.openWeb("/advances?advance=${ad.id}", "Anticipo") },
            ),
        )
    }
    // Mis tareas que vencen hoy o ya vencieron: las vencidas primero, luego las de hoy por hora.
    myTasks.orEmpty()
        .filter { it.status in ACTIONABLE && (it.bucket(today) == DueBucket.OVERDUE || it.bucket(today) == DueBucket.TODAY) }
        .sortedWith(compareBy({ it.bucket(today) != DueBucket.OVERDUE }, { it.dueAt ?: "" }))
        .forEach { t ->
            val line = taskLine(t, today, canReview = false)
            add(
                TurnRow(
                    key = "task-${t.id}", icon = ConceptIcon.Tarea, tint = ModuleTint.Tareas,
                    title = t.title, detail = line.plain.takeIf { it != "Sin evento" },
                    tag = line.tags.firstOrNull(),
                    onClick = { nav.openTask(t.id) }, approval = false,
                ),
            )
        }
    a?.toPay(p)?.forEach { o ->
        val r = o.row
        add(
            TurnRow(
                key = "pay-${r.id}", icon = ConceptIcon.Orden, tint = ModuleTint.Ordenes,
                title = r.vendorName?.takeIf { it.isNotBlank() } ?: poRubroLabel(r.rubro),
                detail = joinDetail("Orden de compra", r.eventName, "por pagar"),
                amount = moneyShort(r.amount),
                onClick = { nav.openApproval(poId = r.id) },
                // Fuera de la ventana de pagos no hay nada que hacer todavía: la fila solo informa.
                primary = if (a.canPayNow) "Pagar" else null,
                see = if (a.canPayNow) ({ nav.openWeb("/purchase-orders/${r.id}", "Orden de compra") }) else null,
            ),
        )
    }
}

/**
 * Lo que el resumen del Inicio web cuenta y las filas por elemento no cubren: formatos por autorizar, OC pagadas sin
 * comprobante y tareas vencidas del equipo.
 */
internal fun extraTurnsOf(o: OverviewDto?, p: ModulesPerms, hasMyOverdue: Boolean, nav: ModuleNav): List<Turn> = buildList {
    o?.poStates?.firstOrNull { it.key == "paid_no_proof" }?.takeIf { it.count > 0 && p.canMarkPaid }?.let { st ->
        add(Turn("po-paid_no_proof", "Órdenes por comprobar", st.count, moneyShort(st.amount) + "; pagadas, falta subir el comprobante") { nav.openApprovals() })
    }
    val k = o?.kpis
    if (k != null && p.approvesMoney && k.pendingAuthorized > 0) {
        val review = o.eventHealth.filter { it.reviewChecklists > 0 }
        add(
            Turn("formats", "Formatos por autorizar", k.pendingAuthorized, if (review.size == 1) "Entregados en ${review[0].name}" else "Entregados; esperan tu autorización") {
                if (review.size == 1) nav.openEvent(review[0].id) else nav.openWeb("/events?scope=active&ver=revision", "Formatos por autorizar")
            },
        )
    }
    if (k != null && k.overdueTasks > 0 && !hasMyOverdue) {
        add(Turn("tasks", if (k.overdueTasks == 1) "Tarea vencida" else "Tareas vencidas", k.overdueTasks, "de ${k.openTasks} abiertas") { nav.openTasks("vencidas") })
    }
}

/** Azul de los enlaces («Ver todo (N)»): 6.4:1 sobre blanco (el azul de Inicio daba 4.51:1; R6, defecto 24). */
private val LinkBlue = ArtaBlue

/** Filas visibles antes de «Ver todo (N)»: la tarjeta es compacta para que el evento que sigue quede a la vista. */
private const val TURNS_SHOWN = 3

/**
 * «Te toca a ti» (maqueta) compacto (ronda 5): hasta tres filas de una línea de título y una de subtítulo con «…», el importe
 * alineado arriba a la derecha, los botones debajo y «Ver todo (N)» hacia Avisos › Por atender cuando hay más.
 */
@Composable
internal fun TurnsCard(rows: List<TurnRow>, extras: List<Turn>, total: Int, onSeeAll: () -> Unit, onSeeTasks: () -> Unit) {
    val shown = rows.take(TURNS_SHOWN)
    val extraShown = extras.take((TURNS_SHOWN - shown.size).coerceAtLeast(0))
    FlatCard(Modifier.padding(horizontal = 16.dp)) {
        Text(
            "Te toca a ti",
            color = ArtaColors.Text,
            // R8b (defecto 6): el rótulo manda sobre sus filas (16 sp Medium): 20 sp SemiBold, como los rótulos del evento.
            style = TextStyle(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold),
            modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 2.dp).semantics { heading() },
        )
        if (total == 0) {
            Text(
                "Nada espera tu visto bueno.",
                color = ArtaColors.Text,
                style = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.Medium),
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 6.dp),
            )
            Text(
                "Las órdenes, anticipos, entregas y tareas que te toquen aparecen aquí.",
                color = ArtaColors.Muted,
                style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 2.dp),
            )
            Box(Modifier.padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 14.dp)) {
                ArtaActionButton("Ver mis tareas", onClick = onSeeTasks)
            }
        }
        shown.forEachIndexed { i, r ->
            if (i > 0) ArtaDivider()
            // Tile y texto alineados arriba; el importe a la altura del título y pegado a la derecha.
            Row(
                Modifier
                    .fillMaxWidth()
                    .clickable(role = Role.Button, onClick = r.onClick)
                    .padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = if (r.primary != null) 2.dp else 10.dp),
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                ArtaIconTile(r.icon, r.tint, size = ArtaTile.Row, corner = 11.dp, iconSize = 22.dp)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    // R6 (defecto 8): el importe vive en la línea del título y el subtítulo usa todo el ancho (hasta 2 renglones),
                    // así el proveedor nunca se recorta por culpa del monto.
                    Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            r.title,
                            color = ArtaColors.Text,
                            style = TextStyle(fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.Medium),
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        r.amount?.let {
                            Text(
                                it,
                                color = ArtaColors.Text,
                                style = TextStyle(fontSize = 15.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = TABULAR),
                                maxLines = 1,
                                modifier = Modifier.widthIn(min = 72.dp),
                                textAlign = androidx.compose.ui.text.style.TextAlign.End,
                            )
                        }
                    }
                    if (r.tag != null || r.detail != null) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                            r.tag?.let { (text, tone) -> ArtaTag(text, tone) }
                            r.detail?.let {
                                Text(
                                    it,
                                    color = ArtaColors.Muted,
                                    style = TextStyle(fontSize = 13.sp, lineHeight = 18.sp),
                                    // R12 (defecto 7): con letra muy grande (más de 1.5) «… la pidió Mateo R.» pasaba de 2 renglones y perdía el
                                    // nombre con «…»; los mismos renglones que el detalle de un aviso.
                                    maxLines = noticeBodyMaxLines(LocalDensity.current.fontScale),
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f, fill = false),
                                )
                            }
                        }
                    }
                }
            }
            if (r.primary != null) {
                Row(Modifier.padding(start = 68.dp, end = 16.dp, top = 6.dp, bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ArtaActionButton(r.primary, onClick = r.onClick, color = r.tint)
                    r.see?.let { ArtaActionButton("Ver", onClick = it) }
                }
            }
        }
        extraShown.forEachIndexed { i, x ->
            if (shown.isNotEmpty() || i > 0) ArtaDivider()
            Row(
                Modifier
                    .fillMaxWidth()
                    .clickable(role = Role.Button, onClick = x.onClick)
                    .heightIn(min = 56.dp)
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    x.count?.toString() ?: "",
                    color = ArtaColors.Text,
                    style = TextStyle(fontSize = 24.sp, lineHeight = 28.sp, fontWeight = FontWeight.Medium, fontFeatureSettings = TABULAR),
                    modifier = Modifier.widthIn(min = 40.dp),
                )
                Column(Modifier.weight(1f)) {
                    Text(x.title, color = ArtaColors.Text, style = TextStyle(fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    x.sub?.let { Text(it, color = ArtaColors.Muted, style = TextStyle(fontSize = 13.sp, lineHeight = 18.sp), maxLines = 1, overflow = TextOverflow.Ellipsis) }
                }
                Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = ArtaColors.Tertiary)
            }
        }
        if (total > shown.size + extraShown.size) {
            ArtaDivider()
            Row(
                Modifier
                    .fillMaxWidth()
                    .clickable(role = Role.Button, onClick = onSeeAll)
                    .heightIn(min = 48.dp)
                    .padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    "Ver todo ($total)",
                    color = LinkBlue.asText(),
                    style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium),
                    modifier = Modifier.weight(1f),
                )
                Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = LinkBlue.asText())
            }
        }
    }
}

/** El evento que sigue (maqueta): póster, «Sigue · en 5 días», nombre, fecha y lugar y «Formatos 3 de 8». */
@Composable
internal fun NextEventCard(
    show: OverviewEventDto,
    summary: EventSummaryDto?,
    now: ZonedDateTime,
    onOpen: () -> Unit,
) {
    LaunchedEffect(Unit) { EventPosters.ensureLoaded() }
    val today = now.toLocalDate()
    val place = summary?.let { eventPlaceText(it) }.orEmpty()
    FlatCard(Modifier.padding(horizontal = 16.dp), onClick = onOpen) {
        Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            EventPoster(show.name, width = 74.dp, height = 98.dp, posterUrl = show.posterUrl)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    eventLeadLabel(show.startsAt, summary?.endsAt, today),
                    color = ModuleTint.Eventos.asText(),
                    style = TextStyle(fontSize = 12.5.sp, lineHeight = 16.sp, fontWeight = FontWeight.SemiBold),
                )
                Text(
                    show.name,
                    color = ArtaColors.Text,
                    style = TextStyle(fontSize = 19.sp, lineHeight = 23.sp, fontWeight = FontWeight.Medium),
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    listOfNotNull(eventStamp(show.startsAt, summary?.endsAt, today), place.takeIf { it.isNotEmpty() }).joinToString(" · "),
                    color = ArtaColors.Muted,
                    style = TextStyle(fontSize = 13.sp, lineHeight = 18.sp, fontFeatureSettings = TABULAR),
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(4.dp))
                FormatsLine(formatsOf(show, summary))
            }
        }
    }
}

/** Sin evento a la vista: frase y una acción, en la misma tarjeta. */
@Composable
internal fun NoNextEventCard(title: String, text: String, actionLabel: String?, onAction: () -> Unit) {
    FlatCard(Modifier.padding(horizontal = 16.dp)) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(title, color = ArtaColors.Text, style = TextStyle(fontSize = 17.sp, lineHeight = 24.sp, fontWeight = FontWeight.Medium))
            Text(text, color = ArtaColors.Muted, style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp))
            if (actionLabel != null) {
                Spacer(Modifier.height(8.dp))
                ArtaActionButton(actionLabel, onClick = onAction)
            }
        }
    }
}

private val PO_BAR_LABEL = mapOf(
    "unauthorized" to "Por autorizar",
    "no_proof" to "Por pagar sin comprobante",
    "unpaid" to "Por pagar",
    "off_pay_day" to "Fuera de día de cobro",
)

/** «Comprometido sin pagar»: el total y una barra por lo que le falta a cada grupo de órdenes (en el color de Órdenes). */
@Composable
internal fun CommittedCard(o: OverviewDto, onOpen: () -> Unit) {
    // En el orden de la web: por autorizar, sin comprobante, por pagar, fuera de día de cobro.
    val order = PO_BAR_LABEL.keys.toList()
    val bars = o.poStates.filter { PO_BAR_LABEL.containsKey(it.key) && it.amount > 0 }.sortedBy { order.indexOf(it.key) }
    val total = bars.sumOf { it.amount }
    // Parte del total comprometido (revisión 05-12-2026: antes era relativo al mayor y se leía 100 %).
    val max = total.coerceAtLeast(1.0)
    FlatCard(Modifier.padding(horizontal = 16.dp), onClick = onOpen) {
        Column(Modifier.fillMaxWidth().padding(16.dp)) {
            Text("Comprometido sin pagar", color = ArtaColors.Muted, style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp))
            Text(moneyShort(total), color = ArtaColors.Text, style = TextStyle(fontSize = 28.sp, lineHeight = 34.sp, fontWeight = FontWeight.Medium, fontFeatureSettings = TABULAR))
            if (bars.isEmpty()) {
                Text("Nada por autorizar ni por pagar.", color = ArtaColors.Muted, style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp))
            }
            bars.forEach { b ->
                Spacer(Modifier.height(14.dp))
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(PO_BAR_LABEL.getValue(b.key), color = ArtaColors.Text, style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp))
                    Spacer(Modifier.width(8.dp))
                    Text(if (b.count == 1) "1 orden" else "${b.count} órdenes", color = ArtaColors.Tertiary, style = TextStyle(fontSize = 13.sp, lineHeight = 18.sp), modifier = Modifier.weight(1f))
                    Text(moneyShort(b.amount), color = ArtaColors.Text, style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontFeatureSettings = TABULAR))
                }
                Spacer(Modifier.height(8.dp))
                ArtaProgressBar((b.amount / max).toFloat(), ModuleTint.Ordenes.solid())
            }
        }
    }
}
