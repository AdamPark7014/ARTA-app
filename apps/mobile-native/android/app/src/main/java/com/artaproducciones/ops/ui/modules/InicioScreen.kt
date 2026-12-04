package com.artaproducciones.ops.ui.modules

import com.artaproducciones.ops.ui.more.LauncherGrid
import com.artaproducciones.ops.ui.more.WebModules

import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.automirrored.outlined.FormatListBulleted
import com.artaproducciones.ops.ui.cartelera.CarteleraStrip
import com.artaproducciones.ops.ui.theme.CountBadge
import com.artaproducciones.ops.ui.theme.cardSurface
import com.artaproducciones.ops.ui.theme.fadingEdges
import com.artaproducciones.ops.ui.theme.pressScale
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.FactCheck
import androidx.compose.material.icons.outlined.Payments
import androidx.compose.material.icons.outlined.ReceiptLong
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.material3.IconButton
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Badge
import androidx.compose.material.icons.outlined.Notifications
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
import androidx.compose.ui.graphics.vector.ImageVector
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
import com.artaproducciones.ops.data.ActiveEntity
import com.artaproducciones.ops.data.BizEntity
import com.artaproducciones.ops.data.api.AdvanceDto
import com.artaproducciones.ops.data.api.EventSummaryDto
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.data.api.OverviewDto
import com.artaproducciones.ops.data.api.ModulesSession
import com.artaproducciones.ops.data.api.TaskDto
import com.artaproducciones.ops.data.api.UserDto
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.ui.common.EntityChip
import com.artaproducciones.ops.ui.theme.ArtaCard
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaType
import com.artaproducciones.ops.ui.theme.BrandMark
import com.artaproducciones.ops.ui.theme.LocalActiveEntity
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.StatusPill
import com.artaproducciones.ops.ui.theme.TABULAR
import com.artaproducciones.ops.ui.theme.TextButton
import com.artaproducciones.ops.ui.theme.Tone
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit

private val TODAY_LONG = DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", ES_MX)
private val HM = DateTimeFormatter.ofPattern("HH:mm", ES_MX)

internal class InicioData(
    val myTasks: List<TaskDto>?,
    val approvals: ApprovalsData?,
    val events: List<EventSummaryDto>?,
    val firstError: String?,
    /** El resumen del Inicio web (`analytics/overview`); null sin operación de eventos o si falló. */
    val overview: OverviewDto? = null,
)

/**
 * Inicio (docs/diseno/SISTEMA-VISUAL.md › Apps): saludo, dos tarjetas de cifra, «Hoy» como línea
 * de tiempo y lo que espera mi visto bueno. Todo sale de lo que ya se carga aquí; nada nuevo del API.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InicioScreen(user: UserDto, nav: ModuleNav, noticeUnread: Int = 0, openNotices: () -> Unit = {}, chatUnread: Int = 0) {
    // Lo último cargado se ve de inmediato al volver y se actualiza por detrás, sin esqueleto.
    var perms by remember { mutableStateOf(ModulesStore.perms) }
    var data by remember { mutableStateOf(ModulesStore.inicio) }
    var refreshing by remember { mutableStateOf(false) }
    var tick by remember { mutableIntStateOf(0) }
    var creating by remember { mutableStateOf(false) }
    val today = LocalDate.now()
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
                val t = tasks.await()
                val a = approvals.await()
                val e = events.await()
                val o = overview.await()
                t.getOrNull()?.let { ModulesStore.taskLists["mine"] = it }
                InicioData(
                    myTasks = t.getOrNull() ?: data?.myTasks,
                    approvals = a.getOrNull() ?: data?.approvals,
                    events = e.getOrNull() ?: data?.events,
                    firstError = listOf(t, a, e).firstNotNullOfOrNull { it.exceptionOrNull() }?.userMessage(),
                    overview = o.getOrNull() ?: data?.overview,
                )
            }
            ModulesStore.inicio = data
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            data = InicioData(data?.myTasks, data?.approvals, data?.events, e.userMessage(), data?.overview)
        } finally {
            refreshing = false
        }
    }

    val p = perms
    val d = data
    val hasContent = d != null && (d.myTasks != null || d.events != null || d.approvals != null)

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
            item(key = "header") { Header(user, today, entity, noticeUnread, openNotices) }
            item(key = "location") { LocationNotice() }
            when {
                !hasContent && d?.firstError != null -> item(key = "error") { ErrorState(d.firstError, onRetry = { tick++ }, modifier = Modifier.animateItem()) }
                !hasContent || p == null || d == null -> item(key = "skeleton") { Box(Modifier.animateItem()) { InicioSkeleton() } }
                else -> {
                    d.firstError?.let { msg -> item(key = "inline-error") { InlineError(msg) { tick++ } } }
                    // Como el Inicio del panel en el teléfono: tinta con el show que sigue, «Te toca a ti» y lo comprometido.
                    val now = ZonedDateTime.now()
                    val o = d.overview
                    val nextShow = o?.let { ov ->
                        (ov.upcoming + ov.eventHealth).filter { it.startsAt != null }
                            .firstOrNull { ev -> parseIso(ev.startsAt)?.let { !it.isBefore(now.toInstant().minusSeconds(4 * 3600)) } == true }
                    }
                    item(key = "hero") {
                        Box(Modifier.animateItem()) {
                            InicioHero(
                                firstName = firstName(user.fullName),
                                now = now,
                                show = if (p.opsEntity != null) nextShow else null,
                                emptyTitle = if (o != null && o.upcoming.isEmpty() && o.eventHealth.isEmpty()) "Aún no hay eventos" else "Sin eventos cerca",
                                emptyText = if (o != null && o.upcoming.isEmpty() && o.eventHealth.isEmpty()) "Crea el primer evento: aquí verás cuál sigue y cómo van sus formatos." else "No hay eventos en los próximos 14 días.",
                                emptyAction = if (p.opsEntity != null) "Ver eventos" to { nav.openWeb("/events", "Eventos") } else null,
                                onOpen = { nav.openEvent(it) },
                            )
                        }
                    }
                    // Los módulos a un toque, con su color y su número, debajo del evento de hoy (como Inicio de la web).
                    item(key = "launcher") {
                        val launch = remember(user, entity) { WebModules.launcherFor(user, entity.key) }
                        if (launch.isNotEmpty()) {
                            Box(Modifier.animateItem().padding(top = 16.dp)) {
                                LauncherGrid(launch, badges = mapOf("/chat" to chatUnread)) { m -> nav.openWeb(m.path, m.label) }
                            }
                        }
                    }
                    item(key = "turns") {
                        Box(Modifier.animateItem().padding(top = 12.dp)) { TurnsCard(turnsOf(o, d.approvals, p, nav)) }
                    }
                    if (o != null && p.canPo) {
                        item(key = "committed") {
                            Box(Modifier.animateItem().padding(top = 12.dp, bottom = 4.dp)) { CommittedCard(o) { nav.openApprovals() } }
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
                    todayTasks(d.myTasks, today, nav)
                    if (ops) upcomingEvents(d.events, today, nav)
                    if (entity == BizEntity.ARTA) {
                        item(key = "cartelera") { CarteleraStrip(onOpen = { nav.openCartelera() }, onOpenShow = { nav.openCartelera(it) }) }
                    }
                }
            }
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

// ─── Encabezado ─────────────────────────────────────────────────────────────

@Composable
private fun Header(user: UserDto, today: LocalDate, entity: BizEntity, noticeUnread: Int, openNotices: () -> Unit) {
    Column(Modifier.padding(start = 20.dp, end = 8.dp, top = 18.dp, bottom = 14.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            BrandMark(entity)
            Spacer(Modifier.weight(1f))
            EntityChip()
            NoticesBell(noticeUnread, openNotices)
        }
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
                    Badge(containerColor = ArtaColors.Badge, contentColor = Color.White) { Text(if (unread > 99) "99+" else "$unread") }
                }
            },
        ) { Icon(Icons.Outlined.Notifications, contentDescription = null, tint = ArtaColors.Text) }
    }
}

@Composable
private fun InicioSkeleton() {
    Column(Modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            repeat(2) {
                ArtaCard(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SkeletonBlock(height = 10, widthFraction = 0.6f)
                    SkeletonBlock(height = 26, widthFraction = 0.3f)
                    SkeletonBlock(height = 10, widthFraction = 0.8f)
                }
            }
        }
        SkeletonList(3)
    }
}

// ─── Cifras ─────────────────────────────────────────────────────────────────

private class Kpi(
    val label: String,
    val value: String,
    val detail: String?,
    val silver: Boolean = false,
    /** El detalle es una alerta real (tareas vencidas): va en el color de peligro. */
    val alert: Boolean = false,
    val onClick: (() -> Unit)? = null,
    val clickLabel: String? = null,
)

private val ACTIONABLE = setOf("OPEN", "IN_PROGRESS", "BLOCKED")

private fun EventSummaryDto.startLocal(zone: ZoneId = ZoneId.systemDefault()): ZonedDateTime? = parseIso(startsAt)?.atZone(zone)
private fun EventSummaryDto.endLocal(zone: ZoneId = ZoneId.systemDefault()): ZonedDateTime? = parseIso(endsAt)?.atZone(zone)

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

private fun nextEvent(events: List<EventSummaryDto>?, today: LocalDate): EventSummaryDto? =
    events.orEmpty()
        .filter { it.status !in CLOSED_EVENT }
        .filter { e -> !(e.endDay() ?: e.startDay() ?: return@filter false).isBefore(today) }
        .minByOrNull { it.startsAt ?: "9999" }

private fun plural(n: Int, one: String, many: String) = "$n ${if (n == 1) one else many}"

@Composable
private fun KpiRow(p: ModulesPerms, d: InicioData, today: LocalDate, entity: BizEntity, nav: ModuleNav) {
    val auditorio = entity == BizEntity.EXPLANADA
    val approvals = d.approvals
    val approver = approvals != null && (p.approvesMoney || approvals.tasksToReview.isNotEmpty() || approvals.actionableAdvances.isNotEmpty())
    val next = if (p.opsEntity != null) nextEvent(d.events, today) else null
    val actionable = d.myTasks.orEmpty().filter { it.status in ACTIONABLE }

    val showKpi: Kpi? = next?.let { e ->
        val days = e.startDay()?.let { ChronoUnit.DAYS.between(today, it) }
        val value = when {
            days == null -> "Sin fecha"
            days < 0 -> "En curso"
            days == 0L -> "Hoy"
            days == 1L -> "Mañana"
            else -> "$days días"
        }
        Kpi(if (auditorio) "Próximo show" else "Próximo evento", value, e.name, silver = auditorio, onClick = { nav.openEvent(e.id) }, clickLabel = "Abrir ${e.name}")
    }
    val approvalsKpi: Kpi? = approvals?.takeIf { approver }?.let { a ->
        val orders = a.toAuthorize(p).size + a.toPay(p).size
        val advances = a.actionableAdvances.size
        val deliveries = a.tasksToReview.size
        val parts = listOfNotNull(
            orders.takeIf { it > 0 }?.let { "$it OC" },
            advances.takeIf { it > 0 }?.let { plural(it, "anticipo", "anticipos") },
            deliveries.takeIf { it > 0 }?.let { plural(it, "entrega", "entregas") },
        )
        Kpi("Por aprobar", "${a.pendingCount(p)}", parts.joinToString(" · ").ifEmpty { "Nada pendiente" }, onClick = { nav.openApprovals() }, clickLabel = "Abrir aprobaciones")
    }
    val openKpi = Kpi(
        "Abiertas",
        "${actionable.size}",
        if (actionable.isEmpty()) "Estás al día" else "tareas mías",
        onClick = { nav.openWeb("/tasks", "Tareas") },
        clickLabel = "Abrir tareas",
    )
    // Auditorio pone primero el próximo show (como la propuesta); ARTA, lo que espera su visto bueno.
    val first = (if (auditorio) showKpi ?: approvalsKpi else approvalsKpi ?: showKpi) ?: openKpi

    val dueToday = actionable.count { it.bucket(today) == DueBucket.TODAY }
    val overdue = actionable.count { it.isOverdue(today) }
    val second = Kpi(
        "Vencen hoy",
        "$dueToday",
        when {
            actionable.isEmpty() -> "Sin tareas abiertas"
            overdue > 0 -> "${plural(overdue, "vencida", "vencidas")} · de ${actionable.size} abiertas"
            else -> "de ${plural(actionable.size, "abierta", "abiertas")}"
        },
        alert = overdue > 0,
        // Tareas con el filtro puesto (como la liga `/tasks?filtro=vencidas` de la web): las vencidas si las
        // hay; si no, las pendientes, que ya salen agrupadas con «Hoy» arriba.
        onClick = { nav.openTasks(if (overdue > 0) "vencidas" else "abiertas") },
        clickLabel = if (overdue > 0) "Abrir tareas vencidas" else "Abrir tareas pendientes",
    )

    Row(
        Modifier.fillMaxWidth().height(IntrinsicSize.Min).padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        KpiCard(first, Modifier.weight(1f).fillMaxHeight())
        KpiCard(second, Modifier.weight(1f).fillMaxHeight())
    }
}

@Composable
private fun KpiCard(k: Kpi, modifier: Modifier) {
    val t = LocalArtaTokens.current
    ArtaCard(
        modifier = modifier.semantics(mergeDescendants = true) {},
        onClick = k.onClick,
        onClickLabel = k.clickLabel,
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 13.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(k.label, style = ArtaType.Cap, color = ArtaColors.Tertiary, maxLines = 1, overflow = TextOverflow.Ellipsis)
        val valueStyle = ArtaType.Kpi.copy(color = ArtaColors.Text)
        Text(k.value, style = valueStyle, maxLines = 1, overflow = TextOverflow.Ellipsis)
        k.detail?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = if (k.alert) ArtaColors.Danger else ArtaColors.Tertiary, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

// ─── Accesos ────────────────────────────────────────────────────────────────

private class Shortcut(val label: String, val icon: ImageVector, val badge: Int = 0, val primary: Boolean = false, val onClick: () -> Unit)

/**
 * Accesos en mosaico de dos columnas con renglones del mismo alto, como iOS: nada se va por el
 * borde de la pantalla. Si sobra uno, ocupa el renglón completo (sin un mosaico huérfano).
 */
@Composable
private fun QuickActions(p: ModulesPerms, approvals: ApprovalsData?, onNewTask: () -> Unit, nav: ModuleNav) {
    val pending = approvals?.pendingCount(p) ?: 0
    val items = buildList {
        if (p.canCreateTasks) add(Shortcut("Nueva tarea", Icons.Default.Add, primary = true, onClick = onNewTask))
        add(Shortcut("Mis tareas", Icons.AutoMirrored.Outlined.FormatListBulleted) { nav.openWeb("/tasks", "Tareas") })
        if (p.approvesMoney || pending > 0) add(Shortcut("Aprobaciones", Icons.Outlined.FactCheck, badge = pending) { nav.openApprovals() })
        if (p.canSeeCalendar) add(Shortcut("Calendario", Icons.Outlined.CalendarMonth) { nav.openWeb("/calendar", "Calendario") })
        if (p.canPo) add(Shortcut("Órdenes de compra", Icons.Outlined.ReceiptLong) { nav.openWeb("/purchase-orders", "Órdenes de compra") })
        if (p.canSeeFinance) add(Shortcut("Anticipos", Icons.Outlined.Payments) { nav.openWeb("/advances", "Anticipos") })
    }
    Column(
        Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 6.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        items.chunked(2).forEach { row ->
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                row.forEach { ShortcutTile(it, Modifier.weight(1f).fillMaxHeight()) }
            }
        }
    }
}

/** Mosaico de acceso: el principal en acento; los demás, tarjeta. Etiqueta hasta en dos renglones. */
@Composable
private fun ShortcutTile(s: Shortcut, modifier: Modifier) {
    val t = LocalArtaTokens.current
    val shape = t.cardShape
    val fg = if (s.primary) t.onAccent else t.text
    val interaction = remember { MutableInteractionSource() }
    val paint = if (s.primary) Modifier.clip(shape).background(t.accentBrush) else Modifier.cardSurface(t)
    Row(
        modifier
            .heightIn(min = 52.dp)
            .pressScale(interaction, pressed = 0.97f)
            .then(paint)
            .clickable(interactionSource = interaction, indication = LocalIndication.current, role = Role.Button, onClick = s.onClick)
            .semantics(mergeDescendants = true) {}
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // El contador va en la esquina del ícono (como un globo): la etiqueta conserva todo el ancho
        // y «Aprobaciones» no se parte a media palabra con la letra del sistema agrandada.
        Box {
            Icon(s.icon, contentDescription = null, tint = if (s.primary) fg else t.secondary, modifier = Modifier.size(19.dp))
            if (s.badge > 0) {
                CountBadge(s.badge, inverted = s.primary, small = true, modifier = Modifier.align(Alignment.TopEnd).offset(x = 9.dp, y = (-8).dp))
            }
        }
        Spacer(Modifier.width(if (s.badge > 0) 14.dp else 10.dp))
        Text(
            s.label,
            color = fg,
            style = MaterialTheme.typography.labelLarge.copy(fontSize = 14.sp, lineHeight = 18.sp),
            fontWeight = FontWeight.SemiBold,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
    }
}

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
    val moments = remember(events, tasks, today) { momentsOf(events, tasks, today, ZonedDateTime.now()) }
    ArtaCard(
        Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 8.dp),
    ) {
        PanelHeader("Hoy", if (events.size == 1) events.first().name else plural(events.size, "evento", "eventos"))
        Spacer(Modifier.height(6.dp))
        moments.forEach { m -> TimelineRow(m) { m.taskId?.let(onOpenTask) ?: onOpenEvent(m.eventId) } }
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

// ─── Esperan tu visto bueno ─────────────────────────────────────────────────

private class Pending(val title: String, val detail: String?, val amount: String?, val status: String, val action: Boolean, val open: () -> Unit)

private fun AdvanceDto.who(): String? = uploadedBy?.fullName?.takeIf { it.isNotBlank() }?.let { firstName(it) }

private fun joinDetail(vararg parts: String?): String? = parts.filterNotNull().filter { it.isNotBlank() }.joinToString(" · ").ifBlank { null }

@Composable
private fun ApprovalsPanel(a: ApprovalsData, p: ModulesPerms, nav: ModuleNav) {
    val items = buildList {
        a.tasksToReview.forEach { t ->
            val who = t.assigneePeople().firstOrNull()?.fullName?.let(::firstName)
            add(Pending("Entrega · ${t.title}", joinDetail(who, t.event?.name), null, "Revisar", true) { nav.openTask(t.id) })
        }
        // Cada fila abre justo esa OC o ese anticipo en Aprobaciones (como `.approvals(focus:)` en iOS).
        a.toAuthorize(p).forEach { o ->
            add(Pending("Orden de compra · ${poRubroLabel(o.row.rubro)}", joinDetail(o.row.vendorName, o.row.eventName), money(o.row.amount), "Autorizar", true) { nav.openApproval(poId = o.row.id) })
        }
        a.toPay(p).forEach { o ->
            // Fuera de la ventana de pagos no hay nada que hacer todavía: va como informativo.
            add(Pending("Orden de compra · ${poRubroLabel(o.row.rubro)}", joinDetail(o.row.vendorName, o.row.eventName), money(o.row.amount), if (a.canPayNow) "Pagar" else "Por pagar", a.canPayNow) { nav.openApproval(poId = o.row.id) })
        }
        a.actionableAdvances.forEach { ad ->
            val toApprove = ad.advanceStatus == "PENDING"
            add(Pending(advanceTitle(ad.conceptLabel()), joinDetail(ad.who(), ad.event?.name), advanceAmountOrNull(ad.amount), if (toApprove) "Aprobar" else "Pagar", true) { nav.openApproval(advanceId = ad.id) })
        }
    }
    ArtaCard(
        Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
        contentPadding = PaddingValues(start = 16.dp, end = 12.dp, top = 8.dp, bottom = 4.dp),
    ) {
        PanelHeader("Esperan tu visto bueno", "Ver todo", onTrailing = { nav.openApprovals() })
        if (items.isEmpty()) {
            Text(
                "Nada pendiente de tu visto bueno.",
                style = MaterialTheme.typography.bodyMedium,
                color = ArtaColors.Muted,
                modifier = Modifier.padding(top = 2.dp, bottom = 10.dp),
            )
        }
        items.take(5).forEachIndexed { i, item ->
            if (i > 0) HorizontalDivider(thickness = 1.dp, color = ArtaColors.Line, modifier = Modifier.padding(end = 4.dp))
            PendingRow(item)
        }
        if (items.size > 5) {
            // Botón, como en iOS: lleva a la lista completa. En acento y con flecha, para que se vea que se toca.
            MoreLink("${items.size - 5} más en Aprobaciones", modifier = Modifier.padding(bottom = 2.dp)) { nav.openApprovals() }
        }
    }
}

/** «N más en…»: botón de texto en acento con flecha, alineado con el texto del panel (sin la sangría del botón). */
@Composable
private fun MoreLink(text: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    TextButton(
        onClick = onClick,
        colors = ButtonDefaults.textButtonColors(contentColor = ArtaColors.Gold),
        contentPadding = PaddingValues(horizontal = 0.dp, vertical = 8.dp),
        modifier = modifier,
    ) {
        Text(text, style = MaterialTheme.typography.labelLarge)
        Spacer(Modifier.width(2.dp))
        Icon(Icons.Outlined.ChevronRight, contentDescription = null, modifier = Modifier.size(18.dp))
    }
}

/**
 * «Anticipo de hospedaje» ya dice que es anticipo: sin el prefijo repetido («Anticipo · Anticipo
 * de hospedaje»). Los demás conceptos llevan «Anticipo · » delante.
 */
internal fun advanceTitle(concept: String): String =
    if (concept.trim().startsWith("anticipo", ignoreCase = true)) concept.trim() else "Anticipo · ${concept.trim()}"

/**
 * Fila de pendiente: título y detalle hasta en dos renglones; el monto y el estado van apilados
 * a la derecha para no robarle ancho al texto.
 */
@Composable
private fun PendingRow(item: Pending) {
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = item.open)
            .padding(top = 12.dp, bottom = 12.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(item.title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, color = ArtaColors.Text, maxLines = 2, overflow = TextOverflow.Ellipsis)
            item.detail?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = ArtaColors.Tertiary, maxLines = 2, overflow = TextOverflow.Ellipsis) }
        }
        Spacer(Modifier.width(12.dp))
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            item.amount?.let { amount ->
                Text(
                    amount,
                    style = MaterialTheme.typography.bodyMedium.merge(TextStyle(fontFeatureSettings = TABULAR)),
                    fontWeight = FontWeight.SemiBold,
                    color = ArtaColors.Text,
                    maxLines = 1,
                )
            }
            StatusPill(item.status, if (item.action) Tone.Action else Tone.Info)
        }
    }
}

// ─── Mis tareas de hoy y próximos días ──────────────────────────────────────

private fun androidx.compose.foundation.lazy.LazyListScope.todayTasks(tasks: List<TaskDto>?, today: LocalDate, nav: ModuleNav) {
    if (tasks == null) return
    val actionable = tasks.filter { it.status in ACTIONABLE }
    val urgent = actionable
        .filter { val b = it.bucket(today); b == DueBucket.OVERDUE || b == DueBucket.TODAY }
        .sortedBy { it.dueAt ?: "" }
    val overdue = urgent.count { it.isOverdue(today) }
    item(key = "h-tasks") {
        SectionTitle("Mis tareas de hoy", count = urgent.size.takeIf { it > 0 }, modifier = Modifier.padding(top = 8.dp)) {
            if (overdue > 0) Text(plural(overdue, "vencida", "vencidas"), style = MaterialTheme.typography.labelMedium, color = ArtaColors.Danger)
        }
    }
    if (urgent.isEmpty()) {
        item(key = "tasks-empty") {
            val rest = actionable.size
            Text(
                if (rest > 0) "Nada vence hoy. Tienes $rest pendiente${if (rest == 1) "" else "s"} en Tareas." else "Estás al día: no tienes tareas pendientes.",
                style = MaterialTheme.typography.bodyMedium,
                color = ArtaColors.Muted,
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 4.dp),
            )
        }
    } else {
        items(urgent.take(8), key = { "t-${it.id}" }) { t ->
            TaskRow(task = t, showAssignees = false, today = today, onClick = { nav.openTask(t.id) }, modifier = Modifier.animateItem())
        }
        val more = actionable.size - urgent.take(8).size
        if (more > 0) {
            item(key = "tasks-more") {
                // Botón, como en iOS: la pestaña Tareas con las pendientes.
                MoreLink("$more pendiente${if (more == 1) "" else "s"} más en Tareas", modifier = Modifier.padding(horizontal = 20.dp)) { nav.openTasks("abiertas") }
            }
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.upcomingEvents(events: List<EventSummaryDto>?, today: LocalDate, nav: ModuleNav) {
    if (events == null) return
    val limit = today.plusDays(7)
    val upcoming = events
        .filter { it.status !in CLOSED_EVENT }
        .filter { e ->
            val start = e.startDay() ?: return@filter false
            val end = e.endDay() ?: start
            !end.isBefore(today) && !start.isAfter(limit)
        }
        .sortedBy { it.startsAt ?: "" }
    item(key = "h-events") {
        SectionTitle("Próximos 7 días", count = upcoming.size.takeIf { it > 0 }, modifier = Modifier.padding(top = 8.dp)) {
            TextButton(onClick = { nav.openWeb("/events", "Eventos") }) { Text("Ver eventos") }
        }
    }
    if (upcoming.isEmpty()) {
        item(key = "events-empty") {
            Text(
                "Sin shows en los próximos 7 días.",
                style = MaterialTheme.typography.bodyMedium,
                color = ArtaColors.Muted,
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 4.dp),
            )
        }
    }
    items(upcoming, key = { "e-${it.id}" }) { e -> EventRow(e, onClick = { nav.openEvent(e.id) }, modifier = Modifier.animateItem()) }
}
