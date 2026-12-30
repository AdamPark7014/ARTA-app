package com.artaproducciones.ops.ui.modules

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SheetValue
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.artaproducciones.ops.data.Session
import com.artaproducciones.ops.data.api.AdminPaymentDto
import com.artaproducciones.ops.data.api.AdminPaymentsDto
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.ui.common.dateShort
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaFilterChip
import com.artaproducciones.ops.ui.theme.ArtaType
import com.artaproducciones.ops.ui.theme.Button
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.OutlinedButton
import com.artaproducciones.ops.ui.theme.TextButton
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.ZoneOffset

/**
 * Un pago de Administración: evento, concepto, monto, a quién se le debe, de qué caja sale, quién lo entregó y cuándo. De una orden o
 * un addendum, el evento, el concepto y el monto ya vienen puestos. Las reglas viven en [Administracion].
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
internal fun PagoSheet(
    row: AdminPaymentDto?,
    data: AdminPaymentsDto,
    entity: String,
    defaultEventId: String?,
    onDismiss: () -> Unit,
    onSaved: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val haptics = rememberHaptics()
    val fromEvent = row != null && row.source != "MANUAL"
    val initial = remember(row?.id) { Administracion.formOf(row, defaultEventId, Session.currentUser?.fullName.orEmpty()) }
    var form by remember(row?.id) { mutableStateOf(initial) }
    var busy by remember { mutableStateOf(false) }
    var submitted by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var pickEvent by remember { mutableStateOf(false) }
    var pickDate by remember { mutableStateOf(false) }
    var askDelete by remember { mutableStateOf(false) }
    var askDiscard by remember { mutableStateOf(false) }
    val problems = if (submitted) Administracion.validate(form, fromEvent) else Administracion.Problems()

    val busyNow = rememberUpdatedState(busy)
    val dirtyNow = rememberUpdatedState(form != initial)
    val confirmChange = remember {
        { target: SheetValue ->
            when {
                target != SheetValue.Hidden -> true
                busyNow.value -> false
                dirtyNow.value -> {
                    askDiscard = true
                    false
                }
                else -> true
            }
        }
    }
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true, confirmValueChange = confirmChange)

    fun run(done: String, work: suspend () -> Unit) {
        if (busy) return
        busy = true
        error = null
        scope.launch {
            try {
                work()
                haptics.confirm()
                onSaved(done)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                haptics.reject()
                error = e.userMessage()
            } finally {
                busy = false
            }
        }
    }

    fun save() {
        submitted = true
        if (Administracion.validate(form, fromEvent).any) {
            haptics.reject()
            return
        }
        val body = Administracion.requestBody(form, fromEvent, entity)
        val to = form.owedTo.trim()
        run(if (form.delivered) "Entrega a $to registrada" else "Pago a $to guardado") {
            when {
                row == null -> ModulesClient.api.createPayment(body)
                fromEvent -> ModulesClient.api.saveOrderPayment(row.id, body)
                else -> ModulesClient.api.updatePayment(row.id, body)
            }
        }
    }

    ModalBottomSheet(
        onDismissRequest = { if (!busy && !dirtyNow.value) onDismiss() },
        sheetState = sheetState,
        containerColor = ArtaColors.BgElev,
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .imePadding()
                .navigationBarsPadding()
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column {
                Text(
                    if (fromEvent) row?.concept.orEmpty() else if (row != null) "Editar pago" else "Registrar pago",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                )
                if (fromEvent) Text("${row?.event?.name ?: "Evento"}, ${moneyShort(row?.amount)}", color = ArtaColors.Muted)
            }
            if (!fromEvent) {
                val eventName = data.events.firstOrNull { it.id == form.eventId }?.name ?: "Sin evento (gasto general)"
                Column {
                    Text("EVENTO", style = ArtaType.Cap, color = ArtaColors.Tertiary)
                    OutlinedButton(onClick = { pickEvent = true }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text(eventName, maxLines = 1) }
                }
                FormField("Concepto", form.concept, problems.concept, !busy) { form = form.copy(concept = it.take(300)) }
                OutlinedTextField(
                    value = form.amount,
                    onValueChange = { form = form.copy(amount = it.filter { c -> c.isDigit() || c == '.' || c == ',' }.take(15)) },
                    label = { Text("Monto") },
                    prefix = { Text("$") },
                    suffix = { Text("MXN") },
                    singleLine = true,
                    isError = problems.amount != null,
                    supportingText = problems.amount?.let { msg -> { Text(msg) } },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Next),
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            FormField("A quién se le debe", form.owedTo, problems.owedTo, !busy, words = true) { form = form.copy(owedTo = it.take(160)) }
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("DE QUÉ CAJA SALE", style = ArtaType.Cap, color = ArtaColors.Tertiary)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    data.cashBoxes.forEach { box ->
                        ArtaFilterChip(
                            box.label,
                            selected = form.cashBox == box.key,
                            color = ModuleTint.Finanzas,
                            onClick = { if (!busy) form = form.copy(cashBox = box.key) },
                        )
                    }
                }
                problems.cashBox?.let { Text(it, color = ArtaColors.Danger, style = MaterialTheme.typography.bodySmall) }
            }
            Row(
                Modifier
                    .fillMaxWidth()
                    .toggleable(form.delivered, enabled = !busy, role = Role.Switch) { form = form.copy(delivered = it) }
                    .heightIn(min = 48.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Ya se entregó el dinero", modifier = Modifier.weight(1f))
                Switch(checked = form.delivered, onCheckedChange = null, enabled = !busy)
            }
            if (form.delivered) {
                FormField("Quién lo entregó", form.deliveredBy, problems.deliveredBy, !busy, words = true) { form = form.copy(deliveredBy = it.take(160)) }
                Column {
                    Text("FECHA DE ENTREGA", style = ArtaType.Cap, color = ArtaColors.Tertiary)
                    OutlinedButton(onClick = { pickDate = true }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text(dateShort(form.deliveredAt)) }
                }
            }
            error?.let { Text(it, color = ArtaColors.Danger) }
            Button(onClick = { save() }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { BusyLabel(busy, "Guardar") }
            if (row != null && !fromEvent) {
                TextButton(onClick = { askDelete = true }, enabled = !busy, modifier = Modifier.fillMaxWidth()) {
                    Text("Eliminar pago", color = ArtaColors.Danger)
                }
            }
            Spacer(Modifier.size(8.dp))
        }
    }

    if (pickEvent) {
        EventPicker(
            events = data.events,
            allLabel = "Sin evento (gasto general)",
            onPick = {
                form = form.copy(eventId = it)
                pickEvent = false
            },
            onDismiss = { pickEvent = false },
        )
    }
    if (pickDate) {
        val state = rememberDatePickerState(initialSelectedDateMillis = form.deliveredAt.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli())
        DatePickerDialog(
            onDismissRequest = { pickDate = false },
            confirmButton = {
                TextButton(onClick = {
                    state.selectedDateMillis?.let { form = form.copy(deliveredAt = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate()) }
                    pickDate = false
                }) { Text("Listo") }
            },
            dismissButton = { TextButton(onClick = { pickDate = false }) { Text("Cancelar") } },
        ) { DatePicker(state = state) }
    }
    if (askDelete && row != null) {
        ConfirmDialog(
            title = "¿Eliminar este pago?",
            text = "${row.concept}, ${moneyShort(row.amount)}.",
            confirmLabel = "Eliminar",
            danger = true,
            onConfirm = { run("Pago eliminado") { ModulesClient.api.deletePayment(row.id) } },
            onDismiss = { askDelete = false },
        )
    }
    if (askDiscard) {
        ConfirmDialog(
            title = "¿Descartar los cambios?",
            text = "Lo que capturaste se pierde.",
            confirmLabel = "Descartar",
            danger = true,
            onConfirm = onDismiss,
            onDismiss = { askDiscard = false },
        )
    }
}

@Composable
private fun FormField(label: String, value: String, problem: String?, enabled: Boolean, words: Boolean = false, onChange: (String) -> Unit) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label) },
        singleLine = true,
        isError = problem != null,
        supportingText = problem?.let { msg -> { Text(msg) } },
        keyboardOptions = KeyboardOptions(
            capitalization = if (words) KeyboardCapitalization.Words else KeyboardCapitalization.Sentences,
            imeAction = ImeAction.Next,
        ),
        enabled = enabled,
        modifier = Modifier.fillMaxWidth(),
    )
}
