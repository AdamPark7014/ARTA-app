package com.artaproducciones.ops.ui.common

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.demo.DemoClock
import com.artaproducciones.ops.demo.DemoMode
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

private val ES = Locale("es", "MX")
private val HM = DateTimeFormatter.ofPattern("HH:mm", ES)
private val WEEKDAYS_SHORT = listOf("lun", "mar", "mié", "jue", "vie", "sáb", "dom")
private val WEEKDAYS_LONG = listOf("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")
private val MONTHS_SHORT = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")
private val MONTHS_LONG = listOf(
    "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
)

/**
 * Zona de los eventos y vencimientos (revisión R6, 05-12-2026): un evento ocurre en un lugar, no donde esté el teléfono. La
 * producción es de Puebla (hora del centro de México), así que toda hora y todo día de un evento o de un vencimiento se pintan
 * y se cuentan en esta zona; antes cada pantalla usaba `ZoneId.systemDefault()` y la misma función decía 20:30 en un lado y
 * 09:30 en otro. Las horas de los mensajes sí siguen la zona del aparato.
 */
val ArtaZone: ZoneId = ZoneId.of("America/Mexico_City")

/**
 * El «ahora» de toda la interfaz (R6, 05-12-2026, igual que `artaNow()` de iOS): con el modo demo activo es el reloj congelado de
 * la demo (sábado 5 de diciembre de 2026, 09:41 de México, más las semanas enteras que hayan pasado); en la app real, el del
 * sistema. Todo texto relativo («hace 21 min», «En 4 días», «Vence hoy», «Buenos días») sale de aquí y no de `Instant.now()`.
 * Lo que mide intervalos (escribiendo, ventana de edición, cachés) sigue con el reloj real.
 */
fun artaNow(): Instant = if (DemoMode.isActive) DemoClock.now() else Instant.now()

/** Zona de las horas de los mensajes y avisos: la del aparato; en el demo, la de ARTA para que se vea igual en cualquier teléfono. */
fun deviceZone(): ZoneId = if (DemoMode.isActive) ArtaZone else ZoneId.systemDefault()

/** Hoy en la zona de los eventos. */
fun todayInArta(): LocalDate = artaNow().atZone(ArtaZone).toLocalDate()

/** Ahora en la zona de los eventos. */
fun nowInArta(): ZonedDateTime = artaNow().atZone(ArtaZone)

/**
 * Los dos únicos formatos de fecha de la app (R6, defecto 16). Largo: «miércoles 9 de diciembre de 2026». Corto: «mié 9 dic»
 * (con el año al final si no es el actual) y, con hora, «mié 9 dic · 20:30». Sin coma tras el día y sin puntos en la abreviatura.
 */
fun dateLong(d: LocalDate): String =
    "${WEEKDAYS_LONG[d.dayOfWeek.value - 1]} ${d.dayOfMonth} de ${MONTHS_LONG[d.monthValue - 1]} de ${d.year}"

fun dateShort(d: LocalDate, today: LocalDate? = null): String =
    "${WEEKDAYS_SHORT[d.dayOfWeek.value - 1]} ${d.dayOfMonth} ${MONTHS_SHORT[d.monthValue - 1]}" +
        if (today != null && d.year != today.year) " ${d.year}" else ""

/** «20:30», siempre en 24 horas (R6, defecto 15). */
fun timeShort(z: ZonedDateTime): String = "%02d:%02d".format(z.hour, z.minute)

/** «mié 9 dic · 20:30». */
fun dateTimeShort(z: ZonedDateTime, today: LocalDate? = null): String = dateShort(z.toLocalDate(), today) + " · " + timeShort(z)

/** Días enteros que faltan de [today] a [target] (negativo si ya pasó). La única cuenta de días de la app. */
fun daysUntil(target: LocalDate, today: LocalDate = todayInArta()): Long = ChronoUnit.DAYS.between(today, target)

/** «Hoy», «Mañana», «En 4 días», «Ayer», «Hace 3 días»: el único rótulo de distancia en días (Inicio y detalle del evento). */
fun inDaysLabel(days: Long): String = when {
    days == 0L -> "Hoy"
    days == 1L -> "Mañana"
    days == -1L -> "Ayer"
    days > 1 -> "En $days días"
    else -> "Hace ${-days} días"
}

fun parseInstant(iso: String?): Instant? = iso?.let { runCatching { Instant.parse(it) }.getOrNull() }

/** Hora de la lista de chats, como WhatsApp: hoy «14:05», ayer «Ayer», esta semana el día, luego la fecha. */
fun relativeTime(iso: String?): String {
    val instant = parseInstant(iso) ?: return ""
    val zone = deviceZone()
    val today = artaNow().atZone(zone).toLocalDate()
    val date = instant.atZone(zone).toLocalDate()
    val days = ChronoUnit.DAYS.between(date, today)
    return when {
        days <= 0L -> HM.format(instant.atZone(zone))
        days == 1L -> "Ayer"
        // «mié», no «Miércoles» (ronda 5): el día abreviado como en el resto de la app.
        days < 7L -> WEEKDAYS_SHORT[date.dayOfWeek.value - 1]
        // R6: un solo formato corto («mié 9 dic»), no «09/12/26».
        else -> dateShort(date, today)
    }
}

fun messageTime(iso: String?): String = parseInstant(iso)?.let { HM.format(it.atZone(deviceZone())) }.orEmpty()

fun dayKey(iso: String?): LocalDate? = parseInstant(iso)?.atZone(deviceZone())?.toLocalDate()

/** Separador de día en la conversación. */
fun dayLabel(date: LocalDate): String {
    val today = artaNow().atZone(deviceZone()).toLocalDate()
    return when (date) {
        today -> "Hoy"
        today.minusDays(1) -> "Ayer"
        // R6: un solo formato corto de fecha en toda la app («mié 9 dic»).
        else -> dateShort(date, today)
    }
}

private val MENTION = Regex("""\[@([^\]]{1,80})]\(user:([\w-]{1,64})\)""")

/** Texto de un mensaje con las menciones `[@Nombre](user:id)` como «@Nombre» en negritas. */
fun mentionText(body: String): AnnotatedString = buildAnnotatedString {
    var last = 0
    MENTION.findAll(body).forEach { m ->
        append(body.substring(last, m.range.first))
        withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append("@" + m.groupValues[1]) }
        last = m.range.last + 1
    }
    append(body.substring(last))
}

/** Texto plano (vista previa, copiar): menciones como «@Nombre». */
fun plainText(body: String): String = MENTION.replace(body) { "@" + it.groupValues[1] }

fun mentionToken(name: String, userId: String) = "[@$name](user:$userId)"

fun initialsOf(name: String): String = name.trim().removePrefix("#")
    .split(Regex("\\s+"))
    .mapNotNull { w -> w.firstOrNull { it.isLetterOrDigit() }?.uppercaseChar() }
    .take(2)
    .joinToString("")
    .ifBlank { "A" }

/**
 * Tono estable por persona (0–7), el mismo cálculo que `apps/web/lib/person-tone.ts`: el mismo nombre cae en el mismo
 * color en la web, Android e iOS (perfil, chat, equipo).
 */
fun toneFor(name: String): Int {
    var h = 0L
    for (ch in name) h = (h * 31 + ch.code) and 0xFFFFFFFFL
    return (h % 8).toInt()
}

/** Colores del sistema de Apple (`$person-tones` de `_app-nativa.scss`), al 62 % hacia negro: iniciales blancas a 4.5:1. */
private val PERSON_TONES = listOf(0xAF52DE, 0x007AFF, 0xFF2D55, 0xFF9500, 0x34C759, 0x5856D6, 0x30B0C7, 0xA2845E)
    .map { rgb ->
        Color(
            red = ((rgb shr 16) and 0xFF) * 0.62f / 255f,
            green = ((rgb shr 8) and 0xFF) * 0.62f / 255f,
            blue = (rgb and 0xFF) * 0.62f / 255f,
        )
    }

fun personColor(name: String): Color = PERSON_TONES[toneFor(name)]

/**
 * Un color por persona dentro de una conversación, sin repetir (R6, defecto 10: Lucía y Valeria caían en el mismo verde y en un
 * grupo no se distinguían). Cada quien parte de su tono estable ([toneFor]); si ya lo tiene otra persona de la conversación,
 * toma el siguiente libre. Se asigna en orden de id, así no cambia según qué mensajes estén cargados. Con más de 8 personas
 * los tonos se reciclan. Los 8 tonos dan al menos 4.5:1 sobre blanco.
 */
fun assignPersonTones(people: List<Pair<String, String>>): Map<String, Color> {
    val used = mutableSetOf<Int>()
    val out = mutableMapOf<String, Color>()
    for ((id, name) in people.distinctBy { it.first }.sortedBy { it.first }) {
        var tone = toneFor(name)
        var tries = 0
        while (tone in used && tries < PERSON_TONES.size) {
            tone = (tone + 1) % PERSON_TONES.size
            tries++
        }
        used += tone
        out[id] = PERSON_TONES[tone]
    }
    return out
}

/** Foto de color por persona (Adam, 04-12-2026: «el chat como WhatsApp»); el canal conserva su «#» sobre gris. */
@Composable
fun Avatar(name: String, size: Dp = 44.dp, modifier: Modifier = Modifier, channel: Boolean = false, tone: Color? = null) {
    val t = LocalArtaTokens.current
    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(if (channel) SolidColor(t.fill) else SolidColor(tone ?: personColor(name))),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = if (channel) "#" else initialsOf(name),
            color = if (channel) t.text else Color.White,
            fontWeight = FontWeight.Bold,
            fontSize = (size.value * 0.38f).sp,
        )
    }
}

fun fileSize(bytes: Long?): String = when {
    bytes == null || bytes <= 0 -> ""
    bytes < 1024 -> "$bytes B"
    bytes < 1024 * 1024 -> "${bytes / 1024} KB"
    else -> String.format(ES, "%.1f MB", bytes / 1_048_576.0)
}
