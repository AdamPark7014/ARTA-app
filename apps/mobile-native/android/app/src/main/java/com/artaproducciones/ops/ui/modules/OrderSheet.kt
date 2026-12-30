package com.artaproducciones.ops.ui.modules

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SheetValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.artaproducciones.ops.data.Session
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaFilterChip
import com.artaproducciones.ops.ui.theme.Button
import com.artaproducciones.ops.ui.theme.ModuleTint
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * «Solicitar orden de compra» dentro del evento (minuta del 14-12-2026): a quién, cuánto, el concepto y la forma de pago; ya llena se
 * firma de entregado y se manda a autorizar. Las reglas y el cuerpo del pedido viven en [NewOrder]; la forma de pago, en [PayRules].
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NuevaOrdenSheet(eventId: String, eventName: String, onDismiss: () -> Unit, onSent: () -> Unit) {
    val scope = rememberCoroutineScope()
    val haptics = rememberHaptics()
    val signerName = Session.currentUser?.fullName.orEmpty()
    var vendor by rememberSaveable { mutableStateOf("") }
    var amount by rememberSaveable { mutableStateOf("") }
    var concept by rememberSaveable { mutableStateOf("") }
    var method by rememberSaveable { mutableStateOf(PayRules.Method.TRANSFER) }
    var account by rememberSaveable { mutableStateOf("") }
    var bank by rememberSaveable { mutableStateOf("") }
    var reference by rememberSaveable { mutableStateOf("") }
    var ownReference by rememberSaveable { mutableStateOf(false) }
    var ink by remember { mutableStateOf(SignatureInk()) }
    var sending by remember { mutableStateOf(false) }
    var submitted by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var askDiscard by remember { mutableStateOf(false) }
    val vendorFocus = remember { FocusRequester() }
    val amountFocus = remember { FocusRequester() }
    val conceptFocus = remember { FocusRequester() }
    val accountFocus = remember { FocusRequester() }

    val form = NewOrder.Form(vendor, amount, concept, PayRules.Value(method, account, bank, reference), ownReference)
    val problems = if (submitted) NewOrder.validate(form, signed = !ink.isEmpty) else NewOrder.Problems()

    // Se firma lo que se manda: cambiar algo después de firmar quita la firma (como en la web).
    fun edited() {
        if (!ink.isEmpty) ink = SignatureInk()
        error = null
    }

    val sendingNow = rememberUpdatedState(sending)
    val dirtyNow = rememberUpdatedState(vendor.isNotBlank() || amount.isNotBlank() || concept.isNotBlank() || account.isNotBlank() || !ink.isEmpty)
    // Una sola lambda para toda la vida de la hoja (es llave de `rememberModalBottomSheetState`). Bajar la hoja con algo escrito pregunta antes.
    val confirmChange = remember {
        { target: SheetValue ->
            when {
                target != SheetValue.Hidden -> true
                sendingNow.value -> false
                dirtyNow.value -> {
                    askDiscard = true
                    false
                }
                else -> true
            }
        }
    }
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true, confirmValueChange = confirmChange)

    fun send() {
        if (sending) return
        submitted = true
        val found = NewOrder.validate(form, signed = !ink.isEmpty)
        if (found.any) {
            haptics.reject()
            when {
                found.vendor != null -> vendorFocus.requestFocus()
                found.amount != null -> amountFocus.requestFocus()
                found.concept != null -> conceptFocus.requestFocus()
                found.pay?.field == PayRules.Field.ACCOUNT -> accountFocus.requestFocus()
            }
            return
        }
        sending = true
        error = null
        val signed = ink
        scope.launch {
            try {
                val png = withContext(Dispatchers.Default) { signed.toPngDataUrl() }
                val body = checkNotNull(NewOrder.requestBody(eventId, form, NewOrder.Signature(signerName, png))) { "Revisa los datos de la orden" }
                ModulesClient.api.createPurchaseOrder(body)
                haptics.confirm()
                onSent()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                haptics.reject()
                error = e.userMessage()
            } finally {
                sending = false
            }
        }
    }

    ModalBottomSheet(
        onDismissRequest = { if (!sending && !dirtyNow.value) onDismiss() },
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
                Text("Solicitar orden de compra", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text(eventName, color = ArtaColors.Muted, style = MaterialTheme.typography.bodyMedium)
            }
            OutlinedTextField(
                value = vendor,
                onValueChange = { vendor = it.take(Adendums.PERSON_MAX); edited() },
                label = { Text("A quién se le paga") },
                singleLine = true,
                isError = problems.vendor != null,
                supportingText = problems.vendor?.let { msg -> { Text(msg) } },
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next),
                enabled = !sending,
                modifier = Modifier.fillMaxWidth().focusRequester(vendorFocus),
            )
            OutlinedTextField(
                value = amount,
                onValueChange = { amount = it.filter { c -> c.isDigit() || c == '.' || c == ',' }.take(15); edited() },
                label = { Text("Cantidad") },
                prefix = { Text("$") },
                suffix = { Text("MXN") },
                singleLine = true,
                isError = problems.amount != null,
                supportingText = problems.amount?.let { msg -> { Text(msg) } },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Next),
                enabled = !sending,
                modifier = Modifier.fillMaxWidth().focusRequester(amountFocus),
            )
            Column {
                OutlinedTextField(
                    value = concept,
                    onValueChange = { concept = it.take(NewOrder.CONCEPT_MAX); edited() },
                    label = { Text("Concepto del pago") },
                    singleLine = true,
                    isError = problems.concept != null,
                    supportingText = problems.concept?.let { msg -> { Text(msg) } },
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Next),
                    enabled = !sending,
                    modifier = Modifier.fillMaxWidth().focusRequester(conceptFocus),
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(NewOrder.CONCEPTS) { c ->
                        ArtaFilterChip(c, selected = concept == c, color = ModuleTint.Ordenes, onClick = { if (!sending) { concept = c; edited() } })
                    }
                }
            }
            PayFields(
                value = form.effectivePay,
                onChange = { v ->
                    method = v.method
                    account = v.account
                    bank = v.bank
                    edited()
                },
                problem = problems.pay,
                withReference = true,
                enabled = !sending,
                accent = ModuleTint.Ordenes,
                accountFocus = accountFocus,
                onReference = { reference = it; ownReference = true; edited() },
            )
            SignaturePad(ink = ink, onInk = { ink = it; error = null }, signerName = signerName, error = problems.signature, enabled = !sending)
            error?.let { Text(it, color = ArtaColors.Danger) }
            // Siempre encendido salvo al enviar: tocarlo con algo vacío marca qué falta.
            Button(onClick = { send() }, enabled = !sending, modifier = Modifier.fillMaxWidth()) {
                BusyLabel(sending, "Mandar a autorizar")
            }
            Spacer(Modifier.size(8.dp))
        }
    }

    if (askDiscard) {
        ConfirmDialog(
            title = "¿Descartar esta orden?",
            text = "Lo que capturaste se pierde.",
            confirmLabel = "Descartar",
            danger = true,
            onConfirm = onDismiss,
            onDismiss = { askDiscard = false },
        )
    }
}
