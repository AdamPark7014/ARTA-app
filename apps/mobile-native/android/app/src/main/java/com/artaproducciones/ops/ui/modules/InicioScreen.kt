package com.artaproducciones.ops.ui.modules

import com.artaproducciones.ops.ui.common.dateLong
import com.artaproducciones.ops.ui.common.todayInArta
import com.artaproducciones.ops.ui.common.nowInArta
import com.artaproducciones.ops.ui.common.ArtaZone
import com.artaproducciones.ops.ui.common.fixedSp
import com.artaproducciones.ops.ui.more.LauncherGrid
import com.artaproducciones.ops.ui.more.inicioLauncherFor

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.lazy.rememberLazyListState
import com.artaproducciones.ops.ui.cartelera.CarteleraStrip
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.fadingEdges
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.material3.IconButton
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Badge
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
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
import com.artaproducciones.ops.data.ActiveEntity
import com.artaproducciones.ops.data.NoticeFeed
import com.artaproducciones.ops.data.NoticeKinds
import com.artaproducciones.ops.data.api.ApiClient
import com.artaproducciones.ops.data.BizEntity
import com.artaproducciones.ops.data.api.AdvanceDto
import com.artaproducciones.ops.data.api.EventSummaryDto
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.data.api.OverviewDto
import com.artaproducciones.ops.data.api.ModulesSession
import com.artaproducciones.ops.data.api.TaskDto
import com.artaproducciones.ops.data.api.UserDto
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaTopBar
import com.artaproducciones.ops.ui.theme.ArtaType
import com.artaproducciones.ops.ui.theme.BrandMark
import com.artaproducciones.ops.ui.theme.FlatCard
import com.artaproducciones.ops.ui.theme.LocalActiveEntity
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.skeleton
import androidx.compose.foundation.shape.RoundedCornerShape
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

private val HM = DateTimeFormatter.ofPattern("HH:mm", ES_MX)

internal class InicioData(
    val myTasks: List<TaskDto>?,
    val approvals: ApprovalsData?,
    val events: List<EventSummaryDto>?,
    val firstError: String?,
    /** El resumen del Inicio web (`analytics/overview`); null sin operación de eventos o si falló. */
    val overview: OverviewDto? = null,
    /**
     * R6 (defecto 3): cuántos avisos «Por atender» hay (la misma cuenta del chip de Avisos, [NoticeKinds.waitingCount]). Es la
     * única cifra de «N cosas esperan tu decisión» y de «Ver todo (N)»; null si no se pudo leer (entonces se cuentan las filas).
     */
    val noticeWaiting: Int? = null,
)

/**
 * Inicio (maqueta de Android aprobada, revisión 05-12-2026): barra superior con la marca, el cambio de entidad y la
 * campana; saludo con «N cosas esperan tu decisión»; «Te toca a ti» con cada pendiente y sus botones; el evento que sigue
 * con su póster y, abajo, solo los módulos que no están en la barra inferior. Todo sale de lo que ya se carga aquí; nada
 * nuevo del API.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InicioScreen(user: UserDto, nav: ModuleNav, noticeUnread: Int = 0, openNotices: () -> Unit = {}, @Suppress("UNUSED_PARAMETER") chatUnread: Int = 0) {
    // Lo último cargado se ve de inmediato al volver y se actualiza por detrás, sin esqueleto.
    var perms by remember { mutableStateOf(ModulesStore.perms) }
    var data by remember { mutableStateOf(ModulesStore.inicio) }
    var refreshing by remember { mutableStateOf(false) }
    var tick by remember { mutableIntStateOf(0) }
    val today = todayInArta()
    val entity = LocalActiveEntity.current
    var dataEntity by remember { mutableStateOf(entity) }

    LaunchedEffect(user.id, tick, entity) {
        // Lo cargado era de la otra entidad: esqueleto en vez de mezclarlo con lo nuevo.
        if (dataEntity != entity) {
            data = null
            dataEntity = entity
        }
        try {
            val p = ModulesPerms(ModulesSession.me(expectedId = user.id))
            perms = p
            ModulesStore.perms = p
            val active = ActiveEntity.param
            val ops = p.opsEntity
            data = coroutineScope {
                val tasks = async { runCatching { ModulesClient.api.myTasks(active) } }
                val approvals = async { runCatching { loadApprovals(p) } }
                val events = async {
                    runCatching {
                        if (ops == null) emptyList() else ModulesClient.api.events(entity = ops, scope = "active")
                    }
                }
                val overview = async { runCatching { if (ops == null) null else ModulesClient.api.overview(ops) } }
                // Los avisos sin leer: de aquí sale la cifra única de pendientes (la misma de Avisos › Por atender).
                val notices = async { runCatching { ApiClient.api.notifications(take = NoticeKinds.PAGE_SIZE, entity = active, unread = "1") } }
                val t = tasks.await()
                val a = approvals.await()
                val e = events.await()
                val o = overview.await()
                val n = notices.await()
                n.getOrNull()?.let { page -> ModulesStore.noticeFeeds[true] = NoticeFeed().withFirstPage(page, NoticeKinds.PAGE_SIZE) }
                t.getOrNull()?.let { ModulesStore.taskLists["mine"] = it }
                InicioData(
                    myTasks = t.getOrNull() ?: data?.myTasks,
                    approvals = a.getOrNull() ?: data?.approvals,
                    events = e.getOrNull() ?: data?.events,
                    firstError = listOf(t, a, e).firstNotNullOfOrNull { it.exceptionOrNull() }?.userMessage(),
                    overview = o.getOrNull() ?: data?.overview,
                    noticeWaiting = n.getOrNull()?.let { NoticeKinds.waitingCount(it) } ?: data?.noticeWaiting,
                )
            }
            ModulesStore.inicio = data
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            data = InicioData(data?.myTasks, data?.approvals, data?.events, e.userMessage(), data?.overview, data?.noticeWaiting)
        } finally {
            refreshing = false
        }
    }

    val p = perms
    val d = data
    val hasContent = d != null && (d.myTasks != null || d.events != null || d.approvals != null)
    val now = nowInArta()
    // Lo que espera tu decisión, en filas por elemento (más los renglones agregados del resumen web que no cubren).
    val turnRows = if (p != null && d != null) turnRowsOf(d.approvals, p, d.myTasks, today, nav) else emptyList()
    val extraTurns = if (p != null && d != null) extraTurnsOf(d.overview, p, hasMyOverdue = turnRows.any { it.key.startsWith("task-") && it.tag?.second == com.artaproducciones.ops.ui.theme.TagTone.Late }, nav = nav) else emptyList()
    // Una sola cifra: la de Avisos › Por atender; si no hay avisos a la mano, las filas de la tarjeta.
    val waiting = d?.noticeWaiting ?: (turnRows.size + extraTurns.size)

    Column(Modifier.fillMaxSize()) {
        ArtaTopBar(
            title = "arta",
            titleContent = { BrandMark(entity) },
            actions = {
                // Como la maqueta: lupa y campana a la derecha. La lupa busca en los mensajes del chat.
                IconButton(onClick = { nav.openChat("buscar") }) { Icon(Icons.Outlined.Search, contentDescription = "Buscar en los mensajes") }
                NoticesBell(noticeUnread, openNotices)
            },
        )
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = {
                refreshing = true
                tick++
            },
            modifier = Modifier.fillMaxSize(),
        ) {
            val listState = rememberLazyListState()
            LazyColumn(
                Modifier.fillMaxSize().fadingEdges(listState, start = 20.dp, end = 28.dp),
                state = listState,
                contentPadding = PaddingValues(bottom = 32.dp),
            ) {
                item(key = "greeting") {
                    Greeting(
                        title = "${greeting(now)}, ${firstName(user.fullName)}",
                        // Con los datos a la vista, también cuántas cosas esperan; mientras carga, solo el día.
                        subtitle = dateLong(now.toLocalDate()) + if (hasContent && p != null) "\n${waitingText(waiting)}" else "",
                    )
                }
                item(key = "location") { LocationNotice() }
                when {
                    !hasContent && d?.firstError != null -> item(key = "error") { ErrorState(d.firstError, onRetry = { tick++ }, modifier = Modifier.animateItem(), accent = ModuleTint.Inicio) }
                    !hasContent || p == null || d == null -> item(key = "skeleton") { Box(Modifier.animateItem()) { InicioSkeleton() } }
                    else -> {
                        d.firstError?.let { msg -> item(key = "inline-error") { InlineError(msg) { tick++ } } }
                        val o = d.overview
                        val nextShow = o?.let { ov ->
                            (ov.upcoming + ov.eventHealth).filter { it.startsAt != null }
                                .firstOrNull { ev -> parseIso(ev.startsAt)?.let { !it.isBefore(now.toInstant().minusSeconds(4 * 3600)) } == true }
                                // `upcoming` puede venir sin los formatos: se toman de `eventHealth` (mismo evento) para «Formatos 3 de 8».
                                ?.let { ev ->
                                    if (ev.checklistCount > 0) ev
                                    else ov.eventHealth.firstOrNull { it.id == ev.id && it.checklistCount > 0 }
                                        ?.let { h -> ev.copy(checklistCount = h.checklistCount, checklistsDone = h.checklistsDone, todoChecklists = h.todoChecklists, reviewChecklists = h.reviewChecklists) }
                                        ?: ev
                                }
                        }
                        // 1) Te toca a ti: cada pendiente con sus botones.
                        item(key = "turns") {
                            Box(Modifier.animateItem().padding(bottom = 12.dp)) {
                                TurnsCard(
                                    rows = turnRows,
                                    extras = extraTurns,
                                    total = waiting,
                                    // «Ver todo (N)»: Avisos › Por atender junta todo lo que espera tu decisión.
                                    onSeeAll = openNotices,
                                    onSeeTasks = { nav.openTasks("abiertas") },
                                )
                            }
                        }
                        // 2) El evento que sigue, con su póster (o la frase y su acción si no hay).
                        if (p.opsEntity != null) {
                            item(key = "next") {
                                Box(Modifier.animateItem().padding(bottom = 12.dp)) {
                                    if (nextShow != null) {
                                        NextEventCard(nextShow, d.events?.firstOrNull { it.id == nextShow.id }, now, onOpen = { nav.openEvent(nextShow.id) })
                                    } else {
                                        val none = o != null && o.upcoming.isEmpty() && o.eventHealth.isEmpty()
                                        NoNextEventCard(
                                            title = if (none) "Aún no hay eventos" else "Sin eventos cerca",
                                            text = if (none) "Crea el primer evento: aquí verás cuál sigue y cómo van sus formatos." else "No hay eventos en los próximos 14 días.",
                                            actionLabel = "Ver eventos",
                                            onAction = { nav.openWeb("/events", "Eventos") },
                                        )
                                    }
                                }
                            }
                        }
                        // 3) Solo los módulos que no están en la barra inferior (sin Chat, Eventos ni Tareas).
                        item(key = "launcher") {
                            val launch = remember(user, entity) { inicioLauncherFor(user, entity.key) }
                            if (launch.isNotEmpty()) {
                                val poBadge = d.approvals?.ordersBadge(p) ?: 0
                                Box(Modifier.animateItem().padding(bottom = 12.dp)) {
                                    FlatCard(Modifier.padding(horizontal = 16.dp)) {
                                        Box(Modifier.padding(vertical = 14.dp)) {
                                            LauncherGrid(launch, badges = mapOf("/purchase-orders" to poBadge)) { m -> nav.openWeb(m.path, m.label) }
                                        }
                                    }
                                }
                            }
                        }
                        if (o != null && p.canPo) {
                            item(key = "committed") {
                                Box(Modifier.animateItem().padding(bottom = 12.dp)) { CommittedCard(o) { nav.openApprovals() } }
                            }
                        }
                        val ops = p.opsEntity != null
                        val todayEvents = if (ops) eventsOn(d.events, today) else emptyList()
                        if (todayEvents.isNotEmpty()) {
                            // Como iOS: en la línea de tiempo entran también mis tareas que vencen hoy a una hora.
                            val timedTasks = d.myTasks.orEmpty().filter { it.status in ACTIONABLE && it.bucket(today) == DueBucket.TODAY && dueHasTime(it.dueAt) }
                            item(key = "today") {
                                Box(Modifier.animateItem()) {
                                    TodayPanel(todayEvents, timedTasks, today, onOpenEvent = { nav.openEvent(it) }, onOpenTask = { nav.openTask(it) })
                                }
                            }
                        }
                        if (entity == BizEntity.ARTA) {
                            item(key = "cartelera") { CarteleraStrip(onOpen = { nav.openCartelera() }, onOpenShow = { nav.openCartelera(it) }) }
                        }
                    }
                }
            }
        }
    }
}

// ─── Encabezado ─────────────────────────────────────────────────────────────

/** Saludo y la línea del día («Viernes 4 de diciembre · 3 cosas esperan tu decisión»), bajo la barra superior. */
@Composable
private fun Greeting(title: String, subtitle: String) {
    // R8b (defecto 6): el saludo arranca al margen de 16 dp de las tarjetas y del logo (antes 20 dp).
    Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 14.dp)) {
        Text(title, style = ArtaType.Greeting, color = ArtaColors.Text, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.semantics { heading() })
        Text(subtitle, style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp), color = LocalArtaTokens.current.secondary, modifier = Modifier.padding(top = 2.dp))
    }
}

/** La campana de avisos, como en la barra de arriba del panel: abre la bandeja; atrás regresa a Inicio. */
@Composable
private fun NoticesBell(unread: Int, onClick: () -> Unit) {
    IconButton(
        onClick = onClick,
        modifier = Modifier.semantics { contentDescription = if (unread > 0) "Avisos, $unread sin leer" else "Avisos" },
    ) {
        BadgedBox(
            badge = {
                if (unread > 0) {
                    Badge(modifier = Modifier.sizeIn(minWidth = 16.dp, minHeight = 16.dp), containerColor = ArtaColors.Badge, contentColor = Color.White) {
                        // R9 (defecto 1): el número del globo va en 11 dp fijos; con letra al 200 % crecía y tapaba la campana. R10 (defecto 11): el
                        // interlineado también es fijo (el de Material es de 16 sp y con letra 2.0 volvía la pastilla más alta que ancha).
                        Text(if (unread > 99) "99+" else "$unread", fontSize = fixedSp(11f), lineHeight = fixedSp(16f), maxLines = 1)
                    }
                }
            },
        ) { Icon(Icons.Outlined.Notifications, contentDescription = null, tint = ArtaColors.Text) }
    }
}

/** Esqueleto de la maqueta: la tarjeta de pendientes, la del evento con su póster y la de módulos. */
@Composable
private fun InicioSkeleton() {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        SkeletonCards(2, modifier = Modifier.padding(vertical = 0.dp))
        FlatCard(Modifier.padding(horizontal = 16.dp)) {
            Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(74.dp, 98.dp).skeleton(RoundedCornerShape(10.dp)))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    SkeletonBlock(height = 12, widthFraction = 0.4f)
                    SkeletonBlock(height = 18, widthFraction = 0.8f)
                    SkeletonBlock(height = 10, widthFraction = 0.6f)
                }
            }
        }
    }
}

// ─── Eventos de hoy ─────────────────────────────────────────────────────────

internal val ACTIONABLE = setOf("OPEN", "IN_PROGRESS", "BLOCKED")

private fun EventSummaryDto.startLocal(zone: ZoneId = ArtaZone): ZonedDateTime? = parseIso(startsAt)?.atZone(zone)
private fun EventSummaryDto.endLocal(zone: ZoneId = ArtaZone): ZonedDateTime? = parseIso(endsAt)?.atZone(zone)

/** Eventos vivos que tocan [day] (los de varios días cuentan todos sus días). */
private fun eventsOn(events: List<EventSummaryDto>?, day: LocalDate): List<EventSummaryDto> =
    events.orEmpty()
        .filter { it.status !in CLOSED_EVENT }
        .filter { e ->
            val start = e.startDay() ?: return@filter false
            val end = e.endDay() ?: start
            !day.isBefore(start) && !day.isAfter(end)
        }
        .sortedBy { it.startsAt ?: "" }

private fun plural(n: Int, one: String, many: String) = "$n ${if (n == 1) one else many}"

// ─── Hoy (línea de tiempo) ──────────────────────────────────────────────────

/** Un renglón de «Hoy»: abre su tarea si la tiene ([taskId]); si no, su evento. [at] ordena; sin hora va primero. */
internal class Moment(
    val time: String,
    val done: Boolean,
    val title: String,
    val detail: String?,
    val eventId: String,
    val at: ZonedDateTime? = null,
    val taskId: String? = null,
)

private fun TaskDto.dueLocal(zone: ZoneId): ZonedDateTime? = parseIso(dueAt)?.atZone(zone)

/**
 * Inicio y cierre de cada evento de hoy más mis tareas que vencen hoy a una hora, en orden de hora local
 * (la zona de [now]); lo que no tiene hora («Continúa») va primero.
 */
internal fun momentsOf(events: List<EventSummaryDto>, tasks: List<TaskDto>, today: LocalDate, now: ZonedDateTime): List<Moment> {
    val zone = now.zone
    val single = events.size == 1
    val ofEvents = events.flatMap { e ->
        val start = e.startLocal(zone)
        val end = e.endLocal(zone)
        val place = e.venue?.takeIf { it.isNotBlank() }
        val live = start != null && !now.isBefore(start) && (end == null || now.isBefore(end))
        val startsToday = start?.toLocalDate() == today
        buildList {
            add(
                Moment(
                    time = if (startsToday && start != null) HM.format(start) else "Hoy",
                    done = start != null && !now.isBefore(start),
                    // Con un solo evento su nombre ya va en el encabezado del panel.
                    title = if (single) (if (startsToday) "Inicio" else "Continúa") else e.name,
                    detail = listOfNotNull(place, "en curso".takeIf { live }).joinToString(" · ").ifBlank { null },
                    eventId = e.id,
                    at = start?.takeIf { startsToday },
                ),
            )
            if (end != null && end.toLocalDate() == today) {
                add(Moment(HM.format(end), !now.isBefore(end), "Cierre", if (single) null else e.name, e.id, at = end))
            }
        }
    }
    val ofTasks = tasks.mapNotNull { t ->
        val due = t.dueLocal(zone) ?: return@mapNotNull null
        Moment(HM.format(due), done = false, title = t.title, detail = t.event?.name?.takeIf { it.isNotBlank() } ?: "Tarea", eventId = (t.eventId ?: t.event?.id).orEmpty(), at = due, taskId = t.id)
    }
    return (ofEvents + ofTasks).sortedBy { it.at?.toInstant()?.toEpochMilli() ?: Long.MIN_VALUE }
}

@Composable
private fun TodayPanel(events: List<EventSummaryDto>, tasks: List<TaskDto>, today: LocalDate, onOpenEvent: (String) -> Unit, onOpenTask: (String) -> Unit) {
    val moments = remember(events, tasks, today) { momentsOf(events, tasks, today, nowInArta()) }
    FlatCard(Modifier.padding(horizontal = 16.dp, vertical = 6.dp)) {
        Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 8.dp)) {
            PanelHeader("Hoy", if (events.size == 1) events.first().name else plural(events.size, "evento", "eventos"))
            Spacer(Modifier.height(6.dp))
            moments.forEach { m -> TimelineRow(m) { m.taskId?.let(onOpenTask) ?: onOpenEvent(m.eventId) } }
        }
    }
}

@Composable
private fun PanelHeader(title: String, trailing: String?, onTrailing: (() -> Unit)? = null) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(
            title,
            style = ArtaType.PanelTitle,
            color = ArtaColors.Text,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f).semantics { heading() },
        )
        if (trailing != null) {
            Spacer(Modifier.width(12.dp))
            val click = if (onTrailing != null) {
                Modifier
                    .minimumInteractiveComponentSize()
                    .clip(LocalArtaTokens.current.controlShape)
                    .clickable(role = Role.Button, onClick = onTrailing)
                    .padding(horizontal = 6.dp, vertical = 4.dp)
            } else {
                Modifier
            }
            Text(
                trailing,
                style = MaterialTheme.typography.bodySmall,
                color = ArtaColors.Tertiary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.widthIn(max = 170.dp).then(click),
            )
        }
    }
}

@Composable
private fun TimelineRow(m: Moment, onClick: () -> Unit) {
    val t = LocalArtaTokens.current
    Row(
        Modifier
            .fillMaxWidth()
            .clip(t.itemShape)
            .clickable(role = Role.Button, onClick = onClick)
            .heightIn(min = 48.dp)
            .padding(vertical = 7.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Text(m.time, style = ArtaType.Time, color = ArtaColors.Tertiary, modifier = Modifier.width(52.dp).padding(top = 1.dp))
        Box(Modifier.width(22.dp).padding(top = 4.dp), contentAlignment = Alignment.TopCenter) { TimelineDot(m.done) }
        Column(Modifier.weight(1f).padding(start = 6.dp)) {
            Text(m.title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, color = ArtaColors.Text, maxLines = 2, overflow = TextOverflow.Ellipsis)
            m.detail?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = ArtaColors.Tertiary, maxLines = 2, overflow = TextOverflow.Ellipsis) }
        }
    }
}

/** Punto de la línea de tiempo: relleno = hecho o en curso; contorno = pendiente. */
@Composable
private fun TimelineDot(done: Boolean) {
    val t = LocalArtaTokens.current
    val accent = t.accent
    Box(
        Modifier
            .size(10.dp)
            .clip(CircleShape)
            .background(if (done) accent else t.bg)
            .border(2.dp, accent, CircleShape),
    )
}


/**
 * «Anticipo de hospedaje» ya dice que es anticipo: sin el prefijo repetido («Anticipo · Anticipo
 * de hospedaje»). Los demás conceptos llevan «Anticipo · » delante.
 */
internal fun advanceTitle(concept: String): String =
    if (concept.trim().startsWith("anticipo", ignoreCase = true)) concept.trim() else "Anticipo · ${concept.trim()}"

