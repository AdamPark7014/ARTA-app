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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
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
import com.artaproducciones.ops.data.api.EventSummaryDto
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.TABULAR
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import kotlin.math.roundToInt

/*
 * Lista de eventos homologada con el panel web en el teléfono (events/page.tsx): arriba el show más
 * cercano en el mosaico de tinta y, debajo, «Después» en un solo mosaico blanco con un renglón por
 * evento. Mismas palabras, tamaños (15/20/16/13) y colores que la web.
 */

// En oscuro (Auditorio) la tinta sube a #2C2C2E: igual al fondo se perdía (revisión 05-12-2026).
private val LeadInk: Color @androidx.compose.runtime.Composable get() = com.artaproducciones.ops.ui.theme.artaInk()
private val LeadMuted = Color(0xFFB7B7BC)
private val LeadTrack = Color(0x29FFFFFF)
private val RowSecondary = Color(0xFF515154)
private val DateFill = Color(0xFFF5F5F7)

private val WEEKDAYS = listOf("lun", "mar", "mié", "jue", "vie", "sáb", "dom")
private val MONTHS = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

private fun cap(s: String) = s.replaceFirstChar { it.titlecase(ES_MX) }

/** `eventWhen` de la web: «lun 7 dic · en 5 días», «13 – 14 dic · en 11 días». */
private fun eventWhenWeb(e: EventSummaryDto, today: LocalDate): String {
    val s = parseIso(e.startsAt)?.atZone(ZoneId.systemDefault()) ?: return ""
    val en = parseIso(e.endsAt)?.atZone(ZoneId.systemDefault())
    val sd = s.toLocalDate()
    val ed = en?.toLocalDate()
    val multi = ed != null && ed.isAfter(sd)
    val year = sd.year != today.year || (multi && ed!!.year != today.year)
    val date = if (multi) {
        val sameMonth = sd.month == ed!!.month && sd.year == ed.year
        val from = if (sameMonth) "${sd.dayOfMonth}" else "${sd.dayOfMonth} ${MONTHS[sd.monthValue - 1]}"
        "$from – ${ed.dayOfMonth} ${MONTHS[ed.monthValue - 1]}" + if (year) " ${ed.year}" else ""
    } else {
        "${WEEKDAYS[sd.dayOfWeek.value - 1]} ${sd.dayOfMonth} ${MONTHS[sd.monthValue - 1]}" + if (year) " ${sd.year}" else ""
    }
    val days = ChronoUnit.DAYS.between(today, sd)
    val last = ed ?: sd
    val rel = when {
        days == 0L -> "hoy"
        days == 1L -> "mañana"
        days in 2..90 -> "en $days días"
        days < 0 && !last.isBefore(today) -> "en curso"
        else -> ""
    }
    return if (rel.isNotEmpty()) "$date · $rel" else date
}

/** `whenText` de la web: «Hoy, 21:00», «Mañana, 20:30», «Lun 7 dic, en 5 días», «Cancelado, era el jue 17 dic». */
internal fun eventWhenText(e: EventSummaryDto, today: LocalDate): String {
    val s = parseIso(e.startsAt)?.atZone(ZoneId.systemDefault()) ?: return "Sin fecha"
    val sd = s.toLocalDate()
    val days = ChronoUnit.DAYS.between(today, sd)
    val base = eventWhenWeb(e, today)
    val date = base.substringBefore(" · ")
    if (e.status == "CANCELLED") return if (days >= 0) "Cancelado, era el $date" else cap(date)
    val time = "%02d:%02d".format(s.hour, s.minute)
    val at = if (time != "00:00") ", $time" else ""
    val ed = parseIso(e.endsAt)?.atZone(ZoneId.systemDefault())?.toLocalDate()
    val multi = ed != null && ed.isAfter(sd)
    if (days == 0L && !multi) return "Hoy$at"
    if (days == 1L && !multi) return "Mañana$at"
    return cap(base.replace(" · ", ", "))
}

/** Lugar sin repetir la ciudad de casa: «Foro Jardín Quetzal, San Andrés Cholula». */
internal fun eventPlaceText(e: EventSummaryDto): String {
    val city = e.city?.trim()?.takeIf { it.isNotEmpty() && !it.equals("puebla", ignoreCase = true) }
    return listOfNotNull(e.venue?.trim()?.takeIf { it.isNotEmpty() }, city).joinToString(", ")
}

private fun pctLabel(v: Double) = "${v.coerceIn(0.0, 100.0).roundToInt()} %"

/** El show más cercano, en el mosaico de tinta (`.ev-lead`). */
@Composable
internal fun EventsLead(e: EventSummaryDto, progress: Double?, today: LocalDate, onOpen: () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 4.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(LeadInk)
            .padding(16.dp),
    ) {
        Text(eventWhenText(e, today), color = LeadMuted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium))
        Spacer(Modifier.height(4.dp))
        Text(
            e.name,
            color = Color.White,
            style = TextStyle(fontSize = 20.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold),
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.semantics { heading() },
        )
        eventPlaceText(e).takeIf { it.isNotEmpty() }?.let {
            Spacer(Modifier.height(4.dp))
            Text(it, color = LeadMuted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp))
        }
        Spacer(Modifier.height(16.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Row {
                    Text("Avance de formatos", color = LeadMuted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp), modifier = Modifier.weight(1f))
                    if (progress != null) {
                        Text(pctLabel(progress), color = Color.White, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = TABULAR))
                    }
                }
                Spacer(Modifier.height(8.dp))
                Box(Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(8.dp)).background(LeadTrack)) {
                    val f = ((progress ?: 0.0) / 100.0).toFloat().coerceIn(0f, 1f)
                    if (f > 0f) Box(Modifier.fillMaxWidth(f).height(8.dp).clip(RoundedCornerShape(8.dp)).background(Color.White))
                }
            }
            Spacer(Modifier.width(16.dp))
            Box(
                Modifier
                    .heightIn(min = 44.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color.White)
                    .clickable(role = Role.Button, onClick = onOpen)
                    .padding(horizontal = 16.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text("Abrir evento", color = LeadInk, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold), modifier = Modifier.padding(vertical = 12.dp))
            }
        }
    }
}

/** Un grupo del mosaico blanco (`.ev-listtile`): título opcional y renglones con línea fina entre ellos. */
@Composable
internal fun EventsListCard(
    title: String?,
    groups: List<Pair<String?, List<EventSummaryDto>>>,
    progress: Map<String, Double>,
    showProgress: Boolean,
    today: LocalDate,
    onOpen: (EventSummaryDto) -> Unit,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 4.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(ArtaColors.BgElev)
            .padding(horizontal = 16.dp, vertical = 4.dp),
    ) {
        title?.let {
            Text(
                it,
                color = RowSecondary,
                style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
                modifier = Modifier.padding(top = 12.dp).semantics { heading() },
            )
        }
        groups.forEachIndexed { gi, (groupTitle, rows) ->
            groupTitle?.let {
                Text(it, color = RowSecondary, style = TextStyle(fontSize = 13.sp, lineHeight = 16.sp, fontWeight = FontWeight.SemiBold), modifier = Modifier.padding(top = 12.dp))
            }
            rows.forEachIndexed { i, e ->
                if (i > 0 || (gi > 0 && groupTitle == null)) HorizontalDivider(color = ArtaColors.Line, modifier = Modifier.padding(start = 52.dp))
                EventsListRow(e, progress[e.id]?.takeIf { showProgress && e.status != "CANCELLED" }, today) { onOpen(e) }
            }
        }
    }
}

@Composable
private fun EventsListRow(e: EventSummaryDto, progress: Double?, today: LocalDate, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable(role = Role.Button, onClick = onClick)
            .padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val start = localDateOf(e.startsAt)
        Column(
            Modifier.size(40.dp).clip(RoundedCornerShape(8.dp)).background(DateFill),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            if (start != null) {
                Text("${start.dayOfMonth}", color = ArtaColors.Text, style = TextStyle(fontSize = 16.sp, lineHeight = 16.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = TABULAR))
                Text(MONTHS[start.monthValue - 1], color = RowSecondary, style = TextStyle(fontSize = 13.sp, lineHeight = 13.sp))
            } else {
                Text("—", color = RowSecondary, style = TextStyle(fontSize = 13.sp, lineHeight = 13.sp))
            }
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(e.name, color = ArtaColors.Text, style = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold), maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(eventWhenText(e, today), color = ArtaColors.Text, style = TextStyle(fontSize = 13.sp, lineHeight = 16.sp, fontFeatureSettings = TABULAR), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (progress != null) {
            Spacer(Modifier.width(8.dp))
            Text(pctLabel(progress), color = RowSecondary, style = TextStyle(fontSize = 13.sp, lineHeight = 16.sp, fontFeatureSettings = TABULAR))
        }
        eventStatusLabel(e.status)?.let {
            Spacer(Modifier.width(8.dp))
            Pill(it, if (e.status == "CANCELLED") ArtaColors.Danger else ArtaColors.Muted)
        }
    }
}

/** La lupa redonda de 44 junto al segmentado (`.ev-tools__lupa`): abre y cierra el buscador. */
@Composable
internal fun SearchToggle(open: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .size(44.dp)
            .clip(CircleShape)
            .background(ArtaColors.BgElev)
            .clickable(role = Role.Button, onClickLabel = if (open) "Cerrar búsqueda" else "Buscar evento", onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(if (open) Icons.Default.Close else Icons.Default.Search, contentDescription = if (open) "Cerrar búsqueda" else "Buscar evento", tint = ArtaColors.Text, modifier = Modifier.size(20.dp))
    }
}
