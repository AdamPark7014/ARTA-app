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
        assertEquals("mié 9 dic · 20:30", dateTimeShort(z))
        assertEquals(wed, z.toLocalDate())
    }

    @Test
    fun longAndShortDatesAreTheOnlyTwoFormats() {
        assertEquals("miércoles 9 de diciembre de 2026", dateLong(wed))
        assertEquals("mié 9 dic", dateShort(wed))
        assertEquals("mié 9 dic", dateShort(wed, LocalDate.of(2026, 12, 5)))
        // El año solo sale si no es el de hoy, al final y sin coma.
        assertEquals("vie 19 feb 2027", dateShort(LocalDate.of(2027, 2, 19), LocalDate.of(2026, 12, 5)))
        assertEquals("sáb 5 dic", dateShort(LocalDate.of(2026, 12, 5)))
        assertEquals("domingo 1 de noviembre de 2026", dateLong(LocalDate.of(2026, 11, 1)))
    }

    @Test
    fun hoursAreAlways24h() {
        val tz = ZoneId.of("America/Mexico_City")
        assertEquals("20:30", timeShort(ZonedDateTime.of(2026, 12, 9, 20, 30, 0, 0, tz)))
        assertEquals("09:05", timeShort(ZonedDateTime.of(2026, 12, 9, 9, 5, 0, 0, tz)))
        assertEquals("00:00", timeShort(ZonedDateTime.of(2026, 12, 9, 0, 0, 0, 0, tz)))
        assertEquals("mié 9 dic · 08:00", dateTimeShort(ZonedDateTime.of(2026, 12, 9, 8, 0, 0, 0, tz)))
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
    fun aRepeatedNameStillGetsItsOwnTone() {
        val tones = assignPersonTones(listOf("a" to "Ana Ruiz", "b" to "Ana Ruiz"))
        assertNotEquals(tones["a"], tones["b"])
    }
}
