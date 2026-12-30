package com.artaproducciones.ops.ui.modules

import com.artaproducciones.ops.data.api.EventPoRef
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * «Nuevo addendum» y «A quién le paga la boletera» (Adam, 12-12-2026): las reglas que no son pantalla. Igual que la web
 * (`EventAdendumPanel.tsx`) y el API (`adendumData` de `purchase-orders.controller.ts`).
 */
class AdendumsTest {
    private fun po(
        id: String,
        amount: String?,
        person: String? = null,
        vendor: String? = null,
        status: String = "PENDING_AUTH",
    ) = EventPoRef(id = id, status = status, amount = amount, vendorName = vendor, paymentMethod = "ADENDUM", adendumPerson = person)

    private val validForm = Adendums.Form(
        person = "  María Fernanda López ",
        amount = "7,500.50",
        concept = "  Renta de planta de luz del foro ",
        pay = PayRules.Value(PayRules.Method.TRANSFER, account = "0020 1007 7777 7777 71", bank = "Banamex"),
    )

    // ─── Monto ──────────────────────────────────────────────────────────────

    @Test
    fun theAmountIsReadTheMexicanWay() {
        assertEquals(1234.0, Adendums.parseAmount("1234")!!, 0.0)
        assertEquals(1234.5, Adendums.parseAmount("1,234.50")!!, 0.0)
        assertEquals(1234.5, Adendums.parseAmount("$ 1 234.5")!!, 0.0)
        assertEquals(1234567.89, Adendums.parseAmount("1,234,567.89")!!, 0.0)
        // La coma suelta con una o dos cifras detrás es decimal; con tres es de millares.
        assertEquals(1234.5, Adendums.parseAmount("1234,5")!!, 0.0)
        assertEquals(1.5, Adendums.parseAmount("1,5")!!, 0.0)
        assertEquals(1234.0, Adendums.parseAmount("1,234")!!, 0.0)
        assertEquals(0.5, Adendums.parseAmount(".5")!!, 0.0)
    }

    @Test
    fun theAmountRoundsToCentsAndRejectsWhatIsNotMoney() {
        assertEquals(12.35, Adendums.parseAmount("12.345")!!, 0.0)
        assertNull(Adendums.parseAmount(""))
        assertNull(Adendums.parseAmount("   "))
        assertNull(Adendums.parseAmount("abc"))
        assertNull(Adendums.parseAmount("."))
        assertNull(Adendums.parseAmount("1.2.3"))
        assertNull(Adendums.parseAmount("1,234.5,6"))
        assertNull(Adendums.parseAmount("0"))
        assertNull(Adendums.parseAmount("0.00"))
        // Redondea a cero centavos: tampoco es un monto.
        assertNull(Adendums.parseAmount("0.004"))
        assertNull(Adendums.parseAmount("-5"))
        assertNull(Adendums.parseAmount("1000000000"))
        assertEquals(999_999_999.99, Adendums.parseAmount("999,999,999.99")!!, 0.0)
    }

    // ─── Formulario ─────────────────────────────────────────────────────────

    @Test
    fun anEmptyFormCannotBeSentAndNamesEveryMissingField() {
        val empty = Adendums.Form()
        assertFalse(Adendums.canSend(empty))
        val problems = Adendums.validate(empty)
        assertEquals("Escribe a quién se le paga", problems.person)
        assertEquals("Escribe el monto", problems.amount)
        assertEquals("Escribe por qué se le paga", problems.concept)
        assertEquals("La CLABE lleva 18 dígitos", problems.pay?.text)
    }

    @Test
    fun whileTypingTheEmptyFieldsStayQuiet() {
        val problems = Adendums.validate(Adendums.Form(person = "Al"), showEmpty = false)
        assertEquals("Escribe el nombre completo (mínimo 3 letras)", problems.person)
        assertNull(problems.amount)
        assertNull(problems.concept)
        assertNull(problems.pay)
        assertFalse(Adendums.validate(Adendums.Form(), showEmpty = false).any)
    }

    @Test
    fun thePersonNeedsThreeLettersAndTheAmountMoreThanZero() {
        assertNotNull(Adendums.validate(validForm.copy(person = "  Al ")).person)
        assertNull(Adendums.validate(validForm.copy(person = "Ana")).person)
        assertEquals("El monto debe ser mayor a cero", Adendums.validate(validForm.copy(amount = "0")).amount)
        assertEquals("El monto debe ser mayor a cero", Adendums.validate(validForm.copy(amount = "mil")).amount)
        assertTrue(Adendums.canSend(validForm))
        assertFalse(Adendums.canSend(validForm.copy(concept = "   ")))
        assertFalse(Adendums.canSend(validForm.copy(pay = PayRules.Value())))
        // Con la carátula bancaria la cuenta puede ir en la imagen; en efectivo no hace falta.
        assertTrue(Adendums.canSend(validForm.copy(pay = PayRules.Value(), hasFile = true)))
        assertTrue(Adendums.canSend(validForm.copy(pay = PayRules.Value(PayRules.Method.CASH))))
    }

    // ─── Cuenta ─────────────────────────────────────────────────────────────

    @Test
    fun theAccountReadsInBlocksOfFour() {
        assertEquals("0121 8000 1234 5678 90", Adendums.groupAccount("012180001234567890"))
        assertEquals("0121 8000 1234 5678 90", Adendums.groupAccount("0121 8000 1234 5678 90"))
        assertEquals("1234 5678 90", Adendums.groupAccount("1234567890"))
        // Corta (menos de 10 dígitos) o con letras: se respeta como se escribió.
        assertEquals("12345", Adendums.groupAccount("12345"))
        assertEquals("BBVA 1234567890", Adendums.groupAccount(" BBVA 1234567890 "))
        assertEquals("", Adendums.groupAccount(null))
        assertEquals("", Adendums.groupAccount("   "))
    }

    @Test
    fun theAccountIsSavedWithoutTheViewGroups() {
        assertEquals("012180001234567890", Adendums.normalizeAccountInput("0121 8000 1234 5678 90"))
        assertEquals("ab 12", Adendums.normalizeAccountInput("ab 12"))
        assertEquals(Adendums.ACCOUNT_MAX, Adendums.normalizeAccountInput("1".repeat(200)).length)
    }

    @Test
    fun theCursorFollowsTheGroupsOfFour() {
        assertEquals(0, Adendums.groupedOffset(0))
        assertEquals(1, Adendums.groupedOffset(1))
        assertEquals(4, Adendums.groupedOffset(4))
        assertEquals(6, Adendums.groupedOffset(5))
        assertEquals(9, Adendums.groupedOffset(8))
        assertEquals(11, Adendums.groupedOffset(9))
        assertEquals(4, Adendums.rawOffset(4))
        assertEquals(4, Adendums.rawOffset(5))
        assertEquals(5, Adendums.rawOffset(6))
        assertEquals(8, Adendums.rawOffset(9))
        for (raw in 0..18) assertEquals(raw, Adendums.rawOffset(Adendums.groupedOffset(raw)))
        // El texto con espacios mide lo que dice el mapa: 18 dígitos → 18 + 4 espacios.
        assertEquals(22, Adendums.groupedOffset(18))
    }

    @Test
    fun theClabeControlDigitCatchesTypos() {
        // El ejemplo clásico de una CLABE de Banamex.
        assertTrue(Adendums.clabeControlOk("002010077777777771"))
        assertFalse(Adendums.clabeControlOk("002010077777777772"))
        assertFalse(Adendums.clabeControlOk("00201007777777777"))
        assertFalse(Adendums.clabeControlOk("00201007777777777A"))
    }

    // ─── Cuerpo del pedido ──────────────────────────────────────────────────

    @Test
    fun theRequestBodyIsExactlyWhatTheApiAsksFor() {
        val body = Adendums.requestBody("ev1", validForm)
        assertEquals(
            mapOf(
                "eventId" to "ev1",
                "rubro" to "artes",
                "paymentMethod" to "ADENDUM",
                "payeeType" to "OTRO",
                "vendorName" to "María Fernanda López",
                "adendumPerson" to "María Fernanda López",
                "adendumMethod" to "TRANSFERENCIA",
                "adendumAccount" to "002010077777777771",
                "payBank" to "Banamex",
                "description" to "Renta de planta de luz del foro",
                "withIva" to false,
                "lines" to listOf(mapOf("concept" to "Renta de planta de luz del foro", "qty" to 1, "unitPrice" to 7500.5)),
            ),
            body,
        )
        // En efectivo no viaja ninguna cuenta, aunque se haya escrito antes de cambiar la forma de pago.
        val cash = Adendums.requestBody("ev1", validForm.copy(pay = validForm.pay.copy(method = PayRules.Method.CASH)))!!
        assertEquals("EFECTIVO", cash["adendumMethod"])
        assertFalse(cash.containsKey("adendumAccount"))
        assertFalse(cash.containsKey("payBank"))
        // Sin carta no viajan las llaves del archivo (el API las guardaría como cadena vacía).
        assertFalse(body!!.containsKey("adendumFileUrl"))
        assertFalse(body.containsKey("adendumFileName"))
    }

    @Test
    fun theLetterRidesWithItsUrlAndName() {
        val body = Adendums.requestBody("ev1", validForm, fileUrl = " /uploads/abc123.pdf ", fileName = "carta firmada.pdf\n")!!
        assertEquals("/uploads/abc123.pdf", body["adendumFileUrl"])
        assertEquals("carta firmada.pdf", body["adendumFileName"])
        assertTrue(Regex("^/uploads/[\\w./-]+$").matches(body["adendumFileUrl"] as String))
        // Una URL sin nombre manda solo la URL; un nombre sin URL no manda nada.
        assertFalse(Adendums.requestBody("ev1", validForm, fileUrl = "/uploads/x.png", fileName = null)!!.containsKey("adendumFileName"))
        assertFalse(Adendums.requestBody("ev1", validForm, fileUrl = null, fileName = "carta.pdf")!!.containsKey("adendumFileName"))
        assertFalse(Adendums.requestBody("ev1", validForm, fileUrl = "  ", fileName = "carta.pdf")!!.containsKey("adendumFileUrl"))
    }

    @Test
    fun anInvalidFormBuildsNoRequestAndTheLimitsMatchTheApi() {
        assertNull(Adendums.requestBody("ev1", validForm.copy(amount = "0")))
        assertNull(Adendums.requestBody("ev1", Adendums.Form()))
        val long = Adendums.requestBody("ev1", validForm.copy(person = "x".repeat(300)), fileUrl = "/uploads/a.pdf", fileName = "y".repeat(500))!!
        assertEquals(Adendums.PERSON_MAX, (long["adendumPerson"] as String).length)
        assertEquals(Adendums.FILE_NAME_MAX, (long["adendumFileName"] as String).length)
        assertEquals(40L * 1024 * 1024, Adendums.FILE_MAX_BYTES)
    }

    // ─── Resumen «A quién le paga la boletera» ──────────────────────────────

    @Test
    fun theSummaryAddsUpPerPersonBiggestFirst() {
        val summary = Adendums.summarize(
            listOf(
                po("1", "1000", person = "Laura Díaz"),
                po("2", "2500.50", person = "Pedro Soto"),
                po("3", "500", person = " Laura Díaz "),
                po("4", "300", vendor = "Planta de luz SA"),
            ),
        )
        assertEquals(listOf("Pedro Soto", "Laura Díaz", "Planta de luz SA"), summary.people.map { it.name })
        assertEquals(listOf(250_050L, 150_000L, 30_000L), summary.people.map { it.cents })
        assertEquals(listOf(1, 2, 1), summary.people.map { it.count })
        assertEquals(4300.5, summary.total, 0.0)
        assertEquals(430_050L, summary.totalCents)
    }

    @Test
    fun rejectedAndCancelledOrdersDoNotCount() {
        val summary = Adendums.summarize(
            listOf(
                po("1", "1000", person = "Laura Díaz", status = "AUTHORIZED"),
                po("2", "9000", person = "Laura Díaz", status = "REJECTED"),
                po("3", "8000", person = "Pedro Soto", status = "CANCELLED"),
                po("4", "200", person = "Ana Ruiz", status = "PAID"),
                po("5", "50", person = "Beto Luna", status = "PENDING_AUTH"),
            ),
        )
        assertEquals(listOf("Laura Díaz", "Ana Ruiz", "Beto Luna"), summary.people.map { it.name })
        assertEquals(1250.0, summary.total, 0.0)
        assertFalse(Adendums.countsForSettlement("REJECTED"))
        assertFalse(Adendums.countsForSettlement("CANCELLED"))
        assertTrue(Adendums.countsForSettlement("DRAFT"))
        assertTrue(Adendums.countsForSettlement("PAID"))
    }

    @Test
    fun theBarsAreProportionalToTheBiggest() {
        val summary = Adendums.summarize(listOf(po("1", "4000", person = "Ana Ruiz"), po("2", "1000", person = "Beto Luna"), po("3", "2000", person = "Carla Paz")))
        assertEquals(listOf(1f, 0.5f, 0.25f), summary.people.map { it.share })
        // Un solo renglón llena la barra; lo ilegible o en cero no la dibuja.
        assertEquals(1f, Adendums.summarize(listOf(po("1", "750", person = "Ana Ruiz"))).people.single().share, 0f)
        assertEquals(0f, Adendums.summarize(listOf(po("1", null, person = "Ana Ruiz"))).people.single().share, 0f)
    }

    @Test
    fun theSummaryIsExactToTheCentAndNamesWhoHasNoName() {
        val summary = Adendums.summarize(listOf(po("1", "0.10", person = "Ana Ruiz"), po("2", "0.20", person = "Ana Ruiz"), po("3", "12", person = "  "), po("4", "oops", person = "Beto Luna")))
        val ana = summary.people.first { it.name == "Ana Ruiz" }
        assertEquals(30L, ana.cents)
        assertEquals(0.30, ana.amount, 0.0)
        assertEquals("Sin nombre", summary.people.first().name)
        assertEquals(0L, summary.people.first { it.name == "Beto Luna" }.cents)
        assertEquals(1230L, summary.totalCents)
        assertEquals("Sin nombre", Adendums.payeeOf(po("9", "1")))
        assertEquals("Planta SA", Adendums.payeeOf(po("9", "1", vendor = " Planta SA ")))
        assertEquals("Ana Ruiz", Adendums.payeeOf(po("9", "1", person = "Ana Ruiz", vendor = "Otra")))
    }

    @Test
    fun withNothingToAddThereIsNoSummary() {
        val none = Adendums.summarize(emptyList())
        assertTrue(none.people.isEmpty())
        assertEquals(0L, none.totalCents)
        assertTrue(Adendums.summarize(listOf(po("1", "100", person = "Ana Ruiz", status = "REJECTED"))).people.isEmpty())
    }

    @Test
    fun equalAmountsKeepAStableOrderByName() {
        val summary = Adendums.summarize(listOf(po("1", "100", person = "Zoe Vega"), po("2", "100", person = "ana Ruiz"), po("3", "100", person = "Beto Luna")))
        assertEquals(listOf("ana Ruiz", "Beto Luna", "Zoe Vega"), summary.people.map { it.name })
    }
}
