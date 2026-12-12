package com.artaproducciones.ops.ui.cartelera

import com.artaproducciones.ops.ui.theme.ConceptIcon
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.CalendarContract
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.TopAppBarScrollBehavior
import androidx.compose.ui.input.nestedscroll.nestedScroll
import com.artaproducciones.ops.ui.theme.ArtaType
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.draw.BlurredEdgeTreatment
import androidx.compose.ui.draw.blur
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.artaproducciones.ops.R
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.data.api.PublicShowDto
import com.artaproducciones.ops.data.api.PublicShowsDto
import com.artaproducciones.ops.ui.common.LegalLinks
import com.artaproducciones.ops.ui.modules.ErrorState
import com.artaproducciones.ops.ui.theme.ArtaCard
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.EventPosters
import com.artaproducciones.ops.ui.theme.Button
import com.artaproducciones.ops.ui.theme.InterTight
import com.artaproducciones.ops.ui.theme.OutlinedButton

private val INK = Color(0xFF0C0C0D)

/** `/uploads/x.jpg` → dirección completa del mismo host; en el demo, `fixtures/posters/x.jpg` → el asset de la app (R8b, defecto 1). */
private fun posterUrl(path: String?): String? = path?.let { EventPosters.resolve(it) }

/**
 * Póster de un show. Sin póster, la marca sobre tinta: nunca un hueco. En el detalle va entero (ancho completo); en la lista y
 * en el muro va en un contenedor 4:5 con `Crop` anclado arriba, igual para todos (R6, defecto 14: antes unos llevaban bandas
 * desenfocadas y otros recorte).
 */
@Composable
private fun ShowPoster(
    show: PublicShowDto,
    modifier: Modifier = Modifier,
    scale: ContentScale = ContentScale.FillWidth,
    alignment: Alignment = Alignment.Center,
) {
    val url = posterUrl(show.coverUrl)
    if (url != null) {
        AsyncImage(model = url, contentDescription = "Póster de ${CarteleraRules.displayTitle(show)}", modifier = modifier, contentScale = scale, alignment = alignment)
    } else {
        Box(
            (if (scale == ContentScale.FillWidth) modifier.aspectRatio(0.72f) else modifier)
                .background(Brush.linearGradient(listOf(Color(0xFF2B2623), INK))),
            contentAlignment = Alignment.Center,
        ) {
            Image(
                painterResource(R.drawable.arta_wordmark),
                contentDescription = null,
                colorFilter = ColorFilter.tint(Color.White.copy(alpha = 0.22f)),
                modifier = Modifier.fillMaxWidth(0.6f),
            )
        }
    }
}

/**
 * El póster entero (Fit) sobre el mismo póster desenfocado (R8, defecto 10): los angostos (Allison, ≈ 9:16 en una caja 4:5) ya no
 * llevan barras negras a los lados y todos llenan la tarjeta. Sin póster, la marca sobre tinta de [ShowPoster].
 */
@Composable
private fun FramedPoster(show: PublicShowDto, modifier: Modifier = Modifier) {
    val url = posterUrl(show.coverUrl)
    if (url == null) {
        ShowPoster(show, modifier, ContentScale.Fit, Alignment.Center)
        return
    }
    Box(modifier) {
        AsyncImage(
            model = url,
            contentDescription = null,
            modifier = Modifier.matchParentSize().blur(24.dp, BlurredEdgeTreatment.Rectangle),
            contentScale = ContentScale.Crop,
        )
        ShowPoster(show, Modifier.matchParentSize(), ContentScale.Fit, Alignment.Center)
    }
}

private fun openUrl(context: Context, url: String) = LegalLinks.open(context, url)

private fun addToCalendar(context: Context, show: PublicShowDto) {
    val span = CarteleraRules.calendarSpan(show) ?: return
    val intent = Intent(Intent.ACTION_INSERT)
        .setData(CalendarContract.Events.CONTENT_URI)
        .putExtra(CalendarContract.Events.TITLE, CarteleraRules.displayTitle(show))
        .putExtra(CalendarContract.Events.EVENT_LOCATION, CarteleraRules.place(show).orEmpty())
        .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, span.startMillis)
        .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, span.endMillis)
        .putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, span.allDay)
    // Un teléfono sin app de calendario no debe tronar: el botón simplemente no hace nada.
    runCatching { context.startActivity(intent) }.onFailure { if (it !is ActivityNotFoundException) throw it }
}

private fun share(context: Context, show: PublicShowDto) {
    val send = Intent(Intent.ACTION_SEND)
        .setType("text/plain")
        .putExtra(Intent.EXTRA_SUBJECT, CarteleraRules.displayTitle(show))
        .putExtra(Intent.EXTRA_TEXT, "${CarteleraRules.displayTitle(show)}\n${CarteleraRules.siteUrl(show)}")
    context.startActivity(Intent.createChooser(send, "Compartir"))
}

/**
 * Lo que viene y la temporada: la misma cartelera del sitio. Con cuenta o sin ella. Con [initialShowId]
 * (un póster tocado en Inicio) abre ese show en cuanto llega la lista; si ya no está, se queda la lista.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CarteleraScreen(onBack: () -> Unit, initialShowId: String? = null) {
    var data by remember { mutableStateOf<PublicShowsDto?>(null) }
    var failed by remember { mutableStateOf<String?>(null) }
    var attempt by remember { mutableStateOf(0) }
    var selected by remember { mutableStateOf<PublicShowDto?>(null) }
    var initialHandled by remember { mutableStateOf(false) }
    // El show se abrió desde un póster de Inicio: atrás regresa a Inicio, no a una lista que nunca se vio.
    var openedFromPoster by remember { mutableStateOf(false) }

    LaunchedEffect(attempt) {
        failed = null
        runCatching { ModulesClient.api.publicShows() }
            .onSuccess { shows ->
                data = shows
                if (!initialHandled && initialShowId != null) {
                    initialHandled = true
                    selected = (shows.upcoming + shows.past).firstOrNull { it.id == initialShowId }
                    openedFromPoster = selected != null
                }
            }
            // Nunca el texto crudo de la excepción: la gente no lo entiende y no le dice qué hacer.
            .onFailure { failed = "No se pudo cargar la cartelera. Revisa tu conexión e inténtalo de nuevo." }
    }

    selected?.let { show ->
        val close: () -> Unit = if (openedFromPoster) onBack else ({ selected = null })
        BackHandler(onBack = close)
        ShowDetail(show, onBack = close)
        return
    }

    // Ronda 5: borde a borde (la barra y la lista llegan hasta las orillas y la lista corre detrás de la barra de gestos) y
    // barra superior de Material 3 que cambia de color al desplazar. Nada se corta en seco: el muro de pósters sangra a la orilla.
    val scroll = TopAppBarDefaults.pinnedScrollBehavior()
    val bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    Scaffold(
        modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
        containerColor = ArtaColors.Bg,
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        topBar = { CarteleraBar("Cartelera", onBack, scroll) },
    ) { padding ->
        val d = data
        Box(Modifier.fillMaxSize().padding(padding).windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))) {
            when {
                d == null && failed != null -> ErrorState(failed.orEmpty(), onRetry = { attempt += 1 })
                d == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = ArtaColors.Muted) }
                else -> LazyColumn(
                    Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(top = 8.dp, bottom = bottom + 24.dp),
                    verticalArrangement = Arrangement.spacedBy(22.dp),
                ) {
                    // Sin titular propio: la barra «Cartelera» ya dice dónde estás (R6, defecto 14: doble encabezado).
                    if (d.upcoming.isEmpty()) {
                        item(key = "vacio") {
                            Text(
                                "Estamos armando la próxima temporada. Muy pronto anunciamos fechas.",
                                color = ArtaColors.Muted,
                                style = MaterialTheme.typography.bodyLarge,
                                modifier = Modifier.padding(horizontal = 16.dp),
                            )
                        }
                    }
                    // Dos pósters por renglón (antes una rejilla con margen interno que recortaba el muro de abajo).
                    items(CarteleraRules.distinct(d.upcoming).chunked(2), key = { row -> row.first().id }) { row ->
                        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            row.forEach { show -> Box(Modifier.weight(1f)) { ShowTile(show) { selected = show } } }
                            if (row.size == 1) Spacer(Modifier.weight(1f))
                        }
                    }
                    if (d.past.isNotEmpty()) {
                        item(key = "t2") { Box(Modifier.padding(horizontal = 16.dp, vertical = 0.dp).padding(top = 10.dp)) { SectionTitle("Ya pasaron por aquí") } }
                        item(key = "muro") {
                            LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                items(CarteleraRules.distinct(d.past), key = { it.id }) { show ->
                                    Box(
                                        Modifier
                                            .width(150.dp)
                                            .aspectRatio(0.8f)
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(INK)
                                            .clickable { selected = show },
                                    ) {
                                        FramedPoster(show, Modifier.matchParentSize())
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

/** Barra superior de Material 3: transparente arriba y, al desplazar, del color de la superficie (`pinnedScrollBehavior`). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CarteleraBar(title: String, onBack: () -> Unit, scroll: TopAppBarScrollBehavior) {
    TopAppBar(
        title = { Text(title, style = ArtaType.ScreenTitle, color = ArtaColors.Text, maxLines = 1, modifier = Modifier.semantics { heading() }) },
        navigationIcon = {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Volver") }
        },
        scrollBehavior = scroll,
        colors = TopAppBarDefaults.topAppBarColors(
            containerColor = ArtaColors.Bg,
            // R8 (defecto 6): la misma barra #F5F5F7 en reposo y al desplazar, como en el resto de la app (antes pasaba a blanco).
            scrolledContainerColor = ArtaColors.Bg,
            titleContentColor = ArtaColors.Text,
            navigationIconContentColor = ArtaColors.Text,
        ),
    )
}

/** Rótulo de sección dentro de la lista (más pequeño que el titular de un show). */
@Composable
private fun SectionTitle(text: String) {
    Text(
        text,
        color = ArtaColors.Text,
        fontFamily = InterTight,
        fontWeight = FontWeight.SemiBold,
        fontSize = 22.sp,
        lineHeight = 28.sp,
        modifier = Modifier.semantics { heading() },
    )
}

@Composable
private fun BigTitle(text: String) {
    Text(
        text,
        color = ArtaColors.Text,
        fontFamily = InterTight,
        fontWeight = FontWeight.SemiBold,
        fontSize = 32.sp,
        lineHeight = 36.sp,
        modifier = Modifier.semantics { heading() },
    )
}

/** La tarjeta de un show: el arte le da el color y se asoma abajo, como en el sitio. */
@Composable
private fun ShowTile(show: PublicShowDto, onOpen: () -> Unit) {
    // El póster va entero, sobre su propio color; abajo, cuándo, qué y dónde. Como en el sitio.
    Column(Modifier.fillMaxWidth().clickable(onClick = onOpen)) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(0.8f)
                .clip(RoundedCornerShape(16.dp))
                .background(INK),
            contentAlignment = Alignment.Center,
        ) {
            FramedPoster(show, Modifier.matchParentSize())
        }
        Text(
            listOfNotNull(CarteleraRules.dayMonth(show), CarteleraRules.timeLabel(show)).joinToString(" · "),
            color = ArtaColors.Muted,
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.Medium,
            modifier = Modifier.padding(top = 10.dp),
        )
        Text(
            CarteleraRules.displayTitle(show),
            color = ArtaColors.Text,
            fontFamily = InterTight,
            fontWeight = FontWeight.SemiBold,
            fontSize = 17.sp,
            lineHeight = 20.sp,
            
            maxLines = 3,
            modifier = Modifier.padding(top = 2.dp),
        )
        show.venue?.let { venue ->
            Text(
                venue,
                color = ArtaColors.Muted,
                style = MaterialTheme.typography.bodySmall,
                maxLines = 2,
                modifier = Modifier.padding(top = 2.dp),
            )
        }
    }
}

/** El detalle de un show: cuándo, dónde, boletos, calendario y compartir. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ShowDetail(show: PublicShowDto, onBack: () -> Unit) {
    val context = LocalContext.current
    val past = CarteleraRules.isPast(show)
    val scroll = TopAppBarDefaults.pinnedScrollBehavior()
    val bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    Scaffold(
        modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
        containerColor = ArtaColors.Bg,
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        topBar = { CarteleraBar("Show", onBack, scroll) },
    ) { padding ->
        Column(
            Modifier
                .fillMaxSize()
                .padding(padding)
                .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = bottom + 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                ShowPoster(
                    show,
                    Modifier
                        .width(280.dp)
                        .shadow(20.dp, RoundedCornerShape(14.dp))
                        .clip(RoundedCornerShape(14.dp)),
                )
            }
            BigTitle(CarteleraRules.displayTitle(show))
            show.excerpt?.takeIf { it.isNotBlank() }?.let {
                Text(it, color = ArtaColors.Muted, style = MaterialTheme.typography.bodyLarge)
            }
            ArtaCard(Modifier.fillMaxWidth()) {
                Column {
                    CarteleraRules.longDate(show)?.let { Fact("Fecha", it) }
                    CarteleraRules.timeLabel(show)?.let { Fact("Hora", it) }
                    CarteleraRules.place(show)?.let { place ->
                        Fact("Lugar", place, onClick = {
                            openUrl(context, "https://www.google.com/maps/search/?api=1&query=${Uri.encode(place)}")
                        })
                    }
                    if (past) {
                        Fact("Estado", "Ya se presentó")
                    } else {
                        Fact("Boletos", listOfNotNull(CarteleraRules.statusLabel(show), CarteleraRules.countdown(show)).joinToString(" · "))
                    }
                }
            }
            val tickets = CarteleraRules.ticketUrl(show)
            if (!past && tickets != null) {
                Button(onClick = { openUrl(context, tickets) }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                    Text(show.ctaLabel ?: "Comprar boletos")
                }
            }
            // Lo secundario va tonal (jerarquía: lleno = comprar, tonal = calendario y compartir).
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                if (!past && CarteleraRules.status(show) != "cancelado") {
                    FilledTonalButton(onClick = { addToCalendar(context, show) }, modifier = Modifier.weight(1f).heightIn(min = 48.dp)) {
                        Icon(ConceptIcon.Evento, contentDescription = null, modifier = Modifier.size(18.dp))
                        Text("Calendario", modifier = Modifier.padding(start = 6.dp))
                    }
                }
                FilledTonalButton(onClick = { share(context, show) }, modifier = Modifier.weight(1f).heightIn(min = 48.dp)) {
                    Icon(Icons.Outlined.Share, contentDescription = null, modifier = Modifier.size(18.dp))
                    Text("Compartir", modifier = Modifier.padding(start = 6.dp))
                }
            }
            show.body.orEmpty().split("\n\n").map { it.trim() }.filter { it.isNotEmpty() }.forEach { paragraph ->
                Text(paragraph, color = ArtaColors.Text, style = MaterialTheme.typography.bodyLarge)
            }
        }
    }
}

@Composable
private fun Fact(label: String, value: String, onClick: (() -> Unit)? = null) {
    Row(
        Modifier
            .fillMaxWidth()
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(horizontal = 16.dp, vertical = 12.dp),
    ) {
        Text(label, color = ArtaColors.Muted, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.width(72.dp))
        Text(
            value,
            color = ArtaColors.Text,
            style = MaterialTheme.typography.bodyMedium.copy(textDecoration = if (onClick != null) TextDecoration.Underline else null),
            fontWeight = FontWeight.Medium,
        )
    }
}

/**
 * En Inicio: los próximos shows, a un toque. El encabezado abre la cartelera ([onOpen]); cada póster,
 * su show ([onOpenShow] con el id). Si no hay o no carga, no enseña nada.
 */
@Composable
fun CarteleraStrip(onOpen: () -> Unit, onOpenShow: (String) -> Unit) {
    var shows by remember { mutableStateOf<List<PublicShowDto>>(emptyList()) }
    LaunchedEffect(Unit) {
        shows = runCatching { ModulesClient.api.publicShows().upcoming }.getOrDefault(emptyList())
    }
    if (shows.isEmpty()) return
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            Modifier.fillMaxWidth().clickable(onClick = onOpen).heightIn(min = 48.dp).padding(horizontal = 16.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                "En cartelera",
                color = ArtaColors.Text,
                fontFamily = InterTight,
                fontWeight = FontWeight.SemiBold,
                fontSize = 17.sp,
                modifier = Modifier.weight(1f),
            )
            Icon(Icons.Outlined.ChevronRight, contentDescription = null, tint = ArtaColors.Tertiary)
        }
        if (shows.size <= 2) {
            // R9 (defecto 8): con uno o dos shows los mosaicos llenan el ancho (antes dos de 112 dp dejaban el 38 % del renglón en blanco).
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                shows.forEach { show ->
                    ShowTile(show, Modifier.weight(1f), aspect = if (shows.size == 1) 1.6f else 0.8f, onOpenShow = onOpenShow)
                }
            }
        } else {
            // Ronda 5: los pósters de Inicio arrancan al margen de las tarjetas (16) y sangran a la orilla al desplazar.
            LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                items(shows, key = { it.id }) { show -> ShowTile(show, Modifier.width(112.dp), aspect = 0.8f, onOpenShow = onOpenShow) }
            }
        }
    }
}

/** Un mosaico de «En cartelera»: póster con su recorte de la Cartelera, título y fecha. [aspect] es ancho / alto del póster. */
@Composable
private fun ShowTile(show: PublicShowDto, modifier: Modifier, aspect: Float, onOpenShow: (String) -> Unit) {
    Column(
        modifier
            .clickable(onClickLabel = "Abrir ${CarteleraRules.displayTitle(show)}") { onOpenShow(show.id) }
            .semantics { contentDescription = CarteleraRules.displayTitle(show) },
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        // Misma proporción 4:5 y mismo recorte que la lista de la Cartelera (más ancho con un solo show).
        Box(Modifier.fillMaxWidth().aspectRatio(aspect).clip(RoundedCornerShape(10.dp)).background(INK)) {
            FramedPoster(show, Modifier.matchParentSize())
        }
        // R8b (defecto 1): el título va con el póster (sin él, un mosaico solo con la fecha no dice de qué show es).
        Text(
            CarteleraRules.displayTitle(show),
            color = ArtaColors.Text,
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.Medium,
            maxLines = 2,
        )
        Text(
            CarteleraRules.dayMonth(show).orEmpty(),
            color = ArtaColors.Muted,
            style = MaterialTheme.typography.bodySmall,
            // Adam, 12-12-2026: la fecha lleva el año («mié 4 nov 2026»); en un mosaico de 112 dp con letra grande pasa a dos renglones
            // en vez de cortarse.
            maxLines = 2,
        )
    }
}
