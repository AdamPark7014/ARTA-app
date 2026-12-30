package com.artaproducciones.ops.ui.modules

import android.net.Uri
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.artaproducciones.ops.data.ActiveEntity
import com.artaproducciones.ops.data.api.AdvanceDto
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.data.api.ModulesSession
import com.artaproducciones.ops.data.api.PoDetailDto
import com.artaproducciones.ops.data.api.PoRowDto
import com.artaproducciones.ops.data.api.TaskDto
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaType
import com.artaproducciones.ops.ui.theme.Button
import com.artaproducciones.ops.ui.theme.OutlinedButton
import com.artaproducciones.ops.ui.theme.SegmentedControl
import com.artaproducciones.ops.ui.theme.TABULAR
import com.artaproducciones.ops.ui.theme.TextButton
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import retrofit2.HttpException

/** Una OC con la entidad de la que se pidió (la autorización depende de ella). */
internal data class PoItem(val row: PoRowDto, val entity: String)

internal data class ApprovalsData(
    val tasksToReview: List<TaskDto>,
    val requested: List<TaskDto>,
    val orders: List<PoItem>,
    val canPayNow: Boolean,
    val advances: List<AdvanceDto> = emptyList(),
) {
    fun toAuthorize(p: ModulesPerms) = orders.filter {
        poIsPending(it.row.status) && it.row.eventStatus !in CLOSED_EVENT && p.canAuthorizePoFor(it.entity)
    }

    fun toPay(p: ModulesPerms) = orders.filter {
        p.canMarkPaid && it.row.status == "AUTHORIZED" && it.row.eventStatus !in CLOSED_EVENT
    }

    /** Por aprobar primero, luego por pagar; las más viejas arriba. */
    val actionableAdvances: List<AdvanceDto>
        get() = advances.filter { it.isActionable() }.sortedWith(compareBy({ it.advanceStatus != "PENDING" }, { it.createdAt ?: "" }))

    /**
     * El globo del mosaico «Órdenes» en Inicio y en Todo: lo que espera mi autorización más lo que espera mi pago. Un solo
     * cálculo para las dos pantallas (R8, defecto 4: Inicio decía 1 y Todo 2).
     */
    fun ordersBadge(p: ModulesPerms) = toAuthorize(p).size + toPay(p).size

    fun pendingCount(p: ModulesPerms) = tasksToReview.size + toAuthorize(p).size + toPay(p).size + actionableAdvances.size
}

/** Anticipos de la entidad activa que esperan mi decisión. */
private suspend fun fetchPendingAdvances(): List<AdvanceDto> = ModulesClient.api.pendingAdvances(ActiveEntity.param)

/** El API filtra por permisos; si la ruta aún no existe (404) o falla, la sección no aparece. */
internal suspend fun loadPendingAdvances(p: ModulesPerms): List<AdvanceDto> =
    if (p.approvesMoney || p.has("finance.edit")) runCatching { fetchPendingAdvances() }.getOrDefault(emptyList()) else emptyList()

/**
 * Lo que espera mi decisión, solo de la entidad activa. Tareas: las que pedí (dirección ve
 * todas las de su operación, como en el API). OC: `GET /analytics/purchase-orders?entity=`.
 */
internal suspend fun loadApprovals(p: ModulesPerms): ApprovalsData = coroutineScope {
    val active = ActiveEntity.param
    val ops = p.opsEntity
    val requested = async { ModulesClient.api.requestedTasks(active) }
    val review = async {
        if (p.isDirection) ModulesClient.api.workload("PENDING_APPROVAL", active) else null
    }
    val orders = async {
        if (p.approvesMoney && ops != null) {
            runCatching { ModulesClient.api.poAnalytics(ops).orders.map { PoItem(it, ops) } }.getOrDefault(emptyList())
        } else {
            emptyList()
        }
    }
    val window = async { if (p.canMarkPaid) runCatching { ModulesClient.api.poWindow().canPayNow }.getOrDefault(false) else false }
    val advances = async { loadPendingAdvances(p) }
    val mine = requested.await()
    ApprovalsData(
        tasksToReview = (review.await() ?: mine.filter { it.status == "PENDING_APPROVAL" })
            .filter { p.canReviewTask(it) }
            .sortedBy { it.submittedAt ?: it.updatedAt ?: "" },
        requested = mine,
        orders = orders.await(),
        canPayNow = window.await(),
        advances = advances.await(),
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ApprovalsScreen(nav: ModuleNav, focusAdvanceId: String? = null, focusPoId: String? = null) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val haptics = rememberHaptics()
    var perms by remember { mutableStateOf(ModulesStore.perms) }
    // Con una tarjeta por enfocar (viene de un aviso) se espera lo fresco: la caché diría que ya no está.
    var data by remember {
        mutableStateOf(if (focusAdvanceId == null && focusPoId == null) ModulesStore.approvals else null)
    }
    var refreshing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var tab by rememberSaveable { mutableIntStateOf(0) }
    var openPo by remember { mutableStateOf<PoItem?>(null) }
    var rejectTask by remember { mutableStateOf<TaskDto?>(null) }
    var busyId by remember { mutableStateOf<String?>(null) }
    var rejectAdvance by remember { mutableStateOf<AdvanceDto?>(null) }
    var confirmPaid by remember { mutableStateOf<AdvanceDto?>(null) }
    var highlightAdvance by remember { mutableStateOf<String?>(null) }
    var focusHandled by rememberSaveable { mutableStateOf(false) }
    val snackbar = remember { SnackbarHostState() }
    val listState = rememberLazyListState()

    LaunchedEffect(tick) {
        try {
            val p = ModulesPerms(ModulesSession.me())
            perms = p
            ModulesStore.perms = p
            data = loadApprovals(p)
            error = null
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.userMessage()
        } finally {
            refreshing = false
        }
    }
    LaunchedEffect(data) { data?.let { ModulesStore.approvals = it } }

    fun reviewTask(t: TaskDto, note: String?) {
        busyId = t.id
        scope.launch {
            try {
                if (note == null) ModulesClient.api.approveTask(t.id) else ModulesClient.api.rejectTask(t.id, mapOf("note" to note))
                data = data?.let { d -> d.copy(tasksToReview = d.tasksToReview.filter { it.id != t.id }) }
                ModulesStore.taskLists.clear()
                haptics.confirm()
                toast(context, if (note == null) "Entrega aprobada" else "Corrección pedida")
            } catch (e: Exception) {
                haptics.reject()
                toast(context, e.userMessage())
            } finally {
                busyId = null
            }
        }
    }

    fun notify(message: String) {
        scope.launch { snackbar.showSnackbar(message) }
    }

    /** Optimista: la tarjeta sale de la lista y vuelve a su lugar si el API falla; un 409 recarga lo del servidor. */
    fun resolveAdvance(a: AdvanceDto, action: String, reason: String? = null) {
        val before = data ?: return
        val index = before.advances.indexOfFirst { it.id == a.id }
        if (index < 0) return
        data = before.copy(advances = before.advances.filterNot { it.id == a.id })
        scope.launch {
            try {
                when (action) {
                    "approve" -> ModulesClient.api.approveAdvance(a.id)
                    "reject" -> ModulesClient.api.rejectAdvance(a.id, mapOf("reason" to reason))
                    else -> ModulesClient.api.markAdvancePaid(a.id)
                }
                haptics.confirm()
                notify(
                    when (action) {
                        "approve" -> "Anticipo aprobado"
                        "reject" -> "Anticipo rechazado"
                        else -> "Anticipo marcado como pagado"
                    },
                )
                // Quien aprueba también puede pagar: el mismo anticipo vuelve como «Por pagar».
                runCatching { fetchPendingAdvances() }.getOrNull()?.let { list -> data = data?.copy(advances = list) }
            } catch (e: Exception) {
                haptics.reject()
                notify(e.userMessage())
                val fresh = if (e is HttpException && e.code() == 409) {
                    runCatching { fetchPendingAdvances() }.getOrNull()
                } else {
                    null
                }
                data = data?.let { d ->
                    when {
                        fresh != null -> d.copy(advances = fresh)
                        d.advances.any { it.id == a.id } -> d
                        else -> d.copy(advances = d.advances.toMutableList().apply { add(index.coerceAtMost(size), a) })
                    }
                }
            }
        }
    }

    val p = perms
    val d = data

    // El aviso de una OC abre su detalle en cuanto llega la lista fresca. Si ya no es mía (la autorizó
    // otro, se pagó, o no me toca), la orden misma en la web toma el lugar de esta pantalla: nunca la
    // lista genérica con un aviso, ni la lista asomándose detrás.
    LaunchedEffect(d != null, focusPoId) {
        val id = focusPoId ?: return@LaunchedEffect
        val loaded = data ?: return@LaunchedEffect
        if (focusHandled) return@LaunchedEffect
        focusHandled = true
        val order = loaded.orders.firstOrNull { it.row.id == id }
        if (order == null) {
            nav.replaceWithWeb("/purchase-orders?po=${Uri.encode(id)}", "Órdenes de compra")
            return@LaunchedEffect
        }
        openPo = order
    }

    LaunchedEffect(d != null, focusAdvanceId) {
        val id = focusAdvanceId ?: return@LaunchedEffect
        val loaded = data ?: return@LaunchedEffect
        val pp = perms ?: return@LaunchedEffect
        if (focusHandled) return@LaunchedEffect
        focusHandled = true
        tab = 0
        val index = loaded.advanceListIndex(pp, id, hasError = error != null)
        if (index == null) {
            nav.replaceWithWeb("/advances?advance=${Uri.encode(id)}", "Anticipos")
            return@LaunchedEffect
        }
        highlightAdvance = id
        runCatching { listState.animateScrollToItem(index) }
        delay(4_000)
        highlightAdvance = null
    }

    Column(Modifier.fillMaxSize()) {
        DetailTopBar("Aprobaciones", onBack = { nav.back() })
        val pending = if (p != null && d != null) d.pendingCount(p) else 0
        // El mismo segmentado del sistema que en Tareas y en el evento (y que iOS), no pestañas subrayadas.
        SegmentedControl(
            options = listOf(if (pending > 0) "Pendientes · $pending" else "Pendientes", "Historial"),
            selected = tab,
            onSelect = { tab = it },
            modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp),
        )
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = {
                refreshing = true
                tick++
            },
            modifier = Modifier.fillMaxSize(),
        ) {
            val view = when (listPhase(d != null && p != null, error)) {
                ListPhase.Error -> "error"
                ListPhase.Loading -> "loading"
                ListPhase.Ready -> if (tab == 0) "pending" else "history"
            }
            PhaseSwap(view) { phase ->
                when (phase) {
                    "error" -> ErrorState(error.orEmpty(), onRetry = { tick++ })
                    "loading" -> SkeletonList()
                    "pending" -> if (d != null && p != null) PendingList(
                        data = d,
                        perms = p,
                        error = error,
                        busyId = busyId,
                        onRetry = { tick++ },
                        onOpenTask = { nav.openTask(it.id) },
                        onApprove = { reviewTask(it, null) },
                        onReject = { rejectTask = it },
                        onOpenPo = { openPo = it },
                        onOpenAdvances = { nav.openWeb("/advances", "Anticipos") },
                        onOpenEvent = { nav.openEvent(it) },
                        listState = listState,
                        highlightAdvance = highlightAdvance,
                        onOpenFile = { a, url -> openRemoteFile(context, scope, url, a.label) },
                        onApproveAdvance = { resolveAdvance(it, "approve") },
                        onRejectAdvance = { rejectAdvance = it },
                        onPaidAdvance = { confirmPaid = it },
                    )
                    else -> if (d != null && p != null) HistoryList(
                        data = d,
                        perms = p,
                        onOpenTask = { nav.openTask(it.id) },
                        onOpenPo = { openPo = it },
                    )
                }
            }
            SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).navigationBarsPadding())
        }
    }

    rejectAdvance?.let { a ->
        AdvanceRejectSheet(
            advance = a,
            onConfirm = { reason ->
                rejectAdvance = null
                resolveAdvance(a, "reject", reason)
            },
            onDismiss = { rejectAdvance = null },
        )
    }

    confirmPaid?.let { a ->
        ConfirmDialog(
            title = "¿Marcar pagado?",
            text = listOfNotNull(a.conceptLabel(), advanceAmountOrNull(a.amount), a.event?.name?.takeIf { it.isNotBlank() }).joinToString(" · "),
            confirmLabel = "Marcar pagado",
            onConfirm = { resolveAdvance(a, "paid") },
            onDismiss = { confirmPaid = null },
        )
    }

    rejectTask?.let { t ->
        ReasonDialog(
            title = "Pedir corrección",
            placeholder = "Qué falta o qué corregir…",
            confirmLabel = "Rechazar entrega",
            onConfirm = { note -> reviewTask(t, note) },
            onDismiss = { rejectTask = null },
        )
    }

    val po = openPo
    if (po != null && p != null && d != null) {
        PoSheet(
            item = po,
            perms = p,
            canPayNow = d.canPayNow,
            onDismiss = { openPo = null },
            onChanged = {
                openPo = null
                tick++
            },
            onOpenEvent = { id ->
                openPo = null
                nav.openEvent(id)
            },
            onOpenWeb = { path, title ->
                openPo = null
                nav.openWeb(path, title)
            },
        )
    }
}

@Composable
private fun PendingList(
    data: ApprovalsData,
    perms: ModulesPerms,
    error: String?,
    busyId: String?,
    onRetry: () -> Unit,
    onOpenTask: (TaskDto) -> Unit,
    onApprove: (TaskDto) -> Unit,
    onReject: (TaskDto) -> Unit,
    onOpenPo: (PoItem) -> Unit,
    onOpenAdvances: () -> Unit,
    onOpenEvent: (String) -> Unit,
    listState: LazyListState,
    highlightAdvance: String?,
    onOpenFile: (AdvanceDto, String) -> Unit,
    onApproveAdvance: (AdvanceDto) -> Unit,
    onRejectAdvance: (AdvanceDto) -> Unit,
    onPaidAdvance: (AdvanceDto) -> Unit,
) {
    val toAuthorize = data.toAuthorize(perms).sortedByDescending { it.row.ageDays }
    val toPay = data.toPay(perms).sortedByDescending { it.row.ageDays }
    val advances = data.actionableAdvances
    LazyColumn(Modifier.fillMaxSize(), state = listState, contentPadding = PaddingValues(bottom = 32.dp + WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding())) {
        error?.let { msg -> item { InlineError(msg, onRetry) } }
        if (data.tasksToReview.isEmpty() && toAuthorize.isEmpty() && toPay.isEmpty() && advances.isEmpty()) {
            item {
                EmptyState(
                    "Nada pendiente",
                    "Cuando alguien te entregue una tarea" +
                        (if (perms.approvesMoney) ", pidan una orden de compra o un anticipo" else "") + ", aparecerá aquí.",
                    icon = Icons.Outlined.TaskAlt,
                )
            }
        }
        if (data.tasksToReview.isNotEmpty()) {
            item { SectionTitle("Tareas por aprobar", count = data.tasksToReview.size) }
            items(data.tasksToReview, key = { "t-${it.id}" }) { t ->
                ReviewTaskCard(t, busy = busyId == t.id, onOpen = { onOpenTask(t) }, onApprove = { onApprove(t) }, onReject = { onReject(t) }, modifier = Modifier.animateItem())
            }
        }
        if (toAuthorize.isNotEmpty()) {
            item {
                SectionTitle("Órdenes por autorizar", count = toAuthorize.size) {
                    Text(moneyShort(toAuthorize.sumOf { it.row.amount }), style = MaterialTheme.typography.labelMedium, color = ArtaColors.Muted)
                }
            }
            items(toAuthorize, key = { "a-${it.row.id}" }) { PoCard(it, onClick = { onOpenPo(it) }, modifier = Modifier.animateItem()) }
        }
        if (toPay.isNotEmpty()) {
            item {
                SectionTitle("Órdenes por pagar", count = toPay.size) {
                    Text(moneyShort(toPay.sumOf { it.row.amount }), style = MaterialTheme.typography.labelMedium, color = ArtaColors.Muted)
                }
            }
            if (!data.canPayNow) {
                item {
                    Text(
                        "Hoy no es día de cobro: los pagos se registran solo en los días de cobro.",
                        style = MaterialTheme.typography.bodySmall,
                        color = ArtaColors.Muted,
                        modifier = Modifier.padding(horizontal = 20.dp, vertical = 4.dp),
                    )
                }
            }
            items(toPay, key = { "p-${it.row.id}" }) { PoCard(it, onClick = { onOpenPo(it) }, modifier = Modifier.animateItem()) }
        }
        if (advances.isNotEmpty()) {
            item {
                SectionTitle("Anticipos", count = advances.size) {
                    Text(moneyShort(advances.sumOf { advanceAmount(it.amount) ?: 0.0 }), style = MaterialTheme.typography.labelMedium, color = ArtaColors.Muted)
                }
            }
            items(advances, key = { "adv-${it.id}" }) { a ->
                AdvanceCard(
                    advance = a,
                    highlighted = a.id == highlightAdvance,
                    onOpenFile = { url -> onOpenFile(a, url) },
                    onOpenEvent = onOpenEvent,
                    onApprove = { onApproveAdvance(a) },
                    onReject = { onRejectAdvance(a) },
                    onPaid = { onPaidAdvance(a) },
                    modifier = Modifier.animateItem(),
                )
            }
        }
        if (perms.canSeeFinance) {
            item {
                ModuleCard(Modifier.padding(horizontal = 16.dp, vertical = 12.dp), onClick = onOpenAdvances) {
                    Text("Anticipos", fontWeight = FontWeight.SemiBold)
                    Text(
                        "Solicitudes, historial y anticipos de cada evento. Toca para verlos.",
                        style = MaterialTheme.typography.bodySmall,
                        color = ArtaColors.Muted,
                    )
                }
            }
        }
    }
}

/** Posición de la tarjeta del anticipo en [PendingList]; tiene que contar los mismos `item` en el mismo orden. */
internal fun ApprovalsData.advanceListIndex(p: ModulesPerms, advanceId: String, hasError: Boolean): Int? {
    val advances = actionableAdvances
    val at = advances.indexOfFirst { it.id == advanceId }
    if (at < 0) return null
    val toAuthorize = toAuthorize(p)
    val toPay = toPay(p)
    var index = if (hasError) 1 else 0
    if (tasksToReview.isNotEmpty()) index += 1 + tasksToReview.size
    if (toAuthorize.isNotEmpty()) index += 1 + toAuthorize.size
    if (toPay.isNotEmpty()) index += 1 + toPay.size + (if (canPayNow) 0 else 1)
    return index + 1 + at
}

@Composable
private fun HistoryList(data: ApprovalsData, perms: ModulesPerms, onOpenTask: (TaskDto) -> Unit, onOpenPo: (PoItem) -> Unit) {
    val orders = data.orders
        .filter { it.row.status in setOf("AUTHORIZED", "PAID", "REJECTED", "CANCELLED") }
        .sortedByDescending { it.row.paidAt ?: it.row.authorizedAt ?: it.row.createdAt ?: "" }
        .take(60)
    val approved = data.requested.filter { it.status == "DONE" }.sortedByDescending { it.approvedAt ?: it.updatedAt ?: "" }.take(40)
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 32.dp + WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding())) {
        if (orders.isEmpty() && approved.isEmpty()) {
            item { EmptyState("Sin historial todavía", "Aquí quedan las órdenes autorizadas o pagadas y las tareas que aprobaste.", icon = Icons.Outlined.History) }
        }
        if (perms.approvesMoney && orders.isNotEmpty()) {
            item { SectionTitle("Órdenes de compra", count = orders.size) }
            items(orders, key = { "h-${it.row.id}" }) { PoCard(it, onClick = { onOpenPo(it) }, modifier = Modifier.animateItem()) }
        }
        if (approved.isNotEmpty()) {
            item { SectionTitle("Tareas que pediste, ya cerradas", count = approved.size) }
            items(approved, key = { "d-${it.id}" }) { t -> TaskRow(task = t, showAssignees = true, onClick = { onOpenTask(t) }, modifier = Modifier.animateItem()) }
        }
    }
}

@Composable
private fun ReviewTaskCard(task: TaskDto, busy: Boolean, onOpen: () -> Unit, onApprove: () -> Unit, onReject: () -> Unit, modifier: Modifier = Modifier) {
    ModuleCard(modifier.padding(horizontal = 16.dp, vertical = 4.dp), onClick = onOpen) {
        Text(task.title, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
        val who = task.assigneePeople().joinToString(", ") { it.fullName }.ifBlank { "Sin responsable" }
        Text(
            "Entregó: $who" + (task.submittedAt?.let { " · ${stampLabel(it)}" } ?: ""),
            style = MaterialTheme.typography.bodySmall,
            color = ArtaColors.Muted,
        )
        task.event?.let { Text(it.name, style = MaterialTheme.typography.bodySmall, color = ArtaColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis) }
        task.completionNote?.takeIf { it.isNotBlank() }?.let {
            Spacer(Modifier.height(4.dp))
            Text(it, maxLines = 3, overflow = TextOverflow.Ellipsis)
        }
        if (task.evidences.isNotEmpty()) {
            Text(
                if (task.evidences.size == 1) "1 archivo de evidencia" else "${task.evidences.size} archivos de evidencia",
                style = MaterialTheme.typography.bodySmall,
                color = ArtaColors.Gold,
            )
        }
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(
                onClick = onReject,
                enabled = !busy,
                colors = ButtonDefaults.outlinedButtonColors(contentColor = ArtaColors.Danger),
                modifier = Modifier.weight(1f),
            ) { Text("Rechazar") }
            Button(onClick = onApprove, enabled = !busy, modifier = Modifier.weight(1f)) { BusyLabel(busy, "Visto bueno") }
        }
    }
}

@Composable
private fun PoCard(item: PoItem, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val r = item.row
    ModuleCard(modifier.padding(horizontal = 16.dp, vertical = 4.dp), onClick = onClick) {
        Row(verticalAlignment = Alignment.Top) {
            Text(r.vendorName ?: "Sin proveedor", fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            Spacer(Modifier.width(12.dp))
            Text(moneyShort(r.amount), fontWeight = FontWeight.SemiBold, color = ArtaColors.Text, style = LocalTextStyle.current.copy(fontFeatureSettings = TABULAR), maxLines = 1)
        }
        Text("${poRubroLabel(r.rubro)} · ${r.eventName}", style = MaterialTheme.typography.bodySmall, color = ArtaColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Spacer(Modifier.height(6.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Pill(poStatusLabel(r.status), poStatusColor(r.status))
            Spacer(Modifier.width(8.dp))
            // Espera y quién la pidió en un solo texto: si no cabe, pasa de renglón en vez de encimarse.
            val waiting = poIsPending(r.status) || r.status == "AUTHORIZED"
            val late = waiting && r.ageDays > 7
            Text(
                buildAnnotatedString {
                    if (waiting) {
                        withStyle(SpanStyle(color = if (late) ArtaColors.Danger else ArtaColors.Muted)) {
                            append(if (r.ageDays == 1) "1 día esperando" else "${r.ageDays} días esperando")
                        }
                    }
                    r.createdBy?.let {
                        if (waiting) append("  ·  ")
                        append("Pidió ${firstName(it)}")
                    }
                },
                style = MaterialTheme.typography.bodySmall,
                color = ArtaColors.Muted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

/** Detalle de la OC: montos, partidas, comprobantes y la acción que le toca (como la web). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PoSheet(
    item: PoItem,
    perms: ModulesPerms,
    canPayNow: Boolean,
    onDismiss: () -> Unit,
    onChanged: () -> Unit,
    onOpenEvent: (String) -> Unit,
    onOpenWeb: (String, String) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val haptics = rememberHaptics()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var po by remember { mutableStateOf<PoDetailDto?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var busy by remember { mutableStateOf(false) }
    var confirm by remember { mutableStateOf<String?>(null) }
    val row = item.row

    LaunchedEffect(row.id, tick) {
        try {
            po = ModulesClient.api.purchaseOrder(row.id)
            error = null
        } catch (e: Exception) {
            error = e.userMessage()
        }
    }

    fun setStatus(status: String) {
        busy = true
        scope.launch {
            try {
                ModulesClient.api.setPoStatus(row.id, mapOf("status" to status))
                haptics.confirm()
                toast(
                    context,
                    when (status) {
                        "AUTHORIZED" -> "Orden autorizada"
                        "PAID" -> "Orden pagada"
                        else -> "Orden rechazada"
                    },
                )
                onChanged()
            } catch (e: Exception) {
                haptics.reject()
                toast(context, e.userMessage())
            } finally {
                busy = false
            }
        }
    }

    // La web abre justo esta orden (`&po=`), no la pestaña con todas.
    val ocsPath = "/events/${row.eventId}?tab=ocs&po=${Uri.encode(row.id)}"

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState, containerColor = ArtaColors.BgElev) {
        Column(
            Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            val d = po
            val status = d?.status ?: row.status
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    d?.vendorName ?: row.vendorName ?: d?.adendumPerson ?: "Sin proveedor",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                )
                Pill(poStatusLabel(status), poStatusColor(status))
            }
            Text(moneyShort(d?.amount?.toDoubleOrNull() ?: row.amount), style = ArtaType.Kpi, color = ArtaColors.Text)
            Text(
                row.eventName,
                color = ArtaColors.Gold,
                modifier = Modifier
                    .clickable(role = Role.Button, onClickLabel = "Abrir el evento") { onOpenEvent(row.eventId) }
                    .heightIn(min = 40.dp)
                    .wrapContentHeight(),
            )

            when {
                d == null && error != null -> ErrorState(error!!, onRetry = { tick++ })
                d == null -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { repeat(4) { SkeletonBlock(height = 18) } }
                else -> {
                    val payMethod = PayRules.effective(d.paymentMethod, d.adendumMethod)
                    InfoLine("Rubro", poRubroLabel(d.rubro))
                    (d.createdBy?.fullName ?: row.createdBy)?.takeIf { it.isNotBlank() }?.let { InfoLine("Solicitó", it) }
                    d.createdAt?.let { InfoLine("Pedida", stampLabel(it)) }
                    InfoLine("Forma de pago", poPaymentLabel(payMethod))
                    if (d.paymentMethod != "ADENDUM") {
                        d.payAccount?.takeIf { it.isNotBlank() }?.let { InfoLine(accountLabel(payMethod), Adendums.groupAccount(it)) }
                        d.payBank?.takeIf { it.isNotBlank() }?.let { InfoLine("Banco", it) }
                        d.payReference?.takeIf { it.isNotBlank() }?.let { InfoLine("Concepto", it) }
                        d.signature?.let { InfoLine("Firmó de entregado", it.signerName + (it.signedAt?.let { at -> " · ${stampLabel(at)}" } ?: "")) }
                    } else {
                        InfoLine("Tipo", "Addendum")
                        d.adendumPerson?.takeIf { it.isNotBlank() }?.let { InfoLine("Persona", it) }
                        d.adendumAccount?.takeIf { it.isNotBlank() }?.let { InfoLine(accountLabel(payMethod), Adendums.groupAccount(it)) }
                        d.payBank?.takeIf { it.isNotBlank() }?.let { InfoLine("Banco", it) }
                        InfoLine("Monto", moneyShort(d.amount?.toDoubleOrNull() ?: row.amount))
                        d.adendumFileUrl?.takeIf { it.isNotBlank() }?.let { file ->
                            Row(
                                Modifier.fillMaxWidth().clickable(role = Role.Button, onClickLabel = "Abrir el archivo del addendum") {
                                    openRemoteFile(context, scope, file, d.adendumFileName)
                                }.heightIn(min = 48.dp).padding(vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(Icons.Default.AttachFile, contentDescription = null, tint = ArtaColors.Gold)
                                Spacer(Modifier.width(8.dp))
                                Text(d.adendumFileName?.takeIf { it.isNotBlank() } ?: "Ver archivo", modifier = Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                    InfoLine("Beneficiario", if (d.payeeType == "OTRO") "Otro" else "Proveedor")
                    InfoLine("IVA", if (d.withIva == true) "Sí (16 %)" else "No")
                    d.authorizedBy?.let { InfoLine("Autorizó", it.fullName + (d.authorizedAt?.let { a -> " · ${stampLabel(a)}" } ?: "")) }
                    d.paidAt?.let { InfoLine("Pagada", stampLabel(it)) }
                    d.description?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }

                    if (d.lines.isNotEmpty()) {
                        HorizontalDivider(color = ArtaColors.Line)
                        SheetLabel("Partidas")
                        d.lines.forEach { l ->
                            Row {
                                Column(Modifier.weight(1f)) {
                                    Text(l.concept)
                                    // Solo lo que se sabe: nada de rayas sueltas si falta la cantidad o el precio.
                                    val qty = l.qty?.toDoubleOrNull()?.let { q -> if (q % 1.0 == 0.0) q.toLong().toString() else q.toString() }
                                    val unit = l.unitPrice?.toDoubleOrNull()?.let(::money)
                                    listOfNotNull(qty, unit).joinToString(" × ").takeIf { it.isNotBlank() }?.let {
                                        Text(it, style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = TABULAR), color = ArtaColors.Muted)
                                    }
                                }
                                Spacer(Modifier.width(12.dp))
                                l.total?.toDoubleOrNull()?.let { Text(moneyShort(it), style = LocalTextStyle.current.copy(fontFeatureSettings = TABULAR)) }
                            }
                        }
                        val total = d.amount?.toDoubleOrNull() ?: row.amount
                        val subtotal = d.lines.sumOf { it.total?.toDoubleOrNull() ?: 0.0 }
                        if (d.withIva == true) {
                            InfoLine("Subtotal", moneyShort(subtotal))
                            InfoLine("IVA", moneyShort(total - subtotal))
                        }
                        InfoLine("Total", moneyShort(total))
                    }

                    HorizontalDivider(color = ArtaColors.Line)
                    SheetLabel("Comprobantes")
                    if (d.proofs.isEmpty()) Text("Sin comprobantes", color = ArtaColors.Muted)
                    d.proofs.forEach { proof ->
                        Row(
                            Modifier.fillMaxWidth().clickable(role = Role.Button) { openRemoteFile(context, scope, proof.fileUrl, proof.label) }.heightIn(min = 48.dp).padding(vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Default.AttachFile, contentDescription = null, tint = ArtaColors.Gold)
                            Spacer(Modifier.width(8.dp))
                            Text(proof.label ?: proof.fileUrl.substringAfterLast('/'), modifier = Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
                            proof.amount?.toDoubleOrNull()?.let { Text(moneyShort(it), color = ArtaColors.Muted, style = LocalTextStyle.current.copy(fontFeatureSettings = TABULAR)) }
                        }
                    }

                    val eventOpen = (d.event?.status ?: row.eventStatus) !in CLOSED_EVENT
                    HorizontalDivider(color = ArtaColors.Line)
                    when {
                        !eventOpen -> Text("Evento cerrado: la orden queda solo de lectura.", color = ArtaColors.Muted)
                        poIsPending(d.status) && perms.canAuthorizePoFor(item.entity) -> Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            OutlinedButton(
                                onClick = { confirm = "REJECTED" },
                                enabled = !busy,
                                colors = ButtonDefaults.outlinedButtonColors(contentColor = ArtaColors.Danger),
                                modifier = Modifier.weight(1f),
                            ) { Text("No autorizar") }
                            Button(onClick = { setStatus("AUTHORIZED") }, enabled = !busy, modifier = Modifier.weight(1f)) { BusyLabel(busy, "Autorizar") }
                        }
                        d.status == "AUTHORIZED" && perms.canMarkPaid -> when {
                            poNeedsProof(payMethod) && d.proofs.isEmpty() -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(
                                    "Pago por ${poPaymentLabel(payMethod).lowercase(ES_MX)}: falta subir el comprobante para poder marcarla pagada.",
                                    color = ArtaColors.Muted,
                                )
                                OutlinedButton(onClick = { onOpenWeb(ocsPath, "Órdenes de compra") }) { Text("Subir comprobante") }
                            }
                            !canPayNow -> Text("Hoy no es día de cobro: el pago se registra en el siguiente día de cobro.", color = ArtaColors.Muted)
                            else -> Button(onClick = { confirm = "PAID" }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { BusyLabel(busy, "Marcar pagada") }
                        }
                    }
                }
            }
            // Alineado con el texto de la hoja (sin la sangría propia del botón de texto).
            TextButton(
                onClick = { onOpenWeb(ocsPath, "Órdenes de compra") },
                contentPadding = PaddingValues(horizontal = 0.dp, vertical = 8.dp),
            ) {
                Text("Abrir en la web")
                Spacer(Modifier.width(6.dp))
                Icon(Icons.AutoMirrored.Filled.OpenInNew, contentDescription = null, modifier = Modifier.size(15.dp))
            }
            Spacer(Modifier.height(8.dp))
        }
    }

    when (confirm) {
        "REJECTED" -> ConfirmDialog(
            title = "¿Marcar la orden como no autorizada?",
            text = "La orden de ${row.vendorName ?: "este proveedor"} por ${moneyShort(row.amount)} queda registrada como no autorizada y quien la pidió recibe el aviso. Si sigue haciendo falta, tendrá que crear otra.",
            confirmLabel = "No autorizar",
            danger = true,
            onConfirm = { setStatus("REJECTED") },
            onDismiss = { confirm = null },
        )
        "PAID" -> ConfirmDialog(
            title = "¿Marcar pagada?",
            text = "${row.vendorName ?: "Sin proveedor"} · ${moneyShort(row.amount)} · ${poPaymentLabel(po?.let { PayRules.effective(it.paymentMethod, it.adendumMethod) } ?: row.paymentMethod)}",
            confirmLabel = "Marcar pagada",
            onConfirm = { setStatus("PAID") },
            onDismiss = { confirm = null },
        )
    }
}

private fun accountLabel(method: String?): String = if (method == "TRANSFERENCIA") "CLABE" else "Cuenta"

/** Etiqueta de sección dentro de una hoja: MAYÚSCULAS espaciadas, como las de las listas. */
@Composable
private fun SheetLabel(text: String) {
    Text(text, style = ArtaType.Cap, color = ArtaColors.Tertiary, modifier = Modifier.padding(top = 4.dp))
}

/** Fila «etiqueta: valor» como la de iOS: etiqueta en terciario y el valor alineado a la derecha. */
@Composable
private fun InfoLine(label: String, value: String) {
    Row(verticalAlignment = Alignment.Top) {
        Text(label, color = ArtaColors.Tertiary, style = MaterialTheme.typography.bodyMedium)
        Spacer(Modifier.width(12.dp))
        Text(
            value,
            style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = TABULAR, textAlign = TextAlign.End),
            color = ArtaColors.Text,
            modifier = Modifier.weight(1f),
        )
    }
}
