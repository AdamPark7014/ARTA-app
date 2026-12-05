package com.artaproducciones.ops.demo

import com.artaproducciones.ops.data.NoticeKinds
import com.artaproducciones.ops.data.api.SentNoticeDto
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

class DemoKeysTest {
    private val base = "https://arta.artaproducciones.com/api/".toHttpUrl()

    @Test
    fun pathIsRelativeToApiBase() {
        assertEquals("chat/channels/c1/messages", DemoKeys.apiPath("https://arta.artaproducciones.com/api/chat/channels/c1/messages?limit=50".toHttpUrl(), base))
        assertEquals("auth/me", DemoKeys.apiPath("https://arta.artaproducciones.com/api/auth/me".toHttpUrl(), base))
    }

    @Test
    fun uploadsAndOtherHostsAreNotApi() {
        assertNull(DemoKeys.apiPath("https://arta.artaproducciones.com/uploads/chat/a.jpg".toHttpUrl(), base))
        assertNull(DemoKeys.apiPath("https://otro.example.com/api/auth/me".toHttpUrl(), base))
    }

    @Test
    fun keyKeepsOnlyEntityAndScopeSorted() {
        val url = "https://arta.artaproducciones.com/api/events?scope=current&take=20&entity=ARTA".toHttpUrl()
        assertEquals(
            listOf("events?entity=ARTA&scope=current", "events?entity=ARTA", "events?scope=current", "events"),
            DemoKeys.candidates("events", url),
        )
    }

    @Test
    fun keyWithoutEntityOrScopeIsThePath() {
        val url = "https://arta.artaproducciones.com/api/notifications?take=60".toHttpUrl()
        assertEquals(listOf("notifications"), DemoKeys.candidates("notifications", url))
        val scoped = "https://arta.artaproducciones.com/api/events?scope=active".toHttpUrl()
        assertEquals(listOf("events?scope=active", "events"), DemoKeys.candidates("events", scoped))
    }

    @Test
    fun entityOnlyFallsBackToThePath() {
        // Las apps mandan la entidad activa en todo listado; lo grabado sin ella sigue sirviendo.
        val url = "https://arta.artaproducciones.com/api/tasks/mine?entity=EXPLANADA".toHttpUrl()
        assertEquals(listOf("tasks/mine?entity=EXPLANADA", "tasks/mine"), DemoKeys.candidates("tasks/mine", url))
    }
}

/** Los avisos del modo demo se comportan como `GET /notifications` del API, sin red. */
class DemoNoticesTest {
    private val raw = JSONArray()
        .put(JSONObject().put("id", "c").put("createdAt", "2026-10-03T00:00:00.000Z").put("readAt", JSONObject.NULL))
        .put(JSONObject().put("id", "a").put("createdAt", "2026-10-05T00:00:00.000Z").put("readAt", JSONObject.NULL))
        .put(JSONObject().put("id", "b").put("createdAt", "2026-10-04T00:00:00.000Z").put("readAt", "2026-10-04T01:00:00.000Z"))
        .toString()

    private fun ids(query: String): List<String> {
        val page = JSONArray(DemoNotices.page(raw, "https://arta.artaproducciones.com/api/notifications?$query".toHttpUrl()))
        return (0 until page.length()).map { page.getJSONObject(it).getString("id") }
    }

    @Test
    fun newestFirstAndTakeLimits() {
        assertEquals(listOf("a", "b", "c"), ids("take=30"))
        assertEquals(listOf("a"), ids("take=1"))
    }

    @Test
    fun beforeIsTheNextPage() {
        assertEquals(listOf("b", "c"), ids("take=30&before=2026-10-05T00:00:00.000Z"))
        assertEquals(emptyList<String>(), ids("take=30&before=2026-10-03T00:00:00.000Z"))
    }

    @Test
    fun unreadLeavesOnlyUnread() {
        assertEquals(listOf("a", "c"), ids("take=30&unread=1"))
    }

    /** Enviados de muestra: se leen como lo del API, por entidad y con todos los estados de la píldora. */
    @Test
    fun sentSamplesLookLikeTheApi() {
        val now = Instant.parse("2026-11-01T18:00:00Z")
        val adapter = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()
            .adapter<List<SentNoticeDto>>(Types.newParameterizedType(List::class.java, SentNoticeDto::class.java))
        val arta = adapter.fromJson(DemoNotices.sent(now, "ARTA"))!!
        val auditorio = adapter.fromJson(DemoNotices.sent(now, "EXPLANADA"))!!
        val all = adapter.fromJson(DemoNotices.sent(now, null))!!

        assertEquals(arta.size + auditorio.size, all.size)
        assertEquals(all.size, all.map { it.key }.toSet().size)
        assertEquals(all.map { it.createdAt }.sortedByDescending { it }, all.map { it.createdAt })
        assertEquals(arta.map { it.createdAt }.sortedByDescending { it }, arta.map { it.createdAt })
        assertEquals(
            setOf("Visto", "Sin ver", "Visto por 2 de 3", "Visto por todos", "Nadie lo ha visto"),
            all.map { NoticeKinds.sentSummary(it.recipients) }.toSet(),
        )
    }

    @Test
    fun prefsAlwaysHaveTheFullShape() {
        val defaults = JSONObject(DemoNotices.DEFAULT_PREFS)
        assertEquals(defaults.toString(), DemoNotices.normalizePrefs(JSONObject()).toString())

        val saved = DemoNotices.normalizePrefs(
            JSONObject()
                .put("muted", JSONArray().put("general").put("inventada").put("chat"))
                .put("quietHours", JSONObject().put("enabled", true).put("start", "23:15").put("end", "25:00")),
        )
        assertEquals(listOf("chat", "general"), saved.getJSONArray("muted").let { a -> (0 until a.length()).map { a.getString(it) } })
        val quiet = saved.getJSONObject("quietHours")
        assertEquals(true, quiet.getBoolean("enabled"))
        assertEquals("23:15", quiet.getString("start"))
        assertEquals("07:00", quiet.getString("end"))
    }
}

class DemoEntitiesTest {
    private val events = mapOf("e-arta" to "ARTA", "e-aud" to "EXPLANADA")
    private fun eventEntity(id: String): String? = events[id]

    private fun ids(raw: String): List<String> = JSONArray(raw).let { a -> (0 until a.length()).map { a.getJSONObject(it).getString("id") } }

    @Test
    fun tasksUseTheirEntityTheirEventOrArta() {
        val raw = JSONArray()
            .put(JSONObject().put("id", "own").put("entity", "EXPLANADA"))
            .put(JSONObject().put("id", "nested").put("event", JSONObject().put("entity", "EXPLANADA")))
            .put(JSONObject().put("id", "by-id").put("eventId", "e-aud"))
            .put(JSONObject().put("id", "arta-event").put("eventId", "e-arta"))
            .put(JSONObject().put("id", "no-event").put("eventId", JSONObject.NULL))
            .toString()
        assertEquals(listOf("own", "nested", "by-id"), ids(DemoEntities.filter("tasks/mine", raw, "EXPLANADA", ::eventEntity)))
        assertEquals(listOf("arta-event", "no-event"), ids(DemoEntities.filter("tasks/mine", raw, "ARTA", ::eventEntity)))
    }

    @Test
    fun directMessagesShowInBothEntities() {
        val raw = JSONArray()
            .put(JSONObject().put("id", "dm").put("kind", "DIRECT"))
            .put(JSONObject().put("id", "group").put("kind", "PRIVATE").put("isGroupDm", true))
            .put(JSONObject().put("id", "general").put("kind", "PUBLIC"))
            .put(JSONObject().put("id", "show").put("kind", "PUBLIC").put("eventId", "e-aud"))
            .toString()
        assertEquals(listOf("dm", "group", "show"), ids(DemoEntities.filter("chat/channels", raw, "EXPLANADA", ::eventEntity)))
        assertEquals(listOf("dm", "group", "general"), ids(DemoEntities.filter("chat/channels", raw, "ARTA", ::eventEntity)))
    }

    @Test
    fun objectsAreNotFiltered() {
        val raw = """{"total":4}"""
        assertEquals(raw, DemoEntities.filter("chat/unread", raw, "EXPLANADA", ::eventEntity))
    }
}

class DemoClockTest {
    private val mx = ZoneId.of("America/Mexico_City")

    @Test
    fun theFrozenWorldIsSaturdayNineFortyOneInMexico() {
        val z = DemoClock.BASE_NOW.atZone(mx)
        assertEquals(LocalDate.of(2026, 12, 5), z.toLocalDate())
        assertEquals(java.time.DayOfWeek.SATURDAY, z.dayOfWeek)
        assertEquals("09:41", "%02d:%02d".format(z.hour, z.minute))
    }

    @Test
    fun theClockOnlyMovesWholeWeeks() {
        val base = DemoClock.BASE_NOW
        // Antes de la fecha grabada y el mismo día: no se mueve nada.
        assertEquals(0L, DemoClock.weekOffset(base.minusSeconds(3600)))
        assertEquals(0L, DemoClock.weekOffset(base.plusSeconds(6L * 86_400)))
        assertEquals(base, DemoClock.now(base.plusSeconds(3 * 86_400)))
        // Pasada una semana entera, hoy vuelve a ser sábado 09:41, siete días después.
        assertEquals(1L, DemoClock.weekOffset(base.plusSeconds(7L * 86_400)))
        assertEquals(base.plusSeconds(14L * 86_400), DemoClock.now(base.plusSeconds(15L * 86_400)))
    }

    @Test
    fun shiftMovesInstantsAndDaysKeepingTheFormat() {
        val raw = """{"dueAt":"2026-10-05T01:08:40.463Z","at":"2026-10-04T18:00:00Z","date":"2026-10-29","name":"Gira 2026-10-29 x"}"""
        assertEquals(
            """{"dueAt":"2026-10-22T01:08:40.463Z","at":"2026-10-21T18:00:00Z","date":"2026-11-15","name":"Gira 2026-10-29 x"}""",
            DemoClock.shift(raw, 17, mx),
        )
        assertEquals(raw, DemoClock.shift(raw, 0, mx))
    }

    @Test
    fun aWholeWeekKeepsTheWeekdayAndTheClockHour() {
        // Noche de Boleros: mié 9 dic 20:30 de México; una semana después, mié 16 dic 20:30.
        val shifted = DemoClock.shift("""{"startsAt":"2026-12-10T02:30:00.000Z"}""", 7, mx)
        assertEquals("""{"startsAt":"2026-12-17T02:30:00.000Z"}""", shifted)
    }
}
