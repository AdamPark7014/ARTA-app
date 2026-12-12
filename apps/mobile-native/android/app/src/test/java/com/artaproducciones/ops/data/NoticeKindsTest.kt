package com.artaproducciones.ops.data

import com.artaproducciones.ops.data.api.NotificationDto
import com.artaproducciones.ops.data.api.NotificationPrefsDto
import com.artaproducciones.ops.data.api.SentNoticeDto
import com.artaproducciones.ops.data.api.SentRecipientDto
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.ZoneId

/** Debe decir lo mismo que `apps/web/lib/notification-kinds.ts` y el push del API. */
class NoticeKindsTest {
    private val puebla = ZoneId.of("America/Mexico_City")
    private val now = Instant.parse("2026-11-01T18:00:00Z") // 12:00 en Puebla

    private fun notice(id: String, createdAt: String = "2026-11-01T17:00:00Z", readAt: String? = null, type: String = "task.done") =
        NotificationDto(id = id, type = type, title = id, createdAt = createdAt, readAt = readAt)

    @Test
    fun channelsMatchTheWeb() {
        assertEquals(NoticeChannel.CHAT, NoticeKinds.channelOf("chat.mention"))
        assertEquals(NoticeChannel.APPROVALS, NoticeKinds.channelOf("po.requested"))
        assertEquals(NoticeChannel.APPROVALS, NoticeKinds.channelOf("po.to_transfer"))
        assertEquals(NoticeChannel.APPROVALS, NoticeKinds.channelOf("checklist.submitted"))
        assertEquals(NoticeChannel.APPROVALS, NoticeKinds.channelOf("anything.review"))
        assertEquals(NoticeChannel.APPROVALS, NoticeKinds.channelOf("campaign.created"))
        assertEquals(NoticeChannel.TASKS, NoticeKinds.channelOf("task.assigned"))
        assertEquals(NoticeChannel.FINANCE, NoticeKinds.channelOf("po.to_pay"))
        assertEquals(NoticeChannel.FINANCE, NoticeKinds.channelOf("advance.paid"))
        assertEquals(NoticeChannel.DOCUMENTS, NoticeKinds.channelOf("file.uploaded"))
        assertEquals(NoticeChannel.DOCUMENTS, NoticeKinds.channelOf("checklist.approved"))
        assertEquals(NoticeChannel.EVENTS, NoticeKinds.channelOf("ticketing.sold_out"))
        assertEquals(NoticeChannel.GENERAL, NoticeKinds.channelOf("account.updated"))
        assertEquals(NoticeChannel.GENERAL, NoticeKinds.channelOf(null))
        assertEquals(NoticeChannel.TASKS, NoticeKinds.channelOf("TASK.Assigned"))
    }

    @Test
    fun onlyWhatWaitsForTheReaderNeedsAction() {
        listOf("chat.mention", "po.requested", "po.to_transfer", "task.rejected", "advance.to_pay", "checklist.returned", "x.review").forEach {
            assertTrue(it, NoticeKinds.needsAction(it))
        }
        listOf("chat.message", "task.completed", "file.uploaded", "advance.paid", "", null).forEach {
            assertFalse("$it", NoticeKinds.needsAction(it))
        }
    }

    @Test
    fun filtersFollowTheWeb() {
        val unreadAction = notice("a", type = "task.assigned")
        val unreadInfo = notice("b", type = "file.uploaded")
        val readAction = notice("c", type = "task.assigned", readAt = "2026-11-01T17:30:00Z")
        val all = listOf(unreadAction, unreadInfo, readAction)
        assertEquals(all, all.filter(NoticeFilter.ALL::matches))
        assertEquals(listOf(unreadAction, unreadInfo), all.filter(NoticeFilter.UNREAD::matches))
        assertEquals(listOf(unreadAction), all.filter(NoticeFilter.ACTION::matches))
        assertFalse(NoticeFilter.ALL.unreadOnly)
        assertTrue(NoticeFilter.UNREAD.unreadOnly && NoticeFilter.ACTION.unreadOnly)
    }

    @Test
    fun ageReadsLikeTheWeb() {
        assertEquals("ahora", NoticeKinds.age("2026-11-01T17:59:50Z", now, puebla))
        assertEquals("hace 5 min", NoticeKinds.age("2026-11-01T17:55:00Z", now, puebla))
        assertEquals("hace 59 min", NoticeKinds.age("2026-11-01T17:01:00Z", now, puebla))
        assertEquals("hace 3 h", NoticeKinds.age("2026-11-01T15:00:00Z", now, puebla))
        // R12 (igual que iOS): las horas se truncan; 14 h 31 min es «hace 14 h» y 14 h 58 min también (no 15).
        assertEquals("hace 14 h", NoticeKinds.age("2026-11-01T03:29:00Z", now, puebla))
        assertEquals("hace 14 h", NoticeKinds.age("2026-11-01T03:02:00Z", now, puebla))
        assertEquals("hace 1 h", NoticeKinds.age("2026-11-01T16:01:00Z", now, puebla))
        // Adam, 12-12-2026: la fecha lleva siempre el año.
        assertEquals("mar 20 oct 2026", NoticeKinds.age("2026-10-20T15:00:00Z", now, puebla))
        assertFalse(NoticeKinds.age("2026-10-20T15:00:00Z", now, puebla).contains("."))
        assertTrue(NoticeKinds.age("2025-10-20T15:00:00Z", now, puebla).endsWith("2025"))
        assertEquals("", NoticeKinds.age(null, now, puebla))
    }

    /** 23:30 de ayer en Puebla hace 12 horas y media sigue siendo «Ayer», no «Hoy». */
    @Test
    fun daysAreCalendarDaysInTheLocalZone() {
        assertEquals(NoticeDay.TODAY, NoticeKinds.dayOf("2026-11-01T07:00:00Z", now, puebla))
        assertEquals(NoticeDay.YESTERDAY, NoticeKinds.dayOf("2026-11-01T05:30:00Z", now, puebla))
        assertEquals(NoticeDay.EARLIER, NoticeKinds.dayOf("2026-10-30T18:00:00Z", now, puebla))
        // Un reloj atrasado no manda el aviso a un día futuro.
        assertEquals(NoticeDay.TODAY, NoticeKinds.dayOf("2026-11-02T18:00:00Z", now, puebla))
    }

    @Test
    fun groupsKeepTheOrderOfTheList() {
        val groups = NoticeKinds.group(
            listOf(
                notice("a", "2026-11-01T17:00:00Z"),
                notice("b", "2026-11-01T16:00:00Z"),
                notice("c", "2026-10-31T17:00:00Z"),
                notice("d", "2026-10-01T17:00:00Z"),
            ),
            { it.createdAt },
            now,
            puebla,
        )
        assertEquals(listOf(NoticeDay.TODAY, NoticeDay.YESTERDAY, NoticeDay.EARLIER), groups.map { it.day })
        assertEquals(listOf("a", "b"), groups[0].items.map { it.id })
        assertEquals(listOf("Hoy", "Ayer", "Antes"), groups.map { it.day.label })
    }

    @Test
    fun firstPageKeepsWhatWasLoadedBelow() {
        val old = NoticeFeed(listOf(notice("n2", "2026-11-01T12:00:00Z"), notice("n1", "2026-11-01T11:00:00Z")), hasMore = true)
        val page = listOf(notice("n3", "2026-11-01T13:00:00Z"), notice("n2", "2026-11-01T12:00:00Z", readAt = "x"))
        val merged = old.withFirstPage(page, pageSize = 2)
        assertEquals(listOf("n3", "n2", "n1"), merged.items.map { it.id })
        assertEquals("x", merged.items[1].readAt)
        assertTrue(merged.hasMore)
    }

    @Test
    fun anIncompleteFirstPageIsAllThereIs() {
        val old = NoticeFeed(listOf(notice("n1"), notice("gone", "2026-10-01T00:00:00Z")), hasMore = true)
        val merged = old.withFirstPage(listOf(notice("n1")), pageSize = 30)
        assertEquals(listOf("n1"), merged.items.map { it.id })
        assertFalse(merged.hasMore)
    }

    @Test
    fun nextPageSkipsRepeatedAndKnowsWhenItEnds() {
        val feed = NoticeFeed(listOf(notice("a")), hasMore = true)
        val full = feed.withNextPage(listOf(notice("a"), notice("b")), pageSize = 2)
        assertEquals(listOf("a", "b"), full.items.map { it.id })
        assertTrue(full.hasMore)
        assertFalse(full.withNextPage(listOf(notice("c")), pageSize = 2).hasMore)
    }

    @Test
    fun readAndUndo() {
        val feed = NoticeFeed(listOf(notice("a"), notice("b", readAt = "antes")))
        val one = feed.read("a", "ahora")
        assertEquals("ahora", one.items[0].readAt)
        assertEquals("antes", one.items[1].readAt)
        assertNull(one.unread("a").items[0].readAt)
        assertEquals(listOf("ahora", "antes"), feed.read(null, "ahora").items.map { it.readAt })
    }

    @Test
    fun mutingKeepsTheApiOrderWithoutRepeats() {
        var prefs = NotificationPrefsDto()
        prefs = NoticeKinds.withChannel(prefs, NoticeChannel.GENERAL, on = false)
        prefs = NoticeKinds.withChannel(prefs, NoticeChannel.CHAT, on = false)
        prefs = NoticeKinds.withChannel(prefs, NoticeChannel.CHAT, on = false)
        assertEquals(listOf("chat", "general"), prefs.muted)
        assertEquals(listOf("general"), NoticeKinds.withChannel(prefs, NoticeChannel.CHAT, on = true).muted)
    }

    @Test
    fun hoursRoundTrip() {
        assertEquals(22 to 0, NoticeKinds.parseHhMm("22:00"))
        assertEquals(7 to 5, NoticeKinds.parseHhMm("07:05"))
        assertEquals(22 to 0, NoticeKinds.parseHhMm("25:99"))
        assertEquals("07:05", NoticeKinds.hhMm(7, 5))
    }

    @Test
    fun seenReceiptOnlyInforms() {
        assertTrue(NoticeKinds.isSeenReceipt("notice.seen"))
        assertTrue(NoticeKinds.isSeenReceipt("NOTICE.Seen"))
        assertFalse(NoticeKinds.isSeenReceipt("task.assigned"))
        assertFalse(NoticeKinds.isSeenReceipt(null))
        assertFalse(NoticeKinds.needsAction("notice.seen"))
        assertEquals(NoticeChannel.GENERAL, NoticeKinds.channelOf("notice.seen"))
    }

    @Test
    fun sentIsNotAFilterOfTheInbox() {
        assertFalse(NoticeFilter.SENT.matches(notice("a")))
        assertFalse(NoticeFilter.SENT.unreadOnly)
    }

    @Test
    fun reportsOnlyWhatTheServerDoesNotKnowYet() {
        val onScreen = listOf(
            notice("nuevo"),
            notice("visto").copy(seenAt = "2026-11-01T17:10:00Z"),
            notice("leido", readAt = "2026-11-01T17:10:00Z"),
            notice("mandado"),
            notice("otro"),
            notice("nuevo"),
        )
        assertEquals(listOf(listOf("nuevo", "otro")), NoticeKinds.seenBatches(onScreen, setOf("mandado")))
    }

    @Test
    fun nothingNewMeansNoCall() {
        val onScreen = listOf(notice("a", readAt = "2026-11-01T17:10:00Z"), notice("b"))
        assertEquals(emptyList<List<String>>(), NoticeKinds.seenBatches(onScreen, setOf("b")))
        assertEquals(emptyList<List<String>>(), NoticeKinds.seenBatches(emptyList(), emptySet()))
    }

    @Test
    fun noCallCarriesMoreThanTheApiAccepts() {
        val onScreen = (1..450).map { notice("n$it") }
        val batches = NoticeKinds.seenBatches(onScreen, emptySet())
        assertEquals(listOf(200, 200, 50), batches.map { it.size })
        assertEquals(onScreen.map { it.id }, batches.flatten())
    }

    /** Lista de 1000 px y filas de 100: lo que apenas asoma por arriba o por abajo no se ha visto. */
    @Test
    fun aRowCountsWithAtLeastHalfOfItInView() {
        fun onScreen(offset: Int, size: Int = 100) = NoticeKinds.isOnScreen(offset, size, 0, 1000)
        assertTrue(onScreen(0))
        assertTrue(onScreen(950))
        assertFalse(onScreen(960))
        assertFalse(onScreen(1000))
        assertTrue(onScreen(-50))
        assertFalse(onScreen(-60))
        assertFalse(onScreen(0, size = 0))
    }

    private fun person(seenAt: String? = null, readAt: String? = null) =
        SentRecipientDto(id = "p", fullName = "Persona", seenAt = seenAt, readAt = readAt)

    @Test
    fun pillSummarizesWhoSawIt() {
        val seen = person(seenAt = "2026-11-01T17:55:00Z")
        val read = person(readAt = "2026-11-01T17:55:00Z")
        val waiting = person()
        assertEquals("Visto", NoticeKinds.sentSummary(listOf(seen)))
        assertEquals("Visto", NoticeKinds.sentSummary(listOf(read)))
        assertEquals("Sin ver", NoticeKinds.sentSummary(listOf(waiting)))
        assertEquals("Visto por 2 de 3", NoticeKinds.sentSummary(listOf(seen, read, waiting)))
        assertEquals("Visto por todos", NoticeKinds.sentSummary(listOf(seen, read)))
        assertEquals("Nadie lo ha visto", NoticeKinds.sentSummary(listOf(waiting, waiting)))
        assertEquals("Nadie lo ha visto", NoticeKinds.sentSummary(emptyList()))
    }

    /** R6, defecto 3: Inicio y el chip «Por atender» de Avisos cuentan lo mismo, con la misma función. */
    @Test
    fun waitingCountIsUnreadThatAsksForSomething() {
        val items = listOf(
            notice("a", type = "po.requested"),
            notice("b", type = "task.submitted"),
            notice("c", type = "task.done"),
            notice("d", type = "po.requested", readAt = "2026-11-01T17:30:00Z"),
        )
        assertEquals(2, NoticeKinds.waitingCount(items))
        assertEquals(0, NoticeKinds.waitingCount(emptyList()))
    }

    @Test
    fun eachPersonSaysWhenSheSawIt() {
        fun status(seenAt: String? = null, readAt: String? = null) = NoticeKinds.recipientStatus(person(seenAt, readAt), now, puebla)
        assertEquals("Sin ver", status())
        assertEquals("Visto hace 5 min", status(seenAt = "2026-11-01T17:55:00Z"))
        assertEquals("Visto hace 5 min", status(readAt = "2026-11-01T17:55:00Z"))
        assertEquals("Visto hace 5 min", status(seenAt = "2026-11-01T17:55:00Z", readAt = "2026-11-01T17:58:00Z"))
        assertEquals("Visto ahora", status(seenAt = "2026-11-01T17:59:50Z"))
        assertEquals("Visto el mar 20 oct 2026", status(seenAt = "2026-10-20T15:00:00Z"))
        assertEquals("Visto", status(seenAt = "no es fecha"))
        assertEquals("Mandado hace 3 h", NoticeKinds.sentAge("2026-11-01T15:00:00Z", now, puebla))
        assertEquals("Mandado", NoticeKinds.sentAge(null, now, puebla))
    }

    /** El API viejo no manda `seenAt`, y Enviados aguanta filas incompletas. */
    @Test
    fun seenFieldsAreOptional() {
        val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()
        val notices = moshi.adapter(NotificationDto::class.java)
        val seen = notices.fromJson("""{"id":"n","type":"x","title":"t","createdAt":"2026-11-01T17:00:00Z","seenAt":"2026-11-01T17:30:00Z"}""")!!
        assertEquals("2026-11-01T17:30:00Z", seen.seenAt)
        assertNull(notices.fromJson("""{"id":"n","type":"x","title":"t","createdAt":"2026-11-01T17:00:00Z"}""")!!.seenAt)

        val rows = moshi.adapter(SentNoticeDto::class.java)
        val row = rows.fromJson(
            """{"key":"k","type":"task.assigned","title":"t","body":null,"linkUrl":"/tasks/1","createdAt":"2026-11-01T17:00:00Z",
               |"recipients":[{"id":"u","fullName":"Beto Soto","seenAt":"2026-11-01T17:55:00Z","readAt":null}]}""".trimMargin(),
        )!!
        assertEquals("Beto Soto", row.recipients.single().fullName)
        assertEquals("Visto", NoticeKinds.sentSummary(row.recipients))
        assertEquals(emptyList<SentRecipientDto>(), rows.fromJson("""{"key":"k"}""")!!.recipients)
    }

    /** El contrato con el API: `bundleCount` es nuevo y el servidor viejo no lo manda. */
    @Test
    fun parsesApiRows() {
        val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()
        val row = moshi.adapter(NotificationDto::class.java).fromJson(
            """{"id":"n","type":"file.uploaded","title":"t","createdAt":"2026-11-01T17:00:00Z","readAt":null,"entity":"ARTA","bundleCount":3,"extra":1}""",
        )!!
        assertEquals(3, row.bundleCount)
        assertEquals("ARTA", row.entity)
        val old = moshi.adapter(NotificationDto::class.java).fromJson("""{"id":"n","type":"x","title":"t","createdAt":"2026-11-01T17:00:00Z"}""")!!
        assertEquals(1, old.bundleCount)
        val prefs = moshi.adapter(NotificationPrefsDto::class.java).fromJson(
            """{"muted":["chat"],"quietHours":{"enabled":true,"start":"23:00","end":"06:30"}}""",
        )!!
        assertEquals(listOf("chat"), prefs.muted)
        assertTrue(prefs.quietHours.enabled)
        assertEquals("06:30", prefs.quietHours.end)
        assertEquals(
            """{"muted":[],"quietHours":{"enabled":false,"start":"22:00","end":"07:00"}}""",
            moshi.adapter(NotificationPrefsDto::class.java).toJson(NotificationPrefsDto()),
        )
    }
}
