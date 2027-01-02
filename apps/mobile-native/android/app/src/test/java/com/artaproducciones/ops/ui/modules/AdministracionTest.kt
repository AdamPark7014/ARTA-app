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
        assertEquals(0.3, Administracion.owedOf("e1", rows)!!, 0.0)
        assertEquals(500.0, Administracion.owedOf("e2", rows)!!, 0.0)
        assertEquals(0.0, Administracion.owedOf("e1", rows.filter { it.id == "d" })!!, 0.0)
        assertNull(Administracion.owedOf("e3", rows))
    }

    /** Adam, 01-01-2027: la entrada enseña todos los eventos, también los que no tienen pagos. */
    @Test
    fun theWallShowsEveryEventCurrentFirst() {
        fun ev(id: String, starts: String?, ends: String? = null, status: String = "ACTIVE") = AdminEventRef(id, "Evento $id", status, starts, ends)
        val wall = Administracion.wall(
            listOf(
                ev("lejos", "2027-03-01T02:00:00.000Z"),
                ev("sinFecha", null),
                ev("e1", "2026-12-20T02:00:00.000Z"),
                // Anoche a las 20:00 de México ya es «hoy» en UTC: cuenta como pasado.
                ev("anoche", "2026-12-30T02:00:00.000Z"),
                ev("hoy", "2026-12-28T18:00:00.000Z", "2026-12-30T18:00:00.000Z"),
                ev("cancelado", "2027-02-01T02:00:00.000Z", status = "CANCELLED"),
            ),
            rows,
            today = today,
        )
        assertEquals(listOf("hoy", "lejos", "sinFecha"), wall.current.map { it.event.id })
        assertEquals(listOf("cancelado", "anoche", "e1"), wall.past.map { it.event.id })
        assertEquals(0.3, wall.past.last().owed!!, 0.0)
        assertNull(wall.current.first().owed)
        assertEquals(listOf("e1"), Administracion.wall(listOf(e1, e2), rows, " FESTI ", today).current.map { it.event.id })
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
        assertEquals(Administracion.Section.EXCEL, Administracion.Section.of("excel", inEvent = false))
        assertEquals(Administracion.Section.EVENTS, Administracion.Section.of("otra", inEvent = false))
        assertEquals(Administracion.Section.EVENTS, Administracion.Section.of("adendums", inEvent = false))
        assertEquals(Administracion.Section.ADENDUMS, Administracion.Section.of("adendums", inEvent = true))
        assertEquals(Administracion.Section.PAYMENTS, Administracion.Section.of("excel", inEvent = true))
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
