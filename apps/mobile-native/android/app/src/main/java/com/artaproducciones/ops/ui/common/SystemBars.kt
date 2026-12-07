package com.artaproducciones.ops.ui.common

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.mutableIntStateOf

/**
 * Cuántas pantallas piden íconos claros en la barra de estado porque hay una portada o un héroe oscuro detrás (el Evento y el Perfil).
 * Es estado de Compose: la actividad lo lee junto con la entidad y es la ÚNICA que toca el estilo de las barras ([com.artaproducciones.ops.MainActivity]).
 *
 * R12 (defecto 1): antes cada pantalla ponía los íconos con el controlador de la ventana y la actividad, con una guarda `applied`,
 * solo reaplicaba al cambiar la entidad. Dos escritores sobre el mismo estado y una guarda que recordaba lo que NO estaba puesto: al
 * recrearse la actividad (girar, cambiar la letra) las barras podían quedar con el estilo de Auditorio sobre una pantalla de Arta
 * (íconos blancos sobre claro, 1.09:1, en las cinco pestañas «oscuras» de R11). Ahora hay un solo escritor, que reaplica siempre.
 */
internal object StatusBarCover {
    private val count = mutableIntStateOf(0)

    /** ¿Hay alguna portada oscura bajo la barra de estado ahora? */
    val active: Boolean get() = count.intValue > 0

    fun enter() {
        count.intValue += 1
    }

    fun leave() {
        count.intValue = (count.intValue - 1).coerceAtLeast(0)
    }
}

/**
 * Íconos claros en la barra de estado mientras [enabled] (hay una portada o un héroe oscuro detrás); al salir vuelve el estilo de la
 * entidad. En ARTA la barra es de íconos oscuros (tema claro): sobre la foto del evento quedaban negros sobre café oscuro (1.15:1,
 * R10 defecto 1) y no se veía ni la hora ni la batería. Solo avisa: quien pinta las barras es la actividad.
 *
 * Úsese solo si la portada cubre TODO el ancho de la barra de estado: en horizontal el héroe del Evento va de borde a borde, el del
 * Perfil no (R11 defecto 2).
 */
@Composable
internal fun LightStatusIconsOverCover(enabled: Boolean) {
    DisposableEffect(enabled) {
        if (enabled) StatusBarCover.enter()
        onDispose { if (enabled) StatusBarCover.leave() }
    }
}

/**
 * ¿Íconos claros en la barra de estado? Con el tema oscuro (Auditorio) siempre; con el claro (Arta), solo si hay una portada oscura
 * detrás. Pura, para probarla en la JVM.
 */
internal fun lightStatusIcons(darkTheme: Boolean, overCover: Boolean): Boolean = darkTheme || overCover
