package com.artaproducciones.ops.ui.modules

import com.artaproducciones.ops.ui.common.todayInArta
import com.artaproducciones.ops.ui.theme.ConceptIcon
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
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
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import com.artaproducciones.ops.ui.theme.ChipRow
import com.artaproducciones.ops.ui.theme.SearchField
import com.artaproducciones.ops.ui.theme.fadingEdges
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.artaproducciones.ops.data.ActiveEntity
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.data.api.ModulesSession
import com.artaproducciones.ops.data.api.TaskDto
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.LocalActiveEntity
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.ArtaFab
import com.artaproducciones.ops.ui.theme.ArtaFilterChip
import com.artaproducciones.ops.ui.theme.ArtaSearchBar
import com.artaproducciones.ops.ui.theme.ArtaTopBar
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.skeleton
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import com.artaproducciones.ops.ui.theme.artaFilterChipBorder
import com.artaproducciones.ops.ui.theme.artaFilterChipColors
import java.time.LocalDate

internal enum class TaskView(val label: String, val key: String) {
    MINE("Mías", "mine"),
    REQUESTED("Las que pedí", "requested"),
    TEAM("Todas", "team"),
    ;

    companion object {
        /** `?vista=` de la web (`VISTA_PARAM` en `tasks/page.tsx`); lo desconocido no cambia la vista. */
        fun fromKey(key: String?): TaskView? = when (key?.trim()?.lowercase()) {
            "mias" -> MINE
            "pedidas" -> REQUESTED
            "equipo" -> TEAM
            else -> null
        }
    }
}

internal enum class StatusFilter(val label: String) {
    OPEN("Pendientes"),
    OVERDUE("Vencidas"),
    REVIEW("Por aprobar"),
    BLOCKED("Bloqueadas"),
    DONE("Hechas"),
    ALL("Todas"),
    ;

    companion object {
        /** `?filtro=` de la web (`FILTRO_PARAM` en `tasks/page.tsx`); lo desconocido no cambia el filtro. */
        fun fromKey(key: String?): StatusFilter? = when (key?.trim()?.lowercase()) {
            "vencidas" -> OVERDUE
            "abiertas" -> OPEN
            "todas" -> ALL
            "bloqueadas" -> BLOCKED
            "hechas" -> DONE
            else -> null
        }
    }
}

/**
 * Lo que pide quien manda a la pestaña Tareas (la cifra «Vencen hoy» de Inicio, una liga
 * `/tasks?filtro=vencidas&vista=equipo`, `/tasks/new`): la pestaña lo aplica en cuanto se ve y lo borra.
 * Las llaves son las de la web, así la misma liga abre lo mismo en el panel y en la app.
 */
object TasksLaunch {
    internal class Request(val filter: StatusFilter?, val view: TaskView?, val compose: Boolean)

    internal var pending: Request? by mutableStateOf(null)
        private set

    fun request(filter: String? = null, view: String? = null, compose: Boolean = false) {
        pending = Request(StatusFilter.fromKey(filter), TaskView.fromKey(view), compose)
    }

    internal fun consume() {
        pending = null
    }
}

private fun StatusFilter.matches(t: TaskDto, today: LocalDate): Boolean = when (this) {
    StatusFilter.OPEN -> t.status != "DONE"
    StatusFilter.OVERDUE -> t.isOverdue(today)
    StatusFilter.REVIEW -> t.status == "PENDING_APPROVAL"
    StatusFilter.BLOCKED -> t.status == "BLOCKED"
    StatusFilter.DONE -> t.status == "DONE"
    StatusFilter.ALL -> true
}

/** Busca en lo mismo que la web: título, área, detalle, responsables y evento. */
internal fun TaskDto.matchesQuery(q: String): Boolean {
    val n = q.trim().lowercase()
    if (n.isEmpty()) return true
    return title.lowercase().contains(n) ||
        module.orEmpty().lowercase().contains(n) ||
        detail.orEmpty().lowercase().contains(n) ||
        event?.name.orEmpty().lowercase().contains(n) ||
        assigneePeople().any { it.fullName.lowercase().contains(n) }
}

internal fun groupByDue(tasks: List<TaskDto>, today: LocalDate): List<Pair<DueBucket, List<TaskDto>>> =
    tasks.groupBy { it.bucket(today) }
        .toSortedMap(compareBy { it.ordinal })
        .map { (bucket, list) -> bucket to list.sortedBy { it.dueAt ?: "9999" } }

/**
 * Los chips de la maqueta (Android): Mías · Las que pedí · Todas (solo quien ve al equipo) · Vencidas · Por aprobar ·
 * Bloqueadas · Hechas. Cada uno fija la vista y el filtro de siempre ([TaskView] y [StatusFilter]); «Todos los
 * estados» ya no tiene chip (queda para las ligas `?filtro=todas`, que muestran la vista elegida con «Mías» marcado).
 */
private enum class TaskChip(val label: String) {
    MINE("Mías"),
    REQUESTED("Las que pedí"),
    TEAM("Todas"),
    OVERDUE("Vencidas"),
    REVIEW("Por aprobar"),
    BLOCKED("Bloqueadas"),
    DONE("Hechas"),
}

private fun TaskChip.isSelected(view: TaskView, filter: StatusFilter): Boolean {
    val openLike = filter == StatusFilter.OPEN || filter == StatusFilter.ALL
    return when (this) {
        TaskChip.MINE -> view == TaskView.MINE && openLike
        TaskChip.REQUESTED -> view == TaskView.REQUESTED && openLike
        TaskChip.TEAM -> view == TaskView.TEAM && openLike
        TaskChip.OVERDUE -> filter == StatusFilter.OVERDUE
        TaskChip.REVIEW -> filter == StatusFilter.REVIEW
        TaskChip.BLOCKED -> filter == StatusFilter.BLOCKED
        TaskChip.DONE -> filter == StatusFilter.DONE
    }
}

/**
 * Tareas con la barra superior de Material 3, chips con palomita, secciones «Hoy» / «Esta semana», estado en palabras y
 * el botón flotante «Nueva tarea» (revisión 05-12-2026, maqueta aprobada).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TasksScreen(nav: ModuleNav) {
    var perms by remember { mutableStateOf(ModulesStore.perms) }
    var view by rememberSaveable { mutableStateOf(TaskView.MINE) }
    var filter by rememberSaveable { mutableStateOf(StatusFilter.OPEN) }
    var query by rememberSaveable { mutableStateOf("") }
    var searchOpen by rememberSaveable { mutableStateOf(false) }
    var rows by remember { mutableStateOf(ModulesStore.taskLists[view.key]) }
    var shownView by remember { mutableStateOf(view) }
    var refreshing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var creating by remember { mutableStateOf(false) }
    val today = todayInArta()
    val entity = LocalActiveEntity.current

    LaunchedEffect(Unit) {
        runCatching { ModulesSession.me() }.onSuccess { me -> perms = ModulesPerms(me).also { ModulesStore.perms = it } }
    }

    // Lo que pidió quien abrió la pestaña (Inicio o una liga): se aplica una vez y se olvida. «Todas» espera a
    // conocer los permisos (en frío, desde un push, llegan después que la liga); si de verdad no puede verlas,
    // cae en las mías, como hace la web.
    val launch = TasksLaunch.pending
    LaunchedEffect(launch, perms) {
        val req = launch ?: return@LaunchedEffect
        val p = perms
        if (req.view == TaskView.TEAM && p == null) return@LaunchedEffect
        req.filter?.let { filter = it }
        req.view?.let { view = if (it == TaskView.TEAM && p?.canSeeTeamTasks != true) TaskView.MINE else it }
        if (req.compose && p?.canCreateTasks != false) creating = true
        TasksLaunch.consume()
    }

    var shownEntity by remember { mutableStateOf(entity) }

    LaunchedEffect(view, tick, entity) {
        if (shownView != view || shownEntity != entity) {
            rows = ModulesStore.taskLists[view.key]
            shownView = view
            shownEntity = entity
        }
        try {
            val active = ActiveEntity.param
            val list = when (view) {
                TaskView.MINE -> ModulesClient.api.myTasks(active)
                TaskView.REQUESTED -> ModulesClient.api.requestedTasks(active)
                TaskView.TEAM -> ModulesClient.api.workload(entity = active)
            }
            ModulesStore.taskLists[view.key] = list
            rows = list
            error = null
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.userMessage()
        } finally {
            refreshing = false
        }
    }

    val chips = remember(perms) { TaskChip.entries.filter { it != TaskChip.TEAM || perms?.canSeeTeamTasks == true } }
    val groups = remember(rows, filter, query) {
        groupByDue(rows.orEmpty().filter { filter.matches(it, today) && it.matchesQuery(query) }, today)
    }
    val overdueCount = remember(rows) { rows.orEmpty().count { it.isOverdue(today) } }
    val reviewCount = remember(rows) { rows.orEmpty().count { it.status == "PENDING_APPROVAL" } }
    // «4 abiertas · 1 vence hoy»: sobre la vista elegida, sin filtrar.
    val subtitle = rows?.let { list ->
        val open = list.count { it.status != "DONE" }
        val dueToday = list.count { it.status != "DONE" && it.bucket(today) == DueBucket.TODAY }
        when {
            open == 0 -> "Sin tareas abiertas"
            else -> listOfNotNull(
                if (open == 1) "1 abierta" else "$open abiertas",
                when {
                    overdueCount > 0 -> if (overdueCount == 1) "1 vencida" else "$overdueCount vencidas"
                    dueToday > 0 -> if (dueToday == 1) "1 vence hoy" else "$dueToday vencen hoy"
                    else -> null
                },
            ).joinToString(" · ")
        }
    }
    val canCreate = perms?.canCreateTasks != false
    val listState = rememberLazyListState()
    // El botón se encoge al bajar: deja ver lo último de la lista.
    val atTop by remember { derivedStateOf { listState.firstVisibleItemIndex == 0 } }
    val accent = ModuleTint.Tareas
    // R9 (defecto 4): el botón flotante «Nueva tarea» solo con la lista cargada y sin error; el vacío no lo repite.
    val fabVisible = canCreate && error == null && rows != null
    // Mostrar al lado de cada tarea quién la tiene solo cuando no son las mías.
    val showAssignee = view != TaskView.MINE

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            ArtaTopBar(
                title = "Tareas",
                subtitle = subtitle,
                actions = {
                    IconButton(onClick = {
                        if (searchOpen || query.isNotBlank()) {
                            query = ""
                            searchOpen = false
                        } else {
                            searchOpen = true
                        }
                    }) {
                        if (searchOpen || query.isNotBlank()) Icon(Icons.Default.Close, contentDescription = "Cerrar búsqueda")
                        else Icon(Icons.Default.Search, contentDescription = "Buscar tarea o persona")
                    }
                },
            )
            ChipRow(Modifier.padding(bottom = 4.dp)) {
                items(chips) { chip ->
                    val label = when {
                        chip == TaskChip.OVERDUE && overdueCount > 0 -> "${chip.label} $overdueCount"
                        chip == TaskChip.REVIEW && reviewCount > 0 -> "${chip.label} $reviewCount"
                        else -> chip.label
                    }
                    ArtaFilterChip(
                        label = label,
                        selected = chip.isSelected(view, filter),
                        color = accent,
                        onClick = {
                            when (chip) {
                                TaskChip.MINE -> { view = TaskView.MINE; filter = StatusFilter.OPEN }
                                TaskChip.REQUESTED -> { view = TaskView.REQUESTED; filter = StatusFilter.OPEN }
                                TaskChip.TEAM -> { view = TaskView.TEAM; filter = StatusFilter.OPEN }
                                TaskChip.OVERDUE -> filter = StatusFilter.OVERDUE
                                TaskChip.REVIEW -> filter = StatusFilter.REVIEW
                                TaskChip.BLOCKED -> filter = StatusFilter.BLOCKED
                                TaskChip.DONE -> filter = StatusFilter.DONE
                            }
                        },
                    )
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
                PhaseSwap(listPhase(rows != null, error)) { phase ->
                    when (phase) {
                        ListPhase.Error -> ErrorState(error.orEmpty(), onRetry = { tick++ }, accent = accent)
                        ListPhase.Loading -> SkeletonCards(4, leading = { Box(Modifier.size(24.dp).skeleton(CircleShape)) })
                        ListPhase.Ready -> LazyColumn(
                            Modifier.fillMaxSize().fadingEdges(listState, start = 16.dp, end = 28.dp),
                            state = listState,
                            contentPadding = PaddingValues(top = 0.dp, bottom = 104.dp),
                        ) {
                            if (searchOpen || query.isNotBlank()) {
                                item(key = "search") {
                                    ArtaSearchBar(
                                        value = query,
                                        onValueChange = { query = it },
                                        placeholder = "Buscar tarea o persona",
                                        color = accent,
                                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                                    )
                                }
                            }
                            error?.let { msg -> item(key = "error") { InlineError(msg) { tick++ } } }
                            if (groups.isEmpty()) {
                                item(key = "empty") {
                                    val filtered = query.isNotBlank() || (filter != StatusFilter.OPEN && filter != StatusFilter.ALL)
                                    // R9 (defecto 4): con el botón flotante a la vista no se repite el mismo botón en el vacío.
                                    val create = if (canCreate && !fabVisible) ("Nueva tarea" to { creating = true }) else null
                                    when {
                                        filtered -> EmptyState(
                                            "Nada coincide",
                                            "Prueba con otra búsqueda o filtro.",
                                            actionLabel = "Limpiar filtros",
                                            onAction = {
                                                query = ""
                                                filter = StatusFilter.OPEN
                                            },
                                            icon = Icons.Default.Search,
                                        )
                                        view == TaskView.MINE -> EmptyState("No tienes tareas pendientes", "Cuando alguien te asigne algo aparecerá aquí.", actionLabel = create?.first, onAction = create?.second, icon = ConceptIcon.Tarea)
                                        view == TaskView.REQUESTED -> EmptyState("No has pedido tareas", "Crea una con «Nueva tarea» y asígnala a una o varias personas.", actionLabel = create?.first, onAction = create?.second, icon = ConceptIcon.Tarea)
                                        else -> EmptyState("Sin tareas pendientes", "El equipo está al día.", icon = ConceptIcon.Tarea)
                                    }
                                }
                            }
                            // Cada grupo con su rótulo («Hoy», «Esta semana») y sus tareas en una tarjeta blanca.
                            groups.forEach { (bucket, tasks) ->
                                item(key = "g-${bucket.name}") {
                                    TaskGroupBlock(
                                        bucket = bucket,
                                        tasks = tasks,
                                        today = today,
                                        showAssignee = showAssignee,
                                        canReview = { t -> perms?.canReviewTask(t) == true },
                                        modifier = Modifier.animateItem(),
                                        onOpen = { nav.openTask(it.id) },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        if (fabVisible) {
            ArtaFab(
                label = "Nueva tarea",
                color = accent,
                expanded = atTop,
                onClick = { creating = true },
                modifier = Modifier.align(Alignment.BottomEnd).padding(end = 16.dp, bottom = 16.dp),
            )
        }
    }

    if (creating) {
        TaskFormSheet(
            onDismiss = { creating = false },
            onSaved = {
                creating = false
                ModulesStore.taskLists.clear()
                tick++
            },
        )
    }
}

/** Fila de tarea compartida por Tareas, Inicio y el evento. */
@Composable
internal fun TaskRow(
    task: TaskDto,
    showAssignees: Boolean,
    onClick: () -> Unit,
    today: LocalDate = todayInArta(),
    showEvent: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val overdue = task.isOverdue(today)
    ModuleCard(modifier.padding(horizontal = 16.dp, vertical = 4.dp), onClick = onClick) {
        Row(verticalAlignment = Alignment.Top) {
            Text(
                task.title,
                fontWeight = FontWeight.SemiBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Spacer(Modifier.width(8.dp))
            Pill(taskStatusLabel(task), taskStatusColor(task.status))
        }
        // Vencimiento y evento en un solo texto que puede pasar al segundo renglón (no se corta).
        val dueColor = when {
            overdue -> ArtaColors.Danger
            task.bucket(today) == DueBucket.TODAY -> ArtaColors.Gold
            else -> ArtaColors.Muted
        }
        val showDue = task.status != "DONE" && task.dueAt != null
        val eventName = task.event?.name?.takeIf { showEvent && it.isNotBlank() }
        if (showDue || eventName != null) {
            Spacer(Modifier.height(4.dp))
            Text(
                buildAnnotatedString {
                    if (showDue) {
                        withStyle(SpanStyle(color = dueColor, fontWeight = if (overdue) FontWeight.SemiBold else FontWeight.Normal)) {
                            append(dueLabel(task.dueAt, today))
                        }
                        if (eventName != null) append("  ·  ")
                    }
                    eventName?.let { append(it) }
                },
                style = MaterialTheme.typography.bodySmall,
                color = ArtaColors.Muted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        val people = task.assigneePeople()
        val who = if (showAssignees) {
            if (people.isEmpty()) "Sin asignar" else "Para: " + people.joinToString(", ") { firstName(it.fullName) }
        } else {
            task.createdBy?.takeIf { it.id.isNotEmpty() && task.needsApproval() }?.let { "Pidió: ${it.fullName}" }
        }
        who?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = ArtaColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis) }
        task.rejectionNote?.takeIf { it.isNotBlank() && task.status != "DONE" }?.let {
            Text("Corrección: $it", style = MaterialTheme.typography.bodySmall, color = ArtaColors.Danger, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}
