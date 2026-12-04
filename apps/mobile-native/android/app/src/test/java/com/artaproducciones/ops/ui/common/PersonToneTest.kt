package com.artaproducciones.ops.ui.common

import org.junit.Assert.assertEquals
import org.junit.Test

/** El mismo nombre cae en el mismo color que en la web (`apps/web/lib/person-tone.ts`). */
class PersonToneTest {
    @Test
    fun matchesWebTones() {
        // Valores calculados con el `toneFor` de la web.
        assertEquals(5, toneFor("Adam Pozo"))
        assertEquals(5, toneFor("Arturo Taja"))
        assertEquals(7, toneFor("Leida Ruiz"))
        assertEquals(6, toneFor("María José Ñúñez"))
    }
}
