package com.artaproducciones.ops.ui.common

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * R12 (defecto 1): las barras del sistema las pinta un solo escritor (la actividad) a partir de la entidad y de si hay una portada oscura
 * bajo la barra de estado. Aquí, las reglas puras de esa decisión.
 */
class SystemBarsTest {
    @Test
    fun auditorioAlwaysHasLightIcons() {
        assertTrue(lightStatusIcons(darkTheme = true, overCover = false))
        assertTrue(lightStatusIcons(darkTheme = true, overCover = true))
    }

    @Test
    fun artaHasDarkIconsUnlessACoverIsBehindTheBar() {
        assertFalse(lightStatusIcons(darkTheme = false, overCover = false))
        assertTrue(lightStatusIcons(darkTheme = false, overCover = true))
    }

    @Test
    fun theCoverCounterBalancesAndNeverGoesNegative() {
        // Evento y Perfil pueden estar los dos en la pila: sigue activa hasta que sale el último.
        assertFalse(StatusBarCover.active)
        StatusBarCover.enter()
        StatusBarCover.enter()
        assertTrue(StatusBarCover.active)
        StatusBarCover.leave()
        assertTrue(StatusBarCover.active)
        StatusBarCover.leave()
        assertFalse(StatusBarCover.active)
        // Un `leave` de más (la pantalla se descartó dos veces) no deja el contador en -1.
        StatusBarCover.leave()
        StatusBarCover.enter()
        assertTrue(StatusBarCover.active)
        StatusBarCover.leave()
        assertFalse(StatusBarCover.active)
    }
}
