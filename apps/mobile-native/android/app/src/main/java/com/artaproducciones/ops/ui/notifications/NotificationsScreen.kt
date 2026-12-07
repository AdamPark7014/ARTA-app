package com.artaproducciones.ops.ui.notifications

import com.artaproducciones.ops.ui.common.CONTENT_MAX_WIDTH_DP
import com.artaproducciones.ops.ui.common.artaNow
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListLayoutInfo
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.DoneAll
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material.icons.outlined.NotificationsNone
import androidx.compose.material.icons.outlined.Payments
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import com.artaproducciones.ops.data.ActiveEntity
import com.artaproducciones.ops.data.BizEntity
import com.artaproducciones.ops.data.NoticeChannel
import com.artaproducciones.ops.data.NoticeFeed
import com.artaproducciones.ops.data.NoticeFilter
import com.artaproducciones.ops.data.NoticeKinds
import com.artaproducciones.ops.data.api.ApiClient
import com.artaproducciones.ops.data.api.NotificationDto
import com.artaproducciones.ops.data.api.NotificationsSeenBody
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.data.realtime.RealtimeClient
import com.artaproducciones.ops.ui.DeepLink
import com.artaproducciones.ops.ui.chat.ListSkeleton
import com.artaproducciones.ops.ui.modules.EmptyState
import com.artaproducciones.ops.ui.modules.ErrorState
import com.artaproducciones.ops.ui.modules.InlineError
import com.artaproducciones.ops.ui.modules.ListPhase
import com.artaproducciones.ops.ui.modules.ModulesStore
import com.artaproducciones.ops.ui.modules.PhaseSwap
import com.artaproducciones.ops.ui.modules.SectionTitle
import com.artaproducciones.ops.ui.modules.listPhase
import com.artaproducciones.ops.ui.modules.rememberHaptics
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaFilterChip
import com.artaproducciones.ops.ui.theme.ArtaSectionLabel
import com.artaproducciones.ops.ui.theme.ArtaTopBar
import com.artaproducciones.ops.ui.theme.ChipRow
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.skeleton
import com.artaproducciones.ops.ui.modules.SkeletonCards
import com.artaproducciones.ops.ui.modules.bottomInset
import androidx.compose.foundation.shape.RoundedCornerShape
import com.artaproducciones.ops.ui.theme.ArtaType
import com.artaproducciones.ops.ui.theme.ConceptIcon
import com.artaproducciones.ops.ui.theme.LocalActiveEntity
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.QuietCount
import com.artaproducciones.ops.ui.theme.SegmentedControl
import com.artaproducciones.ops.ui.theme.TextButton
import com.artaproducciones.ops.ui.theme.fadingEdges
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.launch
import java.time.Instant

/**
 * Escrituras que no se cortan al salir de la pantalla: tocar un aviso marca leído y navega, y el
 * alcance de la pantalla se cancela con la navegación (la petición podía no llegar a salir).
 */
internal val noticeScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

private const val MINUTE_MS = 60_000L
internal const val REALTIME_DEBOUNCE_MS = 250L

/** Filas antes del final en las que se pide la página siguiente. */
private const val LOAD_MORE_MARGIN = 4

/** Lo que pasa de largo al deslizar no se vio: la lista tiene que quedarse quieta este rato. */
private const val SEEN_SETTLE_MS = 500L

/**
 * Avisos de todos los procesos (la campana del panel web): por día, con filtro arriba, deslizar para
 * marcar leído y más al llegar abajo. La caché de [ModulesStore] evita el esqueleto al volver.
 * [showSent]: una liga pidió la pestaña Enviados.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NotificationsScreen(
    openLink: (DeepLink) -> Unit,
    onUnreadChange: (Int) -> Unit,
    openPrefs: () -> Unit,
    showSent: Boolean = false,
    onSentShown: () -> Unit = {},
    /** Se abre desde la campana de Inicio (como en la web): flecha para regresar a donde estaba. */
    onBack: (() -> Unit)? = null,
) {
    val scope = rememberCoroutineScope()
    val haptics = rememberHaptics()
    val entity = LocalActiveEntity.current
    val snackbar = remember { SnackbarHostState() }
    // Revisión 05-12-2026 (maqueta): se abre en «Por atender», lo que espera tu decisión.
    var filter by rememberSaveable { mutableStateOf(if (showSent) NoticeFilter.SENT else NoticeFilter.ACTION) }
    var feeds by remember(entity) { mutableStateOf(ModulesStore.noticeFeeds.toMap()) }
    var unreadTotal by remember(entity) { mutableIntStateOf(0) }
    var error by remember { mutableStateOf<String?>(null) }
    var refreshing by remember { mutableStateOf(false) }
    var tick by remember { mutableIntStateOf(0) }
    var loadingMore by remember { mutableStateOf(false) }
    var moreFailed by remember { mutableStateOf(false) }
    // «hace 5 min» sigue siendo cierto aunque la pantalla se quede abierta.
    val now by produceState(artaNow()) {
        while (true) {
            delay(MINUTE_MS)
            value = artaNow()
        }
    }

    LaunchedEffect(showSent) {
        if (showSent) {
            filter = NoticeFilter.SENT
            onSentShown()
        }
    }

    val unreadOnly = filter.unreadOnly
    val feed = feeds[unreadOnly]

    fun setFeed(query: Boolean, value: NoticeFeed) {
        ModulesStore.noticeFeeds[query] = value
        feeds = ModulesStore.noticeFeeds.toMap()
    }

    fun setUnreadTotal(value: Int) {
        unreadTotal = value.coerceAtLeast(0)
        onUnreadChange(unreadTotal)
    }

    suspend fun fetchFirst(query: Boolean) {
        val page = ApiClient.api.notifications(
            take = NoticeKinds.PAGE_SIZE,
            entity = ActiveEntity.param,
            unread = if (query) "1" else null,
        )
        setFeed(query, (feeds[query] ?: NoticeFeed()).withFirstPage(page, NoticeKinds.PAGE_SIZE))
    }

    suspend fun refreshUnreadTotal() {
        runCatching { ApiClient.api.notificationsUnread(ActiveEntity.param).count }.onSuccess { setUnreadTotal(it) }
    }

    LaunchedEffect(tick, unreadOnly, entity) {
        try {
            fetchFirst(unreadOnly)
            error = null
            moreFailed = false
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.userMessage()
        } finally {
            refreshing = false
        }
        refreshUnreadTotal()
    }

    // Llegó un aviso o se actualizó una tarjeta: arriba de cada lista ya cargada.
    LaunchedEffect(entity) {
        RealtimeClient.notificationsUnread.collectLatest {
            delay(REALTIME_DEBOUNCE_MS)
            ModulesStore.noticeFeeds.keys.toList().forEach { query -> runCatching { fetchFirst(query) } }
            refreshUnreadTotal()
        }
    }

    // Leído en otro dispositivo (o con «Marcar como leído» del push).
    LaunchedEffect(entity) {
        RealtimeClient.notificationRead.collect { id ->
            if (id == null) {
                tick++
            } else {
                val at = Instant.now().toString()
                ModulesStore.noticeFeeds.keys.toList().forEach { query -> feeds[query]?.let { setFeed(query, it.read(id, at)) } }
                refreshUnreadTotal()
            }
        }
    }

    fun markRead(n: NotificationDto, undoOnFailure: Boolean) {
        if (n.readAt != null) return
        val at = Instant.now().toString()
        ModulesStore.noticeFeeds.keys.toList().forEach { query -> feeds[query]?.let { setFeed(query, it.read(n.id, at)) } }
        setUnreadTotal(unreadTotal - 1)
        noticeScope.launch {
            try {
                ApiClient.api.notificationRead(n.id)
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                if (undoOnFailure) {
                    ModulesStore.noticeFeeds.keys.toList().forEach { query -> feeds[query]?.let { setFeed(query, it.unread(n.id)) } }
                    setUnreadTotal(unreadTotal + 1)
                    haptics.reject()
                    scope.launch { snackbar.showSnackbar(e.userMessage()) }
                }
            }
        }
    }

    fun open(n: NotificationDto) {
        markRead(n, undoOnFailure = false)
        // Un aviso de la otra unidad (Arta / Auditorio) se abre en la suya.
        BizEntity.of(n.entity)?.let { ActiveEntity.select(it) }
        // Lo que no tiene pantalla nativa se abre en la vista web, dentro de la app.
        DeepLink.from(null, null, n.linkUrl, type = n.type)?.let(openLink)
    }

    /** «Ver»: la liga sin el tipo del aviso (la OC en su página y no en Aprobaciones), como Avisos › Enviados. */
    fun see(n: NotificationDto) {
        markRead(n, undoOnFailure = false)
        BizEntity.of(n.entity)?.let { ActiveEntity.select(it) }
        noticeSeeLink(n)?.let(openLink)
    }

    fun markAll() {
        val before = feeds
        val previousTotal = unreadTotal
        val at = Instant.now().toString()
        before.forEach { (query, value) -> setFeed(query, value.read(null, at)) }
        setUnreadTotal(0)
        haptics.confirm()
        noticeScope.launch {
            try {
                // Solo la entidad activa: lo de la otra sigue sin leer hasta que se vea allá.
                ApiClient.api.notificationsReadAll(ActiveEntity.param)
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                before.forEach { (query, value) -> setFeed(query, value) }
                setUnreadTotal(previousTotal)
                haptics.reject()
                scope.launch { snackbar.showSnackbar(e.userMessage()) }
            }
        }
    }

    fun loadMore() {
        val current = feeds[unreadOnly] ?: return
        val cursor = current.items.lastOrNull()?.createdAt ?: return
        // En Enviados esta lista no está en pantalla: parecería que ya se llegó abajo.
        if (filter == NoticeFilter.SENT || loadingMore || moreFailed || !current.hasMore) return
        val query = unreadOnly
        val forEntity = entity
        loadingMore = true
        scope.launch {
            try {
                val page = ApiClient.api.notifications(
                    take = NoticeKinds.PAGE_SIZE,
                    entity = ActiveEntity.param,
                    before = cursor,
                    unread = if (query) "1" else null,
                )
                // Cambió de entidad mientras llegaba: esta página ya no es de la lista que se ve.
                if (ActiveEntity.current == forEntity) setFeed(query, (feeds[query] ?: current).withNextPage(page, NoticeKinds.PAGE_SIZE))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                moreFailed = true
            } finally {
                loadingMore = false
            }
        }
    }

    val shown = remember(feed, filter) { feed?.items.orEmpty().filter(filter::matches) }
    // La misma forma de tarjeta en todos los filtros: por día, sin tinta aparte para lo que espera tu decisión.
    val historyGroups = remember(shown, now) { NoticeKinds.group(shown, { it.createdAt }, now) }
    val listState = rememberLazyListState()

    // Otro filtro es otra lista: empieza arriba. Al volver a la pestaña, en cambio, sigue donde iba.
    var listedFilter by rememberSaveable { mutableStateOf(filter) }
    LaunchedEffect(filter) {
        // Enviados tiene su propia lista; esta sigue donde iba y no se mueve fuera de pantalla.
        if (filter != NoticeFilter.SENT && listedFilter != filter) {
            listedFilter = filter
            listState.scrollToItem(0)
        }
    }

    // Lo que está a la vista ya se vio (docs/AVISOS.md › Acuse de visto). Con la app en segundo plano
    // o con otra pantalla encima baja de RESUMED; el push, el globo y traer la lista no pasan por aquí.
    val lifecycleState by LocalLifecycleOwner.current.lifecycle.currentStateFlow.collectAsState()
    val inFront = lifecycleState.isAtLeast(Lifecycle.State.RESUMED)
    val shownById = remember(shown) { shown.associateBy { it.id } }
    LaunchedEffect(listState, shownById, filter, inFront, tick) {
        if (!inFront || filter == NoticeFilter.SENT) return@LaunchedEffect
        snapshotFlow { noticesOnScreen(listState.layoutInfo, shownById) }
            .distinctUntilChanged()
            .collectLatest { onScreen ->
                delay(SEEN_SETTLE_MS)
                reportSeen(onScreen)
            }
    }

    // Al llegar abajo, la página siguiente. También sirve con listas cortas: «Por atender» filtra lo
    // que llega, así que se sigue pidiendo hasta llenar la pantalla o acabarse los avisos.
    LaunchedEffect(listState, feed?.items?.size, feed?.hasMore, filter, moreFailed, loadingMore) {
        snapshotFlow {
            val info = listState.layoutInfo
            (info.visibleItemsInfo.lastOrNull()?.index ?: -1) >= info.totalItemsCount - LOAD_MORE_MARGIN
        }.filter { it }.collect { loadMore() }
    }

    // R10 (defecto 11): con la carga fallida los contadores y «marcar todo leído» serían de datos viejos: no se enseñan.
    val failed = listPhase(feed != null, error) == ListPhase.Error
    // Abierta desde la campana es una pantalla aparte (fuera del andamio de pestañas): baja de la barra de estado.
    Box(Modifier.fillMaxSize().then(if (onBack != null) Modifier.statusBarsPadding() else Modifier)) {
        Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
            // Barra superior de Material 3: flecha atrás, «Avisos» y, a la derecha, «marcar todo leído» y las preferencias
            // como íconos (maqueta de Android aprobada).
            ArtaTopBar(
                title = "Avisos",
                onBack = onBack,
                actions = {
                    if (unreadTotal > 0 && filter != NoticeFilter.SENT && !failed) {
                        IconButton(onClick = ::markAll) { Icon(Icons.Outlined.DoneAll, contentDescription = "Marcar todo leído") }
                    }
                    // Ronda 5: las preferencias van en el menú de tres puntos (ya no un segundo ícono suelto).
                    var menu by remember { mutableStateOf(false) }
                    Box {
                        IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.MoreVert, contentDescription = "Más opciones") }
                        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }, containerColor = ArtaColors.BgElev) {
                            DropdownMenuItem(
                                text = { Text("Preferencias de avisos") },
                                leadingIcon = { Icon(Icons.Outlined.Tune, null) },
                                onClick = { menu = false; openPrefs() },
                            )
                        }
                    }
                },
            )
            // R10 (defecto 6): la barra va de borde a borde y el cuerpo (chips y lista) se centra a 640 dp.
            Column(Modifier.widthIn(max = CONTENT_MAX_WIDTH_DP.dp).fillMaxWidth().weight(1f)) {
                // «Por atender 3» y «Sin leer 4» siempre con su cifra. «Por atender» se cuenta de lo no leído que ya cargó
                // (la lista de «Sin leer» o la de «Todos»).
                val waitingCount = NoticeKinds.waitingCount((feeds[true] ?: feeds[false])?.items.orEmpty())
                ChipRow(Modifier.padding(bottom = 8.dp)) {
                    items(listOf(NoticeFilter.ACTION, NoticeFilter.UNREAD, NoticeFilter.ALL, NoticeFilter.SENT)) { f ->
                        val label = when {
                            failed -> f.label
                            f == NoticeFilter.UNREAD && unreadTotal in 1..99 -> "${f.label} $unreadTotal"
                            f == NoticeFilter.ACTION && waitingCount in 1..99 -> "${f.label} $waitingCount"
                            else -> f.label
                        }
                        ArtaFilterChip(label, selected = filter == f, color = ModuleTint.Inicio, onClick = { filter = f })
                    }
                }
                if (filter == NoticeFilter.SENT) {
                    SentNotices(now = now, openLink = openLink)
                } else {
                    PullToRefreshBox(
                        isRefreshing = refreshing,
                        onRefresh = {
                            refreshing = true
                            tick++
                        },
                        modifier = Modifier.fillMaxSize(),
                    ) {
                        PhaseSwap(listPhase(feed != null, error)) { phase ->
                            when (phase) {
                                ListPhase.Error -> ErrorState(error.orEmpty(), onRetry = { tick++ }, accent = ModuleTint.Inicio)
                                ListPhase.Loading -> SkeletonCards(3, leading = { Box(Modifier.size(30.dp).skeleton(RoundedCornerShape(8.dp))) })
                                ListPhase.Ready -> LazyColumn(
                                    Modifier.fillMaxSize().fadingEdges(listState, start = 16.dp, end = 28.dp),
                                    state = listState,
                                    contentPadding = PaddingValues(top = 0.dp, bottom = if (onBack != null) bottomInset() else 32.dp),
                                ) {
                                    error?.let { msg -> item(key = "error") { InlineError(msg) { tick++ } } }
                                    if (shown.isEmpty() && feed?.hasMore != true) {
                                        item(key = "empty") { NoticesEmpty(filter, onShowAll = { filter = NoticeFilter.ALL }, onPrefs = openPrefs, modifier = Modifier.animateItem()) }
                                    }
                                    historyGroups.forEachIndexed { gi, group ->
                                        item(key = "h-${group.day.name}", contentType = "header") {
                                            ArtaSectionLabel(group.day.label, Modifier.animateItem())
                                        }
                                        items(group.items, key = { it.id }, contentType = { "notice" }) { n ->
                                            val firstRow = n === group.items.first()
                                            val lastRow = n === group.items.last()
                                            NoticeCard(
                                                n = n,
                                                now = now,
                                                divider = !firstRow,
                                                modifier = Modifier.animateItem().noticeCardSlice(first = firstRow, last = lastRow),
                                                onOpen = { open(n) },
                                                onSee = noticeSeeLink(n)?.let { { see(n) } },
                                                onMarkRead = { markRead(n, undoOnFailure = true) },
                                            )
                                        }
                                    }
                                    if (feed?.hasMore == true) {
                                        item(key = "more", contentType = "more") {
                                            LoadMoreFooter(failed = moreFailed, onRetry = { moreFailed = false })
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter))
    }
}

/** Las filas de avisos que se alcanzan a ver; los títulos de día y el pie no cuentan. */
private fun noticesOnScreen(info: LazyListLayoutInfo, shown: Map<String, NotificationDto>): List<NotificationDto> =
    info.visibleItemsInfo
        .filter { NoticeKinds.isOnScreen(it.offset, it.size, info.viewportStartOffset, info.viewportEndOffset) }
        .mapNotNull { item -> (item.key as? String)?.let { shown[it] } }

/**
 * Manda lo que falta de [onScreen]. Un error aquí nunca se enseña (el API viejo no tiene esta ruta):
 * se olvidan esos ids para reintentar la próxima vez que estén a la vista.
 */
private fun reportSeen(onScreen: List<NotificationDto>) {
    val reported = ModulesStore.noticesReportedSeen
    NoticeKinds.seenBatches(onScreen, reported).forEach { ids ->
        reported += ids
        noticeScope.launch {
            try {
                ApiClient.api.notificationsSeen(NotificationsSeenBody(ids))
            } catch (e: Exception) {
                reported -= ids.toSet()
                if (e is CancellationException) throw e
            }
        }
    }
}

@Composable
private fun NoticesEmpty(filter: NoticeFilter, onShowAll: () -> Unit, onPrefs: () -> Unit, modifier: Modifier = Modifier) {
    when (filter) {
        // En Enviados esta lista no se pinta: tiene su propio vacío (SentNotices).
        NoticeFilter.SENT -> Unit
        NoticeFilter.ALL -> EmptyState(
            "No tienes avisos",
            "Aquí llegan las entregas, aprobaciones y menciones de tu equipo.",
            actionLabel = "Preferencias de avisos",
            onAction = onPrefs,
            icon = Icons.Outlined.NotificationsNone,
            modifier = modifier,
        )
        NoticeFilter.UNREAD -> EmptyState("Todo leído", "No tienes avisos pendientes de leer.", actionLabel = "Ver todos", onAction = onShowAll, icon = Icons.Outlined.DoneAll, modifier = modifier)
        NoticeFilter.ACTION -> EmptyState(
            "Nada por atender",
            "Cuando algo espere tu visto bueno o tu respuesta aparecerá aquí.",
            actionLabel = "Ver todos",
            onAction = onShowAll,
            icon = Icons.Outlined.TaskAlt,
            modifier = modifier,
        )
    }
}

@Composable
private fun LoadMoreFooter(failed: Boolean, onRetry: () -> Unit) {
    Box(Modifier.fillMaxWidth().heightIn(min = 56.dp), contentAlignment = Alignment.Center) {
        if (failed) {
            TextButton(onClick = onRetry) { Text("No se pudieron cargar más. Reintentar") }
        } else {
            CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = ArtaColors.Muted)
        }
    }
}

/** Ícono de línea de cada categoría (los mismos que el menú de la web). */
internal fun NoticeChannel.icon(): ImageVector = when (this) {
    NoticeChannel.CHAT -> Icons.Outlined.ChatBubbleOutline
    NoticeChannel.APPROVALS -> Icons.Outlined.TaskAlt
    NoticeChannel.TASKS -> ConceptIcon.Tarea
    NoticeChannel.FINANCE -> Icons.Outlined.Payments
    NoticeChannel.EVENTS -> ConceptIcon.Evento
    NoticeChannel.DOCUMENTS -> Icons.Outlined.Description
    NoticeChannel.GENERAL -> Icons.Outlined.NotificationsNone
}
