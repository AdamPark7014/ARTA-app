package com.artaproducciones.ops.ui.theme

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Payments
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.PathBuilder
import androidx.compose.ui.graphics.vector.path
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.artaproducciones.ops.data.api.ApiClient
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.demo.DemoMode
import com.artaproducciones.ops.ui.common.cappedSp
import com.artaproducciones.ops.ui.common.isLargeFont
import com.artaproducciones.ops.ui.more.moduleColor
import java.text.Normalizer

/*
 * Revisión 05-12-2026 (maqueta de Android aprobada por Adam): las piezas de Material 3 que comparten Inicio, Eventos,
 * Tareas, Chat, Conversación, Avisos, Perfil y Todo. Una sola forma de barra superior, botón flotante, chips con
 * palomita, buscador redondo, tarjeta, etiqueta de estado y botones, cada una en el color de su módulo.
 */

/**
 * Color de cada módulo. El mapa vive en `moduleColor(path)` (Más › Todo); aquí solo se nombran los que usan las
 * pantallas, para no repetir rutas ni valores.
 */
object ModuleTint {
    val Inicio: Color get() = moduleColor("/dashboard")
    val Eventos: Color get() = moduleColor("/events")
    val Tareas: Color get() = moduleColor("/tasks")
    val Chat: Color get() = moduleColor("/chat")
    val Ordenes: Color get() = moduleColor("/purchase-orders")
    val Finanzas: Color get() = moduleColor("/administracion")
    val Anticipos: Color get() = moduleColor("/advances")
    val Calendario: Color get() = moduleColor("/calendar")
    val Ubicacion: Color get() = moduleColor("/ubicacion")
    val Carpetas: Color get() = moduleColor("/folders")

    /** El morado de Eventos en su extremo oscuro (cabecera del detalle del evento: degradado `6A1B9A` → `8E24AA`). */
    val EventosDeep = Color(0xFF6A1B9A)

    /** «Todo» no es un módulo: grafito neutro (la píldora de la barra sale gris). */
    val Todo = Color(0xFF3C4043)
}

// ─── Contraste ──────────────────────────────────────────────────────────────

private fun contrastOf(a: Color, b: Color): Float {
    val la = a.luminance() + 0.05f
    val lb = b.luminance() + 0.05f
    return maxOf(la, lb) / minOf(la, lb)
}

/**
 * El color del módulo como relleno con texto blanco encima (botón, botón flotante, globo): si el color pleno no da 4.5:1
 * con el blanco, se oscurece lo mínimo (el verde de Finanzas y el verde azulado del Chat quedaban en 4.2–4.3).
 */
fun Color.solid(min: Float = 4.5f): Color {
    var c = this
    var i = 0
    while (contrastOf(Color.White, c) < min && i < 24) {
        c = lerp(c, Color.Black, 0.04f)
        i++
    }
    return c
}

/**
 * El color del módulo como texto sobre [background]: en fondo claro se oscurece y en fondo oscuro (Auditorio) se aclara,
 * lo mínimo para llegar a [min]:1.
 */
fun Color.asTextOn(background: Color, min: Float = 4.5f): Color {
    var c = this
    val toward = if (background.luminance() > 0.5f) Color.Black else Color.White
    var i = 0
    while (contrastOf(c, background) < min && i < 24) {
        c = lerp(c, toward, 0.05f)
        i++
    }
    return c
}

/** El color del módulo como texto legible sobre las tarjetas de la entidad activa. */
@Composable
@ReadOnlyComposable
fun Color.asText(): Color = asTextOn(LocalArtaTokens.current.surface)

/**
 * Dentro de un módulo el «acento» de la entidad (azul en ARTA, plata en Auditorio) cede su lugar al color del módulo (R6,
 * defecto 10): en el Chat, «Mensajes nuevos», «Fijado», «1 respuesta ›» y los controles dejan de ir en azul y toman el verde
 * azulado de Chat. Los colores salen con contraste de texto sobre la superficie ([asText]).
 */
@Composable
fun ModuleAccentScope(color: Color, content: @Composable () -> Unit) {
    val t = LocalArtaTokens.current
    // El verde azulado del Chat como texto es uno solo: [ChatTealText] en claro (R7 defecto 6) y [ChatTealTextDark] en oscuro (R9 defecto 3).
    val text = if (color == ChatTeal) (if (t.isDark) ChatTealTextDark else ChatTealText) else color.asText()
    androidx.compose.runtime.CompositionLocalProvider(
        LocalArtaTokens provides t.copy(
            accent = text,
            accentBrush = androidx.compose.ui.graphics.SolidColor(text),
            onAccent = if (t.isDark) Color.Black else Color.White,
            accentSoft = color.copy(alpha = 0.14f),
        ),
        content = content,
    )
}

/** Velo del color del módulo sobre [over] (por omisión la superficie): chip elegido, píldora de la barra, buscador. */
@Composable
@ReadOnlyComposable
fun Color.tinted(amount: Float, over: Color = LocalArtaTokens.current.surface): Color = copy(alpha = amount).compositeOver(over)

// ─── Barra superior ─────────────────────────────────────────────────────────

/**
 * `TopAppBar` de Material 3 con el título a 22 sp (como la maqueta) y, debajo, una línea de resumen opcional. Todas las
 * pestañas la usan, así los títulos quedan a la misma altura. [titleContent] reemplaza el texto (Inicio pone la marca).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ArtaTopBar(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    onBack: (() -> Unit)? = null,
    titleContent: (@Composable () -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {},
) {
    val t = LocalArtaTokens.current
    Column(modifier.fillMaxWidth()) {
        TopAppBar(
            title = {
                if (titleContent != null) {
                    titleContent()
                } else {
                    Text(title, style = ArtaType.ScreenTitle, color = t.text, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.semantics { heading() })
                }
            },
            navigationIcon = {
                if (onBack != null) IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Atrás") }
            },
            actions = actions,
            // Las pestañas viven dentro de un Scaffold que ya libra la barra de estado.
            windowInsets = WindowInsets(0, 0, 0, 0),
            colors = TopAppBarDefaults.topAppBarColors(
                containerColor = Color.Transparent,
                scrolledContainerColor = Color.Transparent,
                titleContentColor = t.text,
                navigationIconContentColor = t.text,
                actionIconContentColor = t.text,
            ),
        )
        if (subtitle != null) {
            Text(
                subtitle,
                style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
                color = t.secondary,
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, bottom = 12.dp),
            )
        }
    }
}

// ─── Botón flotante ─────────────────────────────────────────────────────────

/** Botón flotante extendido en el color del módulo («Nuevo evento», «Nueva tarea», «Nuevo chat»). */
@Composable
fun ArtaFab(
    label: String,
    color: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector = Icons.Filled.Add,
    expanded: Boolean = true,
) {
    ExtendedFloatingActionButton(
        onClick = onClick,
        modifier = modifier,
        expanded = expanded,
        containerColor = color.solid(),
        contentColor = Color.White,
        shape = RoundedCornerShape(16.dp),
        elevation = FloatingActionButtonDefaults.elevation(defaultElevation = 6.dp, pressedElevation = 8.dp),
        icon = { Icon(icon, contentDescription = null, modifier = Modifier.size(24.dp)) },
        text = { Text(label, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium), maxLines = 1) },
    )
}

// ─── Chips con palomita ─────────────────────────────────────────────────────

/**
 * `FilterChip` de Material 3: el elegido lleva palomita y el velo del color del módulo; los demás, borde de 3:1.
 * (Reemplaza al segmentado estilo iOS.)
 */
@Composable
fun ArtaFilterChip(
    label: String,
    selected: Boolean,
    color: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    /** Relleno a los lados del texto (R12, igual que iOS): el de Material 3 son 16 dp; la fila de chips de Chat usa 13 para que los cuatro quepan sin cortar el último. */
    horizontalPadding: Dp = CHIP_LABEL_PADDING,
) {
    val t = LocalArtaTokens.current
    // Material 3 no deja cambiar el relleno del chip: se le quita al texto lo que sobra de los 16 dp de siempre.
    val trim = (CHIP_LABEL_PADDING - horizontalPadding).coerceAtLeast(0.dp)
    FilterChip(
        selected = selected,
        onClick = onClick,
        modifier = modifier,
        label = {
            Text(
                label,
                style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium),
                maxLines = 1,
                modifier = if (trim > 0.dp) Modifier.trimHorizontally(trim) else Modifier,
            )
        },
        leadingIcon = if (selected) {
            { Icon(Icons.Filled.Check, contentDescription = null, modifier = Modifier.size(FilterChipDefaults.IconSize)) }
        } else {
            null
        },
        shape = RoundedCornerShape(8.dp),
        colors = FilterChipDefaults.filterChipColors(
            containerColor = Color.Transparent,
            labelColor = t.text,
            iconColor = t.text,
            selectedContainerColor = color.tinted(if (t.isDark) 0.30f else 0.16f),
            selectedLabelColor = t.text,
            selectedLeadingIconColor = t.text,
        ),
        border = FilterChipDefaults.filterChipBorder(
            enabled = true,
            selected = selected,
            borderColor = t.lineStrong,
            selectedBorderColor = Color.Transparent,
        ),
    )
}

/** Relleno a los lados del texto de un chip de Material 3 sin ícono (8 dp de contenedor y 8 de separador). */
private val CHIP_LABEL_PADDING = 16.dp

/** Mide [amount] menos a cada lado y deja el contenido centrado: el chip se angosta sin recortar el texto (que no cambia de tamaño). */
private fun Modifier.trimHorizontally(amount: Dp): Modifier = layout { measurable, constraints ->
    val placeable = measurable.measure(constraints)
    val cut = amount.roundToPx()
    layout((placeable.width - cut * 2).coerceAtLeast(0), placeable.height) { placeable.placeRelative(-cut, 0) }
}

// ─── Buscador ───────────────────────────────────────────────────────────────

/** Buscador redondo de 52 dp con el tinte del módulo (tipo `SearchBar` de Material 3). */
@Composable
fun ArtaSearchBar(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    color: Color,
    modifier: Modifier = Modifier,
    leading: @Composable (() -> Unit)? = null,
) {
    val t = LocalArtaTokens.current
    val base = if (t.isDark) t.fill else Color(0xFFEFEDF1)
    Row(
        modifier
            .fillMaxWidth()
            .height(52.dp)
            .clip(RoundedCornerShape(26.dp))
            .background(color.tinted(if (t.isDark) 0.16f else 0.09f, base))
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (leading != null) leading() else Icon(Icons.Filled.Search, contentDescription = null, tint = t.secondary, modifier = Modifier.size(22.dp))
        Spacer(Modifier.width(12.dp))
        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
            if (value.isEmpty()) {
                Text(placeholder, style = TextStyle(fontSize = 16.sp, lineHeight = 22.sp), color = t.secondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                singleLine = true,
                textStyle = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, color = t.text, fontFamily = Inter),
                cursorBrush = SolidColor(color.asText()),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (value.isNotEmpty()) {
            IconButton(onClick = { onValueChange("") }, modifier = Modifier.size(40.dp)) {
                Icon(Icons.Filled.Close, contentDescription = "Borrar búsqueda", tint = t.secondary, modifier = Modifier.size(20.dp))
            }
        }
    }
}

// ─── Tarjeta, etiqueta, ícono, botones ──────────────────────────────────────

/** Tarjeta plana de la maqueta: superficie de la entidad con esquinas de 16, sin sombra ni borde. */
@Composable
fun FlatCard(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    content: @Composable () -> Unit,
) {
    val t = LocalArtaTokens.current
    val shape = RoundedCornerShape(16.dp)
    Column(
        modifier
            .fillMaxWidth()
            .clip(shape)
            .background(t.surface)
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier),
    ) { content() }
}

/** Rótulo de sección de la maqueta («Hoy», «Esta semana»): 14 sp, color secundario, al mismo margen (16) que las tarjetas. */
@Composable
fun ArtaSectionLabel(text: String, modifier: Modifier = Modifier) {
    Text(
        text,
        style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium),
        color = LocalArtaTokens.current.secondary,
        modifier = modifier.padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 8.dp).semantics { heading() },
    )
}

/** Divisor de las listas dentro de una tarjeta: el mismo inset (16 a cada lado) en todas las pantallas. */
@Composable
fun ArtaDivider(modifier: Modifier = Modifier) {
    androidx.compose.material3.HorizontalDivider(color = LocalArtaTokens.current.line, modifier = modifier.padding(horizontal = 16.dp))
}

/** Tono de una etiqueta de estado: rojo (vence o venció), ámbar (espera algo), gris (fecha, dato). */
enum class TagTone { Late, Warn, Neutral }

/** Etiqueta de estado en palabras (maqueta: `tagD`, `tagW`, `tagG`): 12 sp semibold, esquinas de 6. */
@Composable
fun ArtaTag(text: String, tone: TagTone, modifier: Modifier = Modifier, softWrap: Boolean = true) {
    val t = LocalArtaTokens.current
    val (bg, fg) = if (t.isDark) {
        when (tone) {
            TagTone.Late -> Color(0x33FF6961) to Color(0xFFFF9C96)
            TagTone.Warn -> Color(0x33FF9F0A) to Color(0xFFFFB547)
            TagTone.Neutral -> Color(0x1FFFFFFF) to Color(0xFFC2C2C8)
        }
    } else {
        when (tone) {
            TagTone.Late -> Color(0xFFFDECEA) to Color(0xFFC62828)
            TagTone.Warn -> Color(0xFFFFF4E5) to Color(0xFF9A4A00)
            TagTone.Neutral -> Color(0xFFEEF1F6) to Color(0xFF3C4A5E)
        }
    }
    Text(
        text,
        color = fg,
        style = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = TABULAR),
        // R12 (defecto 7): con `softWrap = false` una etiqueta corta («Por autorizar») crece en ancho en vez de partirse en dos renglones dentro de su cápsula.
        softWrap = softWrap,
        maxLines = if (softWrap) 2 else 1,
        overflow = TextOverflow.Ellipsis,
        modifier = modifier.clip(RoundedCornerShape(6.dp)).background(bg).padding(horizontal = 8.dp, vertical = 2.dp),
    )
}

/**
 * Los dos tamaños de mosaico de color de toda la app (revisión de la ronda 5): 40 en las filas (Te toca a ti, avisos,
 * canales del chat, tarjetas de referencia) y 56 en la rejilla de módulos.
 */
object ArtaTile {
    val Row = 40.dp
    val Grid = 56.dp
}

/** Cuadro de color del módulo con su ícono blanco (filas de «Te toca a ti», avisos, canales del chat). */
@Composable
fun ArtaIconTile(icon: ImageVector, color: Color, modifier: Modifier = Modifier, size: Dp = ArtaTile.Row, corner: Dp = 11.dp, iconSize: Dp = size * 0.55f) {
    Box(
        modifier.size(size).clip(RoundedCornerShape(corner)).background(color),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(iconSize))
    }
}

/**
 * Botón de acción en píldora de 40 dp (maqueta): el principal lleva el color del módulo y un verbo claro («Autorizar»,
 * «Aprobar», «Abrir tarea»); el secundario («Ver») va con borde de 3:1.
 */
@Composable
fun ArtaActionButton(label: String, onClick: () -> Unit, modifier: Modifier = Modifier, color: Color? = null, enabled: Boolean = true) {
    val t = LocalArtaTokens.current
    val shape = RoundedCornerShape(20.dp)
    val padding = PaddingValues(horizontal = 18.dp)
    val labelStyle = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium)
    if (color != null) {
        androidx.compose.material3.Button(
            onClick = onClick,
            modifier = modifier.height(40.dp),
            enabled = enabled,
            shape = shape,
            contentPadding = padding,
            colors = androidx.compose.material3.ButtonDefaults.buttonColors(
                containerColor = color.solid(),
                contentColor = Color.White,
                disabledContainerColor = t.fill,
                disabledContentColor = t.tertiary,
            ),
        ) { Text(label, style = labelStyle, maxLines = 1) }
    } else {
        androidx.compose.material3.OutlinedButton(
            onClick = onClick,
            modifier = modifier.height(40.dp),
            enabled = enabled,
            shape = shape,
            contentPadding = padding,
            border = BorderStroke(1.dp, t.lineStrong),
            colors = androidx.compose.material3.ButtonDefaults.outlinedButtonColors(contentColor = t.text),
        ) { Text(label, style = labelStyle, maxLines = 1) }
    }
}

/**
 * Barra de avance de la maqueta: pista de 6 dp (o [height]) y relleno del color del módulo. Sin avance no se dibuja el relleno.
 * Adam, 12-12-2026 («todo debe ser nativo»): el lector de pantalla la anuncia como barra de progreso («40 por ciento»). Se dibuja con dos
 * cajas y no con `LinearProgressIndicator`: con él, el emulador de las capturas de CI se caía al desplazar el evento (runs 49032652034 y
 * 49038366568, justo después de 16-evento).
 */
@Composable
fun ArtaProgressBar(fraction: Float, color: Color, modifier: Modifier = Modifier, height: androidx.compose.ui.unit.Dp = 6.dp) {
    val t = LocalArtaTokens.current
    val track = if (t.isDark) t.fill else Color(0xFFE3E1DC)
    val shown = if (fraction > 0f) fraction.coerceIn(0.04f, 1f) else 0f
    Box(
        modifier.fillMaxWidth().height(height).clip(RoundedCornerShape(height)).background(track)
            .semantics { progressBarRangeInfo = ProgressBarRangeInfo(fraction.coerceIn(0f, 1f), 0f..1f) },
    ) {
        if (shown > 0f) Box(Modifier.fillMaxWidth(shown).height(height).clip(RoundedCornerShape(height)).background(color))
    }
}

// ─── Póster del evento ──────────────────────────────────────────────────────

/**
 * Pósters de la cartelera pública (`studio/public/shows`) por nombre: el evento del panel no trae imagen propia en el
 * API, así que si un show publicado se llama igual (sin acentos ni mayúsculas) se usa su póster; si no, un bloque de
 * color con el nombre (nunca un hueco).
 */
object EventPosters {
    private var byName by mutableStateOf<Map<String, String>>(emptyMap())
    private var loaded = false

    private fun key(name: String): String =
        Normalizer.normalize(name, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase().filter { it.isLetterOrDigit() }

    suspend fun ensureLoaded() {
        if (loaded) return
        loaded = true
        runCatching { ModulesClient.api.publicShows() }
            .onSuccess { shows ->
                byName = (shows.upcoming + shows.past)
                    .mapNotNull { s -> s.coverUrl?.takeIf { it.isNotBlank() }?.let { key(s.title) to resolve(it) } }
                    .toMap()
            }
            .onFailure { loaded = false }
    }

    fun urlFor(eventName: String): String? = byName[key(eventName)]

    /**
     * Lo que se le da a Coil para el póster de un evento: el `posterUrl` que traiga el propio evento (en el demo,
     * `fixtures/posters/x.jpg` que va dentro de la app como asset) y, si no, el show de la cartelera con el mismo nombre.
     */
    fun modelFor(eventName: String, posterUrl: String?): String? =
        posterUrl?.takeIf { it.isNotBlank() }?.let(::resolve) ?: urlFor(eventName)

    /** Dirección que se le da a Coil: en el demo, `fixtures/…` es un asset de la app; fuera del demo, el mismo host del API. */
    fun resolve(path: String): String =
        if (DemoMode.isActive && !path.startsWith("http") && !path.startsWith("/")) "file:///android_asset/$path"
        else ApiClient.resolveUrl(path)
}

/** Póster vertical del evento: la imagen si existe y, si no, un bloque morado con «?» (el nombre ya va al lado). */
@Composable
fun EventPoster(name: String, modifier: Modifier = Modifier, width: Dp = 58.dp, height: Dp = 76.dp, posterUrl: String? = null) {
    val url = EventPosters.modelFor(name, posterUrl)
    val shape = RoundedCornerShape(10.dp)
    if (url != null) {
        AsyncImage(
            model = url,
            contentDescription = "Póster de $name",
            contentScale = ContentScale.Crop,
            modifier = modifier.size(width, height).clip(shape),
        )
        return
    }
    // Sin póster (R6, defecto 7): bloque morado de Eventos con su ícono de calendario, sin repetir el título que ya está al lado.
    Box(
        modifier
            .size(width, height)
            .clip(shape)
            .semantics { contentDescription = "Evento sin póster: $name" }
            .background(Brush.linearGradient(listOf(ModuleTint.EventosDeep, ModuleTint.Eventos))),
        contentAlignment = Alignment.Center,
    ) {
        // Minuta 09-12-2026: sin arte, un «?» (el arte que se suba en el checklist aparece solo).
        Text("?", color = Color.White.copy(alpha = 0.92f), style = TextStyle(fontSize = (height.value * 0.4f).sp, fontWeight = FontWeight.Bold))
    }
}

/** Fila horizontal de acciones (los botones de una tarjeta): separadas 8 dp. */
@Composable
fun ArtaActionRow(modifier: Modifier = Modifier, content: @Composable RowScope.() -> Unit) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically, content = content)
}

/** Globo redondo con una cuenta (no leídos del chat) en el color del módulo; crece con «99+». */
@Composable
fun ArtaCircleBadge(text: String, color: Color, modifier: Modifier = Modifier) {
    Box(
        modifier.defaultMinSize(minWidth = 22.dp, minHeight = 22.dp).clip(CircleShape).background(color.solid()).padding(horizontal = 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, color = Color.White, style = TextStyle(fontSize = 12.sp, lineHeight = 14.sp, fontWeight = FontWeight.Bold, fontFeatureSettings = TABULAR), maxLines = 1)
    }
}

// ─── Un ícono por concepto ──────────────────────────────────────────────────

/**
 * Un solo ícono por concepto en toda la app (ronda 5): la orden de compra es un documento, la tarea una casilla, el
 * anticipo dinero y el evento un calendario de línea. Se usan en Inicio, Avisos, Chat, Todo y los atajos.
 */
object ConceptIcon {
    val Orden: ImageVector get() = Icons.Outlined.Description
    val Tarea: ImageVector get() = Icons.Outlined.CheckBox
    val Anticipo: ImageVector get() = Icons.Outlined.Payments
    val Evento: ImageVector get() = ArtaIcons.CalendarLine
}

/** Íconos de línea de la maqueta que Material Icons no trae (calendario sin relleno, rejilla de «Todo»). */
object ArtaIcons {
    private fun PathBuilder.roundedRect(x: Float, y: Float, w: Float, h: Float, r: Float) {
        moveTo(x + r, y)
        horizontalLineTo(x + w - r)
        arcTo(r, r, 0f, false, true, x + w, y + r)
        verticalLineTo(y + h - r)
        arcTo(r, r, 0f, false, true, x + w - r, y + h)
        horizontalLineTo(x + r)
        arcTo(r, r, 0f, false, true, x, y + h - r)
        verticalLineTo(y + r)
        arcTo(r, r, 0f, false, true, x + r, y)
        close()
    }

    /** Calendario de línea: tarjeta con renglón de encabezado y dos argollas (el `cal` de la maqueta). */
    val CalendarLine: ImageVector by lazy {
        ImageVector.Builder("CalendarLine", 24.dp, 24.dp, 24f, 24f).apply {
            path(stroke = SolidColor(Color.Black), strokeLineWidth = 1.8f, strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round) {
                roundedRect(4f, 5f, 16f, 15f, 3f)
                moveTo(4f, 10f); horizontalLineTo(20f)
                moveTo(9f, 3f); verticalLineTo(7f)
                moveTo(15f, 3f); verticalLineTo(7f)
            }
        }.build()
    }

    /** Cuatro cuadros de contorno: «Todo» en la barra inferior, de línea como los demás íconos de la barra. */
    val GridLine: ImageVector by lazy {
        ImageVector.Builder("GridLine", 24.dp, 24.dp, 24f, 24f).apply {
            path(stroke = SolidColor(Color.Black), strokeLineWidth = 1.8f, strokeLineJoin = StrokeJoin.Round) {
                roundedRect(4f, 4f, 6.5f, 6.5f, 1.8f)
                roundedRect(13.5f, 4f, 6.5f, 6.5f, 1.8f)
                roundedRect(4f, 13.5f, 6.5f, 6.5f, 1.8f)
                roundedRect(13.5f, 13.5f, 6.5f, 6.5f, 1.8f)
            }
        }.build()
    }
}

// ─── Segmentado (entidad en «Todo») ─────────────────────────────────────────

/**
 * Segmentado de Material 3, neutro (R6, defecto 6): el elegido va en el contenedor gris del sistema con palomita y texto
 * normal (antes relleno en azul primario en una pantalla que debe ser neutra). Un solo componente para elegir entre opciones.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ArtaSegmented(options: List<String>, selected: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier) {
    val t = LocalArtaTokens.current
    // R9 (defecto 1): con letra por encima de 1.3 el nombre ya no cabía ("Auditori"): la palomita (24 dp) se quita y la letra topa en 1.3.
    val largeFont = isLargeFont(LocalDensity.current.fontScale)
    val labelSize = cappedSp(14f)
    SingleChoiceSegmentedButtonRow(modifier.fillMaxWidth()) {
        options.forEachIndexed { i, label ->
            SegmentedButton(
                selected = i == selected,
                onClick = { onSelect(i) },
                shape = SegmentedButtonDefaults.itemShape(index = i, count = options.size),
                icon = { if (!largeFont) SegmentedButtonDefaults.Icon(active = i == selected) },
                colors = SegmentedButtonDefaults.colors(
                    activeContainerColor = t.fill,
                    activeContentColor = t.text,
                    activeBorderColor = t.lineStrong,
                    inactiveContainerColor = Color.Transparent,
                    inactiveContentColor = t.text,
                    inactiveBorderColor = t.lineStrong,
                ),
                label = { Text(label, style = TextStyle(fontSize = labelSize, lineHeight = 20.sp, fontWeight = FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis) },
            )
        }
    }
}
