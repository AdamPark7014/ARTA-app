package com.artaproducciones.ops.ui.modules

import com.artaproducciones.ops.data.api.EventCampaignDto
import com.artaproducciones.ops.data.api.EventChecklistRef
import com.artaproducciones.ops.data.api.EventPoRef
import com.artaproducciones.ops.ui.common.ArtaZone
import com.artaproducciones.ops.ui.common.artaNow
import com.artaproducciones.ops.ui.common.dateShort
import com.artaproducciones.ops.ui.common.todayInArta
import com.squareup.moshi.Moshi
import java.math.BigDecimal
import java.math.RoundingMode
import java.net.URLEncoder
import java.text.Collator
import java.time.Instant
import java.time.LocalDate
import kotlin.math.roundToInt

/*
 * Adam, 12-12-2026 («todo debe ser nativo», «de la forma más profesional»): Checklist, Campaña y Órdenes del evento ya no abren la
 * web; se pintan aquí mismo, como Adendums. Todo lo que no es pantalla vive en este archivo para probarse en la JVM
 * (`EventSectionsTest`): agrupar, sumar, rotular, leer la campaña con tolerancia y decidir permisos y destinos. Las mismas reglas
 * que la web (`ChecklistPicker.tsx`, `EventChecklistsPanel.tsx`, `EventCampaignPanel.tsx`, `lib/campaign-concepts.ts`).
 */

private val MONTHS_SHORT = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")
private val MONTHS_LONG = listOf(
    "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
)

private val DAY = Regex("^(\\d{4})-(\\d{2})-(\\d{2})")

/** `AAAA-MM-DD` (con o sin hora detrás) como día; null si no es una fecha de calendario. */
internal fun parseDay(value: Any?): LocalDate? {
    val text = (value as? String)?.trim() ?: return null
    val m = DAY.find(text) ?: return null
    return runCatching { LocalDate.of(m.groupValues[1].toInt(), m.groupValues[2].toInt(), m.groupValues[3].toInt()) }.getOrNull()
}

/**
 * «mié 9 dic 2026» para un instante del API (en la zona de los eventos) o para un día `AAAA-MM-DD`; null si no es fecha.
 * Siempre con año (Adam, 12-12-2026: «que siempre le pongan año»).
 */
internal fun stampDay(iso: String?): String? {
    val raw = iso?.trim()?.takeIf { it.isNotEmpty() } ?: return null
    val day = parseIso(raw)?.atZone(ArtaZone)?.toLocalDate() ?: parseDay(raw) ?: return null
    return dateShort(day)
}

private fun urlPart(value: String): String = URLEncoder.encode(value, "UTF-8").replace("+", "%20")

private fun plural(n: Int, one: String, many: String) = "$n ${if (n == 1) one else many}"

// ─── Checklist ──────────────────────────────────────────────────────────────

/** Formatos del evento: los mismos grupos que la web (`checklistBucket`) y la misma etiqueta de estado (`checklistState`). */
internal object ChecklistSection {
    /** Lo que importa del estado de un formato: pide acción (por autorizar), está hecho o es informativo. */
    enum class Emphasis { ACTION, DONE, QUIET }

    data class State(val label: String, val emphasis: Emphasis)

    data class Group(val bucket: ChecklistBucket, val title: String, val items: List<EventChecklistRef>)

    /** [caption] es el renglón de la web (`heroSub`); [detail], lo que falta llenar y quién no tiene responsable. */
    data class Summary(val total: Int, val ready: Int, val review: Int, val todo: Int, val withoutOwner: Int) {
        val fraction: Float get() = if (total == 0) 0f else ready.toFloat() / total

        val caption: String
            get() = when {
                review > 0 -> "${plural(review, "espera", "esperan")} autorización"
                todo > 0 -> plural(todo, "falta por llenar", "faltan por llenar")
                else -> "Todos entregados y autorizados"
            }

        val detail: String?
            get() = if (todo > 0 && withoutOwner > 0) "$withoutOwner sin responsable" else null

        /** Lo que lee el lector de pantalla en lugar de «3», «de 8», «listos». */
        val spoken: String get() = "$ready de $total formatos listos"
    }

    fun bucketTitle(bucket: ChecklistBucket): String = when (bucket) {
        ChecklistBucket.TODO -> "Por completar"
        ChecklistBucket.REVIEW -> "Por autorizar"
        ChecklistBucket.READY -> "Listos"
    }

    /** Avance entero de 0 a 100 (un valor ausente o roto cuenta como 0). */
    fun percent(c: EventChecklistRef): Int {
        val v = c.progressPct?.takeIf { it.isFinite() } ?: return 0
        return v.roundToInt().coerceIn(0, 100)
    }

    /** Una sola etiqueta por formato: el estado que importa ahora (`checklistState` de la web). */
    fun state(c: EventChecklistRef): State {
        val pct = percent(c)
        return when (c.status?.uppercase()) {
            "SEALED" -> State("Sellado", Emphasis.DONE)
            "APPROVED" -> State("Autorizado", Emphasis.DONE)
            "REVIEW" -> State("Por autorizar", Emphasis.ACTION)
            else -> when {
                pct >= 100 -> State("Completo", Emphasis.QUIET)
                pct > 0 -> State("En llenado", Emphasis.QUIET)
                else -> State("Sin empezar", Emphasis.QUIET)
            }
        }
    }

    /** Del menos avanzado al más (en empate, por nombre): lo que más falta, arriba (como la web). */
    fun sorted(list: List<EventChecklistRef>): List<EventChecklistRef> {
        val collator = Collator.getInstance(ES_MX)
        return list.sortedWith(
            compareBy<EventChecklistRef> { it.progressPct?.takeIf { v -> v.isFinite() } ?: 0.0 }
                .thenComparator { a, b -> collator.compare(a.title.orEmpty(), b.title.orEmpty()) },
        )
    }

    /** Por completar, Por autorizar y Listos, en ese orden y sin los grupos vacíos. [eventDone]: un evento cerrado no deja nada por llenar. */
    fun groups(list: List<EventChecklistRef>, eventDone: Boolean): List<Group> {
        val ordered = sorted(list)
        return listOf(ChecklistBucket.TODO, ChecklistBucket.REVIEW, ChecklistBucket.READY).mapNotNull { bucket ->
            val items = ordered.filter { it.bucket(eventDone) == bucket }
            if (items.isEmpty()) null else Group(bucket, bucketTitle(bucket), items)
        }
    }

    fun summarize(list: List<EventChecklistRef>, eventDone: Boolean): Summary {
        val todo = list.filter { it.bucket(eventDone) == ChecklistBucket.TODO }
        return Summary(
            total = list.size,
            ready = list.count { it.bucket(eventDone) == ChecklistBucket.READY },
            review = list.count { it.bucket(eventDone) == ChecklistBucket.REVIEW },
            todo = todo.size,
            withoutOwner = todo.count { it.owner?.fullName.isNullOrBlank() },
        )
    }

    /**
     * «Responsable: Lucía Méndez · vence en 3 días». La fecha solo importa mientras el formato falta por llenar: en uno ya entregado o
     * listo («Venció hace 10 días» de un formato sellado) sería ruido, así que ahí queda solo el responsable.
     */
    fun metaLine(c: EventChecklistRef, bucket: ChecklistBucket, today: LocalDate = todayInArta(), now: Instant = artaNow()): String =
        if (bucket == ChecklistBucket.TODO) c.assignmentLine(today, now) else checklistAssignmentLine(c.owner?.fullName, null, today, now)

    /** Falta por llenar y su plazo ya pasó: el renglón va en rojo (y dice «Venció…»). */
    fun isLate(c: EventChecklistRef, bucket: ChecklistBucket, today: LocalDate = todayInArta()): Boolean =
        bucket == ChecklistBucket.TODO && (dueDate(c.dueAt)?.isBefore(today) == true)

    /** El formato se llena en el editor de la web: la pantalla nativa solo lo lista y lleva hasta él. */
    fun openPath(eventId: String, checklistId: String): String = "/events/${urlPart(eventId)}?tab=checklists&checklist=${urlPart(checklistId)}"

    /** Agregar formatos sigue en la web (donde se eligen las plantillas). */
    fun addPath(eventId: String): String = "/events/${urlPart(eventId)}?tab=checklists&ver=agregar"

    fun emptyText(canAdd: Boolean): String =
        if (canAdd) "Elige de las plantillas los que lleva el evento." else "Quien dirige el evento los agrega; aquí aparecerán para llenarlos."

    /** Quién ve «Agregar formatos» en el vacío: quien puede crearlos y con el evento abierto. */
    fun canAdd(canCreateFormats: Boolean, closed: Boolean): Boolean = canCreateFormats && !closed
}

// ─── Campaña ────────────────────────────────────────────────────────────────

/**
 * Campaña publicitaria del evento (`campaign` de `GET events/:id`): conceptos con cantidad, fechas y los dos precios, notas finales y
 * convenios. El API guarda todo en `dataJson` (JSON libre) y lo ha escrito de varias formas a lo largo del tiempo, así que se lee con
 * tolerancia: números como texto, llaves ausentes, el convenio de una sola zona de antes del 23-10-2026.
 */
internal object Campaigns {
    /** DRAFT → REVIEW → AUTHORIZED → PAID (`REVIEW_STEPS` de la web; el API guarda `REVIEW`, aquí se lee «En revisión»). */
    enum class Step(val label: String) {
        DRAFT("Borrador"),
        REVIEW("Por autorizar"),
        AUTHORIZED("Autorizada"),
        PAID("Pagada"),
    }

    data class Concept(
        val name: String,
        val qty: Double,
        val from: LocalDate?,
        val to: LocalDate?,
        val internalPrice: Double?,
        val externalPrice: Double?,
        val description: String?,
    ) {
        val externalTotal: Double? get() = lineTotal(qty, externalPrice)
        val internalTotal: Double? get() = lineTotal(qty, internalPrice)
        val range: String get() = rangeLabel(from, to)
    }

    data class FinalNote(val from: LocalDate?, val to: LocalDate?, val text: String) {
        val whenLabel: String get() = noteWhen(from, to)
    }

    data class Zone(val name: String, val qty: Double?, val price: Double?) {
        val total: Double? get() = if (qty == null || price == null) null else lineTotal(qty, price)
    }

    /** Un convenio: concepto y descripción si los trae (el formato anterior solo traía la zona) y sus zonas. */
    data class Convenio(val concept: String?, val description: String?, val zones: List<Zone>) {
        val total: Double? get() = zones.mapNotNull { it.total }.takeIf { it.isNotEmpty() }?.let { sumAmounts(it) }
    }

    /** Total externo, total interno y el ahorro (externo − interno); [onePrice] = conceptos con un solo de los dos precios. */
    data class Totals(val external: Double, val internal: Double, val savings: Double, val onePrice: Int)

    data class View(
        val step: Step,
        val convenioStep: Step?,
        val submittedAt: String?,
        val authorizedAt: String?,
        val paidAt: String?,
        val concepts: List<Concept>,
        val notes: List<FinalNote>,
        val convenios: List<Convenio>,
    ) {
        val isEmpty: Boolean get() = concepts.isEmpty() && notes.isEmpty() && convenios.isEmpty()
        val totals: Totals get() = totalsOf(concepts)

        /** Total de los convenios con cantidad y precio; null si ninguno lo tiene. */
        val conveniosTotal: Double? get() = convenios.mapNotNull { it.total }.takeIf { it.isNotEmpty() }?.let { sumAmounts(it) }

        /** «Enviada a revisión · mié 9 dic 2026», «Autorizada · …», «Pagada · …»: solo las fechas que existen, siempre con año. */
        val stepDates: List<String>
            get() = listOfNotNull(
                stampDay(submittedAt)?.let { "Enviada a revisión · $it" },
                stampDay(authorizedAt)?.let { "Autorizada · $it" },
                stampDay(paidAt)?.let { "Pagada · $it" },
            )
    }

    fun step(status: String?, authorized: Boolean?): Step =
        Step.entries.firstOrNull { it.name == status?.trim()?.uppercase() } ?: if (authorized == true) Step.AUTHORIZED else Step.DRAFT

    fun parse(dto: EventCampaignDto?): View? {
        dto ?: return null
        val data = dataOf(dto.dataJson)
        return View(
            step = step(dto.status, dto.authorized),
            convenioStep = dto.convenioStatus?.trim()?.uppercase()?.let { s -> Step.entries.firstOrNull { it.name == s } },
            submittedAt = dto.submittedAt,
            authorizedAt = dto.authorizedAt,
            paidAt = dto.paidAt,
            concepts = concepts(data),
            notes = notes(data),
            convenios = convenios(data),
        )
    }

    private fun dataOf(raw: Any?): Map<*, *>? = when (raw) {
        is Map<*, *> -> raw
        // Un API que mande el JSON como texto se lee igual.
        is String -> runCatching { Moshi.Builder().build().adapter(Any::class.java).fromJson(raw) as? Map<*, *> }.getOrNull()
        else -> null
    }

    private fun text(v: Any?): String? = (v as? String)?.trim()?.takeIf { it.isNotEmpty() }

    /** Un número que el API a veces manda como texto («9000», «$9,000.50»). Vacío, no numérico o infinito = null. */
    internal fun num(v: Any?): Double? = when (v) {
        is Number -> v.toDouble().takeIf { it.isFinite() }
        is String -> v.trim().removePrefix("$").replace(",", "").replace(Regex("\\s"), "").toDoubleOrNull()?.takeIf { it.isFinite() }
        else -> null
    }

    private fun list(v: Any?): List<Map<*, *>> = (v as? List<*>)?.mapNotNull { it as? Map<*, *> }.orEmpty()

    /**
     * Las filas de la tabla de la campaña (`campaignRowsFrom` + `filled` de la web): fuera las de convenio de antes, las marcadas
     * fuera del show y el catálogo base sin cantidad ni precio; sin nombre tampoco cuentan.
     */
    internal fun concepts(data: Map<*, *>?): List<Concept> = list(data?.get("concepts")).mapNotNull { m ->
        if (m["convenio"] == true || m["included"] == false) return@mapNotNull null
        val internal = num(m["precioInterno"])
        val external = num(m["precioExterno"])
        if (!m.containsKey("qty") && internal == null && external == null) return@mapNotNull null
        val name = text(m["concept"]) ?: return@mapNotNull null
        val a = parseDay(m["from"])
        val b = parseDay(m["to"])
        Concept(
            name = name,
            qty = num(m["qty"]) ?: 1.0,
            from = a,
            to = b,
            internalPrice = internal,
            externalPrice = external,
            description = text(m["description"]),
        )
    }

    /** Notas con texto o fecha; un rango al revés se voltea (`cleanFinalNotes`). */
    internal fun notes(data: Map<*, *>?): List<FinalNote> = list(data?.get("finalNotes")).mapNotNull { m ->
        var from = parseDay(m["from"])
        var to = parseDay(m["to"])
        if (from != null && to != null && to.isBefore(from)) {
            val early = to
            to = from
            from = early
        }
        val body = text(m["text"]).orEmpty()
        if (body.isEmpty() && from == null && to == null) null else FinalNote(from, to, body)
    }

    /**
     * Convenios con zonas (`convenioZonesOf`): la forma nueva trae `zonas`; la de antes, una sola zona en el renglón
     * (`zona`, `qty`, `price`). Una zona vacía no cuenta.
     */
    internal fun convenios(data: Map<*, *>?): List<Convenio> = list(data?.get("convenios")).mapNotNull { m ->
        val zones = (m["zonas"] as? List<*>)?.let { raw ->
            raw.mapNotNull { it as? Map<*, *> }.map { z -> Zone(text(z["zona"]).orEmpty(), num(z["qty"]), num(z["price"])) }
        } ?: listOf(Zone(text(m["zona"]).orEmpty(), num(m["qty"]), num(m["price"])))
        val filled = zones.filter { it.name.isNotEmpty() || it.qty != null || it.price != null }
        val concept = text(m["concept"])
        if (filled.isEmpty() && concept == null) null else Convenio(concept, text(m["description"]), filled)
    }

    /** `cantidad × precio` a centavos (sin los 0.1 + 0.2 de los decimales). */
    internal fun lineTotal(qty: Double, price: Double?): Double? =
        price?.let { BigDecimal.valueOf(qty).multiply(BigDecimal.valueOf(it)).setScale(2, RoundingMode.HALF_UP).toDouble() }

    private fun sumAmounts(values: List<Double>): Double =
        values.fold(BigDecimal.ZERO) { acc, v -> acc + BigDecimal.valueOf(v) }.setScale(2, RoundingMode.HALF_UP).toDouble()

    fun totalsOf(concepts: List<Concept>): Totals {
        val external = sumAmounts(concepts.mapNotNull { it.externalTotal })
        val internal = sumAmounts(concepts.mapNotNull { it.internalTotal })
        return Totals(
            external = external,
            internal = internal,
            savings = BigDecimal.valueOf(external).subtract(BigDecimal.valueOf(internal)).setScale(2, RoundingMode.HALF_UP).toDouble(),
            onePrice = concepts.count { (it.internalPrice == null) != (it.externalPrice == null) },
        )
    }

    /**
     * «1 – 16 dic 2026», «28 nov – 3 dic 2026», «28 dic 2026 – 3 ene 2027», «5 dic 2026»: siempre con año (Adam, 12-12-2026). Con una
     * sola fecha cuenta como un día; un rango al revés se voltea; sin ninguna, vacío.
     */
    fun rangeLabel(from: LocalDate?, to: LocalDate?): String {
        var a = from ?: to ?: return ""
        var b = to ?: a
        if (b.isBefore(a)) {
            val early = b
            b = a
            a = early
        }
        fun month(d: LocalDate) = MONTHS_SHORT[d.monthValue - 1]
        return when {
            a == b -> "${a.dayOfMonth} ${month(a)} ${a.year}"
            a.year == b.year && a.month == b.month -> "${a.dayOfMonth} – ${b.dayOfMonth} ${month(b)} ${b.year}"
            a.year == b.year -> "${a.dayOfMonth} ${month(a)} – ${b.dayOfMonth} ${month(b)} ${b.year}"
            else -> "${a.dayOfMonth} ${month(a)} ${a.year} – ${b.dayOfMonth} ${month(b)} ${b.year}"
        }
    }

    /**
     * «Del 1 de diciembre al 16 de diciembre de 2026», «1 de diciembre de 2026», «Hasta el 15 de noviembre de 2026» y «» (nota sin fecha): la
     * misma frase que la web (`finalNoteWhen`).
     */
    fun noteWhen(from: LocalDate?, to: LocalDate?): String {
        fun dm(d: LocalDate) = "${d.dayOfMonth} de ${MONTHS_LONG[d.monthValue - 1]}"
        return when {
            from != null && to != null && from != to ->
                if (from.year == to.year) "Del ${dm(from)} al ${dm(to)} de ${to.year}" else "Del ${dm(from)} de ${from.year} al ${dm(to)} de ${to.year}"
            from != null -> "${dm(from)} de ${from.year}"
            to != null -> "Hasta el ${dm(to)} de ${to.year}"
            else -> ""
        }
    }

    /** «30» o «2.5» (hasta dos decimales) y con coma de millares desde mil. */
    fun qtyText(qty: Double): String {
        if (qty % 1.0 == 0.0 && kotlin.math.abs(qty) < 1e15) return String.format(ES_MX, "%,d", qty.toLong())
        return BigDecimal.valueOf(qty).setScale(2, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString()
    }

    /** «2 × $9,000» en pantalla; «2 por $9,000» para el lector de pantalla ([spoken]). */
    fun quantityPrice(qty: Double, price: Double?, spoken: Boolean = false): String? =
        price?.let { "${qtyText(qty)} ${if (spoken) "por" else "×"} ${moneyShort(it)}" }

    /** «2 × $9,000 al cliente», o «Sin precio al cliente» si falta. [spoken] cambia «×» por «por» para el lector de pantalla. */
    fun externalLine(c: Concept, spoken: Boolean = false): String =
        quantityPrice(c.qty, c.externalPrice, spoken)?.let { "$it al cliente" } ?: "Sin precio al cliente"

    /** Lo mismo con el precio interno (solo lo ve quien edita la campaña). */
    fun internalLine(c: Concept, spoken: Boolean = false): String =
        quantityPrice(c.qty, c.internalPrice, spoken)?.let { "$it interno" } ?: "Sin precio interno"

    /** Lo que lee el lector de pantalla de un concepto: nombre, fechas, lo que se cobra y, si [withInternal], lo interno. Una sola frase por tarjeta. */
    fun spoken(c: Concept, withInternal: Boolean): String = buildList {
        add(c.name)
        add(c.range.ifEmpty { "Sin fechas" })
        add(externalLine(c, spoken = true) + (c.externalTotal?.let { ", total ${moneyShort(it)}" } ?: ""))
        if (withInternal) add(internalLine(c, spoken = true) + (c.internalTotal?.let { ", total ${moneyShort(it)}" } ?: ""))
        c.description?.let { add(it) }
    }.joinToString(". ")

    /** Los precios internos y el ahorro son de quien edita la campaña (Adam, 12-12-2026): para los demás solo se ve lo que se cobra al cliente. */
    fun showsInternalPrices(canEdit: Boolean): Boolean = canEdit

    /** «Editar en la web»: quien edita la campaña y con el evento abierto (cerrado es solo lectura). */
    fun canOpenEditor(canEdit: Boolean, closed: Boolean): Boolean = canEdit && !closed

    /** `editar=1` hace que la liga vaya a la web (la sección nativa abre con `?tab=campaign` a secas). */
    fun editPath(eventId: String): String = "/events/${urlPart(eventId)}?tab=campaign&editar=1"

    fun emptyText(canEdit: Boolean): String =
        if (canEdit) "Arma los conceptos en la web: cantidad, fechas y precios." else "Cuando se arme la campaña publicitaria, aparecerá aquí."
}

// ─── Órdenes de compra ──────────────────────────────────────────────────────

/** Órdenes del evento sin los adendums (esos viven en su propia pestaña; en el API son órdenes con `paymentMethod = ADENDUM`). */
internal object OrdersSection {
    enum class Stage(val label: String) {
        TO_AUTHORIZE("Por autorizar"),
        TO_PAY("Por pagar"),
        PAID("Pagadas"),
    }

    data class Tile(val stage: Stage, val count: Int, val cents: Long) {
        val amount: Double get() = cents / 100.0
        val countLabel: String get() = if (count == 0) "Ninguna" else plural(count, "orden", "órdenes")
    }

    /** A dónde lleva tocar una orden: su detalle nativo en Aprobaciones (donde se autoriza y se paga) o la orden en la web. */
    enum class Destination { APPROVALS, WEB }

    /** Las órdenes de compra de verdad, la más reciente primero (las sin fecha, al final). */
    fun regular(all: List<EventPoRef>): List<EventPoRef> =
        all.filter { it.paymentMethod != "ADENDUM" }.sortedByDescending { it.createdAt.orEmpty() }

    fun stageOf(status: String): Stage? = when {
        poIsPending(status) -> Stage.TO_AUTHORIZE
        status == "AUTHORIZED" -> Stage.TO_PAY
        status == "PAID" -> Stage.PAID
        else -> null
    }

    /** El importe en centavos enteros; ilegible o ausente cuenta como cero. */
    fun cents(po: EventPoRef): Long =
        po.amount?.trim()?.toBigDecimalOrNull()?.movePointRight(2)?.setScale(0, RoundingMode.HALF_UP)?.toLong() ?: 0L

    /** Las tres cifras de arriba, siempre las tres y en este orden. Las rechazadas y canceladas no suman a ninguna. */
    fun tiles(orders: List<EventPoRef>): List<Tile> = Stage.entries.map { stage ->
        val of = orders.filter { stageOf(it.status) == stage }
        Tile(stage, of.size, of.sumOf { cents(it) })
    }

    /** «Audio · 3 partidas · mié 5 dic 2026»: rubro (si lo hay), partidas (si vinieron) y fecha con año. */
    fun metaLine(po: EventPoRef): String = listOfNotNull(
        po.rubro?.takeIf { it.isNotBlank() }?.let { poRubroLabel(it) },
        po.lines.size.takeIf { it > 0 }?.let { plural(it, "partida", "partidas") },
        stampDay(po.createdAt),
    ).joinToString(" · ")

    fun vendor(po: EventPoRef): String = po.vendorName?.trim()?.takeIf { it.isNotEmpty() } ?: "Sin proveedor"

    /**
     * Quien puede decidir sobre la orden (autorizar la que espera, pagar la autorizada) la abre en Aprobaciones, la pantalla nativa
     * que ya tiene sus botones; los demás, en la orden de la web.
     */
    fun destination(po: EventPoRef, canAuthorize: Boolean, canMarkPaid: Boolean): Destination = when {
        poIsPending(po.status) && canAuthorize -> Destination.APPROVALS
        po.status == "AUTHORIZED" && canMarkPaid -> Destination.APPROVALS
        else -> Destination.WEB
    }

    fun orderPath(eventId: String, poId: String): String = "/events/${urlPart(eventId)}?tab=ocs&po=${urlPart(poId)}"

    /** La solicitud de una orden nueva se llena en la web (partidas, proveedor, cuenta). */
    fun newPath(eventId: String): String = "/events/${urlPart(eventId)}?tab=ocs&nueva=1"

    /** «Solicitar orden de compra»: quien puede pedirlas (`po.edit`) y con el evento abierto. */
    fun canRequest(canMakePo: Boolean, closed: Boolean): Boolean = canMakePo && !closed

    fun emptyText(canRequest: Boolean): String =
        if (canRequest) "Pide aquí una compra del evento; llega a quien la autoriza." else "Cuando se pida una, aparecerá aquí."

    /**
     * Tres mosaicos en fila solo si caben: con letra grande, en un teléfono angosto o con una cifra de siete dígitos se apilan para que
     * ninguna cantidad se corte.
     */
    fun tilesStacked(fontScale: Float, widthDp: Float, tiles: List<Tile>): Boolean =
        fontScale > 1.15f || widthDp < 340f || tiles.any { moneyShort(it.amount).length > 9 }
}
