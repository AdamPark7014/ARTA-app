package com.artaproducciones.ops.ui.cartelera

import com.artaproducciones.ops.ui.common.artaNow
import com.artaproducciones.ops.data.api.PublicShowDto
import com.artaproducciones.ops.ui.common.dateLong
import com.artaproducciones.ops.ui.common.dateShort
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.text.Normalizer
import java.time.temporal.ChronoUnit
import java.util.Locale

/** Las mismas reglas que el sitio (`apps/web/lib/site-format.ts`), para que app y web digan lo mismo. */
object CarteleraRules {
    private val MX = ZoneId.of("America/Mexico_City")
    private val ES = Locale("es", "MX")
    private val STATUS = mapOf(
        "venta" to "A la venta",
        "pronto" to "Próximamente",
        "agotado" to "Agotado",
        "pospuesto" to "Pospuesto",
        "cancelado" to "Cancelado",
    )

    private val TIME = Regex("^([0-9]{2}):([0-9]{2})$")

    fun today(): LocalDate = artaNow().atZone(MX).toLocalDate()

    /** La API guarda la fecha a mediodía UTC: se lee en UTC para no correrla de día. */
    fun date(show: PublicShowDto): LocalDate? =
        runCatching { Instant.parse(show.eventDate.orEmpty()).atZone(ZoneOffset.UTC).toLocalDate() }.getOrNull()

    fun status(show: PublicShowDto): String =
        show.showStatus?.takeIf { it in STATUS } ?: if (show.ctaHref.isNullOrBlank()) "pronto" else "venta"

    fun statusLabel(show: PublicShowDto): String = STATUS[status(show)].orEmpty()

    /** Solo se vende si el estado lo permite y el enlace es seguro. */
    fun ticketUrl(show: PublicShowDto): String? =
        show.ctaHref?.takeIf { status(show) == "venta" && it.startsWith("https://") }

    fun daysUntil(show: PublicShowDto, today: LocalDate = today()): Long? =
        date(show)?.let { ChronoUnit.DAYS.between(today, it) }

    fun isPast(show: PublicShowDto, today: LocalDate = today()): Boolean = (daysUntil(show, today) ?: 0) < 0

    fun countdown(show: PublicShowDto, today: LocalDate = today()): String? {
        val days = daysUntil(show, today) ?: return null
        return when {
            days < 0 -> null
            days == 0L -> "Es hoy"
            days == 1L -> "Es mañana"
            else -> "Faltan $days días"
        }
    }

    // Títulos que no dicen de quién es el show: la cartelera pública los trae a veces solos («Edición Especial», «Nueva fecha»).
    private val GENERICO = Regex("^(edici[oó]n especial|nueva fecha|cambio de fecha)$", RegexOption.IGNORE_CASE)

    /**
     * Título para mostrar (R8b, defecto 10; R9, defecto 6). Si el título es solo «Edición Especial» / «Nueva fecha» / «Cambio de fecha»,
     * el nombre del show sale del `slug` (`tombocho-edicion-especial` → «Tombocho · Edición Especial»). Con un título normal se deja
     * tal cual. R9: si el slug tampoco trae el nombre (con datos reales de producción el de «Edición Especial» es `tombocho-2027`), no
     * se inventa el artista: el título genérico se acompaña del recinto («Edición Especial · Auditorio GNP Seguros»), que al menos
     * identifica el show. Lo correcto es corregirlo en el sitio, que es el origen: «Tombocho · Edición Especial».
     */
    fun displayTitle(show: PublicShowDto): String {
        val titulo = show.title.trim()
        if (!GENERICO.matches(titulo)) return show.title
        val genericas = Normalizer.normalize(titulo, Normalizer.Form.NFD).replace(Regex("""\p{M}+"""), "").lowercase().split(Regex("""\s+"""))
        val palabras = show.slug.lowercase().split('-').filter { it.isNotBlank() }
        // Se quita del slug la cola que repite el propio título genérico; lo que queda es el nombre del show.
        var nombre = palabras
        if (palabras.size > genericas.size && palabras.takeLast(genericas.size) == genericas) nombre = palabras.dropLast(genericas.size)
        if (nombre.isEmpty() || nombre.size == palabras.size) {
            val recinto = show.venue?.trim().orEmpty()
            return if (recinto.isEmpty()) show.title else "$titulo · $recinto"
        }
        return nombre.joinToString(" ") { it.replaceFirstChar { c -> c.uppercaseChar() } } + " · " + titulo
    }

    /** Sin repetidos: el mismo título del mismo año es un solo show (la cartelera pública traía dos pósters iguales seguidos). */
    fun distinct(shows: List<PublicShowDto>): List<PublicShowDto> =
        shows.distinctBy { it.title.trim().lowercase() to date(it)?.year }

    /** «mié 4 nov», con el año solo si no es este: el formato corto único de la app (R6, defecto 16). */
    fun dayMonth(show: PublicShowDto, today: LocalDate = today()): String? = date(show)?.let { dateShort(it, today) }

    /** «miércoles 4 de noviembre de 2026»: el formato largo único. */
    fun longDate(show: PublicShowDto): String? = date(show)?.let { dateLong(it) }

    /** 21:30 → «21:30»: siempre en 24 horas, como el resto de la app (R6, defecto 15; antes «9:30 p. m.»). */
    fun timeLabel(show: PublicShowDto): String? {
        val match = TIME.find(show.eventTime.orEmpty()) ?: return null
        return match.groupValues[1] + ":" + match.groupValues[2]
    }

    fun place(show: PublicShowDto): String? =
        listOfNotNull(show.venue, show.city).filter { it.isNotBlank() }.joinToString(", ").ifEmpty { null }

    fun siteUrl(show: PublicShowDto): String = "https://artaproducciones.com/p/arta/cartelera/${show.slug}"

    /** Inicio y fin para el calendario, en milisegundos. Sin hora: todo el día. */
    fun calendarSpan(show: PublicShowDto): CalendarSpan? {
        val day = date(show) ?: return null
        val match = Regex("""^(\d{2}):(\d{2})$""").find(show.eventTime.orEmpty())
            ?: return CalendarSpan(
                day.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli(),
                day.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli(),
                allDay = true,
            )
        val start = day.atTime(match.groupValues[1].toInt(), match.groupValues[2].toInt()).atZone(MX)
        // Tres horas: lo que suele durar una función.
        return CalendarSpan(start.toInstant().toEpochMilli(), start.plusHours(3).toInstant().toEpochMilli(), allDay = false)
    }

    data class CalendarSpan(val startMillis: Long, val endMillis: Long, val allDay: Boolean)
}
