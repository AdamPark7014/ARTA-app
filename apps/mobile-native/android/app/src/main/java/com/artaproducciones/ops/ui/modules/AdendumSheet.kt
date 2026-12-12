package com.artaproducciones.ops.ui.modules

import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.data.api.UploadedFileDto
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.ui.chat.ChatMedia
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaProgressBar
import com.artaproducciones.ops.ui.theme.ArtaType
import com.artaproducciones.ops.ui.theme.Button
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.OutlinedButton
import com.artaproducciones.ops.ui.theme.TABULAR
import com.artaproducciones.ops.ui.theme.TextButton
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import okhttp3.MultipartBody

/**
 * Adam, 12-12-2026: «mejora el tema de adendums que sea rápido, eficiente y bien hecho». «Nuevo adendum» desde el evento: cuatro
 * datos (a quién, cuánto, por qué y su cuenta) y, si se tiene, la carta firmada para la boletera (foto o PDF). Al enviar nace una
 * orden de compra «Por autorizar» (Arturo la autoriza). Las reglas del formulario y el cuerpo del pedido viven en [Adendums].
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NuevoAdendumSheet(eventId: String, onDismiss: () -> Unit, onSent: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val haptics = rememberHaptics()
    var person by rememberSaveable { mutableStateOf("") }
    var amount by rememberSaveable { mutableStateOf("") }
    var concept by rememberSaveable { mutableStateOf("") }
    var account by rememberSaveable { mutableStateOf("") }
    // El permiso de lectura de la carta vive lo que dura la pantalla: no se guarda para después de un reinicio del proceso.
    var file by remember { mutableStateOf<Uri?>(null) }
    var fileName by remember { mutableStateOf<String?>(null) }
    // La carta ya subida: si el pedido falla después (sin señal) el reintento no la vuelve a subir.
    var uploaded by remember { mutableStateOf<UploadedFileDto?>(null) }
    var sending by remember { mutableStateOf(false) }
    var submitted by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val personFocus = remember { FocusRequester() }
    val amountFocus = remember { FocusRequester() }
    val conceptFocus = remember { FocusRequester() }
    val accountFocus = remember { FocusRequester() }

    // Mientras se envía no se cierra (ni con el gesto ni con el fondo): el envío es uno solo, sin duplicar el adendum.
    val sendingNow = rememberUpdatedState(sending)
    // Una sola lambda para toda la vida del cuadro: `rememberModalBottomSheetState` la usa de llave y, si cambiara en cada pintado, reiniciaría el cuadro.
    val confirmChange = remember { { target: SheetValue -> target != SheetValue.Hidden || !sendingNow.value } }
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true, confirmValueChange = confirmChange)

    val form = Adendums.Form(person, amount, concept, account)
    val problems = Adendums.validate(form, showEmpty = submitted)
    val accountHint = Adendums.accountHint(account)

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            file = uri
            fileName = displayNameOf(context, uri)
            uploaded = null
            error = null
        }
    }

    fun send() {
        if (sending) return
        submitted = true
        val current = Adendums.Form(person, amount, concept, account)
        val found = Adendums.validate(current)
        if (found.any) {
            haptics.reject()
            when {
                found.person != null -> personFocus.requestFocus()
                found.amount != null -> amountFocus.requestFocus()
                found.concept != null -> conceptFocus.requestFocus()
                else -> accountFocus.requestFocus()
            }
            return
        }
        sending = true
        error = null
        scope.launch {
            try {
                var letter = uploaded
                val uri = file
                if (uri != null && letter == null) {
                    val prepared = ChatMedia.prepare(context, uri)
                    try {
                        check(prepared.size <= Adendums.FILE_MAX_BYTES) { "La carta pesa más de 40 MB: mándala en una foto más chica o un PDF más ligero" }
                        letter = ModulesClient.api.uploadEventFile(
                            MultipartBody.Part.createFormData("eventId", eventId),
                            MultipartBody.Part.createFormData("module", "oc"),
                            MultipartBody.Part.createFormData("file", prepared.name, prepared.body { _, _ -> }),
                        )
                        uploaded = letter
                    } finally {
                        prepared.dispose()
                    }
                }
                val body = checkNotNull(Adendums.requestBody(eventId, current, letter?.url, letter?.fileName ?: fileName)) { "Revisa los datos del adendum" }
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
        onDismissRequest = { if (!sending) onDismiss() },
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
            Text("Nuevo adendum", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text(
                "Pídele a la boletera que le pague a un tercero de lo que se vende en taquilla. Se descuenta en el corte y Arturo lo autoriza antes.",
                color = ArtaColors.Muted,
                style = MaterialTheme.typography.bodyMedium,
            )
            OutlinedTextField(
                value = person,
                onValueChange = { person = it.take(Adendums.PERSON_MAX) },
                label = { Text("A quién se le paga") },
                singleLine = true,
                isError = problems.person != null,
                supportingText = problems.person?.let { msg -> { Text(msg) } },
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next),
                enabled = !sending,
                modifier = Modifier.fillMaxWidth().focusRequester(personFocus),
            )
            OutlinedTextField(
                value = amount,
                onValueChange = { amount = it.filter { c -> c.isDigit() || c == '.' || c == ',' }.take(15) },
                label = { Text("Monto") },
                prefix = { Text("$") },
                suffix = { Text("MXN") },
                singleLine = true,
                isError = problems.amount != null,
                supportingText = problems.amount?.let { msg -> { Text(msg) } },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Next),
                enabled = !sending,
                modifier = Modifier.fillMaxWidth().focusRequester(amountFocus),
            )
            OutlinedTextField(
                value = concept,
                onValueChange = { concept = it },
                label = { Text("Por qué / concepto") },
                minLines = 2,
                isError = problems.concept != null,
                supportingText = problems.concept?.let { msg -> { Text(msg) } },
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Next),
                enabled = !sending,
                modifier = Modifier.fillMaxWidth().focusRequester(conceptFocus),
            )
            OutlinedTextField(
                value = account,
                onValueChange = { account = Adendums.normalizeAccountInput(it) },
                label = { Text("Cuenta o CLABE") },
                singleLine = true,
                isError = problems.account != null,
                visualTransformation = AccountGrouping,
                supportingText = (problems.account ?: accountHint?.text)?.let { msg ->
                    {
                        Text(
                            msg,
                            color = if (problems.account != null || accountHint?.warning == true) ArtaColors.Danger else ArtaColors.Muted,
                        )
                    }
                },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done),
                enabled = !sending,
                modifier = Modifier.fillMaxWidth().focusRequester(accountFocus),
            )

            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("CARTA PARA LA BOLETERA (OPCIONAL)", style = ArtaType.Cap, color = ArtaColors.Tertiary)
                val name = fileName
                if (file != null && name != null) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.AttachFile, contentDescription = null, tint = ArtaColors.Gold, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(name, modifier = Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
                        TextButton(onClick = { file = null; fileName = null; uploaded = null }, enabled = !sending) { Text("Quitar") }
                    }
                } else {
                    OutlinedButton(onClick = { picker.launch(Adendums.FILE_TYPES) }, enabled = !sending, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Default.AttachFile, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Adjuntar la carta (foto o PDF)")
                    }
                }
            }

            error?.let { Text(it, color = ArtaColors.Danger) }

            // Siempre encendido salvo al enviar: tocarlo con algo vacío marca qué falta y lleva el cursor ahí (apagarlo no diría por qué).
            Button(onClick = { send() }, enabled = !sending, modifier = Modifier.fillMaxWidth()) {
                BusyLabel(sending, "Enviar a autorizar")
            }
            Spacer(Modifier.size(8.dp))
        }
    }
}

/** La cuenta en grupos de 4 mientras se escribe; el texto guardado sigue siendo de dígitos corridos ([Adendums.normalizeAccountInput]). */
private object AccountGrouping : VisualTransformation {
    override fun filter(text: AnnotatedString): TransformedText {
        val raw = text.text
        if (raw.isEmpty() || !raw.all { it in '0'..'9' }) return TransformedText(text, OffsetMapping.Identity)
        val grouped = raw.chunked(4).joinToString(" ")
        val mapping = object : OffsetMapping {
            override fun originalToTransformed(offset: Int) = Adendums.groupedOffset(offset).coerceIn(0, grouped.length)
            override fun transformedToOriginal(offset: Int) = Adendums.rawOffset(offset).coerceIn(0, raw.length)
        }
        return TransformedText(AnnotatedString(grouped), mapping)
    }
}

private fun displayNameOf(context: android.content.Context, uri: Uri): String =
    runCatching {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getString(0) else null
        }
    }.getOrNull() ?: uri.lastPathSegment?.substringAfterLast('/') ?: "carta"

/**
 * «A quién le paga la boletera»: una fila por persona con una barra proporcional a lo que se le paga y, al final, el total del
 * evento (lo no autorizado y lo cancelado no cuenta). Sale de las mismas órdenes de la lista de abajo.
 */
@Composable
fun AdendumSummaryCard(summary: Adendums.Summary, modifier: Modifier = Modifier) {
    ModuleCard(modifier.padding(horizontal = 16.dp, vertical = 4.dp)) {
        Text("A QUIÉN LE PAGA LA BOLETERA", style = ArtaType.Cap, color = ArtaColors.Tertiary, modifier = Modifier.semantics { heading() })
        Spacer(Modifier.size(10.dp))
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            summary.people.forEach { who ->
                Column(Modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Row(verticalAlignment = Alignment.Top) {
                        Text(who.name, modifier = Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
                        Spacer(Modifier.width(12.dp))
                        Text(
                            moneyShort(who.amount),
                            softWrap = false,
                            style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = TABULAR),
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    ArtaProgressBar(who.share, ModuleTint.Ordenes, height = 6.dp)
                }
            }
        }
        Spacer(Modifier.size(12.dp))
        HorizontalDivider(color = ArtaColors.Line)
        Spacer(Modifier.size(10.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Total del evento", modifier = Modifier.weight(1f), fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.width(12.dp))
            Text(
                moneyShort(summary.total),
                softWrap = false,
                style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = TABULAR),
                fontWeight = FontWeight.Bold,
            )
        }
    }
}
