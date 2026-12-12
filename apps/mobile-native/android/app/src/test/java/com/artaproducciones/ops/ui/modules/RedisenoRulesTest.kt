package com.artaproducciones.ops.ui.modules

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Home
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.luminance
import com.artaproducciones.ops.data.api.EventCounts
import com.artaproducciones.ops.data.api.EventSummaryDto
import com.artaproducciones.ops.data.api.NotificationDto
import com.artaproducciones.ops.data.api.OverviewEventDto
import com.artaproducciones.ops.data.api.PersonRef
import com.artaproducciones.ops.data.api.TaskDto
import com.artaproducciones.ops.data.api.UserDto
import com.artaproducciones.ops.ui.more.WebModule
import com.artaproducciones.ops.ui.more.inicioLauncherFor
import com.artaproducciones.ops.ui.more.isInTabBar
import com.artaproducciones.ops.ui.more.moduleColor
import com.artaproducciones.ops.ui.notifications.noticeSeeLink
import com.artaproducciones.ops.ui.notifications.noticeTint
import com.artaproducciones.ops.ui.notifications.noticeVerb
import com.artaproducciones.ops.ui.theme.TagTone
import com.artaproducciones.ops.ui.theme.asTextOn
import com.artaproducciones.ops.ui.theme.solid
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import com.artaproducciones.ops.ui.common.ArtaZone
import java.time.Instant
import java.time.LocalDate

/**
 * Las reglas nuevas del rediseño de Android (maqueta aprobada 05-12-2026): etiquetas de estado de las tareas, «Formatos 3 de
 * 8», rótulos de Inicio, módulos que no se repiten en la barra y contraste de los colores de módulo.
 */
class RedisenoRulesTest {
    private fun contrast(a: Color, b: Color): Double {
        val x = a.luminance() + 0.05
        val y = b.luminance() + 0.05
        return maxOf(x, y) / minOf(x, y)
    }

    // ─── Tareas: el estado en palabras ──────────────────────────────────────

    private val due = "2026-12-04T18:00:00.000Z"
    private val dueDay = dueDate(due)!!
    private val someone = listOf(PersonRef(id = "p1", fullName = "Lucía Méndez"))

    @Test
    fun aTaskDueTodayCarriesARedTagWithItsHour() {
        // 10:00 en México del mismo día: la hora (12:00) todavía no llega.
        val antes = Instant.parse("2026-12-04T16:00:00Z")
        val line = taskLine(TaskDto(id = "t", title = "Rider", dueAt = due, assignees = someone), dueDay, canReview = false, now = antes)
        val (text, tone) = line.tags.first()
        assertEquals(TagTone.Late, tone)
        assertEquals("Vence hoy 12:00", text)
    }

    /** R6, defecto 9: una tarea de hoy cuya hora ya pasó se dice vencida, no «Vence hoy». */
    @Test
    fun aTaskDueTodayWhoseHourPassedIsVencida() {
        val despues = Instant.parse("2026-12-04T19:45:00Z") // 13:45 en México
        val t = TaskDto(id = "t", title = "Rider", dueAt = due, assignees = someone)
        assertEquals("Venció hoy 12:00", taskLine(t, dueDay, canReview = false, now = despues).tags.first().first)
        assertEquals(DueBucket.OVERDUE, t.bucket(dueDay, ArtaZone, despues))
        assertEquals("Venció hoy", dueLabel(due, dueDay, despues))
        assertEquals("Vence hoy", dueLabel(due, dueDay, Instant.parse("2026-12-04T16:00:00Z")))
    }

    @Test
    fun aDeliveredTaskIsEntregadaAndTheDateGoesPlain() {
        val t = TaskDto(id = "t", title = "Plano", status = "PENDING_APPROVAL", dueAt = "2026-12-05", assignees = someone, event = null)
        val mine = taskLine(t, LocalDate.of(2026, 12, 1), canReview = false)
        assertEquals("Entregada · espera visto bueno" to TagTone.Warn, mine.tags.first())
        assertTrue(mine.plain, mine.plain.startsWith("sáb 5 dic"))
        // Quien la aprueba ve «Por aprobar».
        assertEquals("Por aprobar", taskLine(t, LocalDate.of(2026, 12, 1), canReview = true).tags.first().first)
    }

    @Test
    fun tomorrowAndLaterShareOneDateFormat() {
        val tomorrow = TaskDto(id = "t", title = "Cotizar", dueAt = due, assignees = someone)
        val line = taskLine(tomorrow, dueDay.minusDays(1), canReview = false)
        // «vie 4 dic 2026 · 18:00»: día abreviado + fecha con año (Adam, 12-12-2026) + hora, igual que «sáb 5 dic 2026»; ya no «Vence mañana».
        val (text, tone) = line.tags.first()
        assertEquals(TagTone.Neutral, tone)
        assertTrue(text, Regex("[a-zé]{3} [0-9]{1,2} [a-z]{3} [0-9]{4} · [0-9]{2}:[0-9]{2}").matches(text))
        assertFalse(text.contains("mañana"))
    }

    @Test
    fun anOpenFutureTaskHasAGreyDateTagAndItsEvent() {
        val t = TaskDto(id = "t", title = "Cotizar", dueAt = "2026-12-08", assignees = someone, event = com.artaproducciones.ops.data.api.TaskEventRef(id = "e", name = "Festival Sabores del Valle"))
        val line = taskLine(t, LocalDate.of(2026, 12, 4), canReview = false)
        assertEquals("mar 8 dic 2026" to TagTone.Neutral, line.tags.first())
        assertEquals("Festival Sabores del Valle", line.plain)
    }

    @Test
    fun anOverdueTaskSaysSoInRed() {
        val t = TaskDto(id = "t", title = "Sala de prensa", dueAt = "2026-12-03", assignees = someone)
        assertEquals("Venció ayer" to TagTone.Late, taskLine(t, LocalDate.of(2026, 12, 4), false).tags.first())
        assertEquals("Venció hace 3 días" to TagTone.Late, taskLine(t, LocalDate.of(2026, 12, 6), false).tags.first())
    }

    @Test
    fun todayIsCalledHoyNotParaHoy() {
        assertEquals("Hoy", taskBucketLabel(DueBucket.TODAY))
        assertEquals("Próximos 7 días", taskBucketLabel(DueBucket.WEEK))
    }

    // ─── Eventos: póster, formatos y fecha en una línea ─────────────────────

    @Test
    fun formatsReadThreeOfEightFromTheOverview() {
        val o = OverviewEventDto(id = "e", name = "Noche de Boleros", avgProgress = 38.0, checklistCount = 8, todoChecklists = 4, reviewChecklists = 1)
        val info = formatsOf(o, null)
        assertEquals("Formatos 3 de 8", info.label)
        assertTrue(info.hasBar)
        assertEquals(3f / 8f, info.fraction, 0.0001f)
    }

    /** El API ya manda los formatos listos: «Formatos 3 de 8» aunque `todoChecklists` no venga. */
    @Test
    fun formatsUseTheDoneCountFromTheApiWhenPresent() {
        val o = OverviewEventDto(id = "e", name = "Noche de Boleros", avgProgress = 38.0, checklistCount = 8, checklistsDone = 3)
        val info = formatsOf(o, null)
        assertEquals("Formatos 3 de 8", info.label)
        assertEquals(3f / 8f, info.fraction, 0.0001f)
    }

    @Test
    fun noFormatsSaysSoAndDrawsNoBar() {
        val none = formatsOf(OverviewEventDto(id = "e", name = "Rueda de prensa"), EventSummaryDto(id = "e", counts = EventCounts(checklists = 0)))
        assertEquals("Sin formatos todavía", none.label)
        assertFalse(none.hasBar)
    }

    @Test
    fun anOlderApiFallsBackToThePercent() {
        val info = formatsOf(OverviewEventDto(id = "e", name = "X", avgProgress = 38.0), null)
        assertEquals("Formatos 38 %", info.label)
    }

    @Test
    fun theEventStampIsOneLine() {
        // Mediodía UTC: el mismo día en cualquier zona; la hora depende de la zona y no se compara.
        val stamp = eventStamp("2026-12-09T12:00:00.000Z", null, LocalDate.of(2026, 12, 4))
        assertEquals("mié 9 dic 2026", stamp.substringBefore(" · "))
        // El año va siempre (Adam, 12-12-2026) y el de otro año no cambia nada; de varios días, cada extremo trae el suyo si cruza de año.
        assertEquals("13 – 14 dic 2026", eventStamp("2026-12-13T12:00:00.000Z", "2026-12-14T12:00:00.000Z", LocalDate.of(2026, 12, 4)).substringBefore(" · "))
        assertEquals("30 nov – 2 dic 2026", eventStamp("2026-11-30T12:00:00.000Z", "2026-12-02T12:00:00.000Z", LocalDate.of(2026, 12, 4)).substringBefore(" · "))
        assertEquals("30 dic 2026 – 2 ene 2027", eventStamp("2026-12-30T12:00:00.000Z", "2027-01-02T12:00:00.000Z", LocalDate.of(2026, 12, 4)).substringBefore(" · "))
        assertEquals("Sin fecha", eventStamp(null, null))
    }

    @Test
    fun theLeadLabelCountsDays() {
        val start = "2026-12-09T12:00:00.000Z"
        assertEquals("Sigue · en 5 días", eventLeadLabel(start, null, LocalDate.of(2026, 12, 4)))
        assertEquals("Sigue · mañana", eventLeadLabel(start, null, LocalDate.of(2026, 12, 8)))
        assertEquals("Sigue · hoy", eventLeadLabel(start, null, LocalDate.of(2026, 12, 9)))
    }

    // ─── Inicio ─────────────────────────────────────────────────────────────

    @Test
    fun inicioCountsWhatWaits() {
        assertEquals("Todo al día", waitingText(0))
        assertEquals("1 cosa espera tu decisión", waitingText(1))
        assertEquals("3 cosas esperan tu decisión", waitingText(3))
    }

    @Test
    fun whoIsFirstNameAndInitial() {
        assertEquals("Mateo R.", shortWho("Mateo Ríos Calderón"))
        assertEquals("Valeria", shortWho("Valeria"))
        assertNull(shortWho("  "))
        assertNull(shortWho(null))
    }

    @Test
    fun theLauncherNeverRepeatsTheTabBar() {
        val boss = UserDto(id = "u", roleKey = "dir_general", entities = listOf("ARTA", "EXPLANADA"))
        val tiles = inicioLauncherFor(boss, "ARTA")
        assertTrue(tiles.isNotEmpty())
        tiles.forEach { assertFalse(it.path, isInTabBar(it)) }
        val paths = tiles.map { it.path.substringBefore('?') }
        assertFalse("/chat" in paths)
        assertFalse("/tasks" in paths)
        assertFalse("/events" in paths)
        assertFalse("/dashboard" in paths)
        // Minuta 09-12-2026: las OC viven dentro de cada evento, ya no en el menú.
        assertFalse("/purchase-orders" in paths)
    }

    @Test
    fun tabBarModulesAreRecognised() {
        fun m(path: String) = WebModule(path, "x", "Hoy", Icons.Outlined.Home, false)
        listOf("/dashboard", "/chat", "/tasks", "/events?scope=active", "/events?scope=past", "/events/new").forEach { assertTrue(it, isInTabBar(m(it))) }
        listOf("/calendar", "/finanzas", "/purchase-orders", "/ubicacion").forEach { assertFalse(it, isInTabBar(m(it))) }
    }

    // ─── Avisos ─────────────────────────────────────────────────────────────

    private fun notice(type: String, link: String?) = NotificationDto(id = "n", type = type, title = "t", linkUrl = link, createdAt = "2026-12-04T10:00:00.000Z")

    @Test
    fun noticesUseTheVerbsOfTheMockup() {
        assertEquals("Autorizar", noticeVerb(notice("po.requested", "/purchase-orders?po=1")))
        assertEquals("Aprobar", noticeVerb(notice("advance.requested", "/advances?advance=1")))
        assertEquals("Abrir tarea", noticeVerb(notice("task.assigned", "/tasks?task=9")))
        assertEquals("Pagar", noticeVerb(notice("po.to_pay", "/purchase-orders?po=1")))
        // Lo ya leído o sin liga no lleva botón principal.
        assertNull(noticeVerb(notice("po.requested", "/purchase-orders?po=1").copy(readAt = "2026-12-04T11:00:00.000Z")))
        assertNull(noticeVerb(notice("chat.message", null)))
    }

    @Test
    fun payAndAuthorizeNoticesAlsoOfferSee() {
        // R7, defecto 15: «Pagar» y «Autorizar» llevan «Ver» como en Inicio: la orden completa en su página.
        val pagar = noticeSeeLink(notice("po.to_pay", "/purchase-orders?po=7"))
        assertEquals(com.artaproducciones.ops.ui.DeepLink.Web("/purchase-orders/7", "Orden de compra"), pagar)
        assertNotNull(noticeSeeLink(notice("po.requested", "/purchase-orders?po=7")))
        // Un aviso sin verbo (ya leído) o de otro módulo no inventa un «Ver».
        assertNull(noticeSeeLink(notice("po.to_pay", "/purchase-orders?po=7").copy(readAt = "2026-12-04T11:00:00.000Z")))
        assertNull(noticeSeeLink(notice("chat.message", null)))
    }

    @Test
    fun noticesTakeTheColorOfTheirModule() {
        assertEquals(moduleColor("/purchase-orders"), noticeTint("po.requested"))
        // R12 (igual que iOS, ronda 13): los anticipos llevan su propio verde bosque; finanzas y lo pagado siguen en el de Finanzas.
        assertEquals(moduleColor("/advances"), noticeTint("advance.requested"))
        assertNotEquals(moduleColor("/finanzas"), noticeTint("advance.requested"))
        assertEquals(moduleColor("/finanzas"), noticeTint("finance.paid"))
        assertEquals(Color(0xFF157548), moduleColor("/advances"))
        assertEquals(moduleColor("/tasks"), noticeTint("task.assigned"))
        assertEquals(moduleColor("/chat"), noticeTint("chat.mention"))
        assertEquals(moduleColor("/events"), noticeTint("event.updated"))
        assertNotEquals(moduleColor("/tasks"), noticeTint("po.requested"))
    }

    @Test
    fun templatesTakeTheIosPetroleumAndKeepTheWhiteIconReadable() {
        // Adam, 12-12-2026 (igual que iOS R14): Plantillas es un petróleo #2F6B7C, ya no el café de Resúmenes.
        assertEquals(Color(0xFF2F6B7C), moduleColor("/checklists"))
        assertNotEquals(moduleColor("/checklists"), moduleColor("/digests"))
        assertTrue(contrast(Color.White, moduleColor("/checklists")) >= 4.5)
    }

    // ─── Contraste (texto ≥ 4.5:1) ──────────────────────────────────────────

    private val moduleRoutes = listOf("/dashboard", "/events", "/tasks", "/chat", "/purchase-orders", "/finanzas", "/calendar", "/ubicacion", "/folders", "/campaigns", "/ticketing")

    @Test
    fun moduleColorsAsButtonsKeepWhiteTextReadable() {
        moduleRoutes.forEach { route ->
            val c = moduleColor(route).solid()
            assertTrue("$route sólido ${contrast(Color.White, c)}", contrast(Color.White, c) >= 4.5)
        }
    }

    @Test
    fun hospedajeYCarpetasTienenSuPropioColorYElIconoBlancoSeLee() {
        // R9 (igual que iOS): Hospedaje café y Carpetas dorado, ya no confundibles con Boletera / Sitio web / Seguridad.
        assertEquals(Color(0xFF8B5E3C), moduleColor("/hospitality"))
        assertEquals(Color(0xFF9A7B00), moduleColor("/folders"))
        listOf("/hospitality", "/folders").forEach { route ->
            // El ícono blanco del mosaico de «Todo» (28 dp) pide 3:1 como mínimo.
            assertTrue("$route ícono ${contrast(Color.White, moduleColor(route))}", contrast(Color.White, moduleColor(route)) >= 3.0)
        }
    }

    @Test
    fun moduleColorsAsTextAreReadableOnPaperAndOnDark() {
        val paper = Color(0xFFF5F5F7)
        val white = Color.White
        val dark = Color(0xFF2A2A2D)
        moduleRoutes.forEach { route ->
            val c = moduleColor(route)
            assertTrue("$route sobre papel", contrast(c.asTextOn(paper), paper) >= 4.5)
            assertTrue("$route sobre blanco", contrast(c.asTextOn(white), white) >= 4.5)
            assertTrue("$route sobre oscuro", contrast(c.asTextOn(dark), dark) >= 4.5)
        }
    }

    @Test
    fun theTagColorsPassContrast() {
        // Mismos valores que ArtaTag en ARTA claro: texto sobre su fondo.
        val pairs = listOf(
            Color(0xFFC62828) to Color(0xFFFDECEA),
            Color(0xFF9A4A00) to Color(0xFFFFF4E5),
            Color(0xFF3C4A5E) to Color(0xFFEEF1F6),
        )
        pairs.forEach { (fg, bg) -> assertTrue("$fg/$bg ${contrast(fg, bg)}", contrast(fg, bg.compositeOver(Color.White)) >= 4.5) }
    }

    @Test
    fun myBubbleIsLightGreenAndKeepsItsTextReadable() {
        val mine = Color(0xFFD8F5EA)
        assertTrue(contrast(Color(0xFF1D1D1F), mine) >= 4.5)
        assertTrue(contrast(Color(0xFF3F4A45), mine) >= 4.5)
    }

    // ─── Ronda 5 ────────────────────────────────────────────────────────────

    @Test
    fun placesAreShortPlaceAndCity() {
        val e = EventSummaryDto(id = "e", venue = "Foro Jardín Quetzal", city = "San Andrés Cholula, Puebla")
        assertEquals("Foro Jardín Quetzal, San Andrés Cholula", eventPlaceText(e))
        // La ciudad de casa (Puebla, aunque venga «Puebla, Puebla») no se repite.
        assertEquals("Explanada Jardines del Alba", eventPlaceText(EventSummaryDto(id = "e", venue = "Explanada Jardines del Alba", city = "Puebla, Puebla")))
    }

    @Test
    fun chatOlderDaysAreDatesWithYear() {
        // Adam, 12-12-2026: ya no «mié» solo para los últimos 7 días; toda fecha de la lista de chats trae día, mes y año.
        val threeDaysAgo = java.time.Instant.now().minus(3, java.time.temporal.ChronoUnit.DAYS).toString()
        val label = com.artaproducciones.ops.ui.common.relativeTime(threeDaysAgo)
        assertTrue(label, Regex("[a-zé]{3},? [0-9]{1,2} [a-z]{3} [0-9]{4}").matches(label))
    }

    @Test
    fun oneIconPerConcept() {
        assertNotEquals(com.artaproducciones.ops.ui.theme.ConceptIcon.Orden, com.artaproducciones.ops.ui.theme.ConceptIcon.Tarea)
        assertNotEquals(com.artaproducciones.ops.ui.theme.ConceptIcon.Anticipo, com.artaproducciones.ops.ui.theme.ConceptIcon.Tarea)
        assertNotEquals(com.artaproducciones.ops.ui.theme.ConceptIcon.Anticipo, com.artaproducciones.ops.ui.theme.ConceptIcon.Orden)
        // Los íconos de línea propios se construyen enteros (24×24).
        assertEquals(24f, com.artaproducciones.ops.ui.theme.ArtaIcons.CalendarLine.defaultWidth.value, 0f)
        assertEquals(24f, com.artaproducciones.ops.ui.theme.ArtaIcons.GridLine.defaultHeight.value, 0f)
    }

    @Test
    fun tilesHaveTwoSizes() {
        assertEquals(40f, com.artaproducciones.ops.ui.theme.ArtaTile.Row.value, 0f)
        assertEquals(56f, com.artaproducciones.ops.ui.theme.ArtaTile.Grid.value, 0f)
    }
}
