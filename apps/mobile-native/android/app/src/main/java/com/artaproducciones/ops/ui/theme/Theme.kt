package com.artaproducciones.ops.ui.theme

import androidx.compose.foundation.shape.CornerBasedShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.ripple.RippleAlpha
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalRippleConfiguration
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RippleConfiguration
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.artaproducciones.ops.data.ActiveEntity
import com.artaproducciones.ops.data.BizEntity

/**
 * Tokens del panel web (capataz de diseño, 12-2026): grises de Apple. ARTA es claro (#f5f5f7 con
 * tarjetas blancas); Auditorio es oscuro (#1c1c1e con tarjetas #2a2a2d). Las dos con las mismas
 * esquinas y el azul del sistema solo para acción y estado. Mismos valores que iOS.
 */
@Immutable
data class ArtaTokens(
    val entity: BizEntity,
    val isDark: Boolean,
    /** Fondo de pantalla. */
    val bg: Color,
    /** Brillo de reflector arriba (solo Auditorio; transparente en ARTA). */
    val glow: Color,
    /** Tarjetas, hojas y diálogos (sólido). */
    val surface: Color,
    /** Menús e inputs. */
    val surfaceSoft: Color,
    /** Relleno neutro: fondo del segmentado, esqueletos, chips de reacción. */
    val fill: Color,
    val text: Color,
    val secondary: Color,
    val tertiary: Color,
    val line: Color,
    val lineStrong: Color,
    /** Acento sólido: tinta en ARTA, plata en Auditorio. */
    val accent: Color,
    /** Acento con su degradado (plata metálica en Auditorio; sólido en ARTA). */
    val accentBrush: Brush,
    val onAccent: Color,
    /** Acento muy tenue: selección, menciones, resaltados. */
    val accentSoft: Color,
    val danger: Color,
    val ok: Color,
    val warn: Color,
    /** Mis burbujas del chat. */
    val mine: Color,
    val onMine: Color,
    val onMineSecondary: Color,
    /** Fondo de la tarjeta (degradado en Auditorio). */
    val cardBrush: Brush,
    val cardRadius: Dp,
    /** Radio de botones, chips y estados. Null = píldora. */
    val controlRadius: Dp?,
    /** Radio de ítems de menú e inputs. */
    val itemRadius: Dp,
    /** Sombra de tarjeta (0 en Auditorio: allí manda la línea). */
    val cardElevation: Dp,
    val shadow: Color,
) {
    val cardShape: CornerBasedShape get() = RoundedCornerShape(cardRadius)
    val controlShape: CornerBasedShape get() = controlRadius?.let { RoundedCornerShape(it) } ?: RoundedCornerShape(percent = 50)
    val itemShape: CornerBasedShape get() = RoundedCornerShape(itemRadius)
    val isPill: Boolean get() = controlRadius == null

    /**
     * Tokens para lo que va dentro de mi burbuja del chat: en ARTA la burbuja es tinta, así que
     * texto, metadatos, citas y adjuntos pasan a blanco; en Auditorio solo se aclara el relleno.
     */
    fun inMine(): ArtaTokens = if (isDark) {
        copy(fill = Color(0x17FFFFFF), surface = Color(0x0FFFFFFF), line = Color(0x1AFFFFFF))
    } else if (mine.luminanceIsLight()) {
        // Burbuja gris clara (como iOS y el panel): el texto sigue oscuro, solo se oscurece el relleno.
        copy(fill = Color(0x0F000000), surface = Color(0x0A000000), line = Color(0x14000000))
    } else {
        copy(
            text = onMine,
            secondary = Color(0xB8FFFFFF),
            tertiary = Color(0x99FFFFFF),
            line = Color(0x29FFFFFF),
            lineStrong = Color(0x70FFFFFF),
            accent = Color.White,
            accentBrush = SolidColor(Color.White),
            onAccent = mine,
            accentSoft = Color(0x24FFFFFF),
            fill = Color(0x1FFFFFFF),
            surface = Color(0x14FFFFFF),
            danger = Color(0xFFFDA29B),
            ok = Color(0xFF75E0A7),
            warn = Color(0xFFFEC84B),
        )
    }

    companion object {
        val ARTA = ArtaTokens(
            entity = BizEntity.ARTA,
            isDark = false,
            bg = Color(0xFFF5F5F7),
            glow = Color.Transparent,
            surface = Color(0xFFFFFFFF),
            surfaceSoft = Color(0xFFFAFAFC),
            fill = Color(0xFFE8E8ED),
            text = Color(0xFF1D1D1F),
            secondary = Color(0xFF515154),
            // AA sobre blanco y sobre #f5f5f7, como la web.
            tertiary = Color(0xFF6E6E73),
            line = Color(0x14000000),
            lineStrong = Color(0x6B000000), // 3:1 en bordes de controles (WCAG 1.4.11; revisión 05-12-2026)
            // R7 (defecto 19): un solo azul para acento, enlaces y botón de entrada ([ArtaBlue], 6.4:1 sobre blanco y 5.8:1 sobre
            // #f5f5f7); antes convivían #006AD6, #0B57D0 y #1A73E8.
            accent = ArtaBlue,
            accentBrush = SolidColor(ArtaBlue),
            onAccent = Color(0xFFFFFFFF),
            accentSoft = ArtaBlue.copy(alpha = 0.10f),
            danger = Color(0xFFD70015),
            // R6 (defecto 24): «En línea» a 5.4:1 sobre blanco (con #248A3D eran 4.40:1).
            ok = Color(0xFF1E7A34),
            warn = Color(0xFFC93400),
            // Mis burbujas en verde claro (#D8F5EA, maqueta de Android aprobada 05-12-2026); el texto sigue oscuro.
            mine = Color(0xFFD8F5EA),
            onMine = Color(0xFF1D1D1F),
            onMineSecondary = Color(0xFF3F4A45),
            cardBrush = SolidColor(Color(0xFFFFFFFF)),
            cardRadius = 14.dp,
            controlRadius = null,
            itemRadius = 8.dp,
            cardElevation = 2.dp,
            shadow = Color(0x1F000000),
        )

        val AUDITORIO = ArtaTokens(
            entity = BizEntity.EXPLANADA,
            isDark = true,
            bg = Color(0xFF1C1C1E),
            glow = Color.Transparent,
            surface = Color(0xFF2A2A2D),
            surfaceSoft = Color(0xFF2C2C30),
            fill = Color(0xFF3A3A3C),
            text = Color(0xFFF5F5F7),
            secondary = Color(0xFFC2C2C8),
            // AA sobre las tarjetas #2a2a2d, como la web.
            tertiary = Color(0xFFA8A8B0),
            line = Color(0x14FFFFFF),
            lineStrong = Color(0x70FFFFFF),
            accent = Color(0xFF0A84FF),
            accentBrush = SolidColor(Color(0xFF0A84FF)),
            // Blanco sobre #0a84ff da 3.7:1 (no pasa AA); ningún azul pasa a la vez sobre el fondo oscuro y con
            // texto blanco, así que el texto de los botones va casi negro: 5.4:1.
            onAccent = Color(0xFF0A0A0B),
            accentSoft = Color(0x2E0A84FF),
            danger = Color(0xFFFF6961),
            ok = Color(0xFF30D158),
            warn = Color(0xFFFF9F0A),
            mine = Color(0xFF3A3A3C),
            onMine = Color(0xFFF5F5F7),
            onMineSecondary = Color(0xFFC2C2C8),
            cardBrush = SolidColor(Color(0xFF2A2A2D)),
            cardRadius = 14.dp,
            controlRadius = null,
            itemRadius = 8.dp,
            cardElevation = 0.dp,
            shadow = Color.Transparent,
        )

        fun of(entity: BizEntity): ArtaTokens = if (entity == BizEntity.EXPLANADA) AUDITORIO else ARTA
    }
}

/** Tokens de la entidad activa (los provee [ArtaTheme]). */
/**
 * Tokens únicos de color de la app (R7, defecto 19): un azul y dos verdes azulados, cada uno con su papel.
 * [ArtaBlue] es el azul del acento de ARTA, de los enlaces y del módulo Inicio/Sitio; [ChatTeal] el relleno del módulo Chat
 * (FAB, globos, íconos, 4.7:1 con blanco) y [ChatTealText] el mismo verde azulado como texto (horas, «Mensajes nuevos»,
 * palomitas: 6.1:1 sobre #F5F5F7 y 5.5:1 sobre el fondo del chat #EFEAE2).
 */
val ArtaBlue = Color(0xFF0B57D0)
val ChatTeal = Color(0xFF008274)
val ChatTealText = Color(0xFF00695C)

/**
 * El verde azulado del Chat como texto en el tema oscuro (R9, defecto 3): `#4DB6AC`, 6.97:1 sobre el fondo `#1C1C1E` y 5.86:1 sobre las
 * tarjetas `#2A2A2D`. Antes la hora de lo no leído y las palomitas tomaban el acento oscuro (el azul de iOS `#0A84FF`) junto a globos
 * verde azulado: era la única pantalla oscura donde un módulo cambiaba de color.
 */
val ChatTealTextDark = Color(0xFF4DB6AC)

/**
 * El verde azulado del Chat como texto o palomita (R8, defectos 8 y 17): [ChatTealText] sobre los fondos claros (6.1:1 sobre
 * #F5F5F7, 5.5:1 sobre el fondo del chat y sobre mis burbujas) y [ChatTealTextDark] en el tema oscuro (R9, defecto 3: ya no el azul del acento). La lista y el hilo lo usan
 * igual para la hora de lo no leído y las palomitas de «visto».
 */
@Composable
@ReadOnlyComposable
fun chatTealText(): Color = if (LocalArtaTokens.current.isDark) ChatTealTextDark else ChatTealText

val LocalArtaTokens = staticCompositionLocalOf { ArtaTokens.ARTA }

/** Entidad activa para las pantallas (la provee [ArtaTheme]). */
val LocalActiveEntity = staticCompositionLocalOf { BizEntity.ARTA }

/**
 * Atajos a los tokens de la entidad activa. Los nombres viejos se conservan (todas las pantallas
 * los usan): `Gold` es el acento (tinta en ARTA, plata en Auditorio), `Muted` el texto secundario,
 * `BgElev` la superficie de tarjeta y `Surface2` el relleno neutro.
 */
object ArtaColors {
    val Bg: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.bg
    val BgElev: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.surface
    val SurfaceSoft: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.surfaceSoft
    val Surface2: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.fill
    val Line: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.line
    val LineStrong: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.lineStrong
    val Text: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.text
    val Muted: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.secondary
    val Tertiary: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.tertiary
    val Danger: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.danger
    val Ok: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.ok
    val Warn: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.warn

    /** Texto sobre un botón de peligro: blanco en ARTA, negro sobre el coral de Auditorio. */
    val OnDanger: Color @Composable @ReadOnlyComposable get() = Color.White

    /** Estado «en curso / visto»: monocromo, el texto principal. */
    val Read: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.text

    /** Acento de la entidad activa (nombre histórico: antes era dorado). */
    val Gold: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.accent
    val OnAccent: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.onAccent
    val GoldSoft: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.accentSoft
    val Mine: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.mine
    val OnMine: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.onMine
    val OnMineSecondary: Color @Composable @ReadOnlyComposable get() = LocalArtaTokens.current.onMineSecondary

    /** Globo de sin leer: el rojo del panel (`--badge`, #D70015) con número blanco, igual en las dos entidades. */
    val Badge: Color @Composable @ReadOnlyComposable get() = Color(0xFFD70015)
}

private fun schemeFor(t: ArtaTokens): ColorScheme = if (t.isDark) {
    darkColorScheme(
        primary = t.accent,
        onPrimary = t.onAccent,
        primaryContainer = t.fill,
        onPrimaryContainer = t.text,
        inversePrimary = ArtaBlue,
        secondary = t.accent,
        onSecondary = t.onAccent,
        secondaryContainer = t.fill,
        onSecondaryContainer = t.text,
        tertiary = t.accent,
        onTertiary = t.onAccent,
        tertiaryContainer = t.fill,
        onTertiaryContainer = t.text,
        background = t.bg,
        onBackground = t.text,
        surface = t.surface,
        onSurface = t.text,
        surfaceVariant = t.fill,
        onSurfaceVariant = t.secondary,
        surfaceTint = Color.Transparent,
        inverseSurface = t.accent,
        inverseOnSurface = t.onAccent,
        error = t.danger,
        onError = t.onAccent,
        errorContainer = Color(0xFF3A1714),
        onErrorContainer = Color(0xFFFECDCA),
        outline = t.lineStrong,
        outlineVariant = t.line,
        scrim = Color.Black,
        surfaceBright = t.fill,
        surfaceDim = t.bg,
        surfaceContainerLowest = t.bg,
        surfaceContainerLow = t.surface,
        surfaceContainer = t.surface,
        surfaceContainerHigh = t.surfaceSoft,
        surfaceContainerHighest = t.fill,
    )
} else {
    lightColorScheme(
        primary = t.accent,
        onPrimary = t.onAccent,
        primaryContainer = t.fill,
        onPrimaryContainer = t.text,
        inversePrimary = Color(0xFF0A84FF),
        secondary = t.accent,
        onSecondary = t.onAccent,
        secondaryContainer = t.fill,
        onSecondaryContainer = t.text,
        tertiary = t.accent,
        onTertiary = t.onAccent,
        tertiaryContainer = t.fill,
        onTertiaryContainer = t.text,
        background = t.bg,
        onBackground = t.text,
        surface = t.surface,
        onSurface = t.text,
        surfaceVariant = t.fill,
        onSurfaceVariant = t.secondary,
        surfaceTint = Color.Transparent,
        inverseSurface = t.accent,
        inverseOnSurface = t.onAccent,
        error = t.danger,
        onError = Color.White,
        errorContainer = Color(0xFFFEE4E2),
        onErrorContainer = Color(0xFF7A271A),
        outline = t.lineStrong,
        outlineVariant = t.line,
        scrim = Color.Black,
        surfaceBright = t.surface,
        surfaceDim = t.fill,
        surfaceContainerLowest = t.surface,
        surfaceContainerLow = t.surfaceSoft,
        surfaceContainer = t.surface,
        surfaceContainerHigh = t.surface,
        surfaceContainerHighest = t.fill,
    )
}

/** Las mismas esquinas en las dos entidades, como el panel web. */
@Suppress("UNUSED_PARAMETER")
private fun shapesFor(t: ArtaTokens): Shapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(percent = 50),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(20.dp),
    extraLarge = RoundedCornerShape(24.dp),
)

/**
 * Ripple por entidad: sobre el papel de ARTA un velo de tinta muy tenue (el de Material se ve
 * sucio); sobre el negro del Auditorio un brillo un punto más presente para que se note.
 */
private val RIPPLE_ARTA = RippleAlpha(draggedAlpha = 0.10f, focusedAlpha = 0.10f, hoveredAlpha = 0.05f, pressedAlpha = 0.07f)
private val RIPPLE_AUDITORIO = RippleAlpha(draggedAlpha = 0.16f, focusedAlpha = 0.14f, hoveredAlpha = 0.08f, pressedAlpha = 0.13f)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ArtaTheme(content: @Composable () -> Unit) {
    val entity = ActiveEntity.current
    val tokens = ArtaTokens.of(entity)
    val scheme = remember(entity) { schemeFor(tokens) }
    val shapes = remember(entity) { shapesFor(tokens) }
    val ripple = remember(entity) { RippleConfiguration(rippleAlpha = if (tokens.isDark) RIPPLE_AUDITORIO else RIPPLE_ARTA) }
    MaterialTheme(colorScheme = scheme, typography = ArtaTypography, shapes = shapes) {
        // Las pantallas que no viven dentro de un Scaffold/Surface (detalle de tarea y de evento,
        // aprobaciones, eventos) heredaban el color de contenido por omisión de Material3: se fija
        // el texto de la entidad para que nada salga con el contraste del otro modo.
        CompositionLocalProvider(
            LocalArtaTokens provides tokens,
            LocalContentColor provides tokens.text,
            LocalActiveEntity provides entity,
            LocalRippleConfiguration provides ripple,
            content = content,
        )
    }
}

/** Color claro (burbuja gris) contra oscuro (burbuja de tinta): decide cómo se pinta lo que va dentro. */
private fun Color.luminanceIsLight(): Boolean = (0.2126f * red + 0.7152f * green + 0.0722f * blue) > 0.6f
