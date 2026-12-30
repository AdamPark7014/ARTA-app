package com.artaproducciones.ops.ui.modules

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaFilterChip
import com.artaproducciones.ops.ui.theme.ArtaType

/**
 * Forma de pago y lo que pide cada una: efectivo, nada; depósito, el número de cuenta; transferencia, CLABE y banco y, en una orden,
 * también el concepto. La comparten la orden y el addendum (en la web, `PayFields.tsx`). Las reglas viven en [PayRules].
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PayFields(
    value: PayRules.Value,
    onChange: (PayRules.Value) -> Unit,
    problem: PayRules.Problem?,
    withReference: Boolean,
    enabled: Boolean,
    accent: Color,
    accountFocus: FocusRequester,
    onReference: (String) -> Unit = {},
) {
    fun textOf(field: PayRules.Field): String? = problem?.takeIf { it.field == field }?.text
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text("FORMA DE PAGO", style = ArtaType.Cap, color = ArtaColors.Tertiary)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PayRules.Method.entries.forEach { m ->
                ArtaFilterChip(m.label, selected = value.method == m, color = accent, onClick = { if (enabled) onChange(value.copy(method = m)) })
            }
        }
        if (value.method == PayRules.Method.CASH) Text("En efectivo no se pide cuenta ni comprobante.", color = ArtaColors.Muted)
    }
    if (value.method == PayRules.Method.CASH) return

    val wire = value.method == PayRules.Method.TRANSFER
    val accountError = textOf(PayRules.Field.ACCOUNT)
    val hint = if (wire) PayRules.digits(value.account).length.takeIf { it > 0 }?.let { "$it de 18 dígitos" } else null
    OutlinedTextField(
        value = value.account,
        onValueChange = { onChange(PayRules.withAccount(value, it)) },
        label = { Text(if (wire) "CLABE" else "Número de cuenta") },
        singleLine = true,
        isError = accountError != null,
        visualTransformation = AccountGrouping,
        supportingText = (accountError ?: hint)?.let { msg -> { Text(msg) } },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Next),
        enabled = enabled,
        modifier = Modifier.fillMaxWidth().focusRequester(accountFocus),
    )
    OutlinedTextField(
        value = value.bank,
        onValueChange = { onChange(value.copy(bank = it.take(PayRules.BANK_MAX))) },
        label = { Text(if (wire) "Banco" else "Banco (opcional)") },
        singleLine = true,
        isError = textOf(PayRules.Field.BANK) != null,
        supportingText = textOf(PayRules.Field.BANK)?.let { msg -> { Text(msg) } },
        keyboardOptions = KeyboardOptions(
            capitalization = KeyboardCapitalization.Words,
            imeAction = if (wire && withReference) ImeAction.Next else ImeAction.Done,
        ),
        enabled = enabled,
        modifier = Modifier.fillMaxWidth(),
    )
    if (wire && withReference) {
        OutlinedTextField(
            value = value.reference,
            onValueChange = { onReference(it.take(PayRules.REFERENCE_MAX)) },
            label = { Text("Concepto de la transferencia") },
            singleLine = true,
            isError = textOf(PayRules.Field.REFERENCE) != null,
            supportingText = textOf(PayRules.Field.REFERENCE)?.let { msg -> { Text(msg) } },
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
            enabled = enabled,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}
