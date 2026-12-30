package com.artaproducciones.ops.ui.modules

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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.outlined.AccountBalance
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.artaproducciones.ops.data.ActiveEntity
import com.artaproducciones.ops.data.api.AdminEventRef
import com.artaproducciones.ops.data.api.AdminPaymentDto
import com.artaproducciones.ops.data.api.AdminPaymentsDto
import com.artaproducciones.ops.data.api.EventPoRef
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.data.api.ModulesSession
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.ui.common.dateShort
import com.artaproducciones.ops.ui.common.todayInArta
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaFilterChip
import com.artaproducciones.ops.ui.theme.ArtaType
import com.artaproducciones.ops.ui.theme.Button
import com.artaproducciones.ops.ui.theme.ChipRow
import com.artaproducciones.ops.ui.theme.ConceptIcon
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.TABULAR
import com.artaproducciones.ops.ui.theme.TextButton
import com.artaproducciones.ops.ui.theme.asText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

internal val ADMIN_ROW = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)

/**
 * Administración (minuta del 14-12-2026 y Adam, 30-12-2026): el dinero de todos los eventos, sin entrar a ninguno. La abren solo
 * contabilidad y dirección general; el API responde lo mismo. Lo autorizado en cada evento llega solo: aquí se dice de qué caja salió,
 * quién lo entregó y cuándo.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AdministracionScreen(nav: ModuleNav, initialView: String? = null, initialEventId: String? = null) {
    val entity = ActiveEntity.current.key
    var perms by remember { mutableStateOf(ModulesStore.perms) }
    var data by remember(entity) { mutableStateOf<AdminPaymentsDto?>(null) }
    var error by remember(entity) { mutableStateOf<String?>(null) }
    var refreshing by remember { mutableStateOf(false) }
    var tick by remember { mutableIntStateOf(0) }
    var section by rememberSaveable { mutableStateOf(Administracion.Section.of(initialView)) }
    var eventId by rememberSaveable { mutableStateOf(initialEventId) }
    var showDelivered by rememberSaveable { mutableStateOf(false) }
    var pickEvent by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf<PaymentTarget?>(null) }
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val say: (String) -> Unit = { text -> scope.launch { snackbar.showSnackbar(text) } }

    LaunchedEffect(tick, entity) {
        try {
            val p = ModulesPerms(ModulesSession.me())
            perms = p
            ModulesStore.perms = p
            if (p.canSeeAdministracion) data = ModulesClient.api.adminPayments(entity)
            error = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.userMessage()
        } finally {
            refreshing = false
        }
    }

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            DetailTopBar("Administración", onBack = nav::back)
            if (perms?.canSeeAdministracion == false) {
                EmptyState("No tienes acceso a Administración", "La ven solo contabilidad y dirección general.", icon = Icons.Outlined.Lock)
                return@Column
            }
            // La sección abierta siempre queda a la vista, aunque se llegue por una liga.
            val chips = rememberLazyListState()
            LaunchedEffect(section) {
                val visible = chips.layoutInfo.let { l -> l.visibleItemsInfo.any { it.index == section.ordinal && it.offset >= 0 && it.offset + it.size <= l.viewportEndOffset } }
                if (!visible) chips.animateScrollToItem(section.ordinal)
            }
            ChipRow(Modifier.padding(vertical = 8.dp), state = chips) {
                items(Administracion.Section.entries) { s ->
                    ArtaFilterChip(s.label, selected = section == s, color = ModuleTint.Finanzas, onClick = { section = s })
                }
            }
            PullToRefreshBox(isRefreshing = refreshing, onRefresh = { refreshing = true; tick++ }, modifier = Modifier.fillMaxSize()) {
                PhaseSwap(listPhase(data != null, error)) { phase ->
                    when (phase) {
                        ListPhase.Error -> ErrorState(error.orEmpty(), onRetry = { error = null; tick++ }, accent = ModuleTint.Finanzas)
                        ListPhase.Loading -> SkeletonList()
                        ListPhase.Ready -> {
                            val d = data ?: return@PhaseSwap
                            // Al cambiar de negocio, el evento elegido puede no existir en el otro.
                            val event = d.events.firstOrNull { it.id == eventId }
                            when (section) {
                                Administracion.Section.PROOFS -> AdminProofsPane(entity, tick, nav, say)
                                Administracion.Section.EXCEL -> AdminExcelPane(tick, say)
                                Administracion.Section.ADENDUMS -> AdminAdendumsPane(event, d.rows, tick, onPickEvent = { pickEvent = true }) { po ->
                                    if (po.status == "AUTHORIZED" && perms?.canMarkPaid == true) {
                                        nav.openApproval(poId = po.id)
                                    } else {
                                        nav.openWeb("/purchase-orders/${android.net.Uri.encode(po.id)}", "Addendum")
                                    }
                                }
                                else -> LazyColumn(Modifier.fillMaxSize(), state = listState, contentPadding = PaddingValues(bottom = 96.dp)) {
                                    error?.let { msg -> item(key = "aviso") { InlineError(msg) { tick++ } } }
                                    if (section == Administracion.Section.EVENTS) {
                                        eventItems(d.rows) { id ->
                                            eventId = id
                                            showDelivered = false
                                            section = Administracion.Section.PAYMENTS
                                        }
                                    } else {
                                        paymentItems(
                                            data = d,
                                            event = event,
                                            showDelivered = showDelivered,
                                            onShowDelivered = { showDelivered = it },
                                            onPickEvent = { pickEvent = true },
                                            onOpen = { editing = PaymentTarget(it) },
                                            onNew = { editing = PaymentTarget(null) },
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).navigationBarsPadding())
    }

    val d = data
    if (pickEvent && d != null) {
        EventPicker(
            events = d.events,
            // En Addendums siempre va un evento; en Pagos se puede volver a todos.
            allLabel = if (section == Administracion.Section.ADENDUMS) null else "Todos los eventos",
            onPick = {
                eventId = it
                pickEvent = false
            },
            onDismiss = { pickEvent = false },
        )
    }
    editing?.let { target ->
        if (d != null) {
            PagoSheet(
                row = target.row,
                data = d,
                entity = entity,
                defaultEventId = d.events.firstOrNull { it.id == eventId }?.id,
                onDismiss = { editing = null },
                onSaved = { text ->
                    editing = null
                    tick++
                    say(text)
                },
            )
        }
    }
}

/** Lo que se está capturando: `row = null` es un pago nuevo. */
private data class PaymentTarget(val row: AdminPaymentDto?)

// ─── Pagos ──────────────────────────────────────────────────────────────────

private fun LazyListScope.paymentItems(
    data: AdminPaymentsDto,
    event: AdminEventRef?,
    showDelivered: Boolean,
    onShowDelivered: (Boolean) -> Unit,
    onPickEvent: () -> Unit,
    onOpen: (AdminPaymentDto) -> Unit,
    onNew: () -> Unit,
) {
    val rows = data.rows.filter { event == null || it.event?.id == event.id }
    val owed = Administracion.owed(rows)
    val delivered = Administracion.delivered(rows)
    val shown = if (showDelivered) delivered else owed
    val boxes = data.cashBoxes.associate { it.key to it.label }
    item(key = "filtro") { EventFilter(event?.name ?: "Todos los eventos", onPickEvent) }
    item(key = "cifras") {
        Row(Modifier.fillMaxWidth().then(ADMIN_ROW), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FigureTile("Por entregar", Administracion.sum(owed), owed.size, selected = !showDelivered, modifier = Modifier.weight(1f)) { onShowDelivered(false) }
            FigureTile("Entregado", Administracion.sum(delivered), delivered.size, selected = showDelivered, modifier = Modifier.weight(1f)) { onShowDelivered(true) }
        }
    }
    item(key = "nuevo") {
        Button(onClick = onNew, modifier = Modifier.fillMaxWidth().then(ADMIN_ROW)) {
            Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text("Registrar pago")
        }
    }
    if (showDelivered && delivered.isNotEmpty()) {
        item(key = "cajas") {
            ModuleCard(ADMIN_ROW) {
                Text("Entregado por caja", style = ArtaType.Cap, color = ArtaColors.Tertiary)
                data.cashBoxes.forEach { box ->
                    val total = Administracion.sum(delivered.filter { it.cashBox == box.key })
                    if (total > 0) AmountLine(box.label, total)
                }
            }
        }
    }
    if (shown.isEmpty()) {
        item(key = "vacio") {
            if (showDelivered) {
                EmptyState("Nada entregado todavía", "Abre un pago por entregar y marca cuándo se entregó.", icon = Icons.Outlined.AccountBalance)
            } else {
                EmptyState("Nada por entregar", "Lo que se autoriza en cada evento aparece aquí solo.", icon = Icons.Outlined.AccountBalance)
            }
        }
    }
    items(shown, key = { "${it.source}-${it.id}" }) { row ->
        PaymentRow(row, row.cashBox?.let { boxes[it] }, onOpen = { onOpen(row) }, modifier = Modifier.animateItem())
    }
}

@Composable
private fun FigureTile(label: String, amount: Double, count: Int, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    ModuleCard(modifier, onClick = onClick, onClickLabel = "Ver $label") {
        Text(label, style = ArtaType.Cap, color = if (selected) ModuleTint.Finanzas.asText() else ArtaColors.Tertiary)
        Text(
            moneyShort(amount),
            style = MaterialTheme.typography.titleLarge.copy(fontFeatureSettings = TABULAR),
            fontWeight = FontWeight.SemiBold,
            color = ArtaColors.Text,
        )
        Text(
            if (count == 0) "Ninguno" else Administracion.countLabel(count),
            style = MaterialTheme.typography.bodySmall,
            color = ArtaColors.Muted,
        )
        if (selected) HorizontalDivider(Modifier.padding(top = 6.dp), thickness = 2.dp, color = ModuleTint.Finanzas)
    }
}

/** Un pago: qué, de qué evento, a quién y de qué caja; tocarlo lo completa. */
@Composable
private fun PaymentRow(row: AdminPaymentDto, box: String?, onOpen: () -> Unit, modifier: Modifier = Modifier) {
    ModuleCard(modifier.then(ADMIN_ROW), onClick = onOpen, onClickLabel = "Completar el pago") {
        TitleAmount(row.concept, row.amount)
        val origin = (if (row.source == "ADDENDUM") "Addendum, " else "") + (row.event?.name ?: "Gasto general")
        Text(origin, style = MaterialTheme.typography.bodyMedium, color = ArtaColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Text(
            listOfNotNull(row.owedTo?.takeIf { it.isNotBlank() }?.let { "A $it" }, box ?: "Sin caja").joinToString(" · "),
            style = MaterialTheme.typography.bodySmall,
            color = ArtaColors.Muted,
        )
        parseDay(row.deliveredAt)?.let { day ->
            Text(
                "Entregado el ${dateShort(day, todayInArta())}" + (row.deliveredBy?.takeIf { it.isNotBlank() }?.let { " por $it" } ?: ""),
                style = MaterialTheme.typography.bodySmall,
                color = ArtaColors.Ok,
            )
        }
        if (row.paid && row.deliveredAt == null) {
            Text("Pagada, falta la caja", style = MaterialTheme.typography.bodySmall, color = ArtaColors.Muted)
        }
    }
}

// ─── Por evento ─────────────────────────────────────────────────────────────

private fun LazyListScope.eventItems(rows: List<AdminPaymentDto>, onPick: (String) -> Unit) {
    val totals = Administracion.byEvent(rows)
    if (totals.isEmpty()) {
        item(key = "ev-vacio") {
            EmptyState("Sin pagos de eventos", "Cuando un evento tenga órdenes o addendums autorizados, aquí ves cuánto debe.", icon = ConceptIcon.Evento)
        }
    }
    items(totals, key = { "ev-${it.id}" }) { t ->
        ModuleCard(Modifier.animateItem().then(ADMIN_ROW), onClick = { onPick(t.id) }, onClickLabel = "Ver los pagos del evento") {
            Text(t.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            AmountLine("Debe", t.owed, strong = true)
            if (t.adendums > 0) AmountLine("Addendums", t.adendums)
            AmountLine("Entregado", t.delivered)
        }
    }
}

// ─── Addendums (solo consulta) ──────────────────────────────────────────────

@Composable
private fun AdminAdendumsPane(
    event: AdminEventRef?,
    rows: List<AdminPaymentDto>,
    tick: Int,
    onPickEvent: () -> Unit,
    onOpen: (EventPoRef) -> Unit,
) {
    var list by remember(event?.id) { mutableStateOf<List<EventPoRef>?>(null) }
    var error by remember(event?.id) { mutableStateOf<String?>(null) }
    var retry by remember { mutableIntStateOf(0) }
    LaunchedEffect(event?.id, tick, retry) {
        val id = event?.id ?: return@LaunchedEffect
        try {
            list = ModulesClient.api.eventOrders(id).filter { it.paymentMethod == "ADENDUM" }
            error = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.userMessage()
        }
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 32.dp)) {
        item(key = "filtro") { EventFilter(event?.name ?: "Elige un evento", onPickEvent) }
        val found = list
        when {
            event == null -> item(key = "elige") {
                EmptyState("Elige un evento", "Aquí se consultan sus addendums y lo que suman a lo que debe.", actionLabel = "Elegir evento", onAction = onPickEvent, icon = ConceptIcon.Orden)
            }
            found == null && error != null -> item(key = "error") { ErrorState(error.orEmpty(), onRetry = { error = null; retry++ }, accent = ModuleTint.Finanzas) }
            found == null -> item(key = "carga") { SkeletonList(rows = 3) }
            found.isEmpty() -> item(key = "vacio") { EmptyState("Sin addendums", "Este evento no tiene addendums.", icon = ConceptIcon.Orden) }
            else -> {
                item(key = "suma") {
                    val owed = Administracion.owed(rows.filter { it.event?.id == event.id })
                    ModuleCard(ADMIN_ROW) {
                        AmountLine("Debe el evento", Administracion.sum(owed), strong = true)
                        AmountLine("De eso, addendums", Administracion.sum(owed.filter { it.source == "ADDENDUM" }))
                    }
                }
                items(found, key = { "add-${it.id}" }) { po ->
                    ModuleCard(Modifier.animateItem().then(ADMIN_ROW), onClick = { onOpen(po) }, onClickLabel = "Ver el addendum") {
                        TitleAmount(po.adendumPerson?.takeIf { it.isNotBlank() } ?: "Addendum", po.amount?.toDoubleOrNull())
                        po.vendorName?.takeIf { it.isNotBlank() && it != po.adendumPerson }?.let {
                            Text(it, style = MaterialTheme.typography.bodyMedium, color = ArtaColors.Muted)
                        }
                        val method = PayRules.effective(po.paymentMethod, po.adendumMethod)
                        Text(
                            listOfNotNull(poPaymentLabel(method), PayRules.accountLine(po.payBank, po.adendumAccount)).joinToString(" · "),
                            style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = TABULAR),
                            color = ArtaColors.Muted,
                        )
                        Text(poStatusLabel(po.status), style = MaterialTheme.typography.bodySmall, color = ArtaColors.Muted)
                    }
                }
            }
        }
    }
}

// ─── Piezas ─────────────────────────────────────────────────────────────────

@Composable
internal fun TitleAmount(title: String, amount: Double?) {
    Row(verticalAlignment = Alignment.Top) {
        Text(
            title,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Spacer(Modifier.width(12.dp))
        Text(moneyShort(amount), style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = TABULAR), fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun AmountLine(label: String, amount: Double, strong: Boolean = false) {
    Row(Modifier.fillMaxWidth().padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = ArtaColors.Muted, modifier = Modifier.weight(1f))
        Text(
            moneyShort(amount),
            style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = TABULAR),
            fontWeight = if (strong) FontWeight.SemiBold else FontWeight.Normal,
            color = ArtaColors.Text,
        )
    }
}

/** El evento por el que se filtra: un renglón que abre la lista. */
@Composable
internal fun EventFilter(value: String, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClickLabel = "Elegir evento", onClick = onClick)
            .heightIn(min = 48.dp)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(value, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
        Icon(Icons.Default.ArrowDropDown, contentDescription = null, tint = ArtaColors.Muted)
    }
}

/** Lista de eventos para elegir; [allLabel] es la opción de no elegir ninguno (null = no se ofrece). */
@Composable
internal fun EventPicker(events: List<AdminEventRef>, allLabel: String?, onPick: (String?) -> Unit, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Evento") },
        text = {
            LazyColumn(Modifier.heightIn(max = 420.dp)) {
                allLabel?.let { label ->
                    item(key = "todos") {
                        PickLine(label) { onPick(null) }
                        HorizontalDivider(color = ArtaColors.Line)
                    }
                }
                if (events.isEmpty()) item(key = "ninguno") { Text("No hay eventos.", color = ArtaColors.Muted, modifier = Modifier.padding(vertical = 12.dp)) }
                items(events, key = { it.id }) { ev -> PickLine(ev.name) { onPick(ev.id) } }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } },
        containerColor = ArtaColors.BgElev,
    )
}

@Composable
private fun PickLine(text: String, onClick: () -> Unit) {
    Box(Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).heightIn(min = 48.dp), contentAlignment = Alignment.CenterStart) {
        Text(text, color = ArtaColors.Text)
    }
}
