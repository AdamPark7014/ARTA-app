package com.artaproducciones.ops.ui.modules

import com.artaproducciones.ops.data.api.EventPoRef
import java.math.BigDecimal
import java.math.RoundingMode

/**
 * Adam, 12-12-2026: «mejora el tema de adendums que sea rápido, eficiente y bien hecho». Un adendum es el pedido a la boletera de
 * pagarle a un tercero de lo que se vende en taquilla (se descuenta en el corte); en el API es una orden de compra con
 * `paymentMethod = ADENDUM`. Aquí vive todo lo que no es pantalla (se prueba en la JVM): validar el formulario, armar el cuerpo
 * del pedido, escribir la cuenta en grupos de 4 y el resumen «a quién le paga la boletera». Las mismas reglas que la web
 * (`EventAdendumPanel.tsx`) y el API (`purchase-orders.controller.ts`, `adendumData`).
 */
object Adendums {
    /** El API pide nombre y cuenta no vacíos; a la persona se le piden 3 letras para no aceptar «a» (misma vara que la web). */
    const val PERSON_MIN = 3
    const val PERSON_MAX = 160
    const val ACCOUNT_MAX = 80
    const val FILE_NAME_MAX = 200

    /** `MAX_UPLOAD_BYTES` del API (40 MB): una carta más grande se avisa antes de gastar datos subiéndola. */
    const val FILE_MAX_BYTES = 40L * 1024 * 1024

    /** `Decimal(14,2)` en la base; 9 cifras enteras bastan y atajan un cero de más al teclear. */
    const val AMOUNT_MAX = 999_999_999.99

    /** El API solo guarda la carta si es PDF o imagen; el selector del sistema se limita a esos tipos. */
    val FILE_TYPES: Array<String> = arrayOf("application/pdf", "image/*")

    /** Lo que el formulario escribió, tal cual lo tecleó la persona. */
    data class Form(
        val person: String = "",
        val amount: String = "",
        val concept: String = "",
        val account: String = "",
    )

    /** Qué campo falla y con qué texto; null en todos = se puede enviar. */
    data class Problems(
        val person: String? = null,
        val amount: String? = null,
        val concept: String? = null,
        val account: String? = null,
    ) {
        val any: Boolean get() = person != null || amount != null || concept != null || account != null
    }

    /**
     * Valida con textos que dicen qué hacer. [showEmpty] = false (mientras se escribe) calla los campos aún vacíos: no se regaña
     * a quien no ha llegado ahí; al tocar «Enviar» sí se marcan todos.
     */
    fun validate(form: Form, showEmpty: Boolean = true): Problems = Problems(
        person = when {
            form.person.isBlank() -> if (showEmpty) "Escribe a quién se le paga" else null
            form.person.trim().length < PERSON_MIN -> "Escribe el nombre completo (mínimo $PERSON_MIN letras)"
            else -> null
        },
        amount = when {
            form.amount.isBlank() -> if (showEmpty) "Escribe el monto" else null
            parseAmount(form.amount) == null -> "El monto debe ser mayor a cero"
            else -> null
        },
        concept = if (form.concept.isBlank() && showEmpty) "Escribe por qué se le paga" else null,
        account = if (form.account.isBlank() && showEmpty) "Escribe la cuenta o la CLABE" else null,
    )

    /** Se puede enviar: todo lo obligatorio está y es válido. */
    fun canSend(form: Form): Boolean = !validate(form, showEmpty = true).any

    /**
     * El monto como se teclea en México: «1,234.50», «$ 1234.5», «1234». La coma suelta con 1–2 cifras detrás («1234,50») se lee
     * como decimal; en lo demás la coma es de millares. Con más de dos decimales se redondea a centavos. null = vacío, no numérico,
     * cero o negativo, o más de [AMOUNT_MAX].
     */
    fun parseAmount(text: String): Double? {
        var t = text.trim().removePrefix("$").trim().replace(Regex("[\\s\u00A0]"), "")
        if (t.isEmpty()) return null
        val comma = t.lastIndexOf(',')
        if (comma >= 0 && '.' !in t && t.count { it == ',' } == 1 && t.length - comma - 1 in 1..2) t = t.replace(',', '.')
        // Con punto decimal las comas solo valen antes de él («1,234.50»); «1,234.5,6» no es un monto.
        if ('.' in t && ',' in t.substringAfter('.')) return null
        t = t.replace(",", "")
        if (!Regex("^\\d*\\.?\\d*$").matches(t) || t == "." || t.none { it.isDigit() }) return null
        val value = runCatching { BigDecimal(t).setScale(2, RoundingMode.HALF_UP) }.getOrNull() ?: return null
        if (value.signum() <= 0) return null
        return value.toDouble().takeIf { it <= AMOUNT_MAX }
    }

    /**
     * CLABE o tarjeta en grupos de 4 («0121 8000 1234 5678 90»), se lee y se dicta sin partirse a media cifra. Como la web:
     * solo si son 10 dígitos o más (sin espacios); un número corto o con letras queda como se escribió.
     */
    fun groupAccount(value: String?): String {
        if (value.isNullOrBlank()) return ""
        val digits = value.replace(Regex("\\s+"), "")
        return if (digits.length >= 10 && digits.all { it in '0'..'9' }) digits.chunked(4).joinToString(" ") else value.trim()
    }

    /** Lo que se guarda de la cuenta: sin espacios sobrantes; una CLABE se manda en dígitos corridos (los grupos son solo de vista). */
    fun cleanAccount(value: String): String {
        val t = value.trim().replace(Regex("\\s+"), " ")
        val digits = t.replace(" ", "")
        return (if (digits.length >= 10 && digits.all { it in '0'..'9' }) digits else t).take(ACCOUNT_MAX)
    }

    /**
     * La cuenta mientras se teclea: una CLABE o tarjeta se guarda en dígitos corridos (los grupos de 4 son solo de vista, ver
     * [groupedOffset]); si trae letras o signos se respeta tal cual. Tope de [ACCOUNT_MAX].
     */
    fun normalizeAccountInput(input: String): String {
        val digits = input.replace(Regex("\\s+"), "")
        return (if (digits.isNotEmpty() && digits.all { it in '0'..'9' }) digits else input).take(ACCOUNT_MAX)
    }

    /** Dónde cae el cursor en «0121 8000 …» (con espacios) si en los dígitos corridos está en [rawOffset]. */
    fun groupedOffset(rawOffset: Int): Int = rawOffset + (rawOffset - 1).coerceAtLeast(0) / 4

    /** Lo inverso de [groupedOffset]: de la posición en el texto con espacios a la de los dígitos corridos. */
    fun rawOffset(groupedOffset: Int): Int = groupedOffset - groupedOffset / 5

    /** Una ayuda bajo el campo de la cuenta; [warning] pinta de aviso (no bloquea el envío: un banco puede tener otra forma). */
    data class AccountHint(val text: String, val warning: Boolean = false)

    /**
     * Cuántos dígitos lleva y, en una CLABE de 18, si su último dígito (de control) cuadra: atrapa el dedazo antes de que
     * Arturo autorice un pago a una cuenta que no existe. Null mientras no son solo dígitos o no hay nada escrito.
     */
    fun accountHint(account: String): AccountHint? {
        val digits = account.replace(Regex("\\s+"), "")
        if (digits.isEmpty() || !digits.all { it in '0'..'9' }) return null
        return when {
            digits.length == 18 ->
                if (clabeControlOk(digits)) AccountHint("CLABE de 18 dígitos") else AccountHint("Revisa la CLABE: el último dígito no cuadra", warning = true)
            digits.length > 18 -> AccountHint("Una CLABE lleva 18 dígitos; esta trae ${digits.length}", warning = true)
            digits.length == 16 -> AccountHint("Tarjeta de 16 dígitos")
            else -> AccountHint("${digits.length} dígitos")
        }
    }

    /** Dígito de control de la CLABE (Banxico): pesos 3-7-1 sobre los 17 primeros, cada producto mod 10. */
    fun clabeControlOk(digits: String): Boolean {
        if (digits.length != 18 || !digits.all { it in '0'..'9' }) return false
        val weights = intArrayOf(3, 7, 1)
        val sum = (0 until 17).sumOf { (digits[it] - '0') * weights[it % 3] % 10 }
        return (10 - sum % 10) % 10 == digits[17] - '0'
    }

    /** Un nombre de archivo que el API acepta en `adendumFileName` (tope de 200 caracteres, sin saltos de línea). */
    fun cleanFileName(name: String): String = name.replace(Regex("[\\r\\n]+"), " ").trim().take(FILE_NAME_MAX)

    /**
     * El cuerpo de `POST /purchase-orders` de un adendum, tal cual lo pide el API: una sola partida por el monto, sin IVA,
     * `payeeType = OTRO` (es una persona, no un proveedor) y rubro «artes». La carta (si se subió antes) va como
     * `adendumFileUrl` + `adendumFileName`; sin carta esas dos llaves no viajan. null si el formulario no es válido.
     */
    fun requestBody(eventId: String, form: Form, fileUrl: String? = null, fileName: String? = null): Map<String, Any?>? {
        if (!canSend(form)) return null
        val amount = parseAmount(form.amount) ?: return null
        val person = form.person.trim().take(PERSON_MAX)
        val concept = form.concept.trim()
        return buildMap {
            put("eventId", eventId)
            put("rubro", "artes")
            put("paymentMethod", "ADENDUM")
            put("payeeType", "OTRO")
            put("vendorName", person)
            put("adendumPerson", person)
            put("adendumAccount", cleanAccount(form.account))
            put("description", concept)
            put("withIva", false)
            put("lines", listOf(mapOf("concept" to concept, "qty" to 1, "unitPrice" to amount)))
            if (!fileUrl.isNullOrBlank()) {
                put("adendumFileUrl", fileUrl.trim())
                fileName?.takeIf { it.isNotBlank() }?.let { put("adendumFileName", cleanFileName(it)) }
            }
        }
    }

    // ─── Resumen «A quién le paga la boletera» ──────────────────────────────

    /** Una persona del resumen: lo que se le paga y qué parte es del mayor ([share] de 0 a 1, para la barra). */
    data class PersonTotal(val name: String, val cents: Long, val count: Int, val share: Float) {
        val amount: Double get() = cents / 100.0
    }

    data class Summary(val people: List<PersonTotal>, val totalCents: Long) {
        val total: Double get() = totalCents / 100.0
    }

    /** Lo no autorizado y lo cancelado no cuenta para el corte (la web: `live`). */
    fun countsForSettlement(status: String): Boolean = status != "REJECTED" && status != "CANCELLED"

    /** Quién cobra: la persona del adendum; si falta, el proveedor; si no hay nada, «Sin nombre» (la web: `adendumPerson || vendorName`). */
    fun payeeOf(po: EventPoRef): String =
        po.adendumPerson?.trim()?.takeIf { it.isNotEmpty() } ?: po.vendorName?.trim()?.takeIf { it.isNotEmpty() } ?: "Sin nombre"

    /**
     * Una fila por persona, de mayor a menor (en empate, por nombre), con su barra proporcional al mayor y el total. Suma en
     * centavos enteros: sin los 0.1 + 0.2 de los decimales. Un importe ilegible cuenta como cero.
     */
    fun summarize(orders: List<EventPoRef>): Summary {
        val sums = LinkedHashMap<String, Pair<Long, Int>>()
        for (po in orders) {
            if (!countsForSettlement(po.status)) continue
            val cents = po.amount?.trim()?.toBigDecimalOrNull()?.movePointRight(2)?.setScale(0, RoundingMode.HALF_UP)?.toLong() ?: 0L
            val key = payeeOf(po)
            val (sum, n) = sums[key] ?: (0L to 0)
            sums[key] = (sum + cents) to (n + 1)
        }
        val ordered = sums.entries.sortedWith(compareByDescending<Map.Entry<String, Pair<Long, Int>>> { it.value.first }.thenBy { it.key.lowercase() })
        val top = ordered.firstOrNull()?.value?.first?.takeIf { it > 0 } ?: 1L
        val people = ordered.map { (name, v) -> PersonTotal(name, v.first, v.second, (v.first.toFloat() / top).coerceIn(0f, 1f)) }
        return Summary(people, people.sumOf { it.cents })
    }
}
