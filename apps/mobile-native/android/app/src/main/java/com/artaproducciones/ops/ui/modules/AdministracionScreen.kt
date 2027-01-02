package com.artaproducciones.ops.ui.modules

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridItemSpanScope
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.AccountBalance
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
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
import com.artaproducciones.ops.ui.theme.EventPosters
import com.artaproducciones.ops.ui.theme.FlatCard
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.TABULAR
import com.artaproducciones.ops.ui.theme.TextButton
import com.artaproducciones.ops.ui.theme.asText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

internal val ADMIN_ROW = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)

/**
 * Administración (minuta del 14-12-2026 y Adam, 30-12-2026): el dinero de todos los eventos. Abre con el arte de todos y tocar uno
 * despliega lo suyo: pagos, addendums y comprobantes (Adam, 01-01-2027). La abren solo contabilidad y dirección general; el API
 * responde lo mismo. Lo autorizado en cada evento llega solo: aquí se dice de qué caja salió, quién lo entregó y cuándo.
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
    var eventId by rememberSaveable { mutableStateOf(initialEventId?.takeIf { it.isNotBlank() }) }
    var section by rememberSaveable { mutableStateOf(Administracion.Section.of(initialView, inEvent = eventId != null)) }
    var query by rememberSaveable { mutableStateOf("") }
    var showDelivered by rememberSaveable { mutableStateOf(false) }
    var editing by remember { mutableStateOf<PaymentTarget?>(null) }
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    // Al volver de un evento, la entrada sigue donde estaba.
    val wallState = rememberLazyGridState()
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

    val event = eventId?.let { id -> data?.events?.firstOrNull { it.id == id } }
    // Al cambiar de negocio (o por una liga vieja) el evento puede no existir aquí: se regresa a la entrada.
    LaunchedEffect(data, eventId) {
        if (data != null && eventId != null && event == null) {
            eventId = null
            section = Administracion.Section.EVENTS
        }
    }
    val toWall = {
        eventId = null
        showDelivered = false
        section = Administracion.Section.EVENTS
    }
    BackHandler(enabled = eventId != null, onBack = toWall)

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            DetailTopBar("Administración", onBack = if (eventId != null) toWall else nav::back)
            if (perms?.canSeeAdministracion == false) {
                EmptyState("No tienes acceso a Administración", "La ven solo contabilidad y dirección general.", icon = Icons.Outlined.Lock)
                return@Column
            }
            event?.let { EventHeader(it, data?.rows.orEmpty(), onOpen = { nav.openEvent(it.id) }) }
            // La sección abierta siempre queda a la vista, aunque se llegue por una liga.
            val sections = Administracion.Section.sections(inEvent = eventId != null)
            val chips = rememberLazyListState()
            LaunchedEffect(section, eventId) {
                val at = sections.indexOf(section).coerceAtLeast(0)
                val visible = chips.layoutInfo.let { l -> l.visibleItemsInfo.any { it.index == at && it.offset >= 0 && it.offset + it.size <= l.viewportEndOffset } }
                if (!visible) chips.animateScrollToItem(at)
            }
            ChipRow(Modifier.padding(vertical = 8.dp), state = chips) {
                items(sections) { s ->
                    val label = if (eventId != null && s == Administracion.Section.PAYMENTS) "Pagos" else s.label
                    ArtaFilterChip(label, selected = section == s, color = ModuleTint.Finanzas, onClick = { section = s })
                }
            }
            PullToRefreshBox(isRefreshing = refreshing, onRefresh = { refreshing = true; tick++ }, modifier = Modifier.fillMaxSize()) {
                PhaseSwap(listPhase(data != null, error)) { phase ->
                    when (phase) {
                        ListPhase.Error -> ErrorState(error.orEmpty(), onRetry = { error = null; tick++ }, accent = ModuleTint.Finanzas)
                        ListPhase.Loading -> SkeletonList()
                        ListPhase.Ready -> {
                            val d = data ?: return@PhaseSwap
                            when (section) {
                                Administracion.Section.EVENTS -> EventsWall(
                                    data = d,
                                    query = query,
                                    onQuery = { query = it },
                                    state = wallState,
                                    error = error,
                                    onRetry = { tick++ },
                                    onPick = { id ->
                                        eventId = id
                                        showDelivered = false
                                        section = Administracion.Section.PAYMENTS
                                    },
                                )
                                Administracion.Section.PROOFS -> AdminProofsPane(entity, tick, nav, eventId, say)
                                Administracion.Section.EXCEL -> AdminExcelPane(tick, say)
                                Administracion.Section.ADENDUMS -> event?.let { ev ->
                                    AdminAdendumsPane(ev, d.rows, tick) { po ->
                                        if (po.status == "AUTHORIZED" && perms?.canMarkPaid == true) {
                                            nav.openApproval(poId = po.id)
                                        } else {
                                            nav.openWeb("/purchase-orders/${android.net.Uri.encode(po.id)}", "Addendum")
                                        }
                                    }
                                }
                                Administracion.Section.PAYMENTS -> LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 96.dp)) {
                                    error?.let { msg -> item(key = "aviso") { InlineError(msg) { tick++ } } }
                                    paymentItems(
                                        data = d,
                                        event = event,
                                        showDelivered = showDelivered,
                                        onShowDelivered = { showDelivered = it },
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
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).navigationBarsPadding())
    }

    val d = data
    editing?.let { target ->
        if (d != null) {
            PagoSheet(
                row = target.row,
                data = d,
                entity = entity,
                defaultEventId = event?.id,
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
    onOpen: (AdminPaymentDto) -> Unit,
    onNew: () -> Unit,
) {
    val rows = data.rows.filter { event == null || it.event?.id == event.id }
    val owed = Administracion.owed(rows)
    val delivered = Administracion.delivered(rows)
    val shown = if (showDelivered) delivered else owed
    val boxes = data.cashBoxes.associate { it.key to it.label }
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
        PaymentRow(row, row.cashBox?.let { boxes[it] }, showEvent = event == null, onOpen = { onOpen(row) }, modifier = Modifier.animateItem())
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
private fun PaymentRow(row: AdminPaymentDto, box: String?, showEvent: Boolean, onOpen: () -> Unit, modifier: Modifier = Modifier) {
    ModuleCard(modifier.then(ADMIN_ROW), onClick = onOpen, onClickLabel = "Completar el pago") {
        TitleAmount(row.concept, row.amount)
        // Dentro del evento su nombre ya está arriba: aquí solo de dónde sale el pago.
        val kind = when (row.source) {
            "ADDENDUM" -> "Addendum"
            "ORDEN" -> "Orden de compra"
            else -> null
        }
        val origin = if (showEvent) listOfNotNull(kind.takeIf { row.source == "ADDENDUM" }, row.event?.name ?: "Gasto general").joinToString(", ") else kind
        if (origin != null) Text(origin, style = MaterialTheme.typography.bodyMedium, color = ArtaColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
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

// ─── Eventos ────────────────────────────────────────────────────────────────

/** La entrada: el arte de todos los eventos, tengan o no pagos, con lo que debe cada uno. */
@Composable
private fun EventsWall(
    data: AdminPaymentsDto,
    query: String,
    onQuery: (String) -> Unit,
    state: LazyGridState,
    error: String?,
    onRetry: () -> Unit,
    onPick: (String) -> Unit,
) {
    val wall = remember(data, query) { Administracion.wall(data.events, data.rows, query) }
    val full: LazyGridItemSpanScope.() -> GridItemSpan = { GridItemSpan(maxLineSpan) }
    // Con letra muy grande el nombre necesita todo el ancho.
    val minWidth = if (LocalDensity.current.fontScale > 1.5f) 280.dp else 152.dp
    LazyVerticalGrid(
        columns = GridCells.Adaptive(minWidth),
        state = state,
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 96.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        error?.let { msg -> item(key = "aviso", span = full) { InlineError(msg, onRetry) } }
        if (data.events.isEmpty()) {
            item(key = "sin", span = full) { EmptyState("Aún no hay eventos", "Cuando haya, aparecen aquí con su arte y lo que deben.", icon = ConceptIcon.Evento) }
            return@LazyVerticalGrid
        }
        item(key = "total", span = full) {
            val owed = Administracion.owed(data.rows)
            Text(
                if (owed.isEmpty()) "Nada por entregar." else "${moneyShort(Administracion.sum(owed))} por entregar en ${Administracion.countLabel(owed.size)}.",
                style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = TABULAR),
                color = ArtaColors.Muted,
            )
        }
        if (data.events.size > SEARCH_EVENTS_FROM) {
            item(key = "buscar", span = full) {
                OutlinedTextField(
                    value = query,
                    onValueChange = onQuery,
                    placeholder = { Text("Buscar evento") },
                    leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                    trailingIcon = if (query.isEmpty()) null else ({
                        IconButton(onClick = { onQuery("") }) { Icon(Icons.Default.Close, contentDescription = "Borrar la búsqueda") }
                    }),
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
        if (wall.current.isEmpty() && wall.past.isEmpty()) {
            item(key = "nada", span = full) { EmptyState("Nada con esa búsqueda", "Prueba con otra parte del nombre.", icon = ConceptIcon.Evento) }
        }
        for ((title, list) in listOf("Actuales" to wall.current, "Pasados" to wall.past)) {
            if (list.isEmpty()) continue
            item(key = title, span = full) {
                Text(
                    title,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = ArtaColors.Text,
                    modifier = Modifier.padding(top = 4.dp).semantics { heading() },
                )
            }
            items(list, key = { it.event.id }) { w -> WallCard(w, Modifier.animateItem()) { onPick(w.event.id) } }
        }
    }
}

private const val SEARCH_EVENTS_FROM = 6

private fun owedLabel(owed: Double?): String = when {
    owed == null -> "Sin pagos"
    owed > 0 -> "Debe ${moneyShort(owed)}"
    else -> "Todo entregado"
}

@Composable
private fun WallCard(w: Administracion.WallEvent, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val e = w.event
    FlatCard(modifier, onClick = onClick) {
        EventArt(e, Modifier.fillMaxWidth().aspectRatio(4f / 5f))
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            // Dos renglones por lo menos: así las tarjetas de una fila miden casi siempre lo mismo.
            Text(e.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = ArtaColors.Text, minLines = 2, maxLines = 3, overflow = TextOverflow.Ellipsis)
            Text(eventStamp(e.startsAt, e.endsAt), style = MaterialTheme.typography.bodySmall, color = ArtaColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                owedLabel(w.owed),
                style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = TABULAR),
                fontWeight = if ((w.owed ?: 0.0) > 0) FontWeight.SemiBold else FontWeight.Normal,
                color = if ((w.owed ?: 0.0) > 0) ArtaColors.Text else ArtaColors.Muted,
            )
        }
    }
}

/** El arte del evento a lo que mida [modifier]; sin arte, el nombre con «?» (minuta del 09-12-2026). */
@Composable
private fun EventArt(e: AdminEventRef, modifier: Modifier, showName: Boolean = true) {
    val url = EventPosters.modelFor(e.name, e.posterUrl)
    if (url != null) {
        AsyncImage(model = url, contentDescription = null, contentScale = ContentScale.Crop, modifier = modifier.background(ArtaColors.Line))
        return
    }
    Column(
        modifier.background(Color(0xFF1F2937)).padding(8.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("?", color = Color.White.copy(alpha = 0.7f), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        if (showName) {
            Text(e.name, color = Color.White, style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.Center, maxLines = 3, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** Arriba de todo lo de un evento: su arte, su fecha y lo que debe. Tocarlo abre el evento. */
@Composable
private fun EventHeader(e: AdminEventRef, rows: List<AdminPaymentDto>, onOpen: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClickLabel = "Abrir evento", onClick = onOpen)
            .padding(start = 16.dp, end = 12.dp, top = 12.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        EventArt(e, Modifier.size(72.dp, 90.dp).clip(RoundedCornerShape(12.dp)), showName = false)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(e.name, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold, color = ArtaColors.Text, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(eventStamp(e.startsAt, e.endsAt), style = MaterialTheme.typography.bodyMedium, color = ArtaColors.Muted)
            Text(
                owedLabel(Administracion.owedOf(e.id, rows)),
                style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = TABULAR),
                fontWeight = FontWeight.SemiBold,
                color = ArtaColors.Text,
            )
        }
        Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = ArtaColors.Tertiary)
    }
}

// ─── Addendums (solo consulta) ──────────────────────────────────────────────

@Composable
private fun AdminAdendumsPane(
    event: AdminEventRef,
    rows: List<AdminPaymentDto>,
    tick: Int,
    onOpen: (EventPoRef) -> Unit,
) {
    var list by remember(event.id) { mutableStateOf<List<EventPoRef>?>(null) }
    var error by remember(event.id) { mutableStateOf<String?>(null) }
    var retry by remember { mutableIntStateOf(0) }
    LaunchedEffect(event.id, tick, retry) {
        try {
            list = ModulesClient.api.eventOrders(event.id).filter { it.paymentMethod == "ADENDUM" }
            error = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.userMessage()
        }
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 32.dp)) {
        val found = list
        when {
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
