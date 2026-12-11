package com.artaproducciones.ops.ui.modules

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import com.artaproducciones.ops.data.api.EventSummaryDto
import com.artaproducciones.ops.data.api.PublicShowDto
import com.artaproducciones.ops.data.api.PublicShowsDto
import com.artaproducciones.ops.data.api.TaskDto
import com.artaproducciones.ops.ui.cartelera.CarteleraRules
import com.artaproducciones.ops.ui.common.personColor
import com.artaproducciones.ops.ui.theme.ArtaBlue
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.LocalDate

/**
 * Revisión R8b (Android): título de la cartelera cuando el sitio manda uno genérico, un solo vocabulario de «próximos 7 días» en
 * Tareas y Eventos, colores de persona que no chocan con el azul de enlace ni con los de módulo y datos de muestra completos
 * (póster y hora) para que Inicio, Eventos y el perfil no enseñen mosaicos vacíos ni fechas sin hora.
 */
class Ronda8bRulesTest {
    private val today = LocalDate.of(2026, 12, 5) // sáb 5 dic

    // ─── Defecto 10: «Edición Especial» sin artista ───────────────────────────

    private fun show(title: String, slug: String) = PublicShowDto(id = "s", slug = slug, title = title)

    @Test
    fun aGenericTitleTakesTheNameOfTheShowFromItsSlug() {
        assertEquals("Tombocho · Edición Especial", CarteleraRules.displayTitle(show("Edición Especial", "tombocho-edicion-especial")))
        assertEquals("Soy Luna · Nueva fecha", CarteleraRules.displayTitle(show("Nueva fecha", "soy-luna-nueva-fecha")))
        assertEquals("Daniel Boaventura · Cambio de fecha", CarteleraRules.displayTitle(show("Cambio de fecha", "daniel-boaventura-cambio-de-fecha")))
    }

    @Test
    fun aNormalTitleOrASlugWithoutAnArtistStaysAsItComes() {
        assertEquals("Soy Luna", CarteleraRules.displayTitle(show("Soy Luna", "soy-luna")))
        // El slug no trae más que el propio título genérico: no se inventa un nombre.
        assertEquals("Edición Especial", CarteleraRules.displayTitle(show("Edición Especial", "edicion-especial")))
        // El slug no termina con el título genérico: tampoco se adivina.
        assertEquals("Edición Especial", CarteleraRules.displayTitle(show("Edición Especial", "tombocho-2027")))
    }

    @Test
    fun aGenericTitleWithoutAnArtistInTheSlugStaysAsItIsAndDoesNotRepeatTheVenue() {
        // R9 (defecto 6): con datos reales el slug es `tombocho-2027`: no se inventa el artista. R10 (defecto 8): tampoco se le pega el
        // recinto: la tarjeta ya lo dice en la línea de abajo y salía dos veces.
        val real = PublicShowDto(id = "s", slug = "tombocho-2027", title = "Edición Especial", venue = "Auditorio GNP Seguros")
        assertEquals("Edición Especial", CarteleraRules.displayTitle(real))
        // El slug que sí trae el nombre gana sobre el recinto.
        val named = PublicShowDto(id = "s", slug = "tombocho-edicion-especial", title = "Edición Especial", venue = "Auditorio GNP Seguros")
        assertEquals("Tombocho · Edición Especial", CarteleraRules.displayTitle(named))
        // Un título normal no se toca aunque haya recinto.
        assertEquals("Soy Luna", CarteleraRules.displayTitle(PublicShowDto(id = "s", slug = "soy-luna", title = "Soy Luna", venue = "Teatro")))
    }

    // ─── Defecto 8: un solo vocabulario de semana ─────────────────────────────

    private fun event(day: String) = EventSummaryDto(id = "e$day", name = "Evento $day", startsAt = "${day}T18:00:00.000Z")

    @Test
    fun eventsAndTasksShareTheSameWindowAndTheSameWords() {
        // Hoy sáb 5 dic: el vie 11 (día 6) está dentro; el sáb 12 (día 7) ya no, para eventos y para tareas.
        assertTrue(event("2026-12-11").isInNextDays(today))
        assertFalse(event("2026-12-12").isInNextDays(today))
        assertEquals(DueBucket.WEEK, TaskDto(id = "t", dueAt = "2026-12-11").bucket(today))
        assertEquals(DueBucket.LATER, TaskDto(id = "t", dueAt = "2026-12-12").bucket(today))
        // Lo que ya empezó y sigue cuenta como de esta ventana; lo que ya terminó no.
        assertTrue(EventSummaryDto(id = "e", startsAt = "2026-12-04T18:00:00.000Z", endsAt = "2026-12-06T02:00:00.000Z").isInNextDays(today))
        assertFalse(EventSummaryDto(id = "e", startsAt = "2026-12-03T18:00:00.000Z", endsAt = "2026-12-04T02:00:00.000Z").isInNextDays(today))
        // Las dos pantallas rotulan la ventana con la misma frase.
        assertEquals("Próximos 7 días", NEXT_DAYS_LABEL)
        assertEquals(NEXT_DAYS_LABEL, DueBucket.WEEK.label)
        assertEquals(NEXT_DAYS_LABEL, DueBucket.TOMORROW.label)
    }

    @Test
    fun theEventsSubtitleCountsEventsWithoutRepeatingTheWordProximos() {
        // R9 (defecto 11): el chip «Próximos» y la sección «Próximos 7 días» ya dicen la ventana; el subtítulo cuenta eventos y cuándo es el primero.
        assertEquals("4 eventos · el primero en 4 días", eventsSubtitle(4, 4))
        assertEquals("1 evento · en 4 días", eventsSubtitle(1, 4))
        assertEquals("3 eventos · el primero es mañana", eventsSubtitle(3, 1))
        assertEquals("2 eventos · el primero es hoy", eventsSubtitle(2, 0))
        // Ya empezó y sigue: se dice como hoy.
        assertEquals("1 evento · hoy", eventsSubtitle(1, -2))
        assertEquals("3 eventos", eventsSubtitle(3, null))
        assertEquals("Sin eventos por venir", eventsSubtitle(0, null))
        listOf(eventsSubtitle(4, 4), eventsSubtitle(1, 1), eventsSubtitle(0, null)).forEach {
            assertFalse("«$it» repite «próximo»", it.lowercase().contains("próxim"))
        }
    }

    // ─── Defecto 13: colores de persona ───────────────────────────────────────

    private fun contrastWithWhite(c: Color): Float = 1.05f / (c.luminance() + 0.05f)

    private fun hue(c: Color): Float {
        val max = maxOf(c.red, c.green, c.blue)
        val d = max - minOf(c.red, c.green, c.blue)
        if (d == 0f) return 0f
        val h = when (max) {
            c.red -> ((c.green - c.blue) / d) % 6f
            c.green -> (c.blue - c.red) / d + 2f
            else -> (c.red - c.green) / d + 4f
        }
        return (h * 60f + 360f) % 360f
    }

    private fun distance(a: Color, b: Color): Float {
        val dr = a.red - b.red
        val dg = a.green - b.green
        val db = a.blue - b.blue
        return kotlin.math.sqrt(dr * dr + dg * dg + db * db)
    }

    @Test
    fun noPersonColorLooksLikeTheLinkBlueOrTheMoneyGreenOrTheOrdersMagenta() {
        val finanzas = Color(0xFF1E8E3E)
        val ordenes = Color(0xFFC2185B)
        val anticipos = Color(0xFF157548) // R12 (igual que iOS): el verde bosque de Anticipos
        val tones = (0 until 400).map { personColor("Persona $it Apellido") }.toSet()
        assertEquals(8, tones.size)
        tones.forEach { c ->
            assertTrue("el tono ${c.value} se parece al azul de enlace", distance(c, ArtaBlue) > 0.25f)
            assertTrue("el tono ${c.value} se parece al verde de Finanzas", distance(c, finanzas) > 0.25f)
            assertTrue("el tono ${c.value} se parece al magenta de Órdenes", distance(c, ordenes) > 0.25f)
            assertTrue("el tono ${c.value} se parece al verde bosque de Anticipos", distance(c, anticipos) > 0.25f)
            // Las iniciales blancas se leen (4.5:1) y ninguno es el rojo de error.
            assertTrue("el tono ${c.value} no da 4.5:1 con blanco: ${contrastWithWhite(c)}", contrastWithWhite(c) >= 4.5f)
        }
    }

    @Test
    fun theThreeNamedPeopleNoLongerCollideWithAModule() {
        // Mateo (azul de enlace), Valeria (magenta de Órdenes) y Lucía (verde de Finanzas) eran los casos del revisor.
        val mateo = personColor("Mateo Ríos Calderón")
        val valeria = personColor("Valeria Ortega Luna")
        val lucia = personColor("Lucía Méndez Arriaga")
        assertNotEquals(mateo, ArtaBlue)
        assertTrue(distance(valeria, Color(0xFFC2185B)) > 0.25f)
        assertTrue(distance(lucia, Color(0xFF1E8E3E)) > 0.25f)
        assertTrue(hue(valeria) !in 320f..345f)
    }

    // ─── Defectos 1 y 11: datos de muestra completos ──────────────────────────

    private val fixtures = File("../../demo/fixtures")
    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    @Test
    fun everyDemoShowThatIsComingUpHasAPosterAndAFullTitleLine() {
        val shows = moshi.adapter(PublicShowsDto::class.java).fromJson(File(fixtures, "studio__public__shows.json").readText())!!
        assertTrue(shows.upcoming.isNotEmpty())
        shows.upcoming.forEach { s ->
            // «En cartelera» de Inicio no puede enseñar mosaicos negros con la marca ni fechas sin nombre de show.
            val cover = s.coverUrl
            assertTrue("${s.title} sin póster", !cover.isNullOrBlank())
            assertTrue("el póster ${cover} no existe en demo/", File(fixtures.parentFile, cover!!).isFile)
                        assertTrue("${s.title} sin lugar", !s.venue.isNullOrBlank())
        }
        // El primero es el mismo evento de Eventos: «Gala sinfónica de fin de año», sáb 19 dic 20:00, Teatro Bosque Azul.
        val first = shows.upcoming.first()
        assertEquals("Gala sinfónica de fin de año", first.title)
        assertEquals("20:00", CarteleraRules.timeLabel(first))
        assertEquals("Teatro Bosque Azul", first.venue)
    }

    @Test
    fun theProfileTasksOfTheSameDayAllCarryTheirHour() {
        // «vie 11 dic» sin hora junto a «vie 11 dic · 12:00»: las dos tareas de ese día traen hora (R8b, defecto 11).
        val text = File(fixtures, "users__c56ea4d06e6e4b57237532cd4__profile.json").readText()
        val due = Regex("\"dueAt\": \"(2026-12-11T[0-9:.]+Z)\"").findAll(text).map { it.groupValues[1] }.toList()
        assertTrue(due.size >= 2)
        due.forEach { assertTrue("$it no trae hora", dueHasTime(it)) }
    }
}
