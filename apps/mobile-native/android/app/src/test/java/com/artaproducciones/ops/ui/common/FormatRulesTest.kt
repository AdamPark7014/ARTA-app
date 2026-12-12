package com.artaproducciones.ops.ui.common

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime

/**
 * Ronda 6: una sola zona para todo lo que es de un evento (America/Mexico_City), dos formatos de fecha, 24 horas y un solo
 * rótulo de «En N días». Los formatos no dependen de los datos de idioma de la JVM (por eso salen iguales en CI y en el teléfono).
 */
class FormatRulesTest {
    private val wed = LocalDate.of(2026, 12, 9)

    @Test
    fun theEventZoneIsMexicoCityNotTheDevice() {
        assertEquals(ZoneId.of("America/Mexico_City"), ArtaZone)
        // 02:30Z del 10-oct son las 20:30 del día anterior en México (UTC-6): lo que dice la maqueta y no «jue 10 · 09:30».
        val z = java.time.Instant.parse("2026-12-10T02:30:00Z").atZone(ArtaZone)
        assertEquals("mié 9 dic 2026 · 20:30", dateTimeShort(z))
        assertEquals(wed, z.toLocalDate())
    }

    @Test
    fun longAndShortDatesAreTheOnlyTwoFormats() {
        assertEquals("miércoles 9 de diciembre de 2026", dateLong(wed))
        // Adam, 12-12-2026: «que siempre le pongan año de ahora en adelante». El año sale siempre, al final y sin coma, también el del
        // año en curso y sin importar el «hoy» que se mande.
        assertEquals("mié 9 dic 2026", dateShort(wed))
        assertEquals("mié 9 dic 2026", dateShort(wed, LocalDate.of(2026, 12, 5)))
        assertEquals("vie 19 feb 2027", dateShort(LocalDate.of(2027, 2, 19), LocalDate.of(2026, 12, 5)))
        assertEquals("sáb 5 dic 2026", dateShort(LocalDate.of(2026, 12, 5)))
        assertEquals("sáb 5 dic 2026", dateShort(LocalDate.of(2026, 12, 5), LocalDate.of(2026, 12, 5)))
        assertEquals("domingo 1 de noviembre de 2026", dateLong(LocalDate.of(2026, 11, 1)))
    }

    @Test
    fun hoursAreAlways24h() {
        val tz = ZoneId.of("America/Mexico_City")
        assertEquals("20:30", timeShort(ZonedDateTime.of(2026, 12, 9, 20, 30, 0, 0, tz)))
        assertEquals("09:05", timeShort(ZonedDateTime.of(2026, 12, 9, 9, 5, 0, 0, tz)))
        assertEquals("00:00", timeShort(ZonedDateTime.of(2026, 12, 9, 0, 0, 0, 0, tz)))
        assertEquals("mié 9 dic 2026 · 08:00", dateTimeShort(ZonedDateTime.of(2026, 12, 9, 8, 0, 0, 0, tz)))
    }

    @Test
    fun daysAreCountedOnceAndSayTheSameEverywhere() {
        val today = LocalDate.of(2026, 12, 5) // sábado
        // Sábado 5 → miércoles 9: son 4 días (antes un lado decía 5 por contar en la zona del teléfono).
        assertEquals(4L, daysUntil(wed, today))
        assertEquals("En 4 días", inDaysLabel(daysUntil(wed, today)))
        assertEquals("Hoy", inDaysLabel(0))
        assertEquals("Mañana", inDaysLabel(1))
        assertEquals("Ayer", inDaysLabel(-1))
        assertEquals("Hace 3 días", inDaysLabel(-3))
    }

    @Test
    fun everyoneInAConversationGetsADifferentColor() {
        // Lucía y Valeria caían en el mismo verde (R6, defecto 10).
        val people = listOf(
            "c56ea4d06e6e4b57237532cd4" to "Lucía Méndez Arriaga",
            "ce08d1dd4a18c703877519be3" to "Valeria Ortega Luna",
            "m1" to "Mateo Ríos Calderón",
            "u1" to "Adam Pozo",
        )
        val tones = assignPersonTones(people)
        assertEquals(4, tones.values.toSet().size)
        // Estable: otro orden de la lista da lo mismo.
        assertEquals(tones, assignPersonTones(people.reversed()))
        assertTrue(tones.keys.containsAll(people.map { it.first }))
    }

    @Test
    fun thePeopleOfAConversationDifferInHueNotOnlyInName() {
        // R7, defecto 14: Mateo y Valeria caían en dos azules casi iguales. Entre cualquier par del elenco hay al menos 35° de matiz.
        val people = listOf(
            "c56ea4d06e6e4b57237532cd4" to "Lucía Méndez Arriaga",
            "ce08d1dd4a18c703877519be3" to "Valeria Ortega Luna",
            "m1" to "Mateo Ríos Calderón",
            "u1" to "Adam Pozo",
            "d1" to "Daniela Cruz",
        )
        val tones = assignPersonTones(people).values.toList()
        for (i in tones.indices) for (j in i + 1 until tones.size) {
            val d = kotlin.math.abs(hue(tones[i]) - hue(tones[j]))
            assertTrue("matices ${hue(tones[i])} y ${hue(tones[j])}", minOf(d, 360f - d) >= 35f)
        }
    }

    private fun hue(c: androidx.compose.ui.graphics.Color): Float {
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

    @Test
    fun marchSpellsItsMonthWhenTheWeekdayIsAlsoMar() {
        // R7, defecto 12: «mar 2 mar» (martes 2 de marzo) se leía con dos «mar» pegados. R8b, defecto 15: una coma tras el día corto
        // («mar, 2 mar 2027»), no el día completo («martes 2 mar 2027») que mezclaba una palabra entera con abreviaturas.
        val tuesday = LocalDate.of(2027, 3, 2)
        assertEquals("mar, 2 mar 2027", dateShort(tuesday))
        assertEquals("mar, 2 mar 2027", dateShort(tuesday, LocalDate.of(2026, 12, 5)))
        // Los demás días de marzo y los martes de otros meses siguen en el formato corto de siempre (con año, 12-12-2026).
        assertEquals("mié 3 mar 2027", dateShort(LocalDate.of(2027, 3, 3)))
        assertEquals("mar 1 dic 2026", dateShort(LocalDate.of(2026, 12, 1)))
    }

    @Test
    fun noPersonToneIsTheErrorRed() {
        // R8, defecto 17: Valeria iba en #B3261E, el mismo rojo de errores y vencimientos; en un chat suena a alerta.
        val names = (0 until 400).map { "Persona $it Apellido" }
        names.forEach { name ->
            val c = personColor(name)
            val h = hue(c)
            val chroma = maxOf(c.red, c.green, c.blue) - minOf(c.red, c.green, c.blue)
            assertTrue("$name cae en rojo (matiz $h)", chroma < 0.2f || h in 25f..335f)
        }
        // Y los ocho tonos se usan (el índice sigue siendo el de la web).
        assertEquals(8, names.map { toneFor(it) }.toSet().size)
    }

    @Test
    fun aRepeatedNameStillGetsItsOwnTone() {
        val tones = assignPersonTones(listOf("a" to "Ana Ruiz", "b" to "Ana Ruiz"))
        assertNotEquals(tones["a"], tones["b"])
    }
}
