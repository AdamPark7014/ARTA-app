package com.artaproducciones.ops.ui.modules

import java.text.Normalizer

/**
 * Solicitud de una orden de compra (minuta del 14-12-2026): a quién, cuánto, por qué y cómo se paga; ya llena se firma de entregado y
 * se manda a autorizar. Lo que no es pantalla: validar, el rubro que sale del concepto y el cuerpo del pedido, igual que `PoForm.tsx`.
 */
object NewOrder {
    const val CONCEPT_MAX = 200
    private const val TEXT_MIN = 3

    /** Los conceptos de siempre, a un toque. */
    val CONCEPTS = listOf(
        "Transportación", "Rider", "Liquidación de artista", "Anticipo de artista", "Audio", "Luces", "Planta de luz", "Hospedaje",
        "Catering", "Publicidad", "Seguridad",
    )

    data class Form(
        val vendor: String = "",
        val amount: String = "",
        val concept: String = "",
        val pay: PayRules.Value = PayRules.Value(),
        /** La persona escribió su propio concepto de transferencia; si no, va el del pago. */
        val ownReference: Boolean = false,
    ) {
        /** El pago como sale: sin concepto propio, la transferencia lleva el del pago. */
        val effectivePay: PayRules.Value
            get() = if (ownReference) pay else pay.copy(reference = concept.trim().take(PayRules.REFERENCE_MAX))
    }

    data class Signature(val signerName: String, val imageDataUrl: String)

    data class Problems(
        val vendor: String? = null,
        val amount: String? = null,
        val concept: String? = null,
        val pay: PayRules.Problem? = null,
        val signature: String? = null,
    ) {
        val any: Boolean get() = vendor != null || amount != null || concept != null || pay != null || signature != null
    }

    fun validate(form: Form, signed: Boolean): Problems = Problems(
        vendor = if (form.vendor.trim().length < TEXT_MIN) "Escribe a quién se le paga" else null,
        amount = if (Adendums.parseAmount(form.amount) == null) "Escribe la cantidad" else null,
        concept = if (form.concept.trim().length < TEXT_MIN) "Escribe el concepto del pago" else null,
        pay = PayRules.problem(form.effectivePay, needsReference = true),
        signature = if (signed) null else "Falta la firma de entregado",
    )

    private val RUBRO_BY_WORD = listOf(
        Regex("transport|flete|vuelo|avion|camioneta|gasolina|casetas") to "transporte",
        Regex("hospedaje|hotel") to "hospedaje",
        Regex("planta") to "planta_luz",
        Regex("audio|sonido|bocina|microfon") to "audio",
        Regex("\\bluz\\b|luces|ilumina") to "luces",
        Regex("catering|comida|aliment|camerino") to "catering",
        Regex("public|campan|espectacular|radio|redes|volante|pendon") to "publicidad",
        Regex("artista|honorario|liquidacion|musico") to "artes",
    )

    /** El cierre agrupa por rubro: sale del concepto del pago para no preguntarlo dos veces (`rubroOfConcept` de la web). */
    fun rubroOf(concept: String): String {
        val text = Normalizer.normalize(concept, Normalizer.Form.NFD).replace(Regex("[\\u0300-\\u036f]"), "").lowercase()
        RUBRO_BY_WORD.firstOrNull { (re, _) -> re.containsMatchIn(text) }?.let { return it.second }
        return if (Regex("\\brider\\b").containsMatchIn(text)) "Rider" else "Varios"
    }

    /** El cuerpo de `POST /purchase-orders`; null si falta algo. En efectivo no viaja ninguna cuenta. */
    fun requestBody(eventId: String, form: Form, signature: Signature?): Map<String, Any?>? {
        if (signature == null || validate(form, signed = true).any) return null
        val amount = Adendums.parseAmount(form.amount) ?: return null
        val pay = form.effectivePay
        val concept = form.concept.trim().take(CONCEPT_MAX)
        return buildMap {
            put("eventId", eventId)
            put("vendorName", form.vendor.trim().take(Adendums.PERSON_MAX))
            put("payeeType", "PROVEEDOR")
            put("rubro", rubroOf(concept))
            put("description", "")
            put("withIva", false)
            put("paymentMethod", pay.method.key)
            if (pay.method != PayRules.Method.CASH) {
                put("payAccount", PayRules.digits(pay.account))
                put("payBank", pay.bank.trim())
                if (pay.method == PayRules.Method.TRANSFER) put("payReference", pay.reference.trim())
            }
            put("lines", listOf(mapOf("concept" to concept, "qty" to 1, "unitPrice" to amount)))
            put("signature", mapOf("signerName" to signature.signerName.trim(), "imageDataUrl" to signature.imageDataUrl))
        }
    }
}
