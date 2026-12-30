package com.artaproducciones.ops.ui.modules

import com.artaproducciones.ops.data.api.AdminEventRef
import com.artaproducciones.ops.data.api.AdminPaymentDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate

/** Administración (30-12-2026): sumas, validación, lo que se manda y los Excel. */
class AdministracionTest {
    private val today = LocalDate.of(2026, 12, 30)
    private val e1 = AdminEventRef("e1", "Festival")
    private val e2 = AdminEventRef("e2", "Boleros")
    private val rows = listOf(
        AdminPaymentDto("a", source = "ORDEN", event = e1, amount = 0.1),
        AdminPaymentDto("b", source = "ADDENDUM", event = e1, amount = 0.2),
        AdminPaymentDto("c", source = "ORDEN", event = e2, amount = 500.0),
        AdminPaymentDto("d", source = "MANUAL", event = e1, amount = 40.0, deliveredAt = "2026-12-03T18:00:00.000Z", cashBox = "BARRA"),
        AdminPaymentDto("f", source = "MANUAL", amount = 7.0),
    )

    @Test
    fun moneyAddsUpWithoutLosingCents() {
        assertEquals(0.3, Administracion.sum(rows.take(2)), 0.0)
        assertEquals(4, Administracion.owed(rows).size)
        assertEquals(40.0, Administracion.sum(Administracion.delivered(rows)), 0.0)
    }

    @Test
    fun eachEventOwesItsOrdersAndItsAddendums() {
        val totals = Administracion.byEvent(rows)
        assertEquals(listOf("e2", "e1"), totals.map { it.id })
        assertEquals(0.3, totals[1].owed, 0.0)
        assertEquals(0.2, totals[1].adendums, 0.0)
        assertEquals(40.0, totals[1].delivered, 0.0)
    }

    @Test
    fun deliveringNeedsTheBoxAndWhoHandedItOver() {
        val form = Administracion.Form(owedTo = "Audio Pro")
        assertFalse(Administracion.validate(form, fromEvent = true).any)
        val delivered = Administracion.validate(form.copy(delivered = true), fromEvent = true)
        assertNotNull(delivered.cashBox)
        assertNotNull(delivered.deliveredBy)
        assertNotNull(Administracion.validate(form, fromEvent = false).concept)
        assertNotNull(Administracion.validate(form, fromEvent = false).amount)
        assertNotNull(Administracion.validate(form.copy(owedTo = " "), fromEvent = true).owedTo)
    }

    @Test
    fun anEventPaymentOnlySendsItsControlAndAManualOneEverything() {
        val form = Administracion.Form("e1", "Vallas", "9,200.50", " Estructuras ", "VENTA", true, " Ana ", today)
        val control = mapOf("cashBox" to "VENTA", "owedTo" to "Estructuras", "deliveredBy" to "Ana", "deliveredAt" to "2026-12-30")
        assertEquals(control, Administracion.requestBody(form, fromEvent = true, entity = "ARTA"))
        assertEquals(
            control + mapOf("entity" to "ARTA", "eventId" to "e1", "concept" to "Vallas", "amount" to 9200.5),
            Administracion.requestBody(form, fromEvent = false, entity = "ARTA"),
        )
        // Quitar la entrega la borra en el API: viaja como null, no se omite.
        val undone = Administracion.requestBody(form.copy(delivered = false), fromEvent = true, entity = "ARTA")
        assertEquals(setOf("cashBox", "owedTo", "deliveredBy", "deliveredAt"), undone.keys)
        assertNull(undone["deliveredAt"])
    }

    @Test
    fun editingStartsFromWhatIsSaved() {
        val form = Administracion.formOf(rows[3], null, "Paula", today)
        assertEquals("40", form.amount)
        assertEquals(LocalDate.of(2026, 12, 3), form.deliveredAt)
        assertEquals(Administracion.Form(eventId = "e2", deliveredBy = "Paula", deliveredAt = today), Administracion.formOf(null, "e2", "Paula", today))
    }

    @Test
    fun periodsAndSections() {
        assertEquals(LocalDate.of(2026, 11, 1) to LocalDate.of(2026, 11, 30), Administracion.rangeOf(Administracion.Period.PREVIOUS, today))
        assertEquals(LocalDate.of(2026, 12, 1) to today, Administracion.rangeOf(Administracion.Period.MONTH, today))
        assertEquals(Administracion.Section.EXCEL, Administracion.Section.of("excel"))
        assertEquals(Administracion.Section.PAYMENTS, Administracion.Section.of("otra"))
    }

    @Test
    fun onlyExcelUpToTenMegabytes() {
        assertNull(Administracion.excelProblem("Caja.XLSX", 1000))
        assertNotNull(Administracion.excelProblem("caja.xls", 1000))
        assertNotNull(Administracion.excelProblem("caja.xlsx", Administracion.EXCEL_MAX_BYTES + 1))
        assertEquals("1 kB", Administracion.sizeLabel(10))
        assertEquals("2.5 MB", Administracion.sizeLabel(2_621_440))
    }
}
