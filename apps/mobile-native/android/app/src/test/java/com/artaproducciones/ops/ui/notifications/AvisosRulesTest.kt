package com.artaproducciones.ops.ui.notifications

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Avisos con letra grande (ronda 11, defectos 4 y 11 de la revisión R10): el detalle ya no se parte a media palabra ni pierde el nombre. */
class AvisosRulesTest {
    @Test
    fun theDotStaysWithTheWordBeforeItAndTheNextWordCanWrap() {
        val glued = glueDots("Anticipo de hospedaje · \$8,400 · Noche de Boleros")
        // El punto pegado a lo anterior (espacio duro antes) y un espacio normal después: ahí puede cortar el renglón.
        assertEquals("Anticipo de hospedaje · \$8,400 · Noche de Boleros", glued)
        // Nunca un punto solo al inicio de un renglón: no queda ningún « ·» con espacio normal antes.
        assertFalse(glued.contains(" ·"))
        // Y la palabra de después sí tiene un punto de corte (R10: «Noch/e» se partía porque todo iba pegado).
        assertTrue(glued.contains("· Noche"))
    }

    @Test
    fun aDetailWithoutDotsIsLeftAlone() {
        assertEquals("Lucía M. te asignó una tarea", glueDots("Lucía M. te asignó una tarea"))
        assertEquals("", glueDots(""))
    }

    @Test
    fun theDetailGetsAFourthLineOnlyWithVeryLargeText() {
        assertEquals(3, noticeBodyMaxLines(1.0f))
        assertEquals(3, noticeBodyMaxLines(1.3f))
        assertEquals(3, noticeBodyMaxLines(1.5f))
        assertEquals(4, noticeBodyMaxLines(1.51f))
        assertEquals(4, noticeBodyMaxLines(2.0f))
    }
}
