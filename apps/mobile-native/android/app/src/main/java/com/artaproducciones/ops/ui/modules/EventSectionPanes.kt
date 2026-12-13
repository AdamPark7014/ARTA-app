package com.artaproducciones.ops.ui.modules

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.Campaign
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.data.api.EventChecklistRef
import com.artaproducciones.ops.data.api.EventDetailDto
import com.artaproducciones.ops.data.api.EventPoRef
import com.artaproducciones.ops.ui.common.cappedSp
import com.artaproducciones.ops.ui.theme.ArtaCard
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaProgressBar
import com.artaproducciones.ops.ui.theme.ArtaType
import com.artaproducciones.ops.ui.theme.ConceptIcon
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.OutlinedButton
import com.artaproducciones.ops.ui.theme.TABULAR

/*
 * Checklist, Campaña y Órdenes del evento como paneles nativos (Adam, 12-12-2026: «todo debe ser nativo», «de la forma más
 * profesional»). Mismo estilo que Adendums: una tarjeta de resumen arriba y debajo las filas en tarjetas. Todo lo que decide qué se
 * ve, cuánto suma y a dónde lleva cada toque vive en `EventSections.kt` (probado en la JVM); aquí solo se pinta. Llenar un formato,
 * armar la campaña y pedir o decidir una orden siguen en su lugar de siempre (la web y Aprobaciones).
 */

private val ROW_PADDING = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)

/** La cifra grande de una tarjeta de resumen: crece con la letra del sistema, pero no más de 1.3 veces (no se sale de la tarjeta). */
@Composable
private fun bigNumber(): TextStyle = TextStyle(
    fontSize = cappedSp(28f, 1.3f),
    lineHeight = cappedSp(34f, 1.3f),
    fontWeight = FontWeight.SemiBold,
    fontFeatureSettings = TABULAR,
)

// ─── Checklist ──────────────────────────────────────────────────────────────

/** Resumen («3 de 8 listos» con su barra) y los formatos por grupo; cada fila lleva al formato en el editor de la web. */
internal fun LazyListScope.checklistPaneItems(
    ev: EventDetailDto,
    closed: Boolean,
    canCreateFormats: Boolean,
    openWeb: (path: String, title: String) -> Unit,
) {
    val formats = ev.checklists
    if (formats.isEmpty()) {
        val canAdd = ChecklistSection.canAdd(canCreateFormats, closed)
        item(key = "fmt-vacio") {
            EmptyState(
                "Este evento aún no tiene formatos",
                ChecklistSection.emptyText(canAdd),
                actionLabel = if (canAdd) "Agregar formatos" else null,
                onAction = if (canAdd) ({ openWeb(ChecklistSection.addPath(ev.id), "Formatos") }) else null,
                icon = Icons.Outlined.Checklist,
            )
        }
        return
    }
    val summary = ChecklistSection.summarize(formats, closed)
    item(key = "fmt-resumen") { ChecklistSummaryCard(summary, Modifier.animateItem()) }
    ChecklistSection.groups(formats, closed).forEach { group ->
        item(key = "fmt-grupo-${group.bucket.name}") { SectionTitle(group.title, count = group.items.size, modifier = Modifier.animateItem()) }
        items(group.items, key = { "fmt-${it.id}" }) { c ->
            ChecklistRow(
                c,
                group.bucket,
                onOpen = { openWeb(ChecklistSection.openPath(ev.id, c.id), c.title?.takeIf { it.isNotBlank() } ?: "Formato") },
                modifier = Modifier.animateItem(),
            )
        }
    }
}

@Composable
private fun ChecklistSummaryCard(summary: ChecklistSection.Summary, modifier: Modifier = Modifier) {
    ModuleCard(modifier.then(ROW_PADDING)) {
        Text("Formatos", style = ArtaType.Cap, color = ArtaColors.Tertiary, modifier = Modifier.semantics { heading() })
        Row(
            Modifier.padding(top = 2.dp).clearAndSetSemantics { contentDescription = summary.spoken },
            verticalAlignment = Alignment.Bottom,
        ) {
            Text("${summary.ready}", style = bigNumber(), color = ArtaColors.Text)
            Text(
                " de ${summary.total} listos",
                style = MaterialTheme.typography.bodyLarge,
                color = ArtaColors.Muted,
                modifier = Modifier.padding(start = 4.dp, bottom = 3.dp),
            )
        }
        ArtaProgressBar(summary.fraction, ModuleTint.Eventos, Modifier.padding(top = 10.dp))
        Text(summary.caption, style = MaterialTheme.typography.bodyMedium, color = ArtaColors.Muted, modifier = Modifier.padding(top = 10.dp))
        summary.detail?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = ArtaColors.Muted) }
    }
}

@Composable
private fun emphasisColor(emphasis: ChecklistSection.Emphasis): Color = when (emphasis) {
    ChecklistSection.Emphasis.ACTION -> ArtaColors.Gold
    ChecklistSection.Emphasis.DONE -> ArtaColors.Ok
    ChecklistSection.Emphasis.QUIET -> ArtaColors.Muted
}

/** Un formato: nombre y avance, su barra, el estado en palabras y «Responsable: … · vence …» (en rojo si ya venció). */
@Composable
private fun ChecklistRow(c: EventChecklistRef, bucket: ChecklistBucket, onOpen: () -> Unit, modifier: Modifier = Modifier) {
    val pct = ChecklistSection.percent(c)
    val state = ChecklistSection.state(c)
    val meta = ChecklistSection.metaLine(c, bucket)
    val late = ChecklistSection.isLate(c, bucket)
    ModuleCard(modifier.then(ROW_PADDING), onClick = onOpen, onClickLabel = "Abrir el formato") {
        Row(verticalAlignment = Alignment.Top) {
            Text(
                c.title?.takeIf { it.isNotBlank() } ?: "Formato",
                modifier = Modifier.weight(1f),
                fontWeight = FontWeight.SemiBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.width(12.dp))
            Text(
                "$pct %",
                softWrap = false,
                style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = TABULAR),
                fontWeight = FontWeight.SemiBold,
            )
        }
        ArtaProgressBar(pct / 100f, ModuleTint.Eventos, Modifier.padding(top = 10.dp, bottom = 10.dp), height = 4.dp)
        Pill(state.label, emphasisColor(state.emphasis))
        if (meta.isNotBlank()) {
            Text(
                meta,
                modifier = Modifier.padding(top = 6.dp),
                style = MaterialTheme.typography.bodySmall,
                color = if (late) ArtaColors.Danger else ArtaColors.Muted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

// ─── Campaña ────────────────────────────────────────────────────────────────

/**
 * Estado y fechas de la campaña, lo que se cobra al cliente y los conceptos; los precios internos y el ahorro solo si [canEdit]. Armarla
 * y moverla de estado (enviar, autorizar, pagar) sigue en la web: «Editar en la web» solo para quien la edita y con el evento abierto.
 */
internal fun LazyListScope.campaignPaneItems(
    ev: EventDetailDto,
    closed: Boolean,
    canEdit: Boolean,
    openWeb: (path: String, title: String) -> Unit,
) {
    val view = Campaigns.parse(ev.campaign)
    val canOpenEditor = Campaigns.canOpenEditor(canEdit, closed)
    val editInWeb = { openWeb(Campaigns.editPath(ev.id), "Campaña publicitaria") }
    if (view == null || view.isEmpty) {
        item(key = "camp-vacio") {
            EmptyState(
                "Aún no hay campaña",
                Campaigns.emptyText(canEdit),
                actionLabel = if (canOpenEditor) "Armar en la web" else null,
                onAction = if (canOpenEditor) editInWeb else null,
                icon = Icons.Outlined.Campaign,
            )
        }
        return
    }
    val internal = Campaigns.showsInternalPrices(canEdit)
    item(key = "camp-resumen") { CampaignSummaryCard(view, internal, Modifier.animateItem()) }
    if (view.concepts.isNotEmpty()) {
        item(key = "camp-conceptos") { SectionTitle("Conceptos", count = view.concepts.size, modifier = Modifier.animateItem()) }
        itemsIndexed(view.concepts, key = { i, _ -> "camp-c-$i" }) { _, concept -> ConceptCard(concept, internal, Modifier.animateItem()) }
    }
    if (view.notes.isNotEmpty()) {
        item(key = "camp-notas") { SectionTitle("Notas finales", modifier = Modifier.animateItem()) }
        item(key = "camp-notas-lista") { FinalNotesCard(view.notes, Modifier.animateItem()) }
    }
    if (view.convenios.isNotEmpty()) {
        item(key = "camp-convenios") {
            SectionTitle("Convenios", count = view.convenios.size, modifier = Modifier.animateItem()) {
                view.convenioStep?.let { Pill(it.label, stepColor(it)) }
            }
        }
        itemsIndexed(view.convenios, key = { i, _ -> "camp-v-$i" }) { _, convenio -> ConvenioCard(convenio, Modifier.animateItem()) }
    }
    if (canOpenEditor) {
        item(key = "camp-editar") {
            OutlinedButton(onClick = editInWeb, modifier = Modifier.fillMaxWidth().then(ROW_PADDING)) {
                Icon(Icons.AutoMirrored.Filled.OpenInNew, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Editar en la web")
            }
        }
    }
}

@Composable
private fun stepColor(step: Campaigns.Step): Color = when (step) {
    Campaigns.Step.DRAFT -> ArtaColors.Muted
    Campaigns.Step.REVIEW -> ArtaColors.Gold
    Campaigns.Step.AUTHORIZED -> ArtaColors.Read
    Campaigns.Step.PAID -> ArtaColors.Ok
}

@Composable
private fun CampaignSummaryCard(view: Campaigns.View, internal: Boolean, modifier: Modifier = Modifier) {
    val totals = view.totals
    ModuleCard(modifier.then(ROW_PADDING)) {
        Row(verticalAlignment = Alignment.Top) {
            Text(
                "Campaña publicitaria",
                modifier = Modifier.weight(1f).semantics { heading() },
                fontWeight = FontWeight.SemiBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.width(12.dp))
            Pill(view.step.label, stepColor(view.step))
        }
        view.stepDates.forEach {
            Text(it, modifier = Modifier.padding(top = 4.dp), style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = TABULAR), color = ArtaColors.Muted)
        }
        if (view.concepts.isNotEmpty()) {
            Text("Se cobra al cliente", modifier = Modifier.padding(top = 14.dp), style = MaterialTheme.typography.bodyMedium, color = ArtaColors.Muted)
            Text(moneyShort(totals.external), style = bigNumber(), color = ArtaColors.Text)
            val count = if (view.concepts.size == 1) "1 concepto" else "${view.concepts.size} conceptos"
            Text(count, style = MaterialTheme.typography.bodySmall, color = ArtaColors.Muted)
            if (internal) {
                HorizontalDivider(Modifier.padding(vertical = 12.dp), color = ArtaColors.Line)
                MoneyLine("Costo interno", moneyShort(totals.internal))
                MoneyLine("Ahorro", moneyShort(totals.savings), strong = true)
                if (totals.onePrice > 0) {
                    val n = totals.onePrice
                    Text(
                        (if (n == 1) "1 concepto trae solo un precio" else "$n conceptos traen solo un precio") + ": el ahorro lo lleva cargado.",
                        modifier = Modifier.padding(top = 6.dp),
                        style = MaterialTheme.typography.bodySmall,
                        color = ArtaColors.Muted,
                    )
                }
            }
        }
    }
}

/** «Etiqueta … importe»: la etiqueta se parte en dos renglones si hace falta; el importe nunca. */
@Composable
private fun MoneyLine(label: String, value: String, strong: Boolean = false) {
    Row(Modifier.fillMaxWidth().padding(vertical = 2.dp), verticalAlignment = Alignment.Top) {
        Text(label, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = ArtaColors.Muted)
        Spacer(Modifier.width(12.dp))
        Text(
            value,
            softWrap = false,
            style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = TABULAR),
            fontWeight = if (strong) FontWeight.Bold else FontWeight.SemiBold,
        )
    }
}

/** Un concepto: nombre, fechas con año, cantidad × precio al cliente y su total; con [internal], también lo interno. */
@Composable
private fun ConceptCard(c: Campaigns.Concept, internal: Boolean, modifier: Modifier = Modifier) {
    ModuleCard(modifier.then(ROW_PADDING)) {
        // Una sola frase para el lector de pantalla por tarjeta (la «×» y los importes sueltos se leen mal uno por uno).
        Column(Modifier.clearAndSetSemantics { contentDescription = Campaigns.spoken(c, internal) }) {
            Row(verticalAlignment = Alignment.Top) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(c.name, fontWeight = FontWeight.SemiBold, maxLines = 3, overflow = TextOverflow.Ellipsis)
                    Text(
                        c.range.ifEmpty { "Sin fechas" },
                        style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = TABULAR),
                        color = ArtaColors.Muted,
                    )
                    Text(
                        Campaigns.externalLine(c),
                        style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = TABULAR),
                        color = ArtaColors.Muted,
                    )
                    if (internal) {
                        Text(
                            Campaigns.internalLine(c),
                            style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = TABULAR),
                            color = ArtaColors.Tertiary,
                        )
                    }
                }
                Spacer(Modifier.width(12.dp))
                Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        moneyShort(c.externalTotal),
                        softWrap = false,
                        style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = TABULAR),
                        fontWeight = FontWeight.SemiBold,
                    )
                    if (internal) {
                        Text(
                            moneyShort(c.internalTotal),
                            softWrap = false,
                            style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = TABULAR),
                            color = ArtaColors.Tertiary,
                        )
                    }
                }
            }
            c.description?.let {
                Text(it, modifier = Modifier.padding(top = 6.dp), style = MaterialTheme.typography.bodySmall, color = ArtaColors.Muted, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

/** Notas con fecha que salen al pie de los PDF: el texto y, debajo, «Del 1 de diciembre al 16 de diciembre de 2026». */
@Composable
private fun FinalNotesCard(notes: List<Campaigns.FinalNote>, modifier: Modifier = Modifier) {
    ModuleCard(modifier.then(ROW_PADDING)) {
        notes.forEachIndexed { i, note ->
            if (i > 0) HorizontalDivider(Modifier.padding(vertical = 10.dp), color = ArtaColors.Line)
            Column(Modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                if (note.text.isNotEmpty()) Text(note.text, style = MaterialTheme.typography.bodyMedium)
                note.whenLabel.takeIf { it.isNotEmpty() }?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = TABULAR), color = ArtaColors.Muted)
                }
            }
        }
    }
}

/** Un convenio: zona, cantidad × precio y total por zona (se paga en especie: sin precio interno ni externo). */
@Composable
private fun ConvenioCard(convenio: Campaigns.Convenio, modifier: Modifier = Modifier) {
    ModuleCard(modifier.then(ROW_PADDING)) {
        convenio.concept?.let { Text(it, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis) }
        convenio.description?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = ArtaColors.Muted, maxLines = 3, overflow = TextOverflow.Ellipsis)
        }
        convenio.zones.forEachIndexed { i, zone ->
            if (i > 0 || convenio.concept != null) HorizontalDivider(Modifier.padding(vertical = 8.dp), color = ArtaColors.Line)
            val line = if (zone.qty != null && zone.price != null) {
                Campaigns.quantityPrice(zone.qty, zone.price)
            } else {
                listOfNotNull(zone.qty?.let { "Cantidad ${Campaigns.qtyText(it)}" }, zone.price?.let { moneyShort(it) }).joinToString(" · ").ifEmpty { null }
            }
            val spoken = listOfNotNull(
                zone.name.ifEmpty { "Sin zona" },
                if (zone.qty != null && zone.price != null) Campaigns.quantityPrice(zone.qty, zone.price, spoken = true) else line,
                zone.total?.let { "total ${moneyShort(it)}" },
            ).joinToString(", ")
            Row(Modifier.clearAndSetSemantics { contentDescription = spoken }, verticalAlignment = Alignment.Top) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(zone.name.ifEmpty { "Sin zona" }, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    line?.let { Text(it, style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = TABULAR), color = ArtaColors.Muted) }
                }
                Spacer(Modifier.width(12.dp))
                zone.total?.let {
                    Text(
                        moneyShort(it),
                        softWrap = false,
                        style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = TABULAR),
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
        if (convenio.zones.size > 1) {
            convenio.total?.let {
                HorizontalDivider(Modifier.padding(vertical = 8.dp), color = ArtaColors.Line)
                MoneyLine("Total del convenio", moneyShort(it), strong = true)
            }
        }
    }
}

// ─── Órdenes de compra ──────────────────────────────────────────────────────

/**
 * Tres cifras (por autorizar, por pagar, pagadas) y las órdenes del evento sin los adendums (esos tienen su pestaña). Quien puede
 * decidir una orden la abre en Aprobaciones ([openApproval]); los demás, en la orden de la web. «Solicitar orden de compra» se llena
 * en la web, solo para quien pide órdenes y con el evento abierto.
 */
internal fun LazyListScope.ordersPaneItems(
    ev: EventDetailDto,
    closed: Boolean,
    canMakePo: Boolean,
    canAuthorize: Boolean,
    canMarkPaid: Boolean,
    openApproval: (poId: String) -> Unit,
    openWeb: (path: String, title: String) -> Unit,
) {
    val orders = OrdersSection.regular(ev.purchaseOrders)
    val canRequest = OrdersSection.canRequest(canMakePo, closed)
    val request = { openWeb(OrdersSection.newPath(ev.id), "Nueva orden de compra") }
    item(key = "oc-titulo") { SectionTitle("Órdenes de compra", count = orders.size.takeIf { it > 0 }) }
    if (orders.isEmpty()) {
        item(key = "oc-vacio") {
            EmptyState(
                "Sin órdenes de compra",
                OrdersSection.emptyText(canRequest),
                actionLabel = if (canRequest) "Solicitar orden de compra" else null,
                onAction = if (canRequest) request else null,
                icon = ConceptIcon.Orden,
            )
        }
        return
    }
    item(key = "oc-cifras") { OrderTiles(OrdersSection.tiles(orders), Modifier.animateItem()) }
    if (canRequest) {
        item(key = "oc-solicitar") {
            OutlinedButton(onClick = request, modifier = Modifier.fillMaxWidth().then(ROW_PADDING)) {
                Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Solicitar orden de compra")
            }
        }
    }
    items(orders, key = { "oc-${it.id}" }) { po ->
        val native = OrdersSection.destination(po, canAuthorize, canMarkPaid) == OrdersSection.Destination.APPROVALS
        OrderRow(
            po,
            decides = native,
            onOpen = { if (native) openApproval(po.id) else openWeb(OrdersSection.orderPath(ev.id, po.id), "Órdenes de compra") },
            modifier = Modifier.animateItem(),
        )
    }
}

/** Los tres mosaicos en fila; si no caben (letra grande, teléfono angosto, cifra de siete dígitos) se apilan, sin cortar ninguna cantidad. */
@Composable
private fun OrderTiles(tiles: List<OrdersSection.Tile>, modifier: Modifier = Modifier) {
    BoxWithConstraints(modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)) {
        val stacked = OrdersSection.tilesStacked(LocalDensity.current.fontScale, maxWidth.value, tiles)
        if (stacked) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                tiles.forEach { OrderTile(it, stacked = true, modifier = Modifier.fillMaxWidth()) }
            }
        } else {
            Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                tiles.forEach { OrderTile(it, stacked = false, modifier = Modifier.weight(1f).fillMaxHeight()) }
            }
        }
    }
}

@Composable
private fun OrderTile(tile: OrdersSection.Tile, stacked: Boolean, modifier: Modifier = Modifier) {
    ArtaCard(modifier.semantics(mergeDescendants = true) {}, contentPadding = PaddingValues(12.dp)) {
        if (stacked) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(tile.stage.label, style = MaterialTheme.typography.bodyMedium, color = ArtaColors.Muted)
                    Text(tile.countLabel, style = MaterialTheme.typography.bodySmall, color = ArtaColors.Tertiary)
                }
                Spacer(Modifier.width(12.dp))
                Text(moneyShort(tile.amount), softWrap = false, style = tileAmount())
            }
        } else {
            Text(tile.stage.label, style = MaterialTheme.typography.bodySmall, color = ArtaColors.Muted, maxLines = 2)
            Text(moneyShort(tile.amount), softWrap = false, style = tileAmount(), modifier = Modifier.padding(top = 4.dp))
            Text(tile.countLabel, style = MaterialTheme.typography.labelSmall, color = ArtaColors.Tertiary, modifier = Modifier.padding(top = 2.dp))
        }
    }
}

@Composable
private fun tileAmount(): TextStyle = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = TABULAR, color = ArtaColors.Text)

/** Una orden: proveedor, rubro · partidas · fecha con año, descripción, importe en MXN y su estado en palabras. */
@Composable
private fun OrderRow(po: EventPoRef, decides: Boolean, onOpen: () -> Unit, modifier: Modifier = Modifier) {
    val meta = OrdersSection.metaLine(po)
    ModuleCard(
        modifier.then(ROW_PADDING),
        onClick = onOpen,
        onClickLabel = if (decides) "Abrir la orden para decidir" else "Abrir la orden de compra",
    ) {
        Row(verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(OrdersSection.vendor(po), fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (meta.isNotEmpty()) {
                    Text(
                        meta,
                        style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = TABULAR),
                        color = ArtaColors.Muted,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Spacer(Modifier.width(12.dp))
            Text(
                moneyShort(po.amount?.toDoubleOrNull()),
                softWrap = false,
                style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = TABULAR),
                fontWeight = FontWeight.SemiBold,
            )
        }
        po.description?.takeIf { it.isNotBlank() }?.let {
            Text(it, modifier = Modifier.padding(top = 6.dp), style = MaterialTheme.typography.bodySmall, color = ArtaColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        Spacer(Modifier.height(8.dp))
        Pill(poStatusLabel(po.status), poStatusColor(po.status))
    }
}
