package com.artaproducciones.ops.ui.modules

import com.artaproducciones.ops.data.api.AdvanceDto
import com.artaproducciones.ops.data.api.EventChecklistRef
import com.artaproducciones.ops.data.api.ModulesMe
import com.artaproducciones.ops.data.api.PoRowDto
import com.artaproducciones.ops.data.api.TaskDto
import com.artaproducciones.ops.data.api.UserDto
import com.artaproducciones.ops.ui.chat.hiddenDaySeparator
import com.artaproducciones.ops.ui.more.inicioLauncherFor
import com.artaproducciones.ops.ui.more.isInTabBar
import com.artaproducciones.ops.ui.more.tileLabel
import com.artaproducciones.ops.ui.more.todoGroupOf
import com.artaproducciones.ops.ui.more.todoOrdered
import com.artaproducciones.ops.ui.more.WebModules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.lang.reflect.Proxy
import java.time.Instant
import java.time.LocalDate

/**
 * Ronda 8 (Android): una sola cuenta del globo de Órdenes, el orden de «Te toca a ti» como el de iOS, Todo e Inicio con el
 * orden y los nombres de la maqueta, dinero sin «.00», «esta semana» y el separador de día que sube con el scroll.
 */
class Ronda8RulesTest {
    private val today = LocalDate.of(2026, 12, 5)
    private val now = Instant.parse("2026-12-05T15:41:00Z") // sáb 5 dic 09:41 en México

    private fun po(id: String, status: String, amount: Double = 1000.0) =
        PoItem(PoRowDto(id = id, eventId = "e1", eventName = "Noche de Boleros", eventStatus = "ACTIVE", vendorName = "Prov $id", status = status, amount = amount), entity = "ARTA")

    private val boss = ModulesPerms(ModulesMe(id = "u1", roleKey = "dir_general", entities = listOf("ARTA", "EXPLANADA")))

    private fun data(
        review: List<TaskDto> = emptyList(),
        orders: List<PoItem> = emptyList(),
        advances: List<AdvanceDto> = emptyList(),
    ) = ApprovalsData(tasksToReview = review, requested = emptyList(), orders = orders, canPayNow = true, advances = advances)

    // ─── Defecto 4: el globo de Órdenes ────────────────────────────────────────

    @Test
    fun theOrdersBadgeCountsWhatWaitsForMyAuthorizationAndMyPayment() {
        val d = data(orders = listOf(po("a", "PENDING_AUTH", 37_700.0), po("b", "AUTHORIZED", 12_800.0), po("c", "PAID")))
        assertEquals(1, d.toAuthorize(boss).size)
        assertEquals(1, d.toPay(boss).size)
        // Inicio decía 1 (solo por autorizar) y Todo 2: las dos pantallas usan este mismo número.
        assertEquals(2, d.ordersBadge(boss))
        assertEquals(d.toAuthorize(boss).size + d.toPay(boss).size, d.ordersBadge(boss))
    }

    @Test
    fun theOrdersBadgeIsZeroForARoleThatDoesNotDecideOrders() {
        val staff = ModulesPerms(ModulesMe(id = "u2", roleKey = "produccion", entities = listOf("ARTA")))
        val d = data(orders = listOf(po("a", "PENDING_AUTH"), po("b", "AUTHORIZED")))
        assertEquals(0, d.ordersBadge(staff))
    }

    // ─── Defecto 4 (orden): «Te toca a ti» como en iOS ─────────────────────────

    @Test
    fun yourTurnKeepsTheOrderOfIos() {
        val review = TaskDto(id = "t-review", title = "Entrega", status = "SUBMITTED", assignees = emptyList())
        val advance = AdvanceDto(id = "a1", advanceStatus = "PENDING", amount = "500")
        val overdue = TaskDto(id = "t-overdue", title = "Vencida", status = "OPEN", dueAt = "2026-12-04T23:30:00.000Z")
        val dueToday = TaskDto(id = "t-today", title = "Hoy", status = "OPEN", dueAt = "2026-12-05T23:00:00.000Z")
        val later = TaskDto(id = "t-later", title = "Luego", status = "OPEN", dueAt = "2026-12-09T18:00:00.000Z")
        val d = data(
            review = listOf(review),
            orders = listOf(po("pay", "AUTHORIZED"), po("auth", "PENDING_AUTH")),
            advances = listOf(advance),
        )
        val nav = Proxy.newProxyInstance(ModuleNav::class.java.classLoader, arrayOf(ModuleNav::class.java)) { _, _, _ -> null } as ModuleNav
        val keys = turnRowsOf(d, boss, listOf(later, dueToday, overdue), today, nav).map { it.key }
        // Entregas por revisar → OC por autorizar → anticipos → tareas que vencen hoy o vencidas → OC por pagar.
        assertEquals(listOf("review-t-review", "po-auth", "advance-a1", "task-t-overdue", "task-t-today", "pay-pay"), keys)
    }

    // ─── Defectos 11 y 18: Todo e Inicio ───────────────────────────────────────

    /** El rol del demo: enlace de gobierno con los permisos extra que abren Finanzas, Campañas y Boletera. */
    private val demo = UserDto(
        id = "d", roleKey = "enlace_gobierno", entities = listOf("ARTA", "EXPLANADA"),
        permissions = listOf("po.authorize", "finanzas.view", "campaign.view", "ticketing.view"),
    )

    @Test
    fun todoOrdersEachSectionLikeTheMockup() {
        val tiles = WebModules.visibleFor(demo, "ARTA", includeNative = true).filter { !it.hidden && !isInTabBar(it) }
        val bySection = todoOrdered(tiles).groupBy(::todoGroupOf)
        assertEquals(listOf("/finanzas", "/purchase-orders"), bySection.getValue("Dinero").map { it.path })
        // Antes: Calendario, Carpetas, Campañas, Boletera.
        assertEquals(listOf("/calendar", "/campaigns", "/ticketing", "/folders"), bySection.getValue("Eventos").map { it.path })
        assertEquals(listOf("/site", "/security"), bySection.getValue("Equipo y sitio").map { it.path })
        assertEquals(listOf("Dinero", "Eventos", "Equipo y sitio"), todoOrdered(tiles).map(::todoGroupOf).distinct())
    }

    @Test
    fun inicioShowsTheFirstFourOfTodoWithTheSameNames() {
        val inicio = inicioLauncherFor(demo, "ARTA")
        assertEquals(4, inicio.size)
        val todo = todoOrdered(WebModules.visibleFor(demo, "ARTA", includeNative = true).filter { !it.hidden && !isInTabBar(it) })
        assertEquals(todo.take(4).map { it.path }, inicio.map { it.path })
        assertEquals(listOf("Finanzas", "Órdenes", "Calendario", "Campañas"), inicio.map(::tileLabel))
    }

    @Test
    fun theSiteTileIsCalledSitioWeb() {
        val site = WebModules.visibleFor(demo, "ARTA", includeNative = true).first { it.path == "/site" }
        assertEquals("Sitio web", tileLabel(site))
    }

    // ─── Defecto 7: dinero ─────────────────────────────────────────────────────

    @Test
    fun wholePesosHaveNoCents() {
        assertEquals("$37,700", moneyShort(37_700.0))
        assertEquals("$12,800", moneyShort(12_800.0))
        assertEquals("$1,234.50", moneyShort(1234.5))
        assertEquals("—", moneyShort(null))
    }

    // ─── Defecto 13: Formatos ──────────────────────────────────────────────────

    private fun fmt(title: String, due: String?, status: String = "OPEN") = EventChecklistRef(id = title, title = title, status = status, dueAt = due)

    @Test
    fun theNextFormatIsTheUnfinishedOneThatDuesFirst() {
        val list = listOf(
            fmt("Producción", "2026-12-09T18:00:00.000Z"),
            fmt("Seguridad", "2026-12-07T18:00:00.000Z"),
            fmt("Hospitalidad", "2026-12-06T18:00:00.000Z", status = "APPROVED"), // terminado: no cuenta
            fmt("Sin fecha", null),
        )
        assertEquals("Siguiente: Seguridad · vence en 2 días", nextFormatLine(list, closed = false, today = today, now = now))
        assertNull(nextFormatLine(listOf(fmt("Sin fecha", null)), closed = false, today = today, now = now))
    }

    // ─── Defecto 16: Eventos ───────────────────────────────────────────────────

    @Test
    fun theEventsSubtitleSaysThisWeek() {
        assertEquals("4 próximos · 1 esta semana", eventsSubtitle(4, 1))
        assertEquals("1 próximo · 1 esta semana", eventsSubtitle(1, 1))
        assertEquals("3 próximos", eventsSubtitle(3, 0))
        assertEquals("Sin eventos próximos", eventsSubtitle(0, 0))
    }

    // ─── Defecto 12: el día de lo de arriba ────────────────────────────────────

    /** Lista de la conversación de lo más nuevo a lo más viejo: hoy (2 mensajes), «Hoy», ayer (3 mensajes), «Ayer». */
    private val dayRows = listOf(false, false, true, false, false, false, true)

    @Test
    fun theDayOfTheTopRowIsRepeatedWhenItsSeparatorScrolledAway() {
        // Se ve de la fila 3 a la 5 (los tres mensajes de ayer): el «Ayer» (fila 6) quedó arriba, fuera de vista.
        assertEquals(6, hiddenDaySeparator(dayRows, listOf(3, 4, 5)))
        // Se ve hasta el «Ayer»: ya está a la vista, no se repite.
        assertNull(hiddenDaySeparator(dayRows, listOf(4, 5, 6)))
        // Arriba hay mensajes de hoy y su «Hoy» (fila 2) quedó fuera de vista.
        assertEquals(2, hiddenDaySeparator(dayRows, listOf(0, 1)))
        assertNull(hiddenDaySeparator(dayRows, emptyList()))
    }
}
