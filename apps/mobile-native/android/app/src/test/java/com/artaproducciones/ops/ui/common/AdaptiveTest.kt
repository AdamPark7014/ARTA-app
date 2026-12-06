package com.artaproducciones.ops.ui.common

import com.artaproducciones.ops.data.api.ApiMessages
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** R9 (defectos 1, 2 y 4): navegación adaptable, letra grande y texto de error. */
class AdaptiveTest {
    @Test
    fun aPhoneInPortraitKeepsTheBottomBar() {
        // 360 x 800 dp, 390 x 844 dp y el teléfono grande de la matriz.
        assertEquals(NavLayout.Bar, navLayoutFor(360, 800))
        assertEquals(NavLayout.Bar, navLayoutFor(390, 844))
        assertEquals(NavLayout.Bar, navLayoutFor(430, 932))
    }

    @Test
    fun aPhoneOnItsSideOrATabletGetsTheNavigationRail() {
        // Horizontal: 914 x 411 dp (la captura 34) y el 844 x 390 de la matriz; el alto compacto no pasa de 480 dp.
        assertEquals(NavLayout.Rail, navLayoutFor(914, 411))
        assertEquals(NavLayout.Rail, navLayoutFor(844, 390))
        // Tabletas: 820 x 1180 en vertical y 1180 x 820 en horizontal.
        assertEquals(NavLayout.Rail, navLayoutFor(820, 1180))
        assertEquals(NavLayout.Rail, navLayoutFor(1180, 820))
        // El límite: 480 dp de alto ya no es compacto; 600 dp de ancho ya es medio.
        assertEquals(NavLayout.Bar, navLayoutFor(480, 480))
        assertEquals(NavLayout.Rail, navLayoutFor(479, 479))
        assertEquals(NavLayout.Rail, navLayoutFor(600, 900))
        assertEquals(NavLayout.Bar, navLayoutFor(599, 900))
    }

    @Test
    fun contentHasAReadableMaximumWidth() {
        assertTrue(CONTENT_MAX_WIDTH_DP in 600..720)
    }

    @Test
    fun theLauncherGridLosesColumnsAsTheSystemFontGrows() {
        assertEquals(4, launcherColumns(1.0f))
        assertEquals(4, launcherColumns(1.3f))
        assertEquals(3, launcherColumns(1.5f))
        assertEquals(3, launcherColumns(1.7f))
        // Con letra al 200 %: dos columnas, «Calendario» y «Campañas» caben enteras.
        assertEquals(2, launcherColumns(2.0f))
    }

    @Test
    fun largeFontStartsAboveTheChromeCap() {
        assertFalse(isLargeFont(1.0f))
        assertFalse(isLargeFont(1.3f))
        assertTrue(isLargeFont(1.31f))
        assertTrue(isLargeFont(2.0f))
    }

    @Test
    fun anErrorScreenNeverShowsATechnicalServerMessage() {
        val generic = ApiMessages.LOAD_FAILED_HELP
        assertEquals(generic, ApiMessages.loadErrorText("Error simulado del modo demo"))
        assertEquals(generic, ApiMessages.loadErrorText("Internal Server Error"))
        assertEquals(generic, ApiMessages.loadErrorText("Servicio no disponible"))
        assertEquals(generic, ApiMessages.loadErrorText(""))
        assertEquals(generic, ApiMessages.loadErrorText(null))
        // Los textos propios de la app sí dicen algo útil y pasan.
        assertEquals(ApiMessages.OFFLINE, ApiMessages.loadErrorText(ApiMessages.OFFLINE))
        assertEquals(ApiMessages.NO_PERMISSION, ApiMessages.loadErrorText(ApiMessages.NO_PERMISSION))
        assertEquals(ApiMessages.SESSION_ENDED, ApiMessages.loadErrorText(ApiMessages.SESSION_ENDED))
        // Nada de «modo demo» ni de jerga técnica en lo que ve el usuario.
        listOf(ApiMessages.LOAD_FAILED_TITLE, ApiMessages.LOAD_FAILED_HELP, ApiMessages.SERVER_PROBLEM).forEach {
            assertFalse("«$it»", it.lowercase().let { t -> "demo" in t || "simulad" in t || "exception" in t })
        }
    }
}
