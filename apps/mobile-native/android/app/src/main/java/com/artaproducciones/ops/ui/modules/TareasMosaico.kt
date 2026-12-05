package com.artaproducciones.ops.ui.modules

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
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
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.ui.theme.SegmentedControl
import com.artaproducciones.ops.ui.theme.SearchField
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.LazyRow
import com.artaproducciones.ops.data.api.TaskDto
import com.artaproducciones.ops.ui.common.initialsOf
import com.artaproducciones.ops.ui.theme.ArtaColors
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/*
 * Tareas homologadas con el panel web en el teléfono (tasks/page.tsx y TaskRow.tsx): el campo «Nueva
 * tarea», el mosaico de tinta con lo que vence hoy y cada grupo en su mosaico blanco con renglones de
 * círculo, título, «vence hoy · evento · estado» y la cara de quien la tiene.
 */

// En oscuro (Auditorio) la tinta sube a #2C2C2E: igual al fondo se perdía (revisión 05-12-2026).
private val TaskInk: Color @androidx.compose.runtime.Composable get() = com.artaproducciones.ops.ui.theme.artaInk()
private val TaskInkMuted = Color(0xFFB7B7BC)
private val TaskLateOnInk = Color(0xFFFF6961)
private val TaskLate = Color(0xFFC4170C)

private val MONTHS = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

/** `taskDueInfo` de la web: «vence hoy», «vence mañana», «venció ayer», «vence 5 dic». */
private fun webDue(t: TaskDto, today: LocalDate): Pair<String, Boolean>? {
    val d = dueDate(t.dueAt) ?: return null
    val diff = ChronoUnit.DAYS.between(today, d)
    val label = "${d.dayOfMonth} ${MONTHS[d.monthValue - 1]}" + if (d.year != today.year) " ${d.year}" else ""
    if (t.status == "DONE") return label to false
    return when {
        diff < 0 -> (if (diff == -1L) "venció ayer" else "venció $label") to true
        diff == 0L -> "vence hoy" to false
        diff == 1L -> "vence mañana" to false
        else -> "vence $label" to false
    }
}

/** `taskStateLabel` de la web: lo normal va en gris en el renglón (`plain`); lo que pide atención, en píldora. */
private class TaskState(val label: String, val color: Color, val plain: Boolean)

@Composable
private fun webState(t: TaskDto): TaskState? = when {
    t.status == "DONE" -> null
    t.status == "PENDING_APPROVAL" -> TaskState("Por aprobar", Color(0xFF006AD6), false)
    t.status == "BLOCKED" -> TaskState("Bloqueada", Color(0xFFB25000), false)
    !t.rejectionNote.isNullOrBlank() && t.status == "OPEN" -> TaskState("Pidieron cambios", Color(0xFFB25000), false)
    t.assigneePeople().isEmpty() && t.assigneeIds.isEmpty() -> TaskState("Sin responsable", ArtaColors.Muted, false)
    t.status == "IN_PROGRESS" -> TaskState("En curso", ArtaColors.Muted, true)
    t.seenAt == null -> TaskState("Sin abrir", ArtaColors.Muted, true)
    else -> TaskState("Vista, sin avance", ArtaColors.Muted, true)
}

/** «Nueva tarea: escribe qué hay que hacer», el campo de arriba de la web; abre el formulario. */
@Composable
internal fun TaskQuickAdd(onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 4.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(ArtaColors.BgElev)
            .clickable(role = Role.Button, onClickLabel = "Nueva tarea", onClick = onClick)
            .heightIn(min = 52.dp)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(Icons.Default.Add, contentDescription = null, tint = ArtaColors.Tertiary, modifier = Modifier.size(20.dp))
        Text("Nueva tarea: escribe qué hay que hacer", color = ArtaColors.Tertiary, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** El dato que manda: lo que vence hoy o ya venció; en «Las que pedí», las entregas por aprobar. */
@Composable
internal fun TasksInk(rows: List<TaskDto>, requested: Boolean, today: LocalDate) {
    val overdue = rows.count { it.bucket(today) == DueBucket.OVERDUE }
    val due = rows.count { it.bucket(today) == DueBucket.TODAY }
    val open = rows.count { it.status != "DONE" }
    val review = rows.count { it.status == "PENDING_APPROVAL" }
    val value = if (requested) review else overdue + due
    Row(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 4.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(TaskInk)
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(if (requested) "Por aprobar" else "Para hoy", color = Color.White, style = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold))
            val sub = buildAnnotatedString {
                when {
                    requested -> append(
                        when (review) {
                            0 -> "Ninguna entrega espera tu visto bueno"
                            1 -> "Una entrega espera tu visto bueno"
                            else -> "$review entregas esperan tu visto bueno"
                        },
                    )
                    overdue > 0 || due > 0 -> {
                        if (overdue > 0) withStyle(SpanStyle(color = TaskLateOnInk)) { append(if (overdue == 1) "1 vencida" else "$overdue vencidas") }
                        if (overdue > 0 && due > 0) append(" y ")
                        if (due > 0) append("$due de hoy")
                    }
                    open > 0 -> append("Nada vence hoy. $open ${if (open == 1) "pendiente" else "pendientes"} en total")
                    else -> append("Nada vence hoy")
                }
            }
            Text(sub, color = TaskInkMuted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp))
        }
        Spacer(Modifier.width(12.dp))
        Text("$value", color = Color.White, style = TextStyle(fontSize = 28.sp, lineHeight = 32.sp, fontWeight = FontWeight.SemiBold))
    }
}

/** Un grupo («Vencidas 1», «Para hoy 1»…) en su mosaico blanco, con renglones y filete entre ellos. */
@Composable
internal fun TaskGroupCard(bucket: DueBucket, tasks: List<TaskDto>, today: LocalDate, modifier: Modifier = Modifier, onOpen: (TaskDto) -> Unit) {
    Column(
        modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(ArtaColors.BgElev)
            .padding(horizontal = 16.dp, vertical = 4.dp),
    ) {
        Row(Modifier.padding(top = 12.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                bucket.label,
                color = if (bucket == DueBucket.OVERDUE) TaskLate else ArtaColors.Text,
                style = TextStyle(fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
                modifier = Modifier.semantics { heading() },
            )
            Spacer(Modifier.width(6.dp))
            Text("${tasks.size}", color = ArtaColors.Muted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp))
        }
        tasks.forEachIndexed { i, t ->
            if (i > 0) HorizontalDivider(color = ArtaColors.Line, modifier = Modifier.padding(start = 40.dp))
            TaskListRow(t, today) { onOpen(t) }
        }
    }
}

@Composable
private fun TaskListRow(t: TaskDto, today: LocalDate, onClick: () -> Unit) {
    val due = webDue(t, today)
    val state = webState(t)
    val done = t.status == "DONE" || t.status == "PENDING_APPROVAL"
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onClick)
            .heightIn(min = 64.dp)
            .padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // El círculo de la web (`.tk-check`): vacío si falta, lleno si ya se entregó o se hizo.
        Box(
            Modifier
                .size(24.dp)
                .clip(CircleShape)
                .then(if (done) Modifier.background(ArtaColors.Muted) else Modifier.border(1.5.dp, ArtaColors.Tertiary, CircleShape)),
        )
        Spacer(Modifier.width(16.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(t.title, color = ArtaColors.Text, style = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold), maxLines = 2, overflow = TextOverflow.Ellipsis)
            val meta = buildAnnotatedString {
                due?.let { (text, late) ->
                    withStyle(SpanStyle(color = if (late) TaskLate else ArtaColors.Muted, fontWeight = if (late) FontWeight.SemiBold else FontWeight.Normal)) { append(text) }
                    append(" · ")
                }
                append(t.event?.name ?: t.module ?: "Sin evento")
                // «vence hoy 23:00 · Noche de Boleros · Vista, sin avance», con el punto medio como la web.
                if (state != null && state.plain) {
                    append(" · ")
                    append(state.label)
                }
            }
            Text(meta, color = ArtaColors.Muted, style = TextStyle(fontSize = 13.sp, lineHeight = 18.sp), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (state != null && !state.plain) {
            Spacer(Modifier.width(8.dp))
            Pill(state.label, state.color)
        }
        // La cara gris de iniciales de la web (`.av-stack__face`), no el círculo de acento.
        t.assigneePeople().firstOrNull()?.let {
            Spacer(Modifier.width(8.dp))
            Box(Modifier.size(28.dp).clip(CircleShape).background(ArtaColors.Surface2), contentAlignment = Alignment.Center) {
                Text(initialsOf(it.fullName), color = ArtaColors.Text, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

/**
 * El mosaico blanco de controles de la web (`.tk-bar`): «Mías | Las que pedí», «Buscar tarea o persona»
 * y los filtros en un solo renglón que se desliza, cada uno con su cuenta (la de vencidas en rojo).
 */
@Composable
internal fun TaskControlsCard(
    views: List<String>,
    selectedView: Int,
    onView: (Int) -> Unit,
    query: String,
    onQuery: (String) -> Unit,
    filters: List<Triple<String, Int, Boolean>>,
    selectedFilter: Int,
    onFilter: (Int) -> Unit,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 4.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(ArtaColors.BgElev)
            .padding(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (views.size > 1) SegmentedControl(options = views, selected = selectedView, onSelect = onView)
        SearchField(value = query, onValueChange = onQuery, placeholder = "Buscar tarea o persona", compactPlaceholder = "Buscar tarea", modifier = Modifier.fillMaxWidth())
        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            itemsIndexed(filters) { i, (label, count, late) ->
                val on = i == selectedFilter
                Row(
                    Modifier
                        .clip(CircleShape)
                        .background(if (on) ArtaColors.Surface2.copy(alpha = 0.5f) else ArtaColors.BgElev)
                        .border(if (on) 1.5.dp else 1.dp, if (on) TaskInk else ArtaColors.Line, CircleShape)
                        .clickable(role = Role.Tab, onClick = { onFilter(i) })
                        .heightIn(min = 44.dp)
                        .padding(horizontal = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(label, color = ArtaColors.Text, fontSize = 16.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal)
                    if (count > 0) {
                        Spacer(Modifier.width(8.dp))
                        Text("$count", color = if (late) TaskLate else ArtaColors.Muted, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}
