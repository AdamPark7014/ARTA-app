package com.artaproducciones.ops.ui.modules

import com.artaproducciones.ops.ui.common.todayInArta
import com.artaproducciones.ops.ui.theme.ConceptIcon
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.shape.RoundedCornerShape
import com.artaproducciones.ops.ui.theme.ArtaCard
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.outlined.BrokenImage
import androidx.compose.material.icons.outlined.ConfirmationNumber
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material.icons.outlined.RequestQuote
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.runtime.derivedStateOf
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import com.artaproducciones.ops.ui.theme.fadingEdges
import com.artaproducciones.ops.ui.theme.TABULAR
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Event
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.ScrollableTabRow
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.SubcomposeAsyncImage
import com.artaproducciones.ops.data.ActiveEntity
import com.artaproducciones.ops.data.EventModule
import com.artaproducciones.ops.data.Rbac
import com.artaproducciones.ops.data.Session
import com.artaproducciones.ops.data.api.ApiClient
import com.artaproducciones.ops.data.api.DirectBody
import com.artaproducciones.ops.data.api.EventChecklistRef
import com.artaproducciones.ops.data.api.EventDetailDto
import com.artaproducciones.ops.data.api.EventPoRef
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.data.api.ModulesSession
import com.artaproducciones.ops.data.api.TaskEventRef
import com.artaproducciones.ops.data.api.WitnessDto
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.ui.chat.RefBacklinksSection
import com.artaproducciones.ops.ui.common.Avatar
import com.artaproducciones.ops.ui.common.COMPACT_HEIGHT_DP
import com.artaproducciones.ops.ui.common.CONTENT_MAX_WIDTH_DP
import com.artaproducciones.ops.ui.common.LightStatusIconsOverCover
import com.artaproducciones.ops.ui.theme.ArtaProgressBar
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaType
import com.artaproducciones.ops.ui.theme.Button
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.OutlinedButton
import com.artaproducciones.ops.ui.theme.TextButton
import com.artaproducciones.ops.ui.theme.cardSurface
import kotlinx.coroutines.launch
import retrofit2.HttpException
import java.time.LocalDate

internal enum class NativeTab {
    // CHECKLIST, CAMPAIGN y ORDERS (12-12-2026: «todo debe ser nativo»). Desde el 13-12 su liga `?tab=` sin más abre la sección nativa;
    // con un formato, una orden o una acción (`checklist=`, `po=`, `nueva=`, `ver=`, `editar=`) sigue en la web (DeepLink.resolve).
    SUMMARY, CHECKLIST, CAMPAIGN, ORDERS, TASKS, ADENDUM, TESTIGOS, TEAM;

    companion object {
        /** `?tab=` de una liga `/events/<id>?tab=…` → pestaña con la que abre el hub; lo desconocido cae en Resumen. */
        fun fromKey(key: String?): NativeTab = when (key?.trim()?.lowercase()) {
            "tasks", "tareas" -> TASKS
            "adendum" -> ADENDUM
            "testigos" -> TESTIGOS
            "team", "equipo" -> TEAM
            "checklists", "checklist", "formatos" -> CHECKLIST
            "campaign" -> CAMPAIGN
            "ocs" -> ORDERS
            else -> SUMMARY
        }
    }
}

/** Un módulo del evento: se pinta aquí mismo ([tab]) o vive en la web ([webKey] = `?tab=`). */
private data class EventModuleTab(val label: String, val tab: NativeTab? = null, val webKey: String? = null) {
    /** La clave de la web (`?tab=`) con la que se agrupa en la barra. */
    val key: String get() = webKey ?: when (tab) {
        NativeTab.CHECKLIST -> "checklists"
        NativeTab.CAMPAIGN -> "campaign"
        NativeTab.ORDERS -> "ocs"
        NativeTab.TASKS -> "tasks"
        NativeTab.ADENDUM -> "adendum"
        NativeTab.TESTIGOS -> "testigos"
        NativeTab.TEAM -> "team"
        else -> "overview"
    }
}

/**
 * `TAB_GROUPS` de la web (EventTabBar). Minuta del 09-12-2026 (Arturo): cinco secciones al mismo nivel y sin pantallas
 * anidadas: Resumen, Checklist, Campaña, Órdenes y Addendums (los mismos rótulos cortos que iOS). Cada grupo lleva un solo módulo y
 * todos se pintan aquí mismo (12-12-2026: «todo debe ser nativo»).
 */
private val TAB_GROUPS = listOf(
    Triple("checklist", "Checklist", listOf("checklists")),
    Triple("campana", "Campaña", listOf("campaign")),
    Triple("ordenes", "Órdenes", listOf("ocs")),
    Triple("adendums", "Addendums", listOf("adendum")),
)

private fun groupOf(tab: NativeTab): String = when (tab) {
    NativeTab.SUMMARY, NativeTab.TASKS, NativeTab.TESTIGOS, NativeTab.TEAM -> "resumen"
    NativeTab.CHECKLIST -> "checklist"
    NativeTab.CAMPAIGN -> "campana"
    NativeTab.ORDERS -> "ordenes"
    NativeTab.ADENDUM -> "adendums"
}

/**
 * Mismo orden y mismas condiciones que `modules` en la página del evento de la web. Minuta del 09-12-2026: Corrida,
 * Convenios, Boletera, Tareas, Documentos, Testigos y Equipo ya no son pestañas (sus datos siguen).
 */
private fun eventModules(p: ModulesPerms, entity: String): List<EventModuleTab> = buildList {
    add(EventModuleTab("Resumen", tab = NativeTab.SUMMARY))
    if (p.canSeeModule(entity, EventModule.FORMATS)) add(EventModuleTab("Checklist", tab = NativeTab.CHECKLIST))
    if (p.canSeeModule(entity, EventModule.CAMPAIGN)) add(EventModuleTab("Campaña", tab = NativeTab.CAMPAIGN))
    if (p.canSeeModule(entity, EventModule.PO)) add(EventModuleTab("Órdenes", tab = NativeTab.ORDERS))
    if (p.canSeeModule(entity, EventModule.ADENDUM)) add(EventModuleTab("Addendums", tab = NativeTab.ADENDUM))
}

/** [initialTab]: el `?tab=` de la liga con la que se llegó (`tasks`, `adendum`, `testigos`, `team`); null = Resumen. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EventDetailScreen(eventId: String, nav: ModuleNav, initialTab: String? = null) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val haptics = rememberHaptics()
    val me = Session.currentUser?.id
    var event by remember(eventId) { mutableStateOf(ModulesStore.eventDetails[eventId]) }
    var perms by remember { mutableStateOf(ModulesStore.perms) }
    var refreshing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var tab by rememberSaveable { mutableStateOf(NativeTab.fromKey(initialTab)) }
    var group by rememberSaveable { mutableStateOf(groupOf(NativeTab.fromKey(initialTab))) }
    var creatingTask by remember { mutableStateOf(false) }
    // «Nuevo addendum» (12-12-2026) y «Solicitar orden de compra» (30-12-2026): el cuadro de captura sobrevive a girar la pantalla; el aviso de enviado sale en un Snackbar de Material.
    var addingAdendum by rememberSaveable { mutableStateOf(false) }
    var addingOrder by rememberSaveable { mutableStateOf(false) }
    val snackbar = remember { SnackbarHostState() }
    var openingChat by remember { mutableStateOf(false) }
    // Persona del equipo a la que se le está abriendo un directo (una a la vez).
    var openingDmWith by remember { mutableStateOf<String?>(null) }
    // `GET /testigos/event/:id`; null hasta que se abre la pestaña por primera vez.
    var witnesses by remember(eventId) { mutableStateOf<List<WitnessDto>?>(null) }
    var witnessError by remember(eventId) { mutableStateOf<String?>(null) }

    LaunchedEffect(eventId, tick) {
        try {
            perms = ModulesPerms(ModulesSession.me()).also { ModulesStore.perms = it }
            event = ModulesClient.api.event(eventId).also { ModulesStore.eventDetails[eventId] = it }
            error = null
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.userMessage()
        } finally {
            refreshing = false
        }
    }

    fun openChat() {
        if (openingChat) return
        openingChat = true
        scope.launch {
            try {
                val channel = ModulesClient.api.openEventChannel(eventId)
                haptics.confirm()
                nav.openChat(channel.id)
            } catch (e: Exception) {
                haptics.reject()
                toast(context, e.userMessage())
            } finally {
                openingChat = false
            }
        }
    }

    /** Mensaje directo con alguien del equipo (lo mismo que tocar a un miembro en la info del canal). */
    fun openDirect(userId: String) {
        if (openingDmWith != null) return
        openingDmWith = userId
        scope.launch {
            try {
                val channel = ApiClient.api.openDirect(DirectBody(userId))
                nav.openChat(channel.id)
            } catch (e: Exception) {
                haptics.reject()
                toast(context, e.userMessage())
            } finally {
                openingDmWith = null
            }
        }
    }

    val ev = event
    val p = perms
    val closed = ev?.status in CLOSED_EVENT
    // `Event.entity`; si una respuesta no lo trae, la entidad activa (de ahí se abrió el evento).
    val entity = ev?.entity ?: ActiveEntity.current.key
    val modules = if (p != null) eventModules(p, entity) else emptyList()
    // Una pestaña que ya no le toca (cambió el rol al recargar) cae en Resumen.
    val current = if (modules.any { it.tab == tab }) tab else NativeTab.SUMMARY

    // Aparte del evento: si falla, lo demás sigue. Un API aún sin la ruta (404) se lee como «sin testigos».
    LaunchedEffect(eventId, tick, current) {
        if (current != NativeTab.TESTIGOS) return@LaunchedEffect
        try {
            witnesses = ModulesClient.api.eventWitnesses(eventId)
            witnessError = null
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            if (e is HttpException && e.code() == 404) {
                witnesses = emptyList()
                witnessError = null
            } else {
                witnessError = e.userMessage()
            }
        }
    }

    val listState = rememberLazyListState()
    // El nombre sube a la barra solo cuando el encabezado (que ya lo dice en grande) se fue de vista.
    // 13-12-2026 (captura 17-evento-baja): con el héroe a medio salir la barra seguía transparente; la fecha del póster quedaba bajo
    // el reloj y la flecha y «abrir en la web» encima de las pestañas. Ahora la barra toma su fondo en cuanto lo que queda del héroe
    // cabe debajo de ella (barra de estado + EVENT_BAR_HEIGHT).
    val density = androidx.compose.ui.platform.LocalDensity.current
    val barBottomPx = WindowInsets.statusBars.getTop(density) + with(density) { EVENT_BAR_HEIGHT.toPx() }
    val headerGone by remember(barBottomPx) {
        derivedStateOf {
            val hero = listState.layoutInfo.visibleItemsInfo.firstOrNull { it.index == 0 }
            hero == null || hero.offset + hero.size <= barBottomPx
        }
    }

    // R12 (defecto 2): la pantalla va de borde a borde (el héroe cubre toda la barra de estado, también en horizontal) y solo el cuerpo se
    // limita a 640 dp: `side` es lo que sobra a cada lado (0 en un teléfono vertical).
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val side = ((maxWidth - CONTENT_MAX_WIDTH_DP.dp) / 2).coerceAtLeast(0.dp)
        val compactHeight = maxHeight < COMPACT_HEIGHT_DP.dp
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = {
                refreshing = true
                tick++
            },
            modifier = Modifier.fillMaxSize(),
        ) {
            PhaseSwap(listPhase(ev != null && p != null, error)) { phase ->
                when (phase) {
                    // R9: la barra flota sobre el contenido; el error y el esqueleto (sin héroe) empiezan debajo de ella.
                    ListPhase.Error -> ErrorState(error.orEmpty(), onRetry = { tick++ }, modifier = Modifier.statusBarsPadding().padding(top = EVENT_BAR_HEIGHT).padding(horizontal = side), accent = ModuleTint.Eventos)
                    ListPhase.Loading -> Box(Modifier.statusBarsPadding().padding(top = EVENT_BAR_HEIGHT).padding(horizontal = side)) { SkeletonList(4) }
                    ListPhase.Ready -> if (ev != null && p != null) // Sin degradado propio arriba (R6, defecto 19): la barra M3 ya cambia de tono al desplazar.
                    LazyColumn(Modifier.fillMaxSize(), state = listState, contentPadding = PaddingValues(start = side, top = 0.dp, end = side, bottom = bottomInset())) {
                        // Siempre el mismo número de renglones antes del encabezado (el título de la barra los cuenta).
                        // R9: primero el héroe (llega hasta arriba, bajo la barra flotante) y luego el aviso de error, si lo hay.
                        item { EventWebHeader(ev, closed, bleed = side, compactHeight = compactHeight) }
                        item { error?.let { msg -> InlineError(msg) { tick++ } } }
                        // Barra de la web: Resumen | Producción | Dinero | Venta y, debajo, los módulos del grupo.
                        // Lo nativo se pinta aquí; lo demás abre la vista web.
                        item {
                            val groups = TAB_GROUPS.mapNotNull { (key, label, keys) ->
                                val mods = keys.mapNotNull { k -> modules.firstOrNull { it.key == k } }
                                if (mods.isEmpty()) null else Triple(key, label, mods)
                            }
                            val shown = if (group == "resumen" || groups.any { it.first == group }) group else "resumen"
                            Column {
                                EventGroupBar(listOf("resumen" to "Resumen") + groups.map { it.first to it.second }, shown) { key ->
                                    haptics.tick()
                                    if (key == "resumen") {
                                        group = key
                                        tab = NativeTab.SUMMARY
                                    } else {
                                        val g = groups.firstOrNull { it.first == key } ?: return@EventGroupBar
                                        val native = g.third.firstOrNull { it.tab != null }
                                        if (native?.tab != null) {
                                            group = key
                                            tab = native.tab
                                        } else {
                                            g.third.firstOrNull()?.webKey?.let { nav.openWeb("/events/$eventId?tab=$it", g.third.first().label) }
                                        }
                                    }
                                }
                                val mods = groups.firstOrNull { it.first == shown }?.third.orEmpty()
                                // Cada sección lleva un solo módulo: sin segunda tira (minuta 09-12-2026).
                                if (mods.size > 1) {
                                    EventSubTabs(mods.map { Triple(it.label, 0, it.tab != null && it.tab == current) }) { i ->
                                        val m = mods[i]
                                        m.tab?.let { tab = it }
                                        m.webKey?.let { nav.openWeb("/events/$eventId?tab=$it", m.label) }
                                    }
                                }
                            }
                        }
                        when (current) {
                            NativeTab.SUMMARY -> {
                                eventSummaryItems(
                                    ev = ev,
                                    closed = closed,
                                    p = p,
                                    entity = entity,
                                    openSection = { target ->
                                        group = groupOf(target)
                                        tab = target
                                    },
                                    openPath = { path, label -> nav.openWeb(path, label) },
                                    openTasks = { nav.openTasks() },
                                    openUrl = { openInBrowser(context, it) },
                                )
                                item(key = "mencionado") { RefBacklinksSection("event", eventId, onOpen = { nav.openWeb(it) }) }
                            }
                            NativeTab.CHECKLIST -> checklistPaneItems(
                                ev = ev,
                                closed = closed,
                                canCreateFormats = Rbac.canCreateFormats(p.access, entity),
                                openWeb = { path, label -> nav.openWeb(path, label) },
                            )
                            NativeTab.CAMPAIGN -> campaignPaneItems(
                                ev = ev,
                                closed = closed,
                                canEdit = Rbac.canEditCampaign(p.access, entity),
                                openWeb = { path, label -> nav.openWeb(path, label) },
                            )
                            NativeTab.ORDERS -> ordersPaneItems(
                                ev = ev,
                                closed = closed,
                                canMakePo = p.canMakePo,
                                canAuthorize = p.canAuthorizePoFor(entity),
                                canMarkPaid = p.canMarkPaid,
                                request = { addingOrder = true },
                                openApproval = { poId -> nav.openApproval(poId = poId) },
                                openWeb = { path, label -> nav.openWeb(path, label) },
                            )
                            NativeTab.TASKS -> {
                                val today = todayInArta()
                                val ref = TaskEventRef(ev.id, ev.name, ev.status, ev.entity)
                                val open = ev.tasks.filter { it.status != "DONE" }.sortedBy { it.dueAt ?: "9999" }
                                val done = ev.tasks.filter { it.status == "DONE" }
                                item {
                                    SectionTitle("Pendientes", count = open.size) {
                                        if (!closed && p.canCreateTasks) {
                                            TextButton(onClick = { creatingTask = true }) {
                                                Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                                                Spacer(Modifier.width(4.dp))
                                                Text("Nueva tarea")
                                            }
                                        }
                                    }
                                }
                                if (ev.tasks.isEmpty()) {
                                    item { EmptyState("Sin tareas en este evento", if (closed) null else "Crea una y asígnala a una o varias personas.", icon = ConceptIcon.Tarea) }
                                } else if (open.isEmpty()) {
                                    item { Text("Todo al día.", color = ArtaColors.Muted, modifier = Modifier.padding(horizontal = 20.dp)) }
                                }
                                items(open, key = { "o-${it.id}" }) { t ->
                                    TaskRow(task = t.copy(event = t.event ?: ref), showAssignees = true, showEvent = false, today = today, onClick = { nav.openTask(t.id) }, modifier = Modifier.animateItem())
                                }
                                if (done.isNotEmpty()) {
                                    item { SectionTitle("Hechas", count = done.size) }
                                    items(done, key = { "d-${it.id}" }) { t ->
                                        TaskRow(task = t.copy(event = t.event ?: ref), showAssignees = true, showEvent = false, today = today, onClick = { nav.openTask(t.id) }, modifier = Modifier.animateItem())
                                    }
                                }
                            }
                            NativeTab.ADENDUM -> {
                                // 12-12-2026 (Adam): se pide aquí mismo («Nuevo addendum», quien tiene `po.edit` y con el evento abierto); quien
                                // decide lo autoriza o lo paga en Aprobaciones y los demás lo ven en su página de la web.
                                val canAdd = !closed && p.canMakePo
                                val rows = ev.purchaseOrders.filter { it.paymentMethod == "ADENDUM" }.sortedByDescending { it.createdAt.orEmpty() }
                                val summary = Adendums.summarize(rows)
                                item {
                                    SectionTitle("Addendums", count = rows.size.takeIf { it > 0 }) {
                                        if (canAdd) {
                                            TextButton(onClick = { addingAdendum = true }) {
                                                Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                                                Spacer(Modifier.width(4.dp))
                                                Text("Nuevo addendum")
                                            }
                                        }
                                    }
                                }
                                if (rows.isEmpty()) {
                                    item {
                                        EmptyState(
                                            "Sin addendums",
                                            if (canAdd) "Pídele a la boletera que le pague a un tercero; se descuenta de la venta en el corte." else "Cuando se haga uno, aparecerá aquí.",
                                            actionLabel = if (canAdd) "Nuevo addendum" else null,
                                            onAction = if (canAdd) ({ addingAdendum = true }) else null,
                                            icon = Icons.Outlined.RequestQuote,
                                        )
                                    }
                                } else if (summary.people.isNotEmpty()) {
                                    item(key = "adendum-resumen") { AdendumSummaryCard(summary, Modifier.animateItem()) }
                                }
                                items(rows, key = { "a-${it.id}" }) { po ->
                                    AdendumRow(
                                        po,
                                        onOpenOrder = {
                                            when (OrdersSection.destination(po, p.canAuthorizePoFor(entity), p.canMarkPaid)) {
                                                OrdersSection.Destination.APPROVALS -> nav.openApproval(poId = po.id)
                                                OrdersSection.Destination.WEB -> nav.openWeb("/purchase-orders/${Uri.encode(po.id)}", "Addendum")
                                            }
                                        },
                                        modifier = Modifier.animateItem(),
                                    )
                                }
                            }
                            NativeTab.TESTIGOS -> {
                                // Solo lectura: subirlos sigue siendo del panel web.
                                val list = witnesses
                                witnessError?.let { msg -> item { InlineError(msg) { tick++ } } }
                                item { SectionTitle("Testigos de publicidad", count = list?.size?.takeIf { it > 0 }) }
                                when {
                                    list == null && witnessError == null -> item { SkeletonList(3) }
                                    list != null && list.isEmpty() -> item {
                                        EmptyState("Sin testigos todavía", "Cuando se suban, aparecerán aquí.", icon = Icons.Outlined.PhotoLibrary)
                                    }
                                    list != null -> items(list, key = { "w-${it.id}" }) { w -> WitnessCard(w, Modifier.animateItem()) }
                                    else -> Unit
                                }
                            }
                            NativeTab.TEAM -> {
                                // Contabilidad y practicantes no entran solos al canal: el API responde 403.
                                if (Rbac.canJoinEventChannels(p.role)) {
                                    item {
                                        Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Text(
                                                "La conversación de producción del evento: avisos, fotos, documentos y llamadas al equipo.",
                                                color = ArtaColors.Muted,
                                            )
                                            Button(onClick = { openChat() }, enabled = !openingChat, modifier = Modifier.fillMaxWidth()) {
                                                if (openingChat) {
                                                    BusyLabel(true, "Abrir chat del evento")
                                                } else {
                                                    Icon(Icons.Default.Forum, contentDescription = null, modifier = Modifier.size(18.dp))
                                                    Spacer(Modifier.width(8.dp))
                                                    Text("Abrir chat del evento")
                                                }
                                            }
                                        }
                                    }
                                }
                                val people = ev.tasks.flatMap { it.assigneePeople() + listOfNotNull(it.createdBy) }
                                    .filter { it.id.isNotEmpty() && it.fullName.isNotBlank() }
                                    .distinctBy { it.id }
                                    .sortedBy { it.fullName }
                                item { SectionTitle("Personas con tareas aquí", count = people.size.takeIf { it > 0 }) }
                                if (people.isEmpty()) {
                                    item { Text("Nadie tiene tareas en este evento todavía.", color = ArtaColors.Muted, modifier = Modifier.padding(horizontal = 20.dp)) }
                                }
                                items(people, key = { "p-${it.id}" }) { person ->
                                    val count = ev.tasks.count { it.status != "DONE" && it.isAssignee(person.id) }
                                    val isMe = person.id == me
                                    // Tocar a alguien abre un directo con esa persona (como los miembros en la info del canal).
                                    Row(
                                        Modifier
                                            .fillMaxWidth()
                                            .clickable(enabled = !isMe, role = Role.Button, onClickLabel = "Escribirle a ${firstName(person.fullName)}") { openDirect(person.id) }
                                            .heightIn(min = 48.dp)
                                            .padding(horizontal = 20.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Avatar(person.fullName, size = 36.dp)
                                        Spacer(Modifier.width(12.dp))
                                        Text(person.fullName + if (isMe) " (tú)" else "", modifier = Modifier.weight(1f))
                                        if (openingDmWith == person.id) {
                                            CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = ArtaColors.Gold)
                                        } else if (count > 0) {
                                            Text(if (count == 1) "1 pendiente" else "$count pendientes", style = MaterialTheme.typography.bodySmall, color = ArtaColors.Muted)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        // R10 (defecto 1): con el héroe detrás, los íconos de la barra de estado van claros (en ARTA eran negros sobre la foto oscura, 1.15:1);
        // con el héroe fuera de vista o en el tema oscuro (que ya los trae claros) se queda el estilo que tenía.
        LightStatusIconsOverCover(enabled = ev != null && p != null && !headerGone && !LocalArtaTokens.current.isDark)
        // R9 (defecto 7): la barra flota sobre el héroe (el póster llega hasta arriba, como en Material 3) con la flecha y la acción en
        // círculos translúcidos; al desplazar toma el fondo de la página y dice el nombre del evento (R7: sin el rótulo «Evento»
        // mientras el héroe ya lo dice en grande).
        EventTopBar(
            title = if (headerGone && ev != null) ev.name else "",
            overHero = ev != null && p != null && !headerGone,
            onBack = { nav.back() },
            onOpenWeb = { nav.openWeb("/events/$eventId", ev?.name) },
        )
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(horizontal = 16.dp, vertical = 12.dp))
    }

    if (addingAdendum && ev != null) {
        NuevoAdendumSheet(
            eventId = ev.id,
            onDismiss = { addingAdendum = false },
            onSent = {
                addingAdendum = false
                ModulesStore.approvals = null
                tick++
                scope.launch { snackbar.showSnackbar("Addendum enviado a autorizar") }
            },
        )
    }

    if (addingOrder && ev != null) {
        NuevaOrdenSheet(
            eventId = ev.id,
            eventName = ev.name,
            onDismiss = { addingOrder = false },
            onSent = {
                addingOrder = false
                ModulesStore.approvals = null
                tick++
                scope.launch { snackbar.showSnackbar("Orden enviada a autorizar") }
            },
        )
    }

    if (creatingTask && ev != null) {
        TaskFormSheet(
            presetEventId = ev.id,
            presetEventName = ev.name,
            onDismiss = { creatingTask = false },
            onSaved = {
                creatingTask = false
                ModulesStore.taskLists.clear()
                tick++
            },
        )
    }
}

/**
 * La barra de arriba del detalle del evento. Sobre el héroe ([overHero]) es transparente y la flecha y la acción van en un círculo
 * translúcido del color de la página (legibles sobre cualquier póster); con el héroe fuera de vista toma el fondo de la página con
 * su línea fina y el nombre del evento.
 */
@Composable
private fun EventTopBar(title: String, overHero: Boolean, onBack: () -> Unit, onOpenWeb: () -> Unit) {
    val t = LocalArtaTokens.current
    val background by androidx.compose.animation.animateColorAsState(if (overHero) Color.Transparent else t.bg, label = "eventBar")
    val line = ArtaColors.Line
    val chip = IconButtonDefaults.iconButtonColors(
        containerColor = if (overHero) t.surface.copy(alpha = 0.6f) else Color.Transparent,
        contentColor = t.text,
    )
    Row(
        Modifier
            .fillMaxWidth()
            .background(background)
            .drawBehind { if (!overHero) drawLine(line, Offset(0f, size.height - 0.5f), Offset(size.width, size.height - 0.5f), 1f) }
            .statusBarsPadding()
            .height(EVENT_BAR_HEIGHT)
            .padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = onBack, colors = chip) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Atrás") }
        Text(
            title,
            modifier = Modifier.weight(1f).padding(horizontal = 4.dp),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold,
            fontSize = 17.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        IconButton(onClick = onOpenWeb, colors = chip) { Icon(Icons.AutoMirrored.Filled.OpenInNew, contentDescription = "Abrir en la web") }
    }
}

/** Barra de avance de 3 dp del sistema: acento sobre la línea (sin verde al llegar al 100 %). */
@Composable
internal fun ProgressLine(value: Float, modifier: Modifier = Modifier) {
    val t = LocalArtaTokens.current
    Box(modifier.fillMaxWidth().height(3.dp).clip(RoundedCornerShape(50)).background(t.line)) {
        Box(Modifier.fillMaxWidth(value.coerceIn(0f, 1f)).fillMaxHeight().clip(RoundedCornerShape(50)).background(t.accentBrush))
    }
}

/** Liga externa (boletera, publicación de un testigo), en el navegador del teléfono. */
private fun openInBrowser(context: Context, url: String) {
    runCatching {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url.trim())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }.onFailure { toast(context, "No se pudo abrir la liga.") }
}

/** Archivo o liga de una tarjeta: una fila de texto con el área de toque completa. */
@Composable
private fun AttachmentLine(label: String, icon: ImageVector, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).heightIn(min = 48.dp).padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = ArtaColors.Gold, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text(label, style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
    }
}

/**
 * Un addendum: a quién, a qué cuenta, cuánto, en qué estado y su archivo. La tarjeta abre el archivo (si lo
 * hay); la orden misma se abre con su propio renglón ([onOpenOrder]): un toque, un destino.
 */
@Composable
private fun AdendumRow(po: EventPoRef, onOpenOrder: () -> Unit, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val file = po.adendumFileUrl?.takeIf { it.isNotBlank() }
    val openFile: (() -> Unit)? = file?.let { { openRemoteFile(context, scope, it, po.adendumFileName) } }
    ModuleCard(modifier.padding(horizontal = 16.dp, vertical = 4.dp), onClick = openFile, onClickLabel = "Abrir el archivo del addendum") {
        Row(verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    po.adendumPerson?.takeIf { it.isNotBlank() } ?: po.vendorName?.takeIf { it.isNotBlank() } ?: "Sin persona",
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(poPaymentLabel(PayRules.effective(po.paymentMethod, po.adendumMethod)), style = MaterialTheme.typography.bodySmall, color = ArtaColors.Muted)
                PayRules.accountLine(po.payBank, po.adendumAccount)?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = TABULAR), color = ArtaColors.Muted)
                }
                localDateOf(po.createdAt)?.let {
                    Text(shortDate(it), style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = TABULAR), color = ArtaColors.Tertiary)
                }
            }
            Spacer(Modifier.width(12.dp))
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(moneyShort(po.amount?.toDoubleOrNull()), style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = TABULAR), fontWeight = FontWeight.SemiBold)
                Pill(poStatusLabel(po.status), poStatusColor(po.status))
            }
        }
        if (openFile != null) {
            AttachmentLine(po.adendumFileName?.takeIf { it.isNotBlank() } ?: "Ver archivo", Icons.Default.AttachFile, openFile)
        }
        // Además del archivo, el addendum mismo: ahí se autoriza y se paga.
        AttachmentLine("Ver el addendum", Icons.AutoMirrored.Filled.OpenInNew, onOpenOrder)
    }
}

/** Un testigo de publicidad: la foto si es imagen, el medio, de qué trata y quién lo subió. */
@Composable
private fun WitnessCard(w: WitnessDto, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val file = w.fileUrl?.takeIf { it.isNotBlank() }
    val isImage = file != null && w.mimeType?.startsWith("image/") == true
    ModuleCard(modifier.padding(horizontal = 16.dp, vertical = 4.dp)) {
        if (file != null && isImage) {
            SubcomposeAsyncImage(
                model = ApiClient.resolveUrl(file),
                contentDescription = w.title,
                // Fit respeta la proporción de la foto: sin recortes en verticales ni panorámicas.
                contentScale = ContentScale.Fit,
                loading = { Box(Modifier.fillMaxWidth().height(160.dp).background(ArtaColors.Surface2)) },
                error = {
                    Box(Modifier.fillMaxWidth().height(160.dp).background(ArtaColors.Surface2), contentAlignment = Alignment.Center) {
                        Icon(Icons.Outlined.BrokenImage, "No se pudo mostrar", tint = ArtaColors.Muted)
                    }
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 280.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .clickable(role = Role.Button, onClickLabel = "Abrir la foto") { openRemoteFile(context, scope, file, w.fileName ?: w.title) },
            )
            Spacer(Modifier.height(10.dp))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Pill(witnessMediumLabel(w.medium), ArtaColors.Muted)
            if (w.isPublic) Pill("En el sitio", ArtaColors.Ok)
        }
        if (w.title.isNotBlank()) {
            Spacer(Modifier.height(6.dp))
            Text(w.title, fontWeight = FontWeight.SemiBold)
        }
        w.note?.takeIf { it.isNotBlank() }?.let {
            Spacer(Modifier.height(2.dp))
            Text(it, style = MaterialTheme.typography.bodySmall, color = ArtaColors.Muted)
        }
        val meta = listOfNotNull(dueDate(w.publishedAt)?.let { shortDate(it) }, w.createdBy?.fullName?.takeIf { it.isNotBlank() }).joinToString(" · ")
        if (meta.isNotBlank()) {
            Spacer(Modifier.height(2.dp))
            Text(meta, style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = TABULAR), color = ArtaColors.Tertiary)
        }
        if (file != null && !isImage) {
            AttachmentLine(w.fileName?.takeIf { it.isNotBlank() } ?: "Abrir archivo", Icons.Default.AttachFile) {
                openRemoteFile(context, scope, file, w.fileName ?: w.title)
            }
        }
        w.link?.takeIf { it.isNotBlank() }?.let { link ->
            AttachmentLine("Abrir liga", Icons.AutoMirrored.Filled.OpenInNew) { openInBrowser(context, link) }
        }
    }
}

/** Resumen como la web: «Lo siguiente», cifras, formatos más atrasados, notas, datos del evento y venta en línea. */
private fun androidx.compose.foundation.lazy.LazyListScope.eventSummaryItems(
    ev: EventDetailDto,
    closed: Boolean,
    p: ModulesPerms,
    entity: String,
    openSection: (NativeTab) -> Unit,
    openPath: (path: String, label: String) -> Unit,
    openTasks: () -> Unit,
    openUrl: (String) -> Unit,
) {
    val checklists = ev.checklists
    val ready = checklists.count { it.bucket(closed) == ChecklistBucket.READY }
    val todo = checklists.count { it.bucket(closed) == ChecklistBucket.TODO }
    val review = checklists.count { it.bucket(closed) == ChecklistBucket.REVIEW }
    val behind = checklists.filter { it.bucket(closed) != ChecklistBucket.READY }.sortedBy { it.progressPct ?: 0.0 }
    val orders = ev.purchaseOrders
    val pending = orders.count { it.status == "PENDING_AUTH" }
    // La cifra junta órdenes y addendums: se dice cuántos hay de cada uno.
    val pendingAdendums = orders.count { it.status == "PENDING_AUTH" && it.paymentMethod == "ADENDUM" }
    val pendingLabel = listOfNotNull(
        (pending - pendingAdendums).takeIf { it > 0 }?.let { if (it == 1) "1 orden" else "$it órdenes" },
        pendingAdendums.takeIf { it > 0 }?.let { if (it == 1) "1 addendum" else "$it addendums" },
    ).joinToString(" y ")
    val pendingSum = orders.filter { it.status == "PENDING_AUTH" }.sumOf { it.amount?.toDoubleOrNull() ?: 0.0 }
    val toPay = orders.filter { it.status == "AUTHORIZED" }.sumOf { it.amount?.toDoubleOrNull() ?: 0.0 }
    val seesPo = p.canSeeModule(entity, EventModule.PO)
    val seesFormats = p.canSeeModule(entity, EventModule.FORMATS)
    val openChecklist: (EventChecklistRef) -> Unit = { c -> openPath(ChecklistSection.openPath(ev.id, c.id), c.title ?: "Formato") }
    // Contabilidad (Adam, 30-12-2026): del evento, solo su dinero; ni formatos, ni venta en línea.
    val moneyOnly = Rbac.seesOnlyMoney(p.role)
    val next = if (moneyOnly) null else eventNextSteps(
        ev,
        closed = closed,
        canAddFormats = Rbac.canCreateFormats(p.access, entity),
        seesFormats = seesFormats,
        seesTasks = p.canSeeModule(entity, EventModule.TASKS),
        canAuthorizePo = p.canAuthorizePoFor(entity),
        // Agregar formatos se hace en la web (ahí se eligen las plantillas); ver los que esperan autorización es la lista nativa.
        openFormats = { ver -> if (ver == "agregar") openPath(ChecklistSection.addPath(ev.id), "Formatos") else openSection(NativeTab.CHECKLIST) },
        openChecklist = openChecklist,
        openOrders = { openSection(NativeTab.ORDERS) },
        openTasks = openTasks,
    )
    // R9 (defecto 7): «Lo siguiente» ya nombra al formato más atrasado (con su responsable y su plazo); la lista de abajo no lo repite.
    val named = next?.named
    val others = behind.filter { it.id != named?.id }
    val fmtList = when {
        named == null -> behind.ifEmpty { checklists }
        others.isNotEmpty() -> others
        else -> checklists.filter { it.id != named.id }
    }.take(4)
    val fmtTitle = when {
        named != null && others.isNotEmpty() -> "Otros formatos atrasados"
        named == null && behind.isNotEmpty() -> "Formatos más atrasados"
        else -> "Formatos"
    }
    // R9 (defecto 7): 12 dp bajo las pestañas, como entre tarjetas (eran 8).
    if (next != null) item(key = "next") { EventNextInk(next, Modifier.padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 6.dp)) }
    if (checklists.isNotEmpty() || (seesPo && orders.isNotEmpty())) {
        item(key = "tiles") {
            EventTilesRow { m ->
                if (checklists.isNotEmpty() && !moneyOnly) {
                    // R7 (defecto 2): la misma medida que Inicio y Eventos («3 de 8»), no el promedio de avance.
                    EventWebTile(
                        "Formatos", "$ready de ${checklists.size}",
                        if (todo > 0) "$todo por terminar" else if (review > 0) "$review por autorizar" else "Todos terminados",
                        warn = false, onClick = { openSection(NativeTab.CHECKLIST) }, modifier = m,
                        progress = ready.toFloat() / checklists.size,
                        // R8b (defecto 3): sin el renglón «Siguiente: …» (ya lo dice «Lo siguiente»); la tarjeta remata en botón como Órdenes.
                        actionLabel = if (seesFormats) "Ver formatos" else null,
                        onAction = { openSection(NativeTab.CHECKLIST) },
                        actionColor = ModuleTint.Eventos,
                    )
                }
                if (seesPo) {
                    val canAuthorize = p.canAuthorizePoFor(entity)
                    // R7 (defecto 16): la cifra es dinero («$37,700») y debajo cuántas órdenes; nunca «1 / de 1».
                    EventWebTile(
                        "Órdenes y addendums",
                        when {
                            orders.isEmpty() -> null
                            pending > 0 -> moneyShort(pendingSum)
                            toPay > 0 -> moneyShort(toPay)
                            else -> "${orders.size}"
                        },
                        when {
                            orders.isEmpty() -> "Sin órdenes todavía"
                            pending > 0 -> pendingLabel
                            toPay > 0 -> "autorizado por pagar"
                            else -> "en el evento"
                        },
                        warn = pending > 0, onClick = { openSection(NativeTab.ORDERS) }, modifier = m,
                        actionLabel = if (pending > 0 && canAuthorize && !closed) "Autorizar" else null,
                        onAction = { openSection(NativeTab.ORDERS) },
                    )
                }
                if (moneyOnly) {
                    val paid = orders.filter { it.status == "PAID" }
                    EventWebTile(
                        "Pagado", if (paid.isEmpty()) null else moneyShort(paid.sumOf { it.amount?.toDoubleOrNull() ?: 0.0 }),
                        when (paid.size) { 0 -> "Sin pagos todavía"; 1 -> "1 pago"; else -> "${paid.size} pagos" },
                        warn = false, onClick = { openSection(NativeTab.ORDERS) }, modifier = m,
                    )
                }
            }
        }
    }
    // Minuta 09-12-2026: el cierre (venta, inversión, resultado, aforo, socios) se llena en la web; aquí, la entrada.
    val started = runCatching { java.time.Instant.parse(ev.startsAt) < java.time.Instant.now() }.getOrDefault(false)
    if ((closed || started) && (p.isDirection || p.hasAny("finance.view", "finanzas.view"))) {
        item(key = "cierre") {
            EventWebSurface("Cierre del evento", trailing = { EventQuietButton("Abrir", outlined = true) { openPath("/events/${ev.id}", "Cierre del evento") } }) {
                Text("Venta, inversión, resultado, aforo y socios.", fontSize = 15.sp, color = ArtaColors.Muted)
            }
        }
    }
    // Minuta 09-12-2026: sin «formatos atrasados» ni «Notas» en el Resumen (igual que la web).
    item(key = "facts") {
        val facts = buildList {
            ev.artist?.takeIf { it.isNotBlank() && it != ev.name }?.let { add("Artista" to it) }
            // R6 (defecto 19): la fecha y el horario ya los dice la cabecera; no se repiten aquí.
            if (!moneyOnly) add("Funciones" to (ev.functions?.toString() ?: "—"))
            add("Recinto" to (listOfNotNull(ev.venue?.takeIf { it.isNotBlank() }, ev.city?.takeIf { it.isNotBlank() }).joinToString(", ").ifEmpty { "—" }))
            add("Promotor" to (ev.promoter?.trim()?.takeIf { it.isNotEmpty() } ?: "—"))
            // La descripción con su etiqueta y el mismo divisor que los demás renglones.
            ev.description?.trim()?.takeIf { it.isNotEmpty() && !moneyOnly }?.let { add("Descripción" to it) }
        }
        EventWebSurface("Datos del evento") {
            EventFactsList(facts)
        }
    }
    // La venta en línea se abre aparte: algunas boleteras no se dejan embeber (igual que la web).
    ev.boleteraUrl?.trim()?.takeIf { it.isNotEmpty() && !moneyOnly }?.let { url ->
        item(key = "boletera") {
            EventWebSurface("Venta en línea", trailing = { EventQuietButton("Abrir aparte", outlined = true) { openUrl(url) } }) {
                val host = runCatching { Uri.parse(url).host?.removePrefix("www.") }.getOrNull() ?: url
                Text(host, fontSize = 15.sp, color = ArtaColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}
