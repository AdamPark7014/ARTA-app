package com.artaproducciones.ops.ui.modules

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.outlined.TableChart
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.artaproducciones.ops.data.api.AdminFileDto
import com.artaproducciones.ops.data.api.ChatAttachment
import com.artaproducciones.ops.data.api.FinanceAdvanceDto
import com.artaproducciones.ops.data.api.FinanceOrderDto
import com.artaproducciones.ops.data.api.FinanceSummaryDto
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.ui.chat.ChatMedia
import com.artaproducciones.ops.ui.chat.downloadAttachment
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaFilterChip
import com.artaproducciones.ops.ui.theme.Button
import com.artaproducciones.ops.ui.theme.ChipRow
import com.artaproducciones.ops.ui.theme.ConceptIcon
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.OutlinedButton
import com.artaproducciones.ops.ui.theme.TextButton
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MultipartBody
import java.io.IOException

/*
 * Administración, las dos secciones que traen lo suyo: Comprobantes (lo que antes era Finanzas) y Excel. Lo demás está en
 * `AdministracionScreen.kt`.
 */

// ─── Excel ──────────────────────────────────────────────────────────────────

/** Qué nombre se está pidiendo: el de un Excel nuevo o el que cambia. */
private data class NameAsk(val file: AdminFileDto?)

/**
 * Los Excel de contabilidad (minuta del 14-12-2026): se crean, se bajan, se trabajan en Excel y se vuelven a subir. El que se sube
 * reemplaza al anterior; no se guardan versiones.
 */
@Composable
internal fun AdminExcelPane(tick: Int, say: (String) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val haptics = rememberHaptics()
    var files by remember { mutableStateOf<List<AdminFileDto>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    /** Lo que está trabajando: el id de un archivo, «nuevo» o «subir». */
    var busy by remember { mutableStateOf<String?>(null) }
    var asking by remember { mutableStateOf<NameAsk?>(null) }
    var deleting by remember { mutableStateOf<AdminFileDto?>(null) }
    // El selector del sistema puede matar la app: el id del archivo que espera respuesta se guarda.
    var pendingId by rememberSaveable { mutableStateOf<String?>(null) }

    LaunchedEffect(tick, reload) {
        try {
            files = ModulesClient.api.adminFiles()
            error = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.userMessage()
        }
    }

    fun run(key: String, work: suspend () -> String) {
        if (busy != null) return
        busy = key
        scope.launch {
            try {
                val text = work()
                haptics.confirm()
                reload++
                say(text)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                haptics.reject()
                say(e.userMessage())
            } finally {
                busy = null
            }
        }
    }

    fun upload(uri: Uri, targetId: String?) = run(targetId ?: "subir") {
        val prepared = ChatMedia.prepare(context, uri)
        try {
            Administracion.excelProblem(prepared.name, prepared.size)?.let { throw IOException(it) }
            val part = MultipartBody.Part.createFormData("file", prepared.name, prepared.body { _, _ -> })
            if (targetId == null) {
                val f = ModulesClient.api.uploadAdminFile(MultipartBody.Part.createFormData("name", prepared.name), part)
                "«${f.name}» subido"
            } else {
                "«${ModulesClient.api.replaceAdminFile(targetId, part).name}» actualizado"
            }
        } finally {
            prepared.dispose()
        }
    }

    // Algunos administradores de archivos no reconocen el tipo de Excel: se deja elegir cualquiera y se revisa el nombre.
    val types = arrayOf(Administracion.EXCEL_MIME, "application/octet-stream")
    val pickNew = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri -> uri?.let { upload(it, null) } }
    val pickReplace = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        val id = pendingId
        pendingId = null
        if (uri != null && id != null) upload(uri, id)
    }
    val saveCopy = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument(Administracion.EXCEL_MIME)) { uri ->
        val f = files?.firstOrNull { it.id == pendingId }
        pendingId = null
        if (uri != null && f != null) {
            run(f.id) {
                val local = downloadAttachment(context, ChatAttachment(url = Administracion.downloadPath(f.id), name = f.name))
                withContext(Dispatchers.IO) {
                    val out = context.contentResolver.openOutputStream(uri, "wt") ?: throw IOException("No se pudo guardar el Excel")
                    out.use { o -> local.inputStream().use { it.copyTo(o) } }
                }
                "«${f.name}» descargado. Al terminar, súbelo con «Subir cambios»."
            }
        }
    }

    val list = files
    PhaseSwap(listPhase(list != null, error)) { phase ->
        when (phase) {
            ListPhase.Error -> ErrorState(error.orEmpty(), onRetry = { error = null; reload++ }, accent = ModuleTint.Finanzas)
            ListPhase.Loading -> SkeletonList(rows = 3)
            ListPhase.Ready -> LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 96.dp)) {
                error?.let { msg -> item(key = "aviso") { InlineError(msg) { reload++ } } }
                item(key = "acciones") {
                    Row(Modifier.fillMaxWidth().then(ADMIN_ROW), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { asking = NameAsk(null) }, enabled = busy == null, modifier = Modifier.weight(1f)) {
                            BusyLabel(busy == "nuevo", "Nuevo Excel", maxLines = 2)
                        }
                        OutlinedButton(onClick = { pickNew.launch(types) }, enabled = busy == null, modifier = Modifier.weight(1f)) {
                            BusyLabel(busy == "subir", "Subir Excel", maxLines = 2)
                        }
                    }
                }
                val shown = files.orEmpty()
                if (shown.isEmpty()) {
                    item(key = "vacio") {
                        EmptyState("Sin archivos de Excel", "Crea uno o sube el que ya usas. Se baja, se trabaja en Excel y se vuelve a subir.", icon = Icons.Outlined.TableChart)
                    }
                }
                items(shown, key = { it.id }) { f ->
                    ExcelRow(
                        f,
                        busy = busy == f.id,
                        enabled = busy == null,
                        onOpen = { openRemoteFile(context, scope, Administracion.downloadPath(f.id), f.name) },
                        onDownload = {
                            pendingId = f.id
                            saveCopy.launch(f.name)
                        },
                        onReplace = {
                            pendingId = f.id
                            pickReplace.launch(types)
                        },
                        onRename = { asking = NameAsk(f) },
                        onDelete = { deleting = f },
                        modifier = Modifier.animateItem(),
                    )
                }
            }
        }
    }

    asking?.let { ask ->
        NameDialog(
            title = if (ask.file == null) "Nuevo Excel" else "Cambiar nombre",
            initial = ask.file?.name?.removeSuffix(".xlsx").orEmpty(),
            confirmLabel = if (ask.file == null) "Crear" else "Guardar",
            onDismiss = { asking = null },
        ) { name ->
            asking = null
            val f = ask.file
            if (f == null) {
                run("nuevo") { "«${ModulesClient.api.createAdminFile(mapOf("name" to name)).name}» creado. Descárgalo para trabajarlo." }
            } else {
                run(f.id) {
                    ModulesClient.api.renameAdminFile(f.id, mapOf("name" to name))
                    "Nombre cambiado"
                }
            }
        }
    }
    deleting?.let { f ->
        ConfirmDialog(
            title = "¿Eliminar «${f.name}»?",
            text = null,
            confirmLabel = "Eliminar",
            danger = true,
            onConfirm = {
                run(f.id) {
                    ModulesClient.api.deleteAdminFile(f.id)
                    "«${f.name}» eliminado"
                }
            },
            onDismiss = { deleting = null },
        )
    }
}

@Composable
private fun ExcelRow(
    f: AdminFileDto,
    busy: Boolean,
    enabled: Boolean,
    onOpen: () -> Unit,
    onDownload: () -> Unit,
    onReplace: () -> Unit,
    onRename: () -> Unit,
    onDelete: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var menu by remember { mutableStateOf(false) }
    ModuleCard(modifier.then(ADMIN_ROW), onClick = onOpen, onClickLabel = "Abrir el Excel") {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(f.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(
                    listOfNotNull(stampLabel(f.updatedAt).takeIf { it.isNotBlank() }, f.updatedBy?.fullName, Administracion.sizeLabel(f.sizeBytes)).joinToString(", "),
                    style = MaterialTheme.typography.bodySmall,
                    color = ArtaColors.Muted,
                )
            }
            Box {
                IconButton(onClick = { menu = true }, enabled = enabled) { Icon(Icons.Default.MoreVert, contentDescription = "Más acciones de ${f.name}") }
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    DropdownMenuItem(text = { Text("Cambiar nombre") }, onClick = { menu = false; onRename() })
                    DropdownMenuItem(text = { Text("Eliminar", color = ArtaColors.Danger) }, onClick = { menu = false; onDelete() })
                }
            }
        }
        Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = onDownload, enabled = enabled, modifier = Modifier.weight(1f)) { Text("Descargar", maxLines = 1) }
            OutlinedButton(onClick = onReplace, enabled = enabled, modifier = Modifier.weight(1f)) { BusyLabel(busy, "Subir cambios", maxLines = 2) }
        }
    }
}

@Composable
private fun NameDialog(title: String, initial: String, confirmLabel: String, onDismiss: () -> Unit, onConfirm: (String) -> Unit) {
    var name by remember { mutableStateOf(initial) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            OutlinedTextField(
                value = name,
                onValueChange = { name = it.take(120) },
                label = { Text("Nombre") },
                placeholder = { Text("Ej. Contabilidad enero 2027") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
        },
        confirmButton = { Button(onClick = { onConfirm(name.trim()) }, enabled = name.isNotBlank()) { Text(confirmLabel) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } },
        containerColor = ArtaColors.BgElev,
    )
}

// ─── Comprobantes ───────────────────────────────────────────────────────────

private enum class ProofView(val label: String) { TO_PAY("Por pagar"), PAID("Pagado"), ADVANCES("Anticipos") }

/** Lo autorizado que falta pagar, lo pagado con su comprobante y los anticipos; con [eventId], solo los de ese evento. */
@Composable
internal fun AdminProofsPane(entity: String, tick: Int, nav: ModuleNav, eventId: String? = null, say: (String) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val haptics = rememberHaptics()
    var view by rememberSaveable { mutableStateOf(ProofView.TO_PAY) }
    var period by rememberSaveable { mutableStateOf(Administracion.Period.MONTH) }
    var data by remember(entity) { mutableStateOf<FinanceSummaryDto?>(null) }
    var error by remember(entity) { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var busyId by remember { mutableStateOf<String?>(null) }
    var pendingId by rememberSaveable { mutableStateOf<String?>(null) }

    LaunchedEffect(entity, period, tick, reload) {
        val (from, to) = Administracion.rangeOf(period)
        try {
            data = ModulesClient.api.financeSummary(entity, from.toString(), to.toString())
            error = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.userMessage()
        }
    }

    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        val order = data?.toPay?.firstOrNull { it.id == pendingId }
        pendingId = null
        val eventId = order?.event?.id
        if (uri != null && order != null && eventId != null) {
            busyId = order.id
            scope.launch {
                try {
                    val prepared = ChatMedia.prepare(context, uri)
                    val up = try {
                        ModulesClient.api.uploadEventFile(
                            MultipartBody.Part.createFormData("eventId", eventId),
                            MultipartBody.Part.createFormData("module", "oc"),
                            MultipartBody.Part.createFormData("file", prepared.name, prepared.body { _, _ -> }),
                        )
                    } finally {
                        prepared.dispose()
                    }
                    ModulesClient.api.addPoProof(order.id, mapOf("fileUrl" to up.url, "amount" to order.amount))
                    haptics.confirm()
                    reload++
                    say("Comprobante guardado")
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    haptics.reject()
                    say(e.userMessage())
                } finally {
                    busyId = null
                }
            }
        }
    }

    PhaseSwap(listPhase(data != null, error)) { phase ->
        when (phase) {
            ListPhase.Error -> ErrorState(error.orEmpty(), onRetry = { error = null; reload++ }, accent = ModuleTint.Finanzas)
            ListPhase.Loading -> SkeletonList()
            ListPhase.Ready -> {
                val d = data ?: return@PhaseSwap
                val orders = (if (view == ProofView.TO_PAY) d.toPay else d.paid).filter { eventId == null || it.event?.id == eventId }
                val advances = d.advances.filter { eventId == null || it.event?.id == eventId }
                LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 32.dp)) {
                    error?.let { msg -> item(key = "aviso") { InlineError(msg) { reload++ } } }
                    item(key = "vista") {
                        ChipRow {
                            items(ProofView.entries) { v -> ArtaFilterChip(v.label, selected = view == v, color = ModuleTint.Finanzas, onClick = { view = v }) }
                        }
                    }
                    // Lo que falta pagar no depende del periodo.
                    if (view != ProofView.TO_PAY) {
                        item(key = "periodo") {
                            ChipRow {
                                items(Administracion.Period.entries) { p ->
                                    ArtaFilterChip(p.label, selected = period == p, color = ModuleTint.Finanzas, onClick = { period = p })
                                }
                            }
                        }
                    }
                    if (view == ProofView.ADVANCES) {
                        if (advances.isEmpty()) {
                            item(key = "vacio-a") { EmptyState("Sin anticipos en el periodo", "Aquí salen los aprobados por pagar y los pagados.", icon = ConceptIcon.Anticipo) }
                        }
                        items(advances, key = { "a-${it.id}" }) { a ->
                            AdvanceRow(a, onProof = { url -> openRemoteFile(context, scope, url, null) }, modifier = Modifier.animateItem())
                        }
                    } else {
                        if (orders.isEmpty()) {
                            item(key = "vacio-o") {
                                if (view == ProofView.TO_PAY) {
                                    EmptyState("Nada por pagar", "Cuando se autorice una orden, aparece aquí hasta que se pague.", icon = ConceptIcon.Orden)
                                } else {
                                    EmptyState("Sin pagos en este periodo", "Prueba con otro periodo arriba.", icon = ConceptIcon.Orden)
                                }
                            }
                        }
                        items(orders, key = { "o-${it.id}" }) { o ->
                            ProofOrderRow(
                                o,
                                paid = view == ProofView.PAID,
                                busy = busyId == o.id,
                                enabled = busyId == null,
                                onOpen = {
                                    if (view == ProofView.TO_PAY && ModulesStore.perms?.canMarkPaid == true) nav.openApproval(poId = o.id) else nav.openWeb("/purchase-orders/${Uri.encode(o.id)}", "Orden de compra")
                                },
                                onProof = { url -> openRemoteFile(context, scope, url, null) },
                                onUpload = {
                                    pendingId = o.id
                                    pick.launch(arrayOf("application/pdf", "image/*"))
                                },
                                modifier = Modifier.animateItem(),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ProofOrderRow(
    o: FinanceOrderDto,
    paid: Boolean,
    busy: Boolean,
    enabled: Boolean,
    onOpen: () -> Unit,
    onProof: (String) -> Unit,
    onUpload: () -> Unit,
    modifier: Modifier = Modifier,
) {
    ModuleCard(modifier.then(ADMIN_ROW), onClick = onOpen, onClickLabel = "Ver la orden") {
        TitleAmount(o.vendorName?.takeIf { it.isNotBlank() } ?: o.rubro ?: "Orden de compra", o.amount)
        o.event?.let { Text(it.name, style = MaterialTheme.typography.bodyMedium, color = ArtaColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis) }
        val day = stampDay(if (paid) o.paidAt else o.authorizedAt)
        Text(
            listOfNotNull(o.paymentLabel.takeIf { it.isNotBlank() }, day?.let { (if (paid) "pagada el " else "autorizada el ") + it }).joinToString(" · "),
            style = MaterialTheme.typography.bodySmall,
            color = ArtaColors.Muted,
        )
        val proof = o.proofs.firstOrNull()
        when {
            proof != null -> ProofAction("Ver comprobante", false, true) { onProof(proof.fileUrl) }
            // Como en la web: se sube desde «Por pagar»; en lo ya pagado solo se avisa que falta.
            o.needsProof && !paid -> ProofAction("Subir comprobante", busy, enabled, onUpload)
            o.needsProof -> Text("Falta el comprobante", style = MaterialTheme.typography.bodySmall, color = ArtaColors.Danger)
        }
    }
}

@Composable
private fun ProofAction(label: String, busy: Boolean, enabled: Boolean, onClick: () -> Unit) {
    OutlinedButton(onClick = onClick, enabled = enabled, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) { BusyLabel(busy, label) }
}

@Composable
private fun AdvanceRow(a: FinanceAdvanceDto, onProof: (String) -> Unit, modifier: Modifier = Modifier) {
    ModuleCard(modifier.then(ADMIN_ROW)) {
        TitleAmount(a.label.ifBlank { "Anticipo" }, a.amount)
        a.event?.let { Text(it.name, style = MaterialTheme.typography.bodyMedium, color = ArtaColors.Muted) }
        Text(
            if (a.status == "PAID") "Pagado" + (stampDay(a.paidAt)?.let { " el $it" } ?: "") else "Por pagar",
            style = MaterialTheme.typography.bodySmall,
            color = ArtaColors.Muted,
        )
        a.proofUrl?.takeIf { it.isNotBlank() }?.let { url -> ProofAction("Ver comprobante", false, true) { onProof(url) } }
    }
}
