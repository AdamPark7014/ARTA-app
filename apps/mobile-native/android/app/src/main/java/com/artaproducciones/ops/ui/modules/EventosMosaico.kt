package com.artaproducciones.ops.ui.modules

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.data.api.EventSummaryDto
import com.artaproducciones.ops.data.api.OverviewEventDto
import com.artaproducciones.ops.ui.common.ArtaZone
import com.artaproducciones.ops.ui.common.dateShort
import com.artaproducciones.ops.ui.common.daysUntil
import com.artaproducciones.ops.ui.common.inDaysLabel
import com.artaproducciones.ops.ui.common.timeShort
import com.artaproducciones.ops.ui.common.todayInArta
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaDivider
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
import java.time.LocalDate
import kotlin.math.roundToInt

/*
 * Revisión 05-12-2026 (maqueta de Android aprobada por Adam): la lista de eventos con póster, fecha en una línea
 * («mié 9 dic · 20:30 · lugar»), avance de formatos («Formatos 3 de 8») y, si toca, la etiqueta «1 orden por autorizar».
 * Reemplaza al mosaico de tinta («lead») y a las filas con la fecha en cuadro del rediseño anterior.
 */

private val MONTHS = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

/**
 * «mié 9 dic 2026 · 20:30»; de varios días, «13 – 14 dic 2026 · 20:30». Adam, 12-12-2026: la fecha lleva siempre el año, también el
 * del año en curso; si el evento cruza de un año a otro, cada extremo trae el suyo («30 dic 2026 – 2 ene 2027»).
 */
internal fun eventStamp(startsAt: String?, endsAt: String?, today: LocalDate = todayInArta()): String {
    // R6: la hora y el día de un evento son los de su lugar (ArtaZone), no los del teléfono.
    val s = parseIso(startsAt)?.atZone(ArtaZone) ?: return "Sin fecha"
    val e = parseIso(endsAt)?.atZone(ArtaZone)
    val sd = s.toLocalDate()
    val ed = e?.toLocalDate()
    val multi = ed != null && ed.isAfter(sd)
    val date = if (multi) {
        val sameMonth = sd.month == ed!!.month && sd.year == ed.year
        val from = when {
            sameMonth -> "${sd.dayOfMonth}"
            sd.year == ed.year -> "${sd.dayOfMonth} ${MONTHS[sd.monthValue - 1]}"
            else -> "${sd.dayOfMonth} ${MONTHS[sd.monthValue - 1]} ${sd.year}"
        }
        "$from – ${ed.dayOfMonth} ${MONTHS[ed.monthValue - 1]} ${ed.year}"
    } else {
        dateShort(sd, today)
    }
    val time = timeShort(s)
    return if (time == "00:00") date else "$date · $time"
}

/** Lugar sin repetir la ciudad de casa: «Foro Jardín Quetzal, San Andrés Cholula». */
internal fun eventPlaceText(e: EventSummaryDto): String {
    // Ronda 5: direcciones cortas, solo lugar y ciudad: «San Andrés Cholula, Puebla» → «San Andrés Cholula».
    val city = e.city?.trim()?.substringBefore(',')?.trim()?.takeIf { it.isNotEmpty() && !it.equals("puebla", ignoreCase = true) }
    return listOfNotNull(e.venue?.trim()?.takeIf { it.isNotEmpty() }, city).joinToString(", ")
}

/** «Sigue · en 5 días», «Sigue · hoy», «Sigue · mañana» o «En curso». */
internal fun eventLeadLabel(startsAt: String?, endsAt: String?, today: LocalDate = todayInArta()): String {
    val sd = localDateOf(startsAt) ?: return "Sigue"
    val ed = localDateOf(endsAt) ?: sd
    val days = daysUntil(sd, today)
    return when {
        days < 0 && !ed.isBefore(today) -> "En curso"
        days >= 0 -> "Sigue · " + inDaysLabel(days).replaceFirstChar { it.lowercase() }
        else -> "Pasó"
    }
}

/** Avance de formatos de un evento: cuántos están listos de cuántos y su barra. */
internal class FormatsInfo(val total: Int, val ready: Int, val avg: Double) {
    val hasBar: Boolean get() = total > 0 || avg > 0.0
    val fraction: Float get() = if (total > 0 && ready >= 0) ready.toFloat() / total else (avg / 100.0).toFloat()
    val label: String
        get() = when {
            total > 0 && ready >= 0 -> "Formatos $ready de $total"
            avg > 0.0 -> "Formatos ${avg.roundToInt()} %"
            total > 0 -> if (total == 1) "1 formato" else "$total formatos"
            else -> "Sin formatos todavía"
        }
}

/**
 * Del resumen del Inicio (`analytics/overview`): formatos totales y los que faltan o están en revisión; «listos» es
 * lo que queda. Con el API viejo (sin `checklistCount`) se cae al avance en porcentaje y al conteo del evento.
 */
internal fun formatsOf(o: OverviewEventDto?, summary: EventSummaryDto?): FormatsInfo {
    val avg = o?.avgProgress ?: 0.0
    if (o != null && o.checklistCount > 0) {
        // El API manda los listos ya contados (`checklistsDone`); con el API viejo se sacan de total − faltan − en revisión.
        val ready = o.checklistsDone ?: (o.checklistCount - o.todoChecklists - o.reviewChecklists)
        return FormatsInfo(o.checklistCount, ready.coerceIn(0, o.checklistCount), avg)
    }
    return FormatsInfo(summary?.counts?.checklists ?: 0, -1, avg)
}

/** Línea de avance: la barra del color de Eventos y «Formatos 3 de 8»; sin formatos, solo el texto (sin barra al 0 %). */
@Composable
internal fun FormatsLine(info: FormatsInfo, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        if (info.hasBar) {
            ArtaProgressBar(info.fraction, ModuleTint.Eventos, Modifier.weight(1f))
            Spacer(Modifier.width(8.dp))
        }
        Text(
            info.label,
            color = ArtaColors.Muted,
            style = TextStyle(fontSize = 12.5.sp, lineHeight = 16.sp, fontFeatureSettings = TABULAR),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = if (info.hasBar) Modifier else Modifier.weight(1f),
        )
    }
}

/** El póster busca su imagen en la cartelera la primera vez que se pinta una lista de eventos. */
@Composable
internal fun LoadEventPosters() {
    LaunchedEffect(Unit) { EventPosters.ensureLoaded() }
}

/** Un evento de la lista: póster, nombre, fecha y lugar en una línea, avance de formatos y etiquetas. */
@Composable
internal fun EventCardRow(
    e: EventSummaryDto,
    formats: FormatsInfo?,
    ordersToAuthorize: Int,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onClick)
            .padding(12.dp),
        // Póster y texto alineados arriba (ronda 5).
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        EventPoster(e.name, posterUrl = e.posterUrl)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                e.name,
                color = ArtaColors.Text,
                style = TextStyle(fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.Medium),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            val place = eventPlaceText(e)
            Text(
                listOfNotNull(eventStamp(e.startsAt, e.endsAt), place.takeIf { it.isNotEmpty() }).joinToString(" · "),
                color = ArtaColors.Muted,
                style = TextStyle(fontSize = 13.sp, lineHeight = 18.sp, fontFeatureSettings = TABULAR),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (formats != null && e.status != "CANCELLED") {
                Spacer(Modifier.height(4.dp))
                FormatsLine(formats)
            }
            val status = eventStatusLabel(e.status)
            if (ordersToAuthorize > 0 || status != null) {
                Spacer(Modifier.height(4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (ordersToAuthorize > 0) {
                        ArtaTag(if (ordersToAuthorize == 1) "1 orden por autorizar" else "$ordersToAuthorize órdenes por autorizar", TagTone.Warn)
                    }
                    if (status != null) ArtaTag(status, if (e.status == "CANCELLED") TagTone.Late else TagTone.Neutral)
                }
            }
        }
    }
}

/** Un grupo de eventos en su tarjeta blanca, con un filete fino entre ellos. */
@Composable
internal fun EventsGroupCard(
    events: List<EventSummaryDto>,
    formats: Map<String, OverviewEventDto>,
    ordersByEvent: Map<String, Int>,
    showFormats: Boolean,
    onOpen: (EventSummaryDto) -> Unit,
    modifier: Modifier = Modifier,
) {
    FlatCard(modifier.padding(horizontal = 16.dp)) {
        events.forEachIndexed { i, e ->
            if (i > 0) ArtaDivider()
            EventCardRow(
                e = e,
                formats = if (showFormats) formatsOf(formats[e.id], e) else null,
                ordersToAuthorize = ordersByEvent[e.id] ?: 0,
                onClick = { onOpen(e) },
            )
        }
    }
}

/** El tono de acento de Eventos como texto (enlaces de la tarjeta, día elegido del calendario). */
@Composable
internal fun eventsAccentText() = ModuleTint.Eventos.asText()
