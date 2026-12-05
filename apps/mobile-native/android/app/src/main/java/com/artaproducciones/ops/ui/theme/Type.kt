package com.artaproducciones.ops.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/**
 * Revisión 05-12-2026 (maqueta de Android aprobada por Adam): la app usa la letra del sistema, que en Android
 * es Roboto, como el resto de las apps de Material 3. Antes era Inter / Inter Tight (la del sitio y de iOS). Los
 * nombres [Inter] e [InterTight] se conservan para no tocar cada pantalla: los dos apuntan a la letra del
 * sistema. Sin tracking negativo (la letra del sistema ya viene espaciada para leerse bien en pantalla).
 * Los archivos `res/font/inter*.ttf` quedan sin uso.
 */
val Inter: FontFamily = FontFamily.Default
val InterTight: FontFamily = FontFamily.Default

/** Cifras tabulares (horas, montos, contadores). */
const val TABULAR = "tnum"

private val base = Typography()

private fun TextStyle.sys(weight: FontWeight? = null) = copy(
    fontFamily = Inter,
    fontWeight = weight ?: fontWeight,
    letterSpacing = 0.sp,
)

val ArtaTypography = Typography(
    displayLarge = base.displayLarge.sys(FontWeight.Medium),
    displayMedium = base.displayMedium.sys(FontWeight.Medium),
    displaySmall = base.displaySmall.sys(FontWeight.Medium),
    headlineLarge = base.headlineLarge.sys(FontWeight.Medium),
    headlineMedium = base.headlineMedium.sys(FontWeight.Medium),
    headlineSmall = base.headlineSmall.sys(FontWeight.Medium),
    titleLarge = base.titleLarge.sys(FontWeight.Medium),
    titleMedium = base.titleMedium.sys(FontWeight.Medium),
    titleSmall = base.titleSmall.sys(FontWeight.Medium),
    bodyLarge = base.bodyLarge.sys(),
    bodyMedium = base.bodyMedium.sys(),
    bodySmall = base.bodySmall.sys(),
    labelLarge = base.labelLarge.sys(FontWeight.Medium),
    labelMedium = base.labelMedium.sys(FontWeight.Medium),
    labelSmall = base.labelSmall.sys(FontWeight.Medium),
)

/** Estilos propios del sistema visual (SISTEMA-VISUAL.md › Tipografía). */
object ArtaType {
    /** Etiqueta: se lee como frase, sin mayúsculas forzadas. */
    val Cap = TextStyle(fontFamily = Inter, fontWeight = FontWeight.Normal, fontSize = 13.sp, lineHeight = 18.sp)

    /** Saludo de Inicio («Buenos días, Demo»). */
    val Greeting = TextStyle(fontFamily = Inter, fontWeight = FontWeight.Medium, fontSize = 26.sp, lineHeight = 32.sp)

    /**
     * Título de la barra superior de Material 3 (22 sp, como la maqueta): el mismo en Eventos, Tareas, Chat, Todo y
     * Avisos para que todos queden a la misma altura.
     */
    val ScreenTitle = TextStyle(fontFamily = Inter, fontWeight = FontWeight.Medium, fontSize = 22.sp, lineHeight = 28.sp)

    /** Cifra de tarjeta: con peso y tabular. */
    val Kpi = TextStyle(
        fontFamily = Inter,
        fontWeight = FontWeight.Medium,
        fontSize = 28.sp,
        lineHeight = 34.sp,
        fontFeatureSettings = TABULAR,
    )

    /** Título de panel. */
    val PanelTitle = TextStyle(fontFamily = Inter, fontWeight = FontWeight.Medium, fontSize = 15.sp, lineHeight = 20.sp)

    /** Estado (píldora): chico, pero en frase. */
    val Status = TextStyle(fontFamily = Inter, fontWeight = FontWeight.Medium, fontSize = 12.sp, lineHeight = 16.sp)

    /** Horas y montos. */
    val Time = TextStyle(fontFamily = Inter, fontWeight = FontWeight.Normal, fontSize = 12.sp, lineHeight = 16.sp, fontFeatureSettings = TABULAR)
}
