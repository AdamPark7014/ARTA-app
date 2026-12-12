package com.artaproducciones.ops.ui.modules

import com.artaproducciones.ops.ui.common.artaNow
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.data.api.TaskDto
import com.artaproducciones.ops.ui.common.ArtaZone
import com.artaproducciones.ops.ui.common.Avatar
import com.artaproducciones.ops.ui.common.dateShort
import com.artaproducciones.ops.ui.common.daysUntil
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaDivider
import com.artaproducciones.ops.ui.theme.ArtaSectionLabel
import com.artaproducciones.ops.ui.theme.asText
import com.artaproducciones.ops.ui.theme.ArtaTag
import com.artaproducciones.ops.ui.theme.FlatCard
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.TABULAR
import com.artaproducciones.ops.ui.theme.TagTone
import com.artaproducciones.ops.ui.theme.tinted
import java.time.Instant
import java.time.LocalDate
import java.time.format.DateTimeFormatter

/*
 * Revisión 05-12-2026 (maqueta de Android aprobada por Adam): las tareas como en la maqueta. Cada tarea en una fila con
 * círculo de estado (vacío = abierta, punto del color = entregada), título de hasta dos renglones y debajo, en palabras,
 * una etiqueta (roja «Vence hoy 23:00», ámbar «Entregada · espera visto bueno», gris con la fecha) y el evento.
 * Sin el avatar propio en «Mías»; en «Las que pedí» y «Todas» sí va quien la tiene.
 */

private val HM = DateTimeFormatter.ofPattern("HH:mm", ES_MX)

/** Los rótulos de grupo de la maqueta: «Hoy» (no «Para hoy»), «Esta semana»… */
internal fun taskBucketLabel(b: DueBucket): String = when (b) {
    DueBucket.TODAY -> "Hoy"
    else -> b.label
}

/** «lun 7 dic 2026» (siempre con año, Adam 12-12-2026): el formato corto único. */
private fun taskDayLabel(d: LocalDate, today: LocalDate): String = dateShort(d, today)

/** La hora del vencimiento si trae una («23:00», en la zona de los eventos); null si es solo el día. */
private fun taskDueTime(iso: String?): String? =
    if (dueHasTime(iso)) dueInstant(iso)?.atZone(ArtaZone)?.let { HM.format(it) } else null

/** Lo que dice la fila de una tarea: etiquetas en palabras y el texto llano que va junto (fecha o evento). */
internal class TaskLine(val tags: List<Pair<String, TagTone>>, val plain: String)

/**
 * Estado en palabras de una tarea (ronda 5). Una etiqueta de estado (ámbar: «Entregada», «Por aprobar», «Bloqueada»…) manda
 * sobre la del vencimiento; el vencimiento va en rojo si es hoy o ya pasó y, si no, en un solo formato de fecha
 * («sáb 5 dic 2026», con la hora si la trae: «sáb 5 dic 2026 · 10:00») para todas las filas. [canReview]: quien ve la tarea es quien da el
 * visto bueno (entonces «Por aprobar»; para los demás, «Entregada»).
 */
internal fun taskLine(t: TaskDto, today: LocalDate, canReview: Boolean, now: Instant = artaNow()): TaskLine {
    val where = t.event?.name?.takeIf { it.isNotBlank() } ?: t.module?.takeIf { it.isNotBlank() } ?: "Sin evento"
    if (t.status == "DONE") return TaskLine(listOf("Hecha" to TagTone.Neutral), where)
    val due = dueDate(t.dueAt)
    val diff = due?.let { daysUntil(it, today) }
    val time = taskDueTime(t.dueAt)
    // R7 (defecto 18): el mismo separador «·» entre día y hora que Eventos y el perfil («lun 7 dic · 10:00»).
    val dateText = due?.let { taskDayLabel(it, today) + (time?.let { h -> " · $h" } ?: "") }
    val late: Pair<String, TagTone>? = when {
        due == null || diff == null -> null
        diff < -1 -> "Venció hace ${-diff} días" to TagTone.Late
        diff == -1L -> "Venció ayer" to TagTone.Late
        // R6: lo de hoy cuya hora ya pasó se dice vencido («Venció hoy 12:00»), no «Vence hoy».
        diff == 0L -> ((if (dueTimePassed(t.dueAt, now)) "Venció hoy" else "Vence hoy") + (time?.let { " $it" } ?: "")) to TagTone.Late
        else -> null
    }
    val state: Pair<String, TagTone>? = when {
        t.status == "PENDING_APPROVAL" -> (if (canReview) "Por aprobar" else "Entregada · espera visto bueno") to TagTone.Warn
        t.status == "BLOCKED" -> "Bloqueada" to TagTone.Warn
        !t.rejectionNote.isNullOrBlank() && t.status == "OPEN" -> "Pidieron cambios" to TagTone.Warn
        t.assigneePeople().isEmpty() && t.assigneeIds.isEmpty() -> "Sin asignar" to TagTone.Warn
        else -> null
    }
    return when {
        // Estado + (vencimiento en rojo, o la fecha en texto llano) + evento: la misma anatomía en una línea si cabe.
        state != null -> TaskLine(listOfNotNull(state, late), listOfNotNull(dateText.takeIf { late == null }, where).joinToString(" · "))
        late != null -> TaskLine(listOf(late), where)
        dateText != null -> TaskLine(listOf(dateText to TagTone.Neutral), where)
        else -> TaskLine(emptyList(), where)
    }
}

/**
 * El círculo de estado (ronda 5): vacío = abierta; reloj del color de Tareas = entregada y esperando visto bueno (ya no un
 * aro de radio); con palomita = hecha.
 */
@Composable
internal fun TaskCircle(t: TaskDto, modifier: Modifier = Modifier) {
    val accent = ModuleTint.Tareas
    val tokens = LocalArtaTokens.current
    when (t.status) {
        "PENDING_APPROVAL" -> Box(
            modifier.size(24.dp).clip(CircleShape).background(accent.tinted(0.14f)).border(1.5.dp, accent, CircleShape),
            contentAlignment = Alignment.Center,
        ) { Icon(Icons.Outlined.Schedule, contentDescription = "Esperando visto bueno", tint = accent.asText(), modifier = Modifier.size(15.dp)) }
        "DONE" -> Box(
            modifier.size(24.dp).clip(CircleShape).background(ArtaColors.Muted),
            contentAlignment = Alignment.Center,
        ) { Icon(Icons.Filled.Check, contentDescription = "Hecha", tint = tokens.surface, modifier = Modifier.size(15.dp)) }
        else -> Box(modifier.size(24.dp).clip(CircleShape).border(2.dp, tokens.lineStrong, CircleShape))
    }
}

/** Un renglón de tarea: círculo, título (hasta dos renglones), etiquetas en palabras y quien la tiene si no es mía. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun TaskCheckRow(
    t: TaskDto,
    today: LocalDate,
    showAssignee: Boolean,
    canReview: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val line = taskLine(t, today, canReview)
    // R7 (defecto 17): el círculo de estado vive en una caja de 48 × 48 dp (el círculo sigue de 24): antes el control principal
    // de Tareas medía 24 dp. La caja ocupa los 12 dp de aire que el renglón tenía a cada lado, así que nada se mueve.
    Row(
        modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onClick)
            .padding(start = 4.dp, end = 16.dp),
        verticalAlignment = Alignment.Top,
    ) {
        // R8 (defecto 15): la caja de 48 dp es área de toque, no solo el aire alrededor del círculo de 24. R8b (defecto 14): el toque
        // vive una sola vez, en la fila (`Role.Button`); la caja ya no es una «casilla» que no alterna ni un segundo nodo accionable
        // con la misma acción. El círculo sigue aportando su estado («Hecha», «Esperando visto bueno») a la fila ya fusionada.
        Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) { TaskCircle(t) }
        Column(Modifier.weight(1f).padding(vertical = 12.dp)) {
            Text(
                t.title,
                color = ArtaColors.Text,
                style = TextStyle(fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.Medium),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            // Etiquetas y texto llano en un renglón que pasa al siguiente: ningún dato se corta a media palabra.
            FlowRow(
                Modifier.padding(top = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                line.tags.forEach { (text, tone) -> ArtaTag(text, tone, Modifier.align(Alignment.CenterVertically)) }
                Text(
                    line.plain,
                    color = ArtaColors.Muted,
                    style = TextStyle(fontSize = 13.sp, lineHeight = 18.sp, fontFeatureSettings = TABULAR),
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.align(Alignment.CenterVertically),
                )
            }
            t.rejectionNote?.takeIf { it.isNotBlank() && t.status != "DONE" }?.let {
                Text(
                    "Corrección: $it",
                    color = ArtaColors.Danger,
                    style = TextStyle(fontSize = 13.sp, lineHeight = 18.sp),
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = 4.dp),
                )
            }
        }
        if (showAssignee) {
            t.assigneePeople().firstOrNull()?.let { Avatar(it.fullName, size = 28.dp, modifier = Modifier.padding(start = 12.dp, top = 12.dp)) }
        }
    }
}

/** Un grupo («Hoy», «Esta semana»…) con su rótulo y sus tareas en una tarjeta blanca con filete fino. */
@Composable
internal fun TaskGroupBlock(
    bucket: DueBucket,
    tasks: List<TaskDto>,
    today: LocalDate,
    showAssignee: Boolean,
    canReview: (TaskDto) -> Boolean,
    modifier: Modifier = Modifier,
    onOpen: (TaskDto) -> Unit,
) {
    Column(modifier) {
        ArtaSectionLabel(taskBucketLabel(bucket))
        FlatCard(Modifier.padding(horizontal = 16.dp)) {
            tasks.forEachIndexed { i, t ->
                if (i > 0) ArtaDivider()
                TaskCheckRow(t, today, showAssignee, canReview(t), onClick = { onOpen(t) })
            }
        }
    }
}
