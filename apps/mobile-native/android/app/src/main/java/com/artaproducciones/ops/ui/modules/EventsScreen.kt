package com.artaproducciones.ops.ui.modules

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.ChevronLeft
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.data.api.CalendarNoteDto
import com.artaproducciones.ops.data.api.EventSummaryDto
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.data.api.ModulesSession
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaType
import com.artaproducciones.ops.ui.theme.LocalActiveEntity
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.SearchField
import com.artaproducciones.ops.ui.theme.SegmentedControl
import com.artaproducciones.ops.ui.theme.TABULAR
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material.icons.outlined.EventAvailable
import com.artaproducciones.ops.ui.theme.fadingEdges
import com.artaproducciones.ops.ui.theme.TextButton
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter

/** Los mismos tres filtros y palabras que la web: Actuales, Pasados, Todos. */
private enum class EventSegment(val label: String) { ACTIVE("Actuales"), PAST("Pasados"), ALL("Todos") }

internal fun EventSummaryDto.startDay(): LocalDate? = localDateOf(startsAt)
internal fun EventSummaryDto.endDay(): LocalDate? = localDateOf(endsAt) ?: startDay()

/** Misma regla que la web (`isPastEvent`): pasado = cerrado/cancelado o con fecha (fin o inicio) anterior a hoy. */
private fun EventSummaryDto.isPast(today: LocalDate): Boolean {
    if (status in CLOSED_EVENT) return true
    val start = startDay() ?: return false
    return (endDay() ?: start).isBefore(today)
}

internal fun EventSummaryDto.occursOn(day: LocalDate): Boolean {
    val start = startDay() ?: return false
    val end = endDay() ?: start
    return !day.isBefore(start) && !day.isAfter(end)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EventsScreen(nav: ModuleNav, showBack: Boolean = true) {
    var perms by remember { mutableStateOf(ModulesStore.perms) }
    var events by remember { mutableStateOf(ModulesStore.events) }
    var refreshing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var monthMode by rememberSaveable { mutableStateOf(false) }
    var segment by rememberSaveable { mutableStateOf(EventSegment.ACTIVE) }
    var query by rememberSaveable { mutableStateOf("") }
    var searchOpen by rememberSaveable { mutableStateOf(false) }
    var progress by remember { mutableStateOf<Map<String, Double>>(emptyMap()) }
    var month by remember { mutableStateOf(YearMonth.now()) }
    var selected by remember { mutableStateOf(LocalDate.now()) }
    var notes by remember { mutableStateOf<List<CalendarNoteDto>>(emptyList()) }
    val today = LocalDate.now()
    val entity = LocalActiveEntity.current

    LaunchedEffect(tick, entity) {
        try {
            val p = ModulesPerms(ModulesSession.me())
            perms = p
            ModulesStore.perms = p
            // Solo la entidad activa; sin operación de eventos en ella, no hay nada que pedir.
            val ops = p.opsEntity
            val list = if (ops == null) emptyList() else ModulesClient.api.events(entity = ops, scope = "all")
            ModulesStore.events = list
            events = list
            error = null
            // El avance es un complemento (como en la web): si falla, la lista ya está en pantalla.
            if (ops != null) {
                progress = runCatching { ModulesClient.api.overview(ops).eventHealth.associate { it.id to it.avgProgress } }.getOrDefault(progress)
            }
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.userMessage()
        } finally {
            refreshing = false
        }
    }

    LaunchedEffect(month, perms, tick, monthMode, entity) {
        val p = perms ?: return@LaunchedEffect
        if (!monthMode) return@LaunchedEffect
        val ops = p.opsEntity ?: run {
            notes = emptyList()
            return@LaunchedEffect
        }
        val from = month.atDay(1).toString()
        val to = month.atEndOfMonth().toString()
        notes = runCatching { ModulesClient.api.calendarNotes(ops, from, to) }.getOrDefault(emptyList())
    }

    val visible = remember(events, segment, query) {
        val n = query.trim().lowercase()
        events.orEmpty()
            .filter { segment == EventSegment.ALL || it.isPast(today) == (segment == EventSegment.PAST) }
            .filter {
                n.isEmpty() || it.name.lowercase().contains(n) || it.artist.orEmpty().lowercase().contains(n) ||
                    it.venue.orEmpty().lowercase().contains(n) || it.city.orEmpty().lowercase().contains(n)
            }
            .let { list ->
                if (segment == EventSegment.PAST) list.sortedByDescending { it.startsAt ?: "" }
                else list.sortedBy { it.startsAt ?: "9999" }
            }
    }

    val listState = rememberLazyListState()

    Column(Modifier.fillMaxSize()) {
        val toggle: @Composable () -> Unit = {
            IconButton(onClick = { monthMode = !monthMode }) {
                if (monthMode) Icon(Icons.AutoMirrored.Filled.List, contentDescription = "Ver lista")
                else Icon(Icons.Default.CalendarMonth, contentDescription = "Ver calendario")
            }
        }
        if (showBack) DetailTopBar("Eventos", onBack = { nav.back() }) { toggle() }
        else ScreenTitle("Eventos") { toggle() }

        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = {
                refreshing = true
                tick++
            },
            modifier = Modifier.fillMaxSize(),
        ) {
            // La lista y el mes se funden; lo que sale se sigue pintando, por eso el `orEmpty`.
            val view = when (listPhase(events != null, error)) {
                ListPhase.Error -> "error"
                ListPhase.Loading -> "loading"
                ListPhase.Ready -> if (monthMode) "month" else "list"
            }
            PhaseSwap(view) { phase ->
                when (phase) {
                    "error" -> ErrorState(error.orEmpty(), onRetry = { tick++ })
                    "loading" -> SkeletonList()
                    "month" -> MonthView(
                        events = events.orEmpty(),
                        notes = notes,
                        month = month,
                        selected = selected,
                        error = error,
                        onRetry = { tick++ },
                        onMonth = { month = it },
                        onSelect = { selected = it },
                        onOpen = { nav.openEvent(it.id) },
                    )
                    else -> LazyColumn(
                        Modifier.fillMaxSize().fadingEdges(listState, start = 16.dp, end = 28.dp),
                        state = listState,
                        contentPadding = PaddingValues(bottom = bottomInset()),
                    ) {
                        item(key = "count") {
                            if (visible.isNotEmpty() || query.isNotBlank()) {
                                Text(
                                    if (visible.size == 1) "1 evento" else "${visible.size} eventos",
                                    style = androidx.compose.ui.text.TextStyle(fontSize = 16.sp, lineHeight = 22.sp),
                                    color = ArtaColors.Muted,
                                    modifier = Modifier.padding(horizontal = 20.dp),
                                )
                            }
                        }
                        item(key = "segment") {
                            Row(
                                Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                SegmentedControl(
                                    options = EventSegment.entries.map { it.label },
                                    selected = segment.ordinal,
                                    onSelect = { segment = EventSegment.entries[it] },
                                    modifier = Modifier.weight(1f),
                                )
                                Spacer(Modifier.width(12.dp))
                                SearchToggle(searchOpen || query.isNotBlank()) {
                                    if (searchOpen || query.isNotBlank()) {
                                        query = ""
                                        searchOpen = false
                                    } else searchOpen = true
                                }
                            }
                        }
                        if (searchOpen || query.isNotBlank()) {
                            item(key = "search") {
                                SearchField(
                                    value = query,
                                    onValueChange = { query = it },
                                    placeholder = "Buscar por evento, artista o recinto…",
                                    compactPlaceholder = "Buscar evento",
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                                )
                            }
                        }
                        error?.let { msg -> item(key = "error") { InlineError(msg) { tick++ } } }
                        if (visible.isEmpty()) {
                            item(key = "empty") {
                                val who = if (entity.short == "Arta") "Arta" else "el Auditorio"
                                when {
                                    query.isNotBlank() -> EmptyState(
                                        "Nada con esa búsqueda",
                                        "Prueba con el nombre del artista o del recinto.",
                                        actionLabel = "Borrar búsqueda",
                                        onAction = { query = "" },
                                        icon = Icons.Default.Search,
                                    )
                                    segment == EventSegment.PAST -> EmptyState("Aún no hay eventos pasados", "Los eventos aparecen aquí al terminar o al cancelarse.", icon = Icons.Outlined.EventAvailable)
                                    else -> EmptyState("Aún no hay eventos en $who", "Cada evento reúne sus formatos, órdenes de compra, campaña y tareas.", icon = Icons.Outlined.EventAvailable)
                                }
                            }
                        }
                        // El dato que manda, como en la web: en actuales y sin buscar, el show más cercano en tinta.
                        val lead = if (segment == EventSegment.ACTIVE && query.isBlank()) {
                            visible.firstOrNull { it.status != "CANCELLED" && it.startDay() != null && !(it.endDay() ?: it.startDay()!!).isBefore(today) }
                        } else null
                        lead?.let { l ->
                            item(key = "lead") { EventsLead(l, progress[l.id], today) { nav.openEvent(l.id) } }
                        }
                        val rows = if (lead != null) visible.filter { it.id != lead.id } else visible
                        if (rows.isNotEmpty()) {
                            val groups = if (segment == EventSegment.PAST) {
                                listOf<Pair<String?, List<EventSummaryDto>>>(
                                    null to rows.filter { it.status != "CANCELLED" },
                                    "Cancelados" to rows.filter { it.status == "CANCELLED" },
                                ).filter { it.second.isNotEmpty() }
                            } else listOf<Pair<String?, List<EventSummaryDto>>>(null to rows)
                            item(key = "list") {
                                EventsListCard(
                                    title = if (lead != null) "Después" else null,
                                    groups = groups,
                                    progress = progress,
                                    showProgress = segment != EventSegment.PAST,
                                    today = today,
                                    onOpen = { nav.openEvent(it.id) },
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

private val MONTH_SHORT = DateTimeFormatter.ofPattern("MMM", ES_MX)

/**
 * Tarjeta de evento con su fecha en «chip» (como la web). Fecha y lugar van en renglones propios:
 * el lugar puede ocupar dos en vez de cortarse a media palabra.
 */
@Composable
internal fun EventRow(e: EventSummaryDto, onClick: () -> Unit, modifier: Modifier = Modifier) {
    ModuleCard(modifier.padding(horizontal = 16.dp, vertical = 4.dp), onClick = onClick) {
        Row(verticalAlignment = Alignment.Top) {
            val start = e.startDay()
            Column(
                Modifier
                    .width(48.dp)
                    .background(ArtaColors.Surface2, LocalArtaTokens.current.itemShape)
                    .padding(vertical = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                if (start != null) {
                    Text("${start.dayOfMonth}", style = ArtaType.Kpi.copy(fontSize = 20.sp, lineHeight = 24.sp, fontWeight = FontWeight.Normal), color = ArtaColors.Text)
                    Text(MONTH_SHORT.format(start).replace(".", ""), style = MaterialTheme.typography.labelSmall, color = ArtaColors.Gold)
                } else {
                    // Sin fecha: el renglón de abajo ya lo dice con palabras; aquí, nunca una raya suelta.
                    Icon(Icons.Outlined.Event, contentDescription = null, tint = ArtaColors.Tertiary, modifier = Modifier.padding(vertical = 8.dp).size(22.dp))
                }
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(e.name, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(
                    eventWhenLabel(e.startsAt, e.endsAt),
                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = TABULAR),
                    color = ArtaColors.Muted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                val place = listOfNotNull(e.venue?.takeIf { it.isNotBlank() }, e.city?.takeIf { it.isNotBlank() }).joinToString(", ")
                if (place.isNotBlank()) {
                    Text(place, style = MaterialTheme.typography.bodySmall, color = ArtaColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                e.artist?.takeIf { it.isNotBlank() && it != e.name }?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = ArtaColors.Tertiary, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
            eventStatusLabel(e.status)?.let {
                Spacer(Modifier.width(8.dp))
                Pill(it, if (e.status == "CANCELLED") ArtaColors.Danger else ArtaColors.Muted)
            }
        }
    }
}

private val WEEKDAYS = listOf("L", "M", "M", "J", "V", "S", "D")

@Composable
private fun MonthView(
    events: List<EventSummaryDto>,
    notes: List<CalendarNoteDto>,
    month: YearMonth,
    selected: LocalDate,
    error: String?,
    onRetry: () -> Unit,
    onMonth: (YearMonth) -> Unit,
    onSelect: (LocalDate) -> Unit,
    onOpen: (EventSummaryDto) -> Unit,
) {
    val today = LocalDate.now()
    val notesByDay = remember(notes) { notes.groupBy { it.date } }
    val dayEvents = remember(events, selected) { events.filter { it.occursOn(selected) }.sortedBy { it.startsAt ?: "" } }
    val dayNotes = notesByDay[selected.toString()].orEmpty()

    val haptics = rememberHaptics()
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = bottomInset())) {
        error?.let { msg -> item { InlineError(msg, onRetry) } }
        item {
            Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { onMonth(month.minusMonths(1)) }) { Icon(Icons.Default.ChevronLeft, contentDescription = "Mes anterior") }
                Text(
                    monthYearLabel(month.atDay(1)),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.weight(1f),
                )
                IconButton(onClick = { onMonth(month.plusMonths(1)) }) { Icon(Icons.Default.ChevronRight, contentDescription = "Mes siguiente") }
            }
            if (month != YearMonth.now()) {
                TextButton(
                    onClick = { onMonth(YearMonth.now()); onSelect(today) },
                    modifier = Modifier.padding(horizontal = 8.dp),
                ) { Text("Hoy") }
            }
        }
        item {
            Column(Modifier.padding(horizontal = 12.dp)) {
                Row(Modifier.fillMaxWidth()) {
                    WEEKDAYS.forEach {
                        Text(
                            it,
                            modifier = Modifier.weight(1f),
                            textAlign = TextAlign.Center,
                            style = MaterialTheme.typography.labelSmall,
                            color = ArtaColors.Muted,
                        )
                    }
                }
                Spacer(Modifier.height(4.dp))
                val first = month.atDay(1)
                val offset = first.dayOfWeek.value - 1
                val cells = offset + month.lengthOfMonth()
                val rows = (cells + 6) / 7
                for (r in 0 until rows) {
                    Row(Modifier.fillMaxWidth()) {
                        for (c in 0 until 7) {
                            val index = r * 7 + c - offset
                            if (index < 0 || index >= month.lengthOfMonth()) {
                                Spacer(Modifier.weight(1f).aspectRatio(1f))
                            } else {
                                val day = month.atDay(index + 1)
                                DayCell(
                                    day = day,
                                    isToday = day == today,
                                    isSelected = day == selected,
                                    hasEvents = events.any { it.occursOn(day) },
                                    hasNotes = notesByDay.containsKey(day.toString()),
                                    onClick = {
                                        if (day != selected) haptics.tick()
                                        onSelect(day)
                                    },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }
            }
        }
        item {
            val label = when (selected) {
                today -> "Hoy"
                today.plusDays(1) -> "Mañana"
                else -> shortDate(selected)
            }
            SectionTitle(label, count = (dayEvents.size + dayNotes.size).takeIf { it > 0 })
        }
        if (dayEvents.isEmpty() && dayNotes.isEmpty()) {
            item { Text("Nada en este día.", color = ArtaColors.Muted, modifier = Modifier.padding(horizontal = 20.dp)) }
        }
        items(dayEvents, key = { "e-${it.id}" }) { e -> EventRow(e, onClick = { onOpen(e) }, modifier = Modifier.animateItem()) }
        items(dayNotes, key = { "n-${it.id}" }) { n ->
            ModuleCard(Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) {
                Text(n.text)
                Text(
                    listOfNotNull("Nota del equipo", n.updatedBy?.fullName ?: n.createdBy?.fullName).joinToString(" · "),
                    style = MaterialTheme.typography.labelSmall,
                    color = ArtaColors.Muted,
                )
            }
        }
    }
}

@Composable
private fun DayCell(
    day: LocalDate,
    isToday: Boolean,
    isSelected: Boolean,
    hasEvents: Boolean,
    hasNotes: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val shape = LocalArtaTokens.current.itemShape
    Box(
        modifier
            .aspectRatio(1f)
            .padding(2.dp)
            .clip(shape)
            .background(if (isSelected) ArtaColors.GoldSoft else Color.Transparent, shape)
            .then(if (isToday) Modifier.border(1.dp, ArtaColors.Gold, shape) else Modifier)
            .clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                day.dayOfMonth.toString(),
                fontWeight = if (isToday || isSelected) FontWeight.Bold else FontWeight.Normal,
                color = if (isSelected) ArtaColors.Gold else ArtaColors.Text,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(3.dp), modifier = Modifier.height(6.dp)) {
                if (hasEvents) Dot(ArtaColors.Gold)
                if (hasNotes) Dot(ArtaColors.Read)
            }
        }
    }
}
