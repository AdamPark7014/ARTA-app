package com.artaproducciones.ops.ui.modules

/**
 * Cómo se paga una orden o un addendum (minuta del 14-12-2026, Adam 30-12-2026): efectivo no pide nada, depósito pide el número de
 * cuenta y transferencia pide CLABE, banco y, en una orden, el concepto. Las mismas reglas que la web (`lib/pay-fields.ts`) y el API
 * (`purchase-orders/pay-data.ts`), que es quien manda. Cheque y tarjeta solo se leen en órdenes viejas.
 */
object PayRules {
    enum class Method(val key: String, val label: String) {
        TRANSFER("TRANSFERENCIA", "Transferencia"),
        DEPOSIT("DEPOSITO", "Depósito"),
        CASH("EFECTIVO", "Efectivo"),
    }

    enum class Field { ACCOUNT, BANK, REFERENCE }

    data class Value(
        val method: Method = Method.TRANSFER,
        val account: String = "",
        val bank: String = "",
        val reference: String = "",
    )

    data class Problem(val field: Field, val text: String)

    const val BANK_MAX = 80
    const val REFERENCE_MAX = 40

    private val BANKS = mapOf(
        "002" to "Banamex", "012" to "BBVA", "014" to "Santander", "021" to "HSBC", "030" to "BanBajío", "036" to "Inbursa",
        "042" to "Mifel", "044" to "Scotiabank", "058" to "Banregio", "062" to "Afirme", "072" to "Banorte", "127" to "Banco Azteca",
        "137" to "BanCoppel", "638" to "Nu México", "646" to "STP", "722" to "Mercado Pago",
    )

    fun digits(v: String?): String = v.orEmpty().filter { it in '0'..'9' }

    /** Los tres primeros dígitos de la CLABE dicen el banco: un campo menos que escribir. */
    fun bankOfClabe(v: String): String = BANKS[digits(v).take(3)].orEmpty()

    /** Escribir la cuenta: en transferencia el banco se llena solo, salvo que la persona ya haya puesto otro. */
    fun withAccount(v: Value, raw: String): Value {
        val account = Adendums.normalizeAccountInput(raw)
        if (v.method != Method.TRANSFER) return v.copy(account = account)
        val replace = v.bank.isBlank() || v.bank == bankOfClabe(v.account)
        return v.copy(account = account, bank = if (replace) bankOfClabe(account) else v.bank)
    }

    /** Lo primero que falta. Con carátula bancaria ([hasFile], solo addendum) la cuenta puede ir en la imagen. */
    fun problem(v: Value, needsReference: Boolean, hasFile: Boolean = false): Problem? {
        if (v.method == Method.CASH) return null
        val d = digits(v.account)
        if (hasFile && d.isEmpty()) return null
        if (v.method == Method.DEPOSIT) {
            return if (d.length !in 8..20) Problem(Field.ACCOUNT, "Escribe el número de cuenta") else null
        }
        return when {
            d.length != 18 -> Problem(Field.ACCOUNT, "La CLABE lleva 18 dígitos")
            !Adendums.clabeControlOk(d) -> Problem(Field.ACCOUNT, "Un dígito de la CLABE no cuadra: revísala")
            v.bank.isBlank() -> Problem(Field.BANK, "Escribe el banco")
            needsReference && v.reference.isBlank() -> Problem(Field.REFERENCE, "Escribe el concepto de la transferencia")
            else -> null
        }
    }

    /** Cómo sale el dinero de verdad: en un addendum manda `adendumMethod` (los de antes eran transferencia). */
    fun effective(paymentMethod: String?, adendumMethod: String?): String? =
        if (paymentMethod == "ADENDUM") adendumMethod?.takeIf { it.isNotBlank() } ?: "TRANSFERENCIA" else paymentMethod

    /** «BBVA, 0121 8000 1234 5678 99»; null si no hay cuenta escrita. */
    fun accountLine(bank: String?, account: String?): String? {
        val number = Adendums.groupAccount(account).takeIf { it.isNotEmpty() } ?: return null
        return listOfNotNull(bank?.trim()?.takeIf { it.isNotEmpty() }, number).joinToString(", ")
    }
}
