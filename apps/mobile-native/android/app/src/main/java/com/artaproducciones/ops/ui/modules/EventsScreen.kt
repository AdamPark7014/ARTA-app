package com.artaproducciones.ops.ui.modules

import com.artaproducciones.ops.ui.common.daysUntil
import com.artaproducciones.ops.ui.common.todayInArta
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.ChevronLeft
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.EventAvailable
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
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
import androidx.compose.ui.unit.dp
import com.artaproducciones.ops.data.api.CalendarNoteDto
import com.artaproducciones.ops.data.api.EventSummaryDto
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.data.api.ModulesSession
import com.artaproducciones.ops.data.api.OverviewEventDto
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaFab
import com.artaproducciones.ops.ui.theme.ArtaIcons
import com.artaproducciones.ops.ui.theme.ArtaFilterChip
import com.artaproducciones.ops.ui.theme.ArtaSearchBar
import com.artaproducciones.ops.ui.theme.ArtaSectionLabel
import com.artaproducciones.ops.ui.theme.ArtaTopBar
import com.artaproducciones.ops.ui.theme.ChipRow
import com.artaproducciones.ops.ui.theme.FlatCard
import com.artaproducciones.ops.ui.theme.LocalActiveEntity
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.TextButton
import com.artaproducciones.ops.ui.theme.asText
import com.artaproducciones.ops.ui.theme.fadingEdges
import com.artaproducciones.ops.ui.theme.skeleton
import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit

/** Los tres filtros de la maqueta: Próximos, Pasados, Todos (la web dice «Actuales»). */
private enum class EventSegment(val label: String) { ACTIVE("Próximos"), PAST("Pasados"), ALL("Todos") }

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

/**
 * El subtítulo de la barra de Eventos: «4 eventos · el primero en 4 días». R9 (defecto 11): ya no repite «próximos» (el chip de
 * abajo es «Próximos» y la sección «Próximos 7 días»: cuatro veces la misma raíz en 500 px); cuenta eventos y dice cuándo es el
 * primero con las palabras de [inDaysLabel]. [firstInDays] son los días que faltan al primero (0 o menos: hoy, o ya empezó y sigue).
 */
internal fun eventsSubtitle(upcoming: Int, firstInDays: Long?): String {
    if (upcoming == 0) return "Sin eventos por venir"
    val count = if (upcoming == 1) "1 evento" else "$upcoming eventos"
    val days = firstInDays ?: return count
    val when_ = when {
        days <= 0L -> "hoy"
        days == 1L -> "mañana"
        else -> "en $days días"
    }
    return if (upcoming == 1) "$count · $when_" else "$count · el primero ${if (days <= 1L) "es " else ""}$when_"
}

/**
 * «Próximos 7 días» ([NEXT_DAYS_LABEL], la misma ventana que Tareas vía [inNextDays]): ya empezó y sigue, o empieza hoy o en los 6
 * días siguientes. El día 7 (sáb 12 dic si hoy es sáb 5) pasa a «Después».
 */
internal fun EventSummaryDto.isInNextDays(today: LocalDate): Boolean {
    val start = startDay() ?: return false
    val end = endDay() ?: start
    if (end.isBefore(today)) return false
    return inNextDays(daysUntil(start, today))
}

/**
 * Eventos con la barra superior de Material 3, chips con palomita (Próximos / Pasados / Todos), secciones «Próximos 7 días» y
 * «Después», póster en cada evento y el botón flotante «Nuevo evento» (revisión 05-12-2026, maqueta aprobada).
 */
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
    var overview by remember { mutableStateOf<Map<String, OverviewEventDto>>(emptyMap()) }
    var ordersByEvent by remember { mutableStateOf<Map<String, Int>>(emptyMap()) }
    var month by remember { mutableStateOf(YearMonth.now()) }
    var selected by remember { mutableStateOf(todayInArta()) }
    var notes by remember { mutableStateOf<List<CalendarNoteDto>>(emptyList()) }
    val today = todayInArta()
    val entity = LocalActiveEntity.current

    LoadEventPosters()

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
            if (ops != null) {
                // El avance de formatos es un complemento (como en la web): si falla, la lista ya está en pantalla.
                overview = runCatching { ModulesClient.api.overview(ops) }
                    .map { o -> (o.upcoming + o.eventHealth).associateBy { it.id } }
                    .getOrDefault(overview)
                // «1 orden por autorizar»: solo a quien autoriza en esta entidad (mismo candado que Aprobaciones).
                ordersByEvent = if (p.canAuthorizePoFor(ops)) {
                    runCatching {
                        ModulesClient.api.poAnalytics(ops).orders
                            .filter { poIsPending(it.status) && it.eventStatus !in CLOSED_EVENT }
                            .groupingBy { it.eventId }
                            .eachCount()
                    }.getOrDefault(ordersByEvent)
                } else {
                    emptyMap()
                }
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
    }
    // «4 eventos · el primero en 4 días»: cuenta sobre todos los eventos, no sobre lo filtrado.
    val upcomingCount = remember(events) { events.orEmpty().count { !it.isPast(today) } }
    val firstInDays = remember(events) {
        events.orEmpty().filter { !it.isPast(today) }.mapNotNull { it.startDay() }.minOrNull()?.let { daysUntil(it, today) }
    }
    val subtitle = if (events == null) null else eventsSubtitle(upcomingCount, firstInDays)
    val canCreate = perms?.let { it.opsEntity != null && it.has("event.create") } == true

    val listState = rememberLazyListState()
    val accent = ModuleTint.Eventos
    // R9 (defecto 4): el botón flotante solo con la lista ya cargada, como en Tareas (antes aparecía en la carga de Eventos y en las demás no).
    val fabVisible = canCreate && error == null && events != null

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().then(if (showBack) Modifier.statusBarsPadding() else Modifier)) {
            ArtaTopBar(
                title = "Eventos",
                subtitle = subtitle,
                onBack = if (showBack) ({ nav.back() }) else null,
                actions = {
                    if (!monthMode) {
                        IconButton(onClick = {
                            if (searchOpen || query.isNotBlank()) {
                                query = ""
                                searchOpen = false
                            } else {
                                searchOpen = true
                            }
                        }) {
                            if (searchOpen || query.isNotBlank()) Icon(Icons.Filled.Close, contentDescription = "Cerrar búsqueda")
                            else Icon(Icons.Filled.Search, contentDescription = "Buscar evento")
                        }
                    }
                    IconButton(onClick = { monthMode = !monthMode }) {
                        if (monthMode) Icon(Icons.AutoMirrored.Filled.List, contentDescription = "Ver lista")
                        else Icon(ArtaIcons.CalendarLine, contentDescription = "Ver calendario")
                    }
                },
            )
            if (!monthMode) {
                ChipRow(Modifier.padding(bottom = 4.dp)) {
                    items(EventSegment.entries.toList()) { s ->
                        ArtaFilterChip(s.label, selected = segment == s, color = accent, onClick = { segment = s })
                    }
                }
            }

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
                        "error" -> ErrorState(error.orEmpty(), onRetry = { tick++ }, accent = accent)
                        "loading" -> SkeletonCards(4, leading = { Box(Modifier.size(58.dp, 76.dp).skeleton(RoundedCornerShape(10.dp))) })
                        "month" -> MonthView(
                            events = events.orEmpty(),
                            notes = notes,
                            month = month,
                            selected = selected,
                            error = error,
                            formats = overview,
                            ordersByEvent = ordersByEvent,
                            showBack = showBack,
                            onRetry = { tick++ },
                            onMonth = { month = it },
                            onSelect = { selected = it },
                            onOpen = { nav.openEvent(it.id) },
                        )
                        else -> LazyColumn(
                            Modifier.fillMaxSize().fadingEdges(listState, start = 16.dp, end = 28.dp),
                            state = listState,
                            contentPadding = PaddingValues(bottom = bottomListPadding(showBack)),
                        ) {
                            if (searchOpen || query.isNotBlank()) {
                                item(key = "search") {
                                    ArtaSearchBar(
                                        value = query,
                                        onValueChange = { query = it },
                                        placeholder = "Buscar por evento, artista o recinto",
                                        color = accent,
                                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                                    )
                                }
                            }
                            error?.let { msg -> item(key = "error") { InlineError(msg) { tick++ } } }
                            if (visible.isEmpty()) {
                                item(key = "empty") {
                                    val who = if (entity.short == "Arta") "Arta" else "el Auditorio"
                                    // R9 (defecto 4): con el botón flotante a la vista no se repite el mismo botón en el vacío.
                                    val create = if (canCreate && !fabVisible) ("Nuevo evento" to { nav.openWeb("/events/new", "Nuevo evento") }) else null
                                    when {
                                        query.isNotBlank() -> EmptyState(
                                            "Nada con esa búsqueda",
                                            "Prueba con el nombre del artista o del recinto.",
                                            actionLabel = "Borrar búsqueda",
                                            onAction = { query = "" },
                                            icon = Icons.Filled.Search,
                                        )
                                        segment == EventSegment.PAST -> EmptyState(
                                            "Aún no hay eventos pasados",
                                            "Los eventos aparecen aquí al terminar o al cancelarse.",
                                            actionLabel = "Ver próximos",
                                            onAction = { segment = EventSegment.ACTIVE },
                                            icon = Icons.Outlined.EventAvailable,
                                        )
                                        else -> EmptyState(
                                            "Aún no hay eventos en $who",
                                            "Cada evento reúne sus formatos, órdenes de compra, campaña y tareas.",
                                            actionLabel = create?.first,
                                            onAction = create?.second,
                                            icon = Icons.Outlined.EventAvailable,
                                        )
                                    }
                                }
                            }
                            val open: (EventSummaryDto) -> Unit = { nav.openEvent(it.id) }
                            val upcoming = visible.filter { !it.isPast(today) }.sortedBy { it.startsAt ?: "9999" }
                            val past = visible.filter { it.isPast(today) }.sortedByDescending { it.startsAt ?: "" }
                            if (segment != EventSegment.PAST && upcoming.isNotEmpty()) {
                                val week = upcoming.filter { it.isInNextDays(today) }
                                val later = upcoming.filter { !it.isInNextDays(today) }
                                if (week.isNotEmpty()) {
                                    item(key = "h-week") { ArtaSectionLabel(NEXT_DAYS_LABEL) }
                                    item(key = "g-week") { EventsGroupCard(week, overview, ordersByEvent, showFormats = true, onOpen = open) }
                                }
                                if (later.isNotEmpty()) {
                                    item(key = "h-later") { ArtaSectionLabel("Después") }
                                    item(key = "g-later") { EventsGroupCard(later, overview, ordersByEvent, showFormats = true, onOpen = open) }
                                }
                            }
                            if (segment != EventSegment.ACTIVE && past.isNotEmpty()) {
                                val cancelled = past.filter { it.status == "CANCELLED" }
                                val done = past.filter { it.status != "CANCELLED" }
                                if (done.isNotEmpty()) {
                                    item(key = "h-past") { ArtaSectionLabel("Pasados") }
                                    item(key = "g-past") { EventsGroupCard(done, overview, ordersByEvent, showFormats = false, onOpen = open) }
                                }
                                if (cancelled.isNotEmpty()) {
                                    item(key = "h-cancelled") { ArtaSectionLabel("Cancelados") }
                                    item(key = "g-cancelled") { EventsGroupCard(cancelled, overview, ordersByEvent, showFormats = false, onOpen = open) }
                                }
                            }
                        }
                    }
                }
            }
        }

        // «Nuevo evento»: abre el alta que ya existía (la web, `/events/new`), ahora como botón flotante del módulo.
        if (fabVisible) {
            val atTop by remember { derivedStateOf { listState.firstVisibleItemIndex == 0 } }
            ArtaFab(
                label = "Nuevo evento",
                color = accent,
                expanded = atTop || monthMode,
                onClick = { nav.openWeb("/events/new", "Nuevo evento") },
                modifier = Modifier.align(Alignment.BottomEnd).padding(end = 16.dp, bottom = if (showBack) bottomInset(16.dp) else 16.dp),
            )
        }
    }
}

/** Margen inferior de la lista: deja pasar el botón flotante (y la barra de gestos en las pantallas sin barra de pestañas). */
@Composable
private fun bottomListPadding(showBack: Boolean) = if (showBack) bottomInset(96.dp) else 96.dp

private val WEEKDAYS_INITIAL = listOf("L", "M", "M", "J", "V", "S", "D")

@Composable
private fun MonthView(
    events: List<EventSummaryDto>,
    notes: List<CalendarNoteDto>,
    month: YearMonth,
    selected: LocalDate,
    error: String?,
    formats: Map<String, OverviewEventDto>,
    ordersByEvent: Map<String, Int>,
    showBack: Boolean,
    onRetry: () -> Unit,
    onMonth: (YearMonth) -> Unit,
    onSelect: (LocalDate) -> Unit,
    onOpen: (EventSummaryDto) -> Unit,
) {
    val today = todayInArta()
    val notesByDay = remember(notes) { notes.groupBy { it.date } }
    val dayEvents = remember(events, selected) { events.filter { it.occursOn(selected) }.sortedBy { it.startsAt ?: "" } }
    val dayNotes = notesByDay[selected.toString()].orEmpty()

    val haptics = rememberHaptics()
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = bottomListPadding(showBack))) {
        error?.let { msg -> item { InlineError(msg, onRetry) } }
        item {
            Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { onMonth(month.minusMonths(1)) }) { Icon(Icons.Filled.ChevronLeft, contentDescription = "Mes anterior") }
                Text(
                    monthYearLabel(month.atDay(1)),
                    style = MaterialTheme.typography.titleMedium,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.weight(1f),
                )
                IconButton(onClick = { onMonth(month.plusMonths(1)) }) { Icon(Icons.Filled.ChevronRight, contentDescription = "Mes siguiente") }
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
                    WEEKDAYS_INITIAL.forEach {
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
            ArtaSectionLabel(label)
        }
        if (dayEvents.isEmpty() && dayNotes.isEmpty()) {
            item { Text("Nada en este día.", color = ArtaColors.Muted, modifier = Modifier.padding(horizontal = 20.dp)) }
        }
        if (dayEvents.isNotEmpty()) {
            item(key = "day-events") { EventsGroupCard(dayEvents, formats, ordersByEvent, showFormats = true, onOpen = onOpen) }
        }
        items(dayNotes, key = { "n-${it.id}" }) { n ->
            Box(Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) {
                FlatCard {
                    Column(Modifier.padding(14.dp)) {
                        Text(n.text, color = ArtaColors.Text)
                        Text(
                            listOfNotNull("Nota del equipo", n.updatedBy?.fullName ?: n.createdBy?.fullName).joinToString(" · "),
                            style = MaterialTheme.typography.labelSmall,
                            color = ArtaColors.Muted,
                        )
                    }
                }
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
    val accent = ModuleTint.Eventos
    Box(
        modifier
            .aspectRatio(1f)
            .padding(2.dp)
            .clip(shape)
            .background(if (isSelected) accent.copy(alpha = 0.16f) else Color.Transparent, shape)
            .then(if (isToday) Modifier.border(1.dp, accent.asText(), shape) else Modifier)
            .clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                day.dayOfMonth.toString(),
                fontWeight = if (isToday || isSelected) FontWeight.Bold else FontWeight.Normal,
                color = if (isSelected) accent.asText() else ArtaColors.Text,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(3.dp), modifier = Modifier.height(6.dp)) {
                if (hasEvents) Dot(accent)
                if (hasNotes) Dot(ArtaColors.Read)
            }
        }
    }
}

/**
 * Tarjeta de evento de una sola línea para las listas de otras pantallas (el calendario del hub, etc.): conserva la firma
 * de antes. En las pestañas se usa [EventCardRow] con póster.
 */
@Composable
internal fun EventRow(e: EventSummaryDto, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Box(modifier.padding(horizontal = 16.dp, vertical = 4.dp)) {
        FlatCard {
            EventCardRow(e = e, formats = null, ordersToAuthorize = 0, onClick = onClick)
        }
    }
}
