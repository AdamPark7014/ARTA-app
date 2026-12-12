package com.artaproducciones.ops.ui.common

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalDensity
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
 * Los dos únicos formatos de fecha de la app (R6, defecto 16). Largo: «miércoles 9 de diciembre de 2026». Corto: «mié 9 dic 2026»
 * (siempre con año, regla de Adam del 12-12-2026) y, con hora, «mié 9 dic · 20:30». Sin coma tras el día y sin puntos en la abreviatura.
 */
fun dateLong(d: LocalDate): String =
    "${WEEKDAYS_LONG[d.dayOfWeek.value - 1]} ${d.dayOfMonth} de ${MONTHS_LONG[d.monthValue - 1]} de ${d.year}"

/** [today] ya no cambia el resultado (el año va siempre); se conserva para no tocar a los que ya lo mandan. */
fun dateShort(d: LocalDate, today: LocalDate? = null): String {
    val month = MONTHS_SHORT[d.monthValue - 1]
    // R7 (defecto 12), R8 (defecto 9) y R8b (defecto 15): «mar 2 mar» (martes, marzo) se lee con dos «mar» pegados. El día completo
    // («martes 2 mar») mezclaba una palabra entera con abreviaturas en la misma rejilla; en ese solo caso va una coma tras el
    // día corto («mar, 2 mar»), como Google Calendar en español. Las demás fechas siguen «mié 9 dic».
    val weekday = WEEKDAYS_SHORT[d.dayOfWeek.value - 1]
    val date = if (weekday == month) "$weekday, ${d.dayOfMonth} $month" else "$weekday ${d.dayOfMonth} $month"
    // Adam, 12-12-2026: «que siempre le pongan año de ahora en adelante». El año va siempre, también en el año en curso.
    return "$date ${d.year}"
}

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
        // Adam, 12-12-2026: fechas siempre con año; ya no «mié» solo para esta semana.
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

/**
 * Ocho tonos de persona con tonos bien separados (R7, defecto 14: Mateo `#004C9E` y Valeria `#373585` eran dos azules casi
 * iguales). Todos dan al menos 4.5:1 con las iniciales blancas y sobre el fondo del chat; el verde azulado del Chat queda
 * reservado a «yo» y ninguno es rojo (el rojo es de errores y vencimientos). El índice sigue el de [toneFor] (mismo nombre, mismo tono entre pantallas).
 *
 * R8b (defecto 13): ningún tono se parece a un color de módulo ni al azul de enlace: Mateo ya no es `#0B57D0` (el de «Ver todo» y
 * «Sitio web») sino un pizarra azulado, Valeria dejó el `#A0185E` casi igual al magenta de Órdenes `#C2185B` por un verde lima y
 * Lucía dejó el `#2E7D32` casi igual al de Finanzas `#1E8E3E` por un café (el mismo `#7B5A36` que usa iOS).
 */
private val PERSON_TONES = listOf(
    0x6D338A, // 0 morado
    0x4A5F6B, // 1 pizarra azulado (R8b, defecto 13: era el azul de enlace #0B57D0)
    0x4F46B8, // 2 índigo (R8, defecto 17: era el rojo de error #B3261E, que en un chat suena a alerta)
    0x9A5B00, // 3 ámbar
    0x7B5A36, // 4 café (R8b, defecto 13: era el verde #2E7D32 de Finanzas)
    0x4D7C0F, // 5 verde lima oscuro (R8b, defecto 13: era el magenta #A0185E de Órdenes)
    0x00738A, // 6 cian
    0x66680A, // 7 oliva
).map { Color(0xFF000000L or it.toLong()) }

/**
 * El color de una persona en TODAS las pantallas (R9, defecto 10): Valeria era morada en el hilo del evento (donde el reparto sin
 * repetidos la movía de su tono propio) y café en la lista de chats. El reparto sin repetidos de [assignPersonTones] se calcula
 * una vez sobre el directorio del equipo (ordenado por id, así no cambia según qué mensajes estén cargados) y se guarda aquí; la
 * lista, el hilo, el perfil y el equipo leen el mismo mapa. Mientras el directorio no llega, cada quien usa su tono estable
 * ([toneFor]) y el hilo su reparto local, como antes. Es estado de Compose: al llegar el directorio las fotos se repintan.
 */
object PersonTones {
    private var byId by mutableStateOf<Map<String, Color>>(emptyMap())
    private var byName by mutableStateOf<Map<String, Color>>(emptyMap())

    /** Reparte los tonos entre [people] (id → nombre) y los guarda para toda la app. */
    fun load(people: List<Pair<String, String>>) {
        val tones = assignPersonTones(people)
        byId = tones
        byName = people.mapNotNull { (id, name) -> tones[id]?.let { name to it } }.toMap()
    }

    fun clear() {
        byId = emptyMap()
        byName = emptyMap()
    }

    /** Lo guardado por id (para el hilo: gana sobre su reparto local). */
    fun forId(id: String): Color? = byId[id]

    /** Lo guardado por nombre (para los avatares que solo saben el nombre). */
    fun forName(name: String): Color? = byName[name]
}

fun personColor(name: String): Color = PersonTones.forName(name) ?: demoToneOf(name)?.let { PERSON_TONES[it] } ?: PERSON_TONES[toneFor(name)]

/**
 * Adam, 12-12-2026 (igual que iOS R12, `PersonTone.demoTones`): las cuatro personas del modo de muestra llevan un tono fijo para que la
 * captura de tienda no dependa del azar del nombre ni de quién llegue primero. Lucía (café sobre el banner café de su perfil) pasa al
 * índigo vivo; Daniela, que quedaba en verde lima, al ámbar (la portada ámbar de su perfil); Mateo y Valeria conservan los suyos.
 * Solo rige con la demo activa: las personas reales siguen con el reparto por nombre ([assignPersonTones]).
 */
private val DEMO_PERSON_TONES = mapOf(
    "Lucía Méndez Arriaga" to 2,
    "Daniela Reyes Montes" to 3,
    "Mateo Ríos Calderón" to 1,
    "Valeria Ortega Luna" to 5,
)

/** El tono fijo de la demo para esa persona, o null fuera de ella ([demo] = la demo está activa). */
internal fun demoToneOf(name: String, demo: Boolean = DemoMode.isActive): Int? = if (demo) DEMO_PERSON_TONES[name] else null

/** Matiz (0–360) de un tono, para medir qué tan distinto es de los que ya usa la conversación. */
private fun hueOf(c: Color): Float {
    val r = c.red
    val g = c.green
    val b = c.blue
    val max = maxOf(r, g, b)
    val d = max - minOf(r, g, b)
    if (d == 0f) return 0f
    val h = when (max) {
        r -> ((g - b) / d) % 6f
        g -> (b - r) / d + 2f
        else -> (r - g) / d + 4f
    }
    return ((h * 60f) + 360f) % 360f
}

private fun hueGap(a: Float, b: Float): Float {
    val d = kotlin.math.abs(a - b)
    return minOf(d, 360f - d)
}

/**
 * Un color por persona dentro de una conversación, sin repetir y sin parecerse (R6, defecto 10: Lucía y Valeria caían en el
 * mismo verde; R7, defecto 14: Mateo y Valeria en dos azules). Cada quien parte de su tono estable ([toneFor]); lo conserva si
 * está libre y se distingue de los ya repartidos (al menos 35° de matiz); si no, toma el libre más lejano en matiz. Se asigna
 * en orden de id, así no cambia según qué mensajes estén cargados. Con más de 8 personas los tonos se reciclan.
 */
fun assignPersonTones(people: List<Pair<String, String>>, demo: Boolean = DemoMode.isActive): Map<String, Color> {
    val used = mutableListOf<Int>()
    val out = mutableMapOf<String, Color>()
    val distinct = people.distinctBy { it.first }.sortedBy { it.first }
    // Demo: los tonos fijos van primero, así nadie más los toma ni se mueven por la llegada de otra persona.
    for ((id, name) in distinct) {
        val fixed = demoToneOf(name, demo) ?: continue
        used += fixed
        out[id] = PERSON_TONES[fixed]
    }
    for ((id, name) in distinct) {
        if (id in out) continue
        val own = toneFor(name)
        fun gap(t: Int) = used.minOfOrNull { hueGap(hueOf(PERSON_TONES[t]), hueOf(PERSON_TONES[it])) } ?: 360f
        val free = PERSON_TONES.indices.filter { it !in used }
        val tone = when {
            free.isEmpty() -> own
            own in free && gap(own) >= 35f -> own
            else -> free.maxByOrNull { gap(it) } ?: own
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
            // R9 (defecto 1): las iniciales miden dp, no sp; con letra al 200 % desbordaban el círculo.
            fontSize = with(LocalDensity.current) { (size * 0.38f).toSp() },
        )
    }
}

fun fileSize(bytes: Long?): String = when {
    bytes == null || bytes <= 0 -> ""
    bytes < 1024 -> "$bytes B"
    bytes < 1024 * 1024 -> "${bytes / 1024} KB"
    else -> String.format(ES, "%.1f MB", bytes / 1_048_576.0)
}
