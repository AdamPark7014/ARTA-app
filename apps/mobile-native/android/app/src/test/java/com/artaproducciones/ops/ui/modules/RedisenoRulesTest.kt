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
import com.artaproducciones.ops.ui.notifications.noticeTint
import com.artaproducciones.ops.ui.notifications.noticeVerb
import com.artaproducciones.ops.ui.theme.TagTone
import com.artaproducciones.ops.ui.theme.asTextOn
import com.artaproducciones.ops.ui.theme.solid
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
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
        val line = taskLine(TaskDto(id = "t", title = "Rider", dueAt = due, assignees = someone), dueDay, canReview = false)
        val (text, tone) = line.tags.first()
        assertEquals(TagTone.Late, tone)
        assertTrue(text, Regex("Vence hoy \\d\\d:\\d\\d").matches(text))
    }

    @Test
    fun aDeliveredTaskSaysItWaitsForApprovalAndTheDateGoesPlain() {
        val t = TaskDto(id = "t", title = "Plano", status = "PENDING_APPROVAL", dueAt = "2026-12-05", assignees = someone, event = null)
        val mine = taskLine(t, LocalDate.of(2026, 12, 1), canReview = false)
        assertEquals("Entregada · espera visto bueno" to TagTone.Warn, mine.tags.first())
        assertTrue(mine.plain, mine.plain.startsWith("sáb 5 dic"))
        assertEquals("Entregada · espera tu visto bueno", taskLine(t, LocalDate.of(2026, 12, 1), canReview = true).tags.first().first)
    }

    @Test
    fun anOpenFutureTaskHasAGreyDateTagAndItsEvent() {
        val t = TaskDto(id = "t", title = "Cotizar", dueAt = "2026-12-08", assignees = someone, event = com.artaproducciones.ops.data.api.TaskEventRef(id = "e", name = "Festival Sabores del Valle"))
        val line = taskLine(t, LocalDate.of(2026, 12, 4), canReview = false)
        assertEquals("mar 8 dic" to TagTone.Neutral, line.tags.first())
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
        assertEquals("Esta semana", taskBucketLabel(DueBucket.WEEK))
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
        assertTrue(stamp, stamp.startsWith("mié 9 dic"))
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
        assertTrue("/purchase-orders" in paths)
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
    fun noticesTakeTheColorOfTheirModule() {
        assertEquals(moduleColor("/purchase-orders"), noticeTint("po.requested"))
        assertEquals(moduleColor("/finanzas"), noticeTint("advance.requested"))
        assertEquals(moduleColor("/tasks"), noticeTint("task.assigned"))
        assertEquals(moduleColor("/chat"), noticeTint("chat.mention"))
        assertEquals(moduleColor("/events"), noticeTint("event.updated"))
        assertNotEquals(moduleColor("/tasks"), noticeTint("po.requested"))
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
}
