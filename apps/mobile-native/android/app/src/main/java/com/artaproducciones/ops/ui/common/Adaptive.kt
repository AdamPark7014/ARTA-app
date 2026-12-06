package com.artaproducciones.ops.ui.common

import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Cómo se adapta la app al tamaño de la pantalla y a la letra del sistema (R9, defectos 1 y 2). Las reglas viven aquí, sin Compose
 * en las funciones puras, para probarlas en la JVM; los componentes solo las leen.
 */

/** Clases de tamaño de ventana de Material 3: por debajo de 480 dp de alto es «compacto» (teléfono acostado); desde 600 dp de ancho, «medio». */
const val COMPACT_HEIGHT_DP = 480
const val MEDIUM_WIDTH_DP = 600

/**
 * Ancho máximo del contenido (Material 3, «readable width»): en un teléfono acostado o en una tableta el contenido deja de
 * estirarse a todo el ancho y se centra; la barra de navegación lateral sí queda en el borde.
 */
const val CONTENT_MAX_WIDTH_DP = 640

/** Dónde van las pestañas: abajo en un teléfono vertical, en un riel lateral cuando falta alto o sobra ancho. */
enum class NavLayout { Bar, Rail }

/**
 * Riel lateral cuando la ventana es de alto compacto (teléfono horizontal: la barra de abajo se comía el 25 % de la altura) o
 * de ancho medio o mayor (tableta); barra inferior en el resto.
 */
fun navLayoutFor(widthDp: Int, heightDp: Int): NavLayout =
    if (heightDp < COMPACT_HEIGHT_DP || widthDp >= MEDIUM_WIDTH_DP) NavLayout.Rail else NavLayout.Bar

/** Letra del sistema hasta la que la barra de pestañas, el segmentado y los globos escalan; más allá se queda en este tope (Material). */
const val CHROME_FONT_SCALE_CAP = 1.3f

/** Letra del sistema desde la que la rejilla de «Todo» baja de columnas para que los nombres quepan sin partirse. */
private const val GRID_FONT_SCALE_THREE = 1.3f
private const val GRID_FONT_SCALE_TWO = 1.7f

/** Columnas de la rejilla de módulos de «Todo» e Inicio según la letra del sistema: 4 normal, 3 hasta 1.7 y 2 con letra muy grande. */
fun launcherColumns(fontScale: Float): Int = when {
    fontScale > GRID_FONT_SCALE_TWO -> 2
    fontScale > GRID_FONT_SCALE_THREE -> 3
    else -> 4
}

/** ¿La letra del sistema pasa del tope de la barra y los segmentados? Entonces estos sueltan lo accesorio (palomita, globos). */
fun isLargeFont(fontScale: Float): Boolean = fontScale > CHROME_FONT_SCALE_CAP

/**
 * Tamaño en sp de [base] sp que con la letra del sistema al máximo no pasa de [maxScale] veces [base] (la barra de pestañas y el
 * segmentado: con letra al 200 % «Eventos» se cortaba a «Evento»). Con letra normal es [base] sp tal cual.
 */
@Composable
@ReadOnlyComposable
fun cappedSp(base: Float, maxScale: Float = CHROME_FONT_SCALE_CAP): TextUnit {
    val density = LocalDensity.current
    return if (density.fontScale <= maxScale) base.sp else with(density) { (base * maxScale).dp.toSp() }
}

/** [size] dp convertidos a sp que NO crecen con la letra del sistema (iniciales de un avatar, texto de un globo): el contenedor es de dp fijos. */
@Composable
@ReadOnlyComposable
fun fixedSp(size: Float): TextUnit = with(LocalDensity.current) { size.dp.toSp() }
