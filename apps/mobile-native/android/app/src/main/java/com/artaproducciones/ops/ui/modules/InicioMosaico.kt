package com.artaproducciones.ops.ui.modules

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.data.api.OverviewDto
import com.artaproducciones.ops.data.api.OverviewEventDto
import com.artaproducciones.ops.ui.theme.ArtaColors
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import kotlin.math.roundToInt

/*
 * Inicio homologado con el panel web en el teléfono (dashboard/page.tsx): el mosaico de tinta con el
 * saludo y el show que sigue, «Te toca a ti» con un renglón por lo que falta y «Comprometido sin
 * pagar» con sus barras. Mismas palabras, mismo orden y mismos colores que la web.
 */

/** Tinta del mosaico principal y azul del sistema: los mismos valores que la web. */
// En oscuro (Auditorio) la tinta sube a #2C2C2E: igual al fondo se perdía (revisión 05-12-2026).
private val HeroInk: Color @androidx.compose.runtime.Composable get() = com.artaproducciones.ops.ui.theme.artaInk()
private val HeroMuted = Color(0xB3FFFFFF)
private val HeroTrack = Color(0x33FFFFFF)
private val SystemBlue = Color(0xFF006AD6)

private val DATE_LONG = DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", ES_MX)
private val WEEKDAY = DateTimeFormatter.ofPattern("EEE", ES_MX)
private val DAY_MONTH = DateTimeFormatter.ofPattern("d MMM", ES_MX)
private val HHMM = DateTimeFormatter.ofPattern("HH:mm", ES_MX)

internal fun greeting(now: ZonedDateTime): String = when {
    now.hour < 12 -> "Buenos días"
    now.hour < 19 -> "Buenas tardes"
    else -> "Buenas noches"
}

private fun clean(s: String) = s.replace(".", "")

/** «Hoy a las 20:30», «Esta noche a las 21:00», «Mañana a las 18:00» o «Lun 7 dic, 02:30», como la web. */
internal fun heroWhen(start: ZonedDateTime, now: ZonedDateTime): String {
    val days = ChronoUnit.DAYS.between(now.toLocalDate(), start.toLocalDate())
    val hm = HHMM.format(start)
    return when {
        days <= 0 -> "${if (now.hour >= 17) "Esta noche" else "Hoy"} a las $hm"
        days == 1L -> "Mañana a las $hm"
        else -> clean(WEEKDAY.format(start)).replaceFirstChar { it.titlecase(ES_MX) } + " " + clean(DAY_MONTH.format(start)) + ", " + hm
    }
}

private fun daysLabel(days: Long) = if (days == 1L) "en 1 día" else "en $days días"

@Composable
internal fun InicioHero(
    firstName: String,
    now: ZonedDateTime,
    show: OverviewEventDto?,
    emptyTitle: String,
    emptyText: String,
    emptyAction: Pair<String, () -> Unit>?,
    onOpen: (String) -> Unit,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(HeroInk)
            .padding(16.dp),
    ) {
        Text(
            "${greeting(now)}, $firstName",
            color = Color.White,
            style = TextStyle(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.2).sp),
            modifier = Modifier.semantics { heading() },
        )
        Text(
            DATE_LONG.format(now).replaceFirstChar { it.titlecase(ES_MX) },
            color = HeroMuted,
            style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp),
        )
        Spacer(Modifier.height(16.dp))
        val start = show?.startsAt?.let { parseIso(it) }?.atZone(ZoneId.systemDefault())
        if (show != null && start != null) {
            Text(
                heroWhen(start, now),
                color = Color.White,
                style = TextStyle(fontSize = 28.sp, lineHeight = 32.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.6).sp),
            )
            Text(
                show.name,
                color = Color.White,
                style = TextStyle(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(16.dp))
            val days = ChronoUnit.DAYS.between(now.toLocalDate(), start.toLocalDate())
            val pct = show.avgProgress.coerceIn(0.0, 100.0)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Row {
                        Text(
                            "Avance de formatos" + if (days > 1) ", ${daysLabel(days)}" else "",
                            color = HeroMuted,
                            style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp),
                            modifier = Modifier.weight(1f),
                        )
                        Text("${pct.roundToInt()} %", color = HeroMuted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp))
                    }
                    Spacer(Modifier.height(8.dp))
                    Bar(fraction = (pct / 100.0).toFloat(), track = HeroTrack, fill = Color.White)
                }
                Spacer(Modifier.width(16.dp))
                HeroPill("Abrir evento") { onOpen(show.id) }
            }
        } else {
            Text(emptyTitle, color = Color.White, style = TextStyle(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold))
            Text(emptyText, color = HeroMuted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp))
            emptyAction?.let { (label, go) ->
                Spacer(Modifier.height(16.dp))
                HeroPill(label, go)
            }
        }
    }
}

@Composable
private fun HeroPill(label: String, onClick: () -> Unit) {
    Box(
        Modifier
            .heightIn(min = 44.dp)
            .clip(RoundedCornerShape(999.dp))
            .background(Color.White)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, color = HeroInk, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold), modifier = Modifier.padding(vertical = 12.dp))
    }
}

@Composable
private fun Bar(fraction: Float, track: Color, fill: Color) {
    Box(Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(999.dp)).background(track)) {
        if (fraction > 0f) {
            Box(Modifier.fillMaxWidth(fraction.coerceIn(0.02f, 1f)).height(6.dp).clip(RoundedCornerShape(999.dp)).background(fill))
        }
    }
}

/** Un renglón de «Te toca a ti»: cuántos, qué falta y el monto o la pista; toca para ir a resolverlo. */
internal class Turn(val key: String, val title: String, val count: Int?, val sub: String?, val onClick: () -> Unit)

private class PoRowSpec(val key: String, val authorize: Boolean, val title: String, val hint: String)

/** Las mismas filas y palabras que la web (`PO_APPROVAL_ROWS`). */
private val PO_ROWS = listOf(
    PoRowSpec("unauthorized", true, "OC por autorizar", "esperan tu visto bueno"),
    PoRowSpec("no_proof", false, "OC por pagar sin comprobante", "súbelo para poder pagar"),
    PoRowSpec("unpaid", false, "OC por pagar", "listas para pagar hoy"),
    PoRowSpec("off_pay_day", false, "OC fuera de día de cobro", "se pagan el próximo día de cobro"),
    PoRowSpec("paid_no_proof", false, "OC por comprobar", "pagadas; falta subir el comprobante"),
)

private val PO_BAR_LABEL = mapOf(
    "unauthorized" to "Por autorizar",
    "no_proof" to "Por pagar sin comprobante",
    "unpaid" to "Por pagar",
    "off_pay_day" to "Fuera de día de cobro",
)

private fun moneyShort(amount: Double): String = money(amount).replace(Regex("\\.00$"), "")

/** Arma «Te toca a ti» como la web: OC por lo que les falta, anticipos, formatos, entregas y vencidas. */
internal fun turnsOf(o: OverviewDto?, a: ApprovalsData?, p: ModulesPerms, nav: ModuleNav): List<Turn> = buildList {
    o?.poStates?.let { states ->
        for (row in PO_ROWS) {
            val st = states.firstOrNull { it.key == row.key } ?: continue
            if (st.count == 0) continue
            if (if (row.authorize) !p.canAuthorizePo else !p.canMarkPaid) continue
            val sub = moneyShort(st.amount) + "; " + if (st.over7 > 0) "${st.over7} con más de 7 días" else row.hint
            add(Turn("po-${row.key}", row.title, st.count, sub) { nav.openApprovals() })
        }
    }
    a?.advances?.let { advances ->
        for (status in listOf("PENDING", "APPROVED")) {
            val rows = advances.filter { it.advanceStatus == status }
            if (rows.isEmpty()) continue
            val sum = rows.sumOf { it.amount?.toDoubleOrNull() ?: 0.0 }
            val approve = status == "PENDING"
            add(
                Turn("advances-$status", if (approve) "Anticipos por aprobar" else "Anticipos por pagar", rows.size, moneyShort(sum)) {
                    if (rows.size == 1) nav.openApproval(advanceId = rows[0].id) else nav.openApprovals()
                },
            )
        }
    }
    val k = o?.kpis
    if (k != null && p.approvesMoney && k.pendingAuthorized > 0) {
        val review = o.eventHealth.filter { it.reviewChecklists > 0 }
        add(
            Turn(
                "formats",
                "Formatos por autorizar",
                k.pendingAuthorized,
                if (review.size == 1) "Entregados en ${review[0].name}" else "Entregados; esperan tu autorización",
            ) {
                if (review.size == 1) nav.openEvent(review[0].id) else nav.openWeb("/events?scope=active&ver=revision", "Formatos por autorizar")
            },
        )
    }
    val deliveries = a?.requested?.count { it.status == "PENDING_APPROVAL" } ?: 0
    if (deliveries > 0) {
        add(Turn("deliveries", if (deliveries == 1) "Entrega por aprobar" else "Entregas por aprobar", deliveries, "De tareas que pediste") { nav.openApprovals() })
    }
    if (k != null && k.overdueTasks > 0) {
        add(Turn("tasks", if (k.overdueTasks == 1) "Tarea vencida" else "Tareas vencidas", k.overdueTasks, "de ${k.openTasks} abiertas") { nav.openTasks("vencidas") })
    }
}

@Composable
internal fun TurnsCard(turns: List<Turn>) {
    val waiting = turns.sumOf { it.count ?: 0 }
    MosaicCard {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                "Te toca a ti",
                color = ArtaColors.Text,
                style = TextStyle(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold),
                modifier = Modifier.weight(1f).semantics { heading() },
            )
            Text(
                if (waiting > 0) "$waiting ${if (waiting == 1) "pendiente" else "pendientes"}" else if (turns.isEmpty()) "Al día" else "",
                color = ArtaColors.Muted,
                style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp),
            )
        }
        Spacer(Modifier.height(8.dp))
        if (turns.isEmpty()) {
            Text("Nada espera tu visto bueno.", color = ArtaColors.Text, style = TextStyle(fontSize = 17.sp, lineHeight = 22.sp))
            Text("Las órdenes, formatos y tareas que te toquen aparecen aquí.", color = ArtaColors.Muted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp))
        } else {
            turns.forEachIndexed { i, t ->
                if (i > 0) HorizontalDivider(color = ArtaColors.Line)
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = 60.dp)
                        .clickable(role = Role.Button, onClick = t.onClick)
                        .padding(vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        t.count?.toString() ?: "",
                        color = ArtaColors.Text,
                        style = TextStyle(fontSize = 28.sp, lineHeight = 32.sp, fontWeight = FontWeight.Medium),
                        modifier = Modifier.widthIn(min = 48.dp),
                    )
                    Column(Modifier.weight(1f)) {
                        Text(t.title, color = ArtaColors.Text, style = TextStyle(fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.Medium), maxLines = 2, overflow = TextOverflow.Ellipsis)
                        t.sub?.let { Text(it, color = ArtaColors.Muted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp), maxLines = 2, overflow = TextOverflow.Ellipsis) }
                    }
                    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = ArtaColors.Tertiary)
                }
            }
        }
    }
}

/** «Comprometido sin pagar»: el total y una barra azul por lo que le falta a cada grupo de órdenes. */
@Composable
internal fun CommittedCard(o: OverviewDto, onOpen: () -> Unit) {
    // En el orden de la web: por autorizar, sin comprobante, por pagar, fuera de día de cobro.
    val order = PO_BAR_LABEL.keys.toList()
    val bars = o.poStates.filter { PO_BAR_LABEL.containsKey(it.key) && it.amount > 0 }.sortedBy { order.indexOf(it.key) }
    val total = bars.sumOf { it.amount }
    // Parte del total comprometido (revisión 05-12-2026: antes era relativo al mayor y se leía 100 %).
    val max = bars.sumOf { it.amount }.coerceAtLeast(1.0)
    MosaicCard(onClick = onOpen) {
        Text("Comprometido sin pagar", color = ArtaColors.Muted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp))
        Text(moneyShort(total), color = ArtaColors.Text, style = TextStyle(fontSize = 28.sp, lineHeight = 34.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.6).sp))
        if (bars.isEmpty()) {
            Text("Nada por autorizar ni por pagar.", color = ArtaColors.Muted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp))
        }
        bars.forEach { b ->
            Spacer(Modifier.height(16.dp))
            Row(verticalAlignment = Alignment.Bottom) {
                Text(PO_BAR_LABEL.getValue(b.key), color = ArtaColors.Text, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp))
                Spacer(Modifier.width(8.dp))
                Text(if (b.count == 1) "1 orden" else "${b.count} órdenes", color = ArtaColors.Tertiary, style = TextStyle(fontSize = 13.sp, lineHeight = 18.sp), modifier = Modifier.weight(1f))
                Text(moneyShort(b.amount), color = ArtaColors.Text, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp))
            }
            Spacer(Modifier.height(8.dp))
            Bar(fraction = (b.amount / max).toFloat(), track = ArtaColors.Line, fill = SystemBlue)
        }
    }
}

/** Tarjeta blanca del mosaico (la misma de la web: radio 16, relleno 16). */
@Composable
private fun MosaicCard(onClick: (() -> Unit)? = null, content: @Composable () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(ArtaColors.BgElev)
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
            .padding(16.dp),
        verticalArrangement = Arrangement.Top,
    ) { content() }
}
