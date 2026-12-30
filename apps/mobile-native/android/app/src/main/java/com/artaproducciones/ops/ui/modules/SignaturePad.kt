package com.artaproducciones.ops.ui.modules

import android.graphics.Bitmap
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.util.Base64
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaType
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.TextButton
import java.io.ByteArrayOutputStream

/** Lo firmado: trazos con el dedo (de 0 a 1 en cada eje) o el nombre escrito en cursiva, para quien no puede dibujar. */
data class SignatureInk(val strokes: List<List<Offset>> = emptyList(), val typedName: String? = null) {
    val isEmpty: Boolean get() = typedName.isNullOrBlank() && strokes.none { it.size > 1 }
}

private const val PNG_WIDTH = 900
private const val PNG_HEIGHT = 300
private const val INK = 0xFF111111.toInt()

/** Pinta la firma en cualquier lienzo: la misma rutina para la pantalla y para la imagen que se manda. */
private fun android.graphics.Canvas.drawInk(ink: SignatureInk, width: Float, height: Float) {
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = INK }
    ink.typedName?.takeIf { it.isNotBlank() }?.let { name ->
        paint.typeface = Typeface.create("cursive", Typeface.ITALIC)
        paint.textAlign = Paint.Align.CENTER
        paint.textSize = height * 0.36f
        while (paint.measureText(name) > width * 0.92f && paint.textSize > 10f) paint.textSize *= 0.94f
        drawText(name, width / 2, height / 2 - (paint.ascent() + paint.descent()) / 2, paint)
        return
    }
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = height * 0.018f
    paint.strokeCap = Paint.Cap.ROUND
    paint.strokeJoin = Paint.Join.ROUND
    ink.strokes.filter { it.isNotEmpty() }.forEach { points ->
        val path = Path().apply {
            moveTo(points.first().x * width, points.first().y * height)
            points.drop(1).forEach { lineTo(it.x * width, it.y * height) }
        }
        drawPath(path, paint)
    }
}

/** La firma como la pide el API: PNG sobre blanco en data URL (muy por debajo de su tope de 400,000 caracteres). */
fun SignatureInk.toPngDataUrl(): String {
    val bitmap = Bitmap.createBitmap(PNG_WIDTH, PNG_HEIGHT, Bitmap.Config.ARGB_8888)
    try {
        android.graphics.Canvas(bitmap).apply {
            drawColor(android.graphics.Color.WHITE)
            drawInk(this@toPngDataUrl, PNG_WIDTH.toFloat(), PNG_HEIGHT.toFloat())
        }
        val out = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
        return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    } finally {
        bitmap.recycle()
    }
}

/**
 * «Firma de entregado»: se dibuja con el dedo en el recuadro (que se queda el gesto: ni la hoja ni la lista se mueven al firmar) o se
 * firma con el nombre. El papel es blanco también en el tema oscuro, como sale en la orden.
 */
@Composable
fun SignaturePad(ink: SignatureInk, onInk: (SignatureInk) -> Unit, signerName: String, error: String?, enabled: Boolean, modifier: Modifier = Modifier) {
    val shape = LocalArtaTokens.current.itemShape
    // El trazo en curso vive aquí; al levantar el dedo se entrega. Así no se vuelve a pintar toda la hoja en cada punto.
    var live by remember { mutableStateOf<List<Offset>>(emptyList()) }
    val current by rememberUpdatedState(ink)
    val emit by rememberUpdatedState(onInk)
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("FIRMA DE ENTREGADO", style = ArtaType.Cap, color = ArtaColors.Tertiary)
        Canvas(
            Modifier
                .fillMaxWidth()
                .height(150.dp)
                .clip(shape)
                .background(Color.White)
                .border(1.dp, if (error != null) ArtaColors.Danger else ArtaColors.LineStrong, shape)
                .semantics { contentDescription = if (ink.isEmpty) "Recuadro para firmar con el dedo" else "Firmado por $signerName" }
                .pointerInput(enabled) {
                    if (!enabled) return@pointerInput
                    awaitEachGesture {
                        fun at(p: Offset) = Offset((p.x / size.width).coerceIn(0f, 1f), (p.y / size.height).coerceIn(0f, 1f))
                        val down = awaitFirstDown(requireUnconsumed = false)
                        down.consume()
                        live = listOf(at(down.position))
                        while (true) {
                            val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                            if (!change.pressed) break
                            change.consume()
                            live = live + at(change.position)
                        }
                        if (live.size > 1) emit(SignatureInk(strokes = current.strokes + listOf(live)))
                        live = emptyList()
                    }
                },
        ) {
            val shown = if (live.isEmpty()) ink else SignatureInk(strokes = ink.strokes + listOf(live))
            drawIntoCanvas { it.nativeCanvas.drawInk(shown, size.width, size.height) }
        }
        error?.let { Text(it, color = ArtaColors.Danger, style = MaterialTheme.typography.bodySmall) }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                signerName,
                modifier = Modifier.weight(1f),
                style = MaterialTheme.typography.bodySmall,
                color = ArtaColors.Muted,
            )
            if (ink.isEmpty) {
                TextButton(onClick = { onInk(SignatureInk(typedName = signerName)) }, enabled = enabled && signerName.isNotBlank()) { Text("Firmar con mi nombre") }
            } else {
                TextButton(onClick = { onInk(SignatureInk()) }, enabled = enabled) { Text("Borrar firma") }
            }
        }
    }
}
