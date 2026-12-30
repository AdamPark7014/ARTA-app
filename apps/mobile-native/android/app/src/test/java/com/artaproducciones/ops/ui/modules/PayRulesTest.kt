package com.artaproducciones.ops.ui.modules

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Formas de pago y la orden nueva (minuta del 14-12-2026): las mismas reglas que la web y el API. */
class PayRulesTest {
    private val clabe = "002010077777777771"
    private val wire = PayRules.Value(PayRules.Method.TRANSFER, clabe, "Banamex", "Renta de audio")

    @Test
    fun onlyThreeWaysToPay() {
        assertEquals(listOf("Transferencia", "Depósito", "Efectivo"), PayRules.Method.entries.map { it.label })
    }

    @Test
    fun cashAsksForNothing() {
        assertNull(PayRules.problem(PayRules.Value(PayRules.Method.CASH), needsReference = true))
    }

    @Test
    fun aDepositOnlyNeedsTheAccountNumber() {
        val deposit = PayRules.Value(PayRules.Method.DEPOSIT)
        assertEquals("Escribe el número de cuenta", PayRules.problem(deposit, needsReference = true)?.text)
        assertNotNull(PayRules.problem(deposit.copy(account = "1234567"), needsReference = true))
        assertNull(PayRules.problem(deposit.copy(account = "12345678"), needsReference = true))
        assertNotNull(PayRules.problem(deposit.copy(account = "1".repeat(21)), needsReference = true))
    }

    @Test
    fun aTransferNeedsClabeBankAndInAnOrderTheConcept() {
        assertNull(PayRules.problem(wire, needsReference = true))
        assertEquals("La CLABE lleva 18 dígitos", PayRules.problem(wire.copy(account = "0020"), true)?.text)
        assertEquals("Un dígito de la CLABE no cuadra: revísala", PayRules.problem(wire.copy(account = "002010077777777772"), true)?.text)
        assertEquals(PayRules.Field.BANK, PayRules.problem(wire.copy(bank = " "), true)?.field)
        assertEquals(PayRules.Field.REFERENCE, PayRules.problem(wire.copy(reference = ""), true)?.field)
        assertNull(PayRules.problem(wire.copy(reference = ""), needsReference = false))
    }

    @Test
    fun theBankFillsItselfUnlessThePersonWroteAnother() {
        assertEquals("Banamex", PayRules.withAccount(PayRules.Value(), "0020 1007 7777 7777 71").bank)
        assertEquals("Mi banco", PayRules.withAccount(PayRules.Value(bank = "Mi banco"), clabe).bank)
        // Corregir la CLABE por la de otro banco corrige también el banco que se llenó solo.
        assertEquals("BBVA", PayRules.withAccount(PayRules.withAccount(PayRules.Value(), "002"), "012").bank)
    }

    // ─── Orden nueva ────────────────────────────────────────────────────────

    private val order = NewOrder.Form(vendor = " Audio Pro ", amount = "12,500", concept = "Audio principal", pay = wire.copy(reference = ""))
    private val signed = NewOrder.Signature("Mateo Ríos", "data:image/png;base64,AAAA")

    @Test
    fun anOrderIsNotSentWithoutTheSignature() {
        assertEquals("Falta la firma de entregado", NewOrder.validate(order, signed = false).signature)
        assertFalse(NewOrder.validate(order, signed = true).any)
        assertNull(NewOrder.requestBody("e1", order, null))
        assertNull(NewOrder.requestBody("e1", order.copy(amount = "0"), signed))
    }

    @Test
    fun theOrderBodyIsWhatTheApiAsksFor() {
        val body = NewOrder.requestBody("e1", order, signed)!!
        assertEquals("Audio Pro", body["vendorName"])
        assertEquals("audio", body["rubro"])
        assertEquals("TRANSFERENCIA", body["paymentMethod"])
        assertEquals(clabe, body["payAccount"])
        assertEquals("Banamex", body["payBank"])
        // Sin concepto propio, la transferencia lleva el del pago.
        assertEquals("Audio principal", body["payReference"])
        assertEquals(listOf(mapOf("concept" to "Audio principal", "qty" to 1, "unitPrice" to 12500.0)), body["lines"])
        assertEquals(mapOf("signerName" to "Mateo Ríos", "imageDataUrl" to "data:image/png;base64,AAAA"), body["signature"])

        val cash = NewOrder.requestBody("e1", order.copy(pay = order.pay.copy(method = PayRules.Method.CASH)), signed)!!
        assertEquals("EFECTIVO", cash["paymentMethod"])
        assertTrue(listOf("payAccount", "payBank", "payReference").none { it in cash })
        val deposit = NewOrder.requestBody("e1", order.copy(pay = PayRules.Value(PayRules.Method.DEPOSIT, "1234 5678 90")), signed)!!
        assertEquals("1234567890", deposit["payAccount"])
        assertFalse("payReference" in deposit)
    }

    @Test
    fun theCategoryComesFromTheConcept() {
        val expected = mapOf(
            "Transportación" to "transporte", "Hospedaje" to "hospedaje", "Planta de luz" to "planta_luz", "Luces" to "luces",
            "Catering" to "catering", "Publicidad" to "publicidad", "Liquidación de artista" to "artes", "Rider" to "Rider", "Seguridad" to "Varios",
        )
        expected.forEach { (concept, rubro) -> assertEquals(concept, rubro, NewOrder.rubroOf(concept)) }
    }
}
