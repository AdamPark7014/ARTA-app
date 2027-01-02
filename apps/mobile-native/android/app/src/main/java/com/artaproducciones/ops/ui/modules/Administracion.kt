package com.artaproducciones.ops.ui.modules

import com.artaproducciones.ops.data.api.AdminEventRef
import com.artaproducciones.ops.data.api.AdminPaymentDto
import com.artaproducciones.ops.ui.common.todayInArta
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate

/**
 * Administración (minuta del 14-12-2026 y Adam, 30-12-2026): el dinero de todos los eventos. Aquí lo que no es pantalla: sumar, juntar
 * por evento, validar un pago y armar lo que se manda. Mismas reglas que `components/administracion` de la web.
 */
object Administracion {
    /** Las secciones y su `?vista=` de la web. */
    enum class Section(val key: String, val label: String) {
        EVENTS("eventos", "Eventos"),
        PAYMENTS("pagos", "Todos los pagos"),
        ADENDUMS("adendums", "Addendums"),
        PROOFS("comprobantes", "Comprobantes"),
        EXCEL("excel", "Excel");

        companion object {
            /** La entrada: el arte de todos los eventos y lo que no es de uno solo. */
            val GENERAL = listOf(EVENTS, PAYMENTS, PROOFS, EXCEL)

            /** Dentro de un evento, solo lo suyo. */
            val OF_EVENT = listOf(PAYMENTS, ADENDUMS, PROOFS)

            fun sections(inEvent: Boolean): List<Section> = if (inEvent) OF_EVENT else GENERAL

            /** La sección de `?vista=`; la que no existe ahí (o ninguna) abre la primera. */
            fun of(key: String?, inEvent: Boolean): Section =
                sections(inEvent).let { all -> all.firstOrNull { it.key == key?.trim()?.lowercase() } ?: all.first() }
        }
    }

    /** Suma en centavos enteros: sin los 0.1 + 0.2 de los decimales. */
    fun sum(rows: List<AdminPaymentDto>): Double = rows.sumOf { cents(it.amount) } / 100.0

    private fun cents(v: Double): Long = BigDecimal.valueOf(v).movePointRight(2).setScale(0, RoundingMode.HALF_UP).toLong()

    /** Una orden ya pagada no se debe, aunque falte anotar de qué caja salió. */
    private fun settled(r: AdminPaymentDto) = r.deliveredAt != null || r.paid
    fun owed(rows: List<AdminPaymentDto>) = rows.filterNot(::settled)
    fun delivered(rows: List<AdminPaymentDto>) = rows.filter(::settled)

    fun countLabel(n: Int): String = if (n == 1) "1 pago" else "$n pagos"

    /** Un evento en la entrada: lo que debe; null = todavía no tiene pagos. */
    data class WallEvent(val event: AdminEventRef, val owed: Double?)

    data class Wall(val current: List<WallEvent>, val past: List<WallEvent>)

    fun isPast(e: AdminEventRef, today: LocalDate = todayInArta()): Boolean {
        if (e.status == "CLOSED" || e.status == "CANCELLED") return true
        return localDateOf(e.endsAt ?: e.startsAt)?.isBefore(today) ?: false
    }

    /** Lo que debe un evento (órdenes, addendums y lo capturado aquí); null sin ningún pago. */
    fun owedOf(eventId: String, rows: List<AdminPaymentDto>): Double? =
        rows.filter { it.event?.id == eventId }.takeIf { it.isNotEmpty() }?.let { sum(owed(it)) }

    /** Todos los eventos, tengan o no pagos: los que vienen del más próximo al más lejano y los pasados del más reciente al más viejo. */
    fun wall(events: List<AdminEventRef>, rows: List<AdminPaymentDto>, query: String = "", today: LocalDate = todayInArta()): Wall {
        val needle = query.trim()
        val (past, current) = events
            .filter { needle.isEmpty() || it.name.contains(needle, ignoreCase = true) }
            .partition { isPast(it, today) }
        fun build(list: List<AdminEventRef>) = list.map { WallEvent(it, owedOf(it.id, rows)) }
        return Wall(
            current = build(current.sortedBy { it.startsAt ?: "9999" }),
            past = build(past.sortedByDescending { it.startsAt.orEmpty() }),
        )
    }

    /** Lo que se escribe en el cuadro de un pago. */
    data class Form(
        val eventId: String? = null,
        val concept: String = "",
        val amount: String = "",
        val owedTo: String = "",
        val cashBox: String? = null,
        val delivered: Boolean = false,
        val deliveredBy: String = "",
        val deliveredAt: LocalDate = todayInArta(),
    )

    data class Problems(
        val concept: String? = null,
        val amount: String? = null,
        val owedTo: String? = null,
        val cashBox: String? = null,
        val deliveredBy: String? = null,
    ) {
        val any: Boolean get() = concept != null || amount != null || owedTo != null || cashBox != null || deliveredBy != null
    }

    fun formOf(row: AdminPaymentDto?, eventId: String?, myName: String, today: LocalDate = todayInArta()): Form =
        if (row == null) {
            Form(eventId = eventId, deliveredBy = myName, deliveredAt = today)
        } else {
            Form(
                eventId = row.event?.id,
                concept = row.concept,
                amount = BigDecimal.valueOf(row.amount).stripTrailingZeros().toPlainString(),
                owedTo = row.owedTo.orEmpty(),
                cashBox = row.cashBox,
                delivered = row.deliveredAt != null,
                deliveredBy = row.deliveredBy ?: myName,
                deliveredAt = parseDay(row.deliveredAt) ?: today,
            )
        }

    /** De una orden o addendum ([fromEvent]) el concepto y el monto ya vienen puestos. */
    fun validate(form: Form, fromEvent: Boolean): Problems = Problems(
        concept = if (!fromEvent && form.concept.trim().length < 3) "Escribe el concepto" else null,
        amount = if (!fromEvent && Adendums.parseAmount(form.amount) == null) "Escribe el monto" else null,
        owedTo = if (form.owedTo.trim().length < 3) "Escribe a quién se le debe" else null,
        cashBox = if (form.delivered && form.cashBox.isNullOrBlank()) "Elige de qué caja salió" else null,
        deliveredBy = if (form.delivered && form.deliveredBy.isBlank()) "Escribe quién entregó el dinero" else null,
    )

    /** Lo que se manda: el control siempre; evento, concepto y monto solo en un pago capturado aquí. */
    fun requestBody(form: Form, fromEvent: Boolean, entity: String): Map<String, Any?> = buildMap {
        put("cashBox", form.cashBox)
        put("owedTo", form.owedTo.trim())
        put("deliveredBy", if (form.delivered) form.deliveredBy.trim() else null)
        put("deliveredAt", if (form.delivered) form.deliveredAt.toString() else null)
        if (!fromEvent) {
            put("entity", entity)
            put("eventId", form.eventId)
            put("concept", form.concept.trim())
            put("amount", Adendums.parseAmount(form.amount))
        }
    }

    // ─── Comprobantes ───────────────────────────────────────────────────────

    enum class Period(val label: String) { MONTH("Este mes"), PREVIOUS("Mes pasado"), DAYS_30("Últimos 30 días"), YEAR("Este año") }

    fun rangeOf(period: Period, today: LocalDate = todayInArta()): Pair<LocalDate, LocalDate> = when (period) {
        Period.MONTH -> today.withDayOfMonth(1) to today
        Period.PREVIOUS -> today.minusMonths(1).withDayOfMonth(1) to today.withDayOfMonth(1).minusDays(1)
        Period.DAYS_30 -> today.minusDays(29) to today
        Period.YEAR -> today.withDayOfYear(1) to today
    }

    // ─── Excel ──────────────────────────────────────────────────────────────

    const val EXCEL_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

    /** 10 MB, el tope del API: se avisa antes de gastar datos. */
    const val EXCEL_MAX_BYTES = 10L * 1024 * 1024

    fun downloadPath(fileId: String): String = "/api/administracion/archivos/$fileId/descargar"

    /** El API solo recibe .xlsx (el formato de Excel desde 2007). Null = se puede subir. */
    fun excelProblem(name: String, size: Long): String? = when {
        !name.lowercase().endsWith(".xlsx") -> "Solo se aceptan archivos de Excel (.xlsx)"
        size > EXCEL_MAX_BYTES -> "El Excel pesa más de 10 MB"
        else -> null
    }

    fun sizeLabel(bytes: Long): String = if (bytes >= 1024 * 1024) "%.1f MB".format(java.util.Locale.US, bytes / 1048576.0) else "${(bytes / 1024).coerceAtLeast(1)} kB"
}
