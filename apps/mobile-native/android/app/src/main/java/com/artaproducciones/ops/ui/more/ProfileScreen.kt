package com.artaproducciones.ops.ui.more

import com.artaproducciones.ops.ui.common.todayInArta
import android.content.Intent
import android.net.Uri
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.Mail
import androidx.compose.material.icons.outlined.NotificationsNone
import androidx.compose.material.icons.outlined.Phone
import androidx.compose.material.icons.outlined.Security
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.data.api.ApiClient
import com.artaproducciones.ops.data.api.DirectBody
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.data.api.ProfileDto
import com.artaproducciones.ops.data.api.TaskDto
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.ui.chat.ChatPresence
import com.artaproducciones.ops.ui.common.CONTENT_MAX_WIDTH_DP
import com.artaproducciones.ops.ui.common.LightStatusIconsOverCover
import com.artaproducciones.ops.ui.common.initialsOf
import com.artaproducciones.ops.ui.common.personColor
import com.artaproducciones.ops.ui.modules.ErrorState
import com.artaproducciones.ops.ui.modules.TaskCheckRow
import com.artaproducciones.ops.ui.modules.bottomInset
import com.artaproducciones.ops.ui.modules.dueDate
import com.artaproducciones.ops.ui.modules.moneyShort
import com.artaproducciones.ops.ui.modules.SkeletonBlock
import com.artaproducciones.ops.ui.modules.toast
import com.artaproducciones.ops.ui.theme.ArtaBlue
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaDivider
import com.artaproducciones.ops.ui.theme.FlatCard
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.asText
import com.artaproducciones.ops.ui.theme.skeleton
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.OffsetDateTime

private val ENTITY_LABEL = mapOf("ARTA" to "Arta", "EXPLANADA" to "Auditorio")

/**
 * Perfil de una persona, nativo (Adam, 04-12-2026: «me meto al perfil del CEO… no te dice nada»). El mismo contenido que
 * `/perfil/[id]` de la web: foto de color, puesto, entidades, atajos para escribirle, llamarle o mandarle correo, cuánto
 * trabajo trae y, para uno mismo y dirección, lo que le toca.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ProfileScreen(
    userId: String,
    meId: String?,
    onBack: () -> Unit,
    openTask: (String) -> Unit,
    openTasks: () -> Unit,
    openChat: (String) -> Unit,
    openNotificationPrefs: () -> Unit,
    /** Mi perfil › «Avisos»: la bandeja (antes llevaba a las preferencias). */
    openNotices: () -> Unit = openNotificationPrefs,
    /** Mi perfil › «Seguridad»: la pantalla de seguridad del panel. */
    openSecurity: () -> Unit = {},
    /**
     * Adam, 12-12-2026: el perfil lleva la barra de pestañas de la app. El cuerpo ya viene por encima de ella (el Scaffold le dejó su
     * alto y el borde de gestos), así que abajo basta un respiro; sin barra se suma la zona de gestos como en el resto de las pantallas.
     */
    hasTabBar: Boolean = false,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var profile by remember(userId) { mutableStateOf<ProfileDto?>(null) }
    var error by remember(userId) { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var opening by remember { mutableStateOf(false) }
    val self = userId == meId

    LaunchedEffect(userId, tick) {
        error = null
        try {
            profile = ModulesClient.api.profile(userId)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.userMessage()
        }
    }

    fun dial(raw: String) {
        runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + raw.filter { it.isDigit() || it == '+' }))) }
    }

    fun mail(address: String) {
        runCatching { context.startActivity(Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:$address"))) }
    }

    fun message() {
        if (opening) return
        opening = true
        scope.launch {
            try {
                openChat(ApiClient.api.openDirect(DirectBody(userId)).id)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                toast(context, "No se pudo abrir la conversación: ${e.userMessage()}")
            } finally {
                opening = false
            }
        }
    }

    // Revisión 05-12-2026 (maqueta de Android aprobada): portada en el color de la persona, foto o iniciales grandes encima,
    // puesto, entidades y «En línea», tres atajos, tres cifras en un renglón y «Lo que le toca» por vencimiento.
    val online by ChatPresence.online.collectAsState()
    LaunchedEffect(Unit) { ChatPresence.ensureStarted() }
    val p = profile
    // La portada es oscura: la hora y los íconos de la barra de estado van en blanco mientras se ve (R6, defecto 12). R8 (defecto 3):
    // solo mientras la portada sigue bajo la barra; al salir (scroll ≥ alto de la portada − barra) vuelven los íconos oscuros y una
    // franja del color de la pantalla tapa lo que sube por debajo (antes: íconos blancos sobre #F5F5F7 a 1.09:1 y el nombre debajo).
    val scroll = rememberScrollState()
    val density = LocalDensity.current
    val statusBarPx = WindowInsets.statusBars.getTop(density)
    val coverPx = statusBarPx + with(density) { COVER_BODY.toPx() }
    val overCover by remember { derivedStateOf { scroll.value < coverPx - statusBarPx } }
    // R8b (defecto 4): al salir la portada, una barra superior (flecha, nombre cuando el del cuerpo ya empieza a quedar bajo ella y un filete) cubre
    // hasta 56 dp bajo la barra de estado, como el TopAppBar colapsable de M3: la foto que sube ya no queda cortada recta a media altura.
    var nameTop by remember(userId) { mutableFloatStateOf(Float.MAX_VALUE) }
    val barBottomPx = statusBarPx + with(density) { PROFILE_BAR.toPx() }
    val barShowsName by remember { derivedStateOf { nameTop < barBottomPx } }
    // R12: en horizontal o en tableta la portada mide a lo más 640 dp y la hora y la batería caen sobre el papel: ahí los íconos siguen oscuros.
    val coverFullWidth = LocalConfiguration.current.screenWidthDp <= CONTENT_MAX_WIDTH_DP
    LightStatusIconsOverCover(p != null && overCover && coverFullWidth)
    Box(Modifier.fillMaxSize().background(ArtaColors.Bg)) {
        when {
            p == null && error != null -> Column(Modifier.fillMaxSize().statusBarsPadding()) {
                BackBar(onBack, tint = ArtaColors.Text)
                ErrorState(error!!, onRetry = { tick++ })
            }
            p == null -> Box(Modifier.fillMaxSize()) {
                ProfileSkeleton()
                BackBar(onBack, tint = Color.White, modifier = Modifier.statusBarsPadding())
            }
            else -> Column(
                Modifier.fillMaxSize().verticalScroll(scroll).padding(bottom = if (hasTabBar) 16.dp else bottomInset()),
            ) {
                // Portada con el color de la persona (degradado en diagonal) y la foto montada encima: sube hasta la barra
                // de estado, y la foto se asoma 46 dp por debajo de ella.
                val tone = personColor(p.fullName)
                val coverHeight = WindowInsets.statusBars.asPaddingValues().calculateTopPadding() + COVER_BODY
                Box(Modifier.fillMaxWidth().height(coverHeight + 46.dp)) {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .height(coverHeight)
                            // R7 (defecto 10): degradado limpio del color de la persona (100 % a 78 %, texto blanco ≥ 4.5:1) y sin el
                            // brillo radial que se leía como una mancha.
                            .background(Brush.linearGradient(listOf(tone, lerp(tone, Color.Black, 0.22f)))),
                    )
                    // La flecha ya no vive aquí: la portada sube al desplazar y se la llevaba (R11 defecto 4); es fija, más abajo.
                    // Foto grande: iniciales sobre el color de la persona, con aro del color del fondo.
                    Box(
                        Modifier
                            .align(Alignment.BottomCenter)
                            .size(92.dp)
                            .background(ArtaColors.Bg, CircleShape)
                            .padding(4.dp)
                            .clip(CircleShape)
                            .background(tone),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(initialsOf(p.fullName), color = Color.White, style = TextStyle(fontSize = 32.sp, lineHeight = 36.sp, fontWeight = FontWeight.Medium))
                    }
                }
                Column(
                    Modifier.fillMaxWidth().padding(horizontal = 20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        p.fullName,
                        style = TextStyle(fontSize = 24.sp, lineHeight = 30.sp, fontWeight = FontWeight.Medium),
                        color = ArtaColors.Text,
                        textAlign = TextAlign.Center,
                        modifier = Modifier
                            .padding(top = 8.dp)
                            .onGloballyPositioned { nameTop = it.boundsInRoot().top }
                            .semantics { heading() },
                    )
                    val since = p.createdAt?.let { runCatching { OffsetDateTime.parse(it).year }.getOrNull() }
                    Text(
                        listOfNotNull(p.title?.takeIf { it.isNotBlank() } ?: p.roleLabel, since?.let { "en ARTA desde $it" }).joinToString(" · "),
                        fontSize = 14.5.sp,
                        color = ArtaColors.Muted,
                        textAlign = TextAlign.Center,
                    )
                    FlowRow(
                        Modifier.padding(top = 6.dp, bottom = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        p.entities.forEach { Chip(ENTITY_LABEL[it] ?: it) }
                        if (!p.title.isNullOrBlank() && p.roleLabel != null && p.roleLabel != p.title) Chip(p.roleLabel)
                        if (!p.active) Chip("Sin acceso", ArtaColors.Danger)
                        if (p.id in online) Chip("● En línea", ArtaColors.Ok)
                    }
                }

                // Atajos: a otro, escribirle, llamarle o mandarle correo; a uno mismo, lo suyo.
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (self) {
                        Action(Icons.Outlined.CheckBox, "Mis tareas", Modifier.weight(1f), onClick = openTasks)
                        Action(Icons.Outlined.NotificationsNone, "Avisos", Modifier.weight(1f), onClick = openNotices)
                        Action(Icons.Outlined.Security, "Seguridad", Modifier.weight(1f), onClick = openSecurity)
                    } else {
                        val tel = p.phone?.takeIf { it.isNotBlank() }
                        val mailTo = p.email?.takeIf { it.isNotBlank() }
                        Action(Icons.Outlined.ChatBubbleOutline, if (opening) "Abriendo…" else "Mensaje", Modifier.weight(1f), onClick = ::message)
                        // Sin dato, el atajo lo dice («Sin teléfono»): un «Llamar» gris sin explicación parece roto (R6, defecto 12).
                        Action(Icons.Outlined.Phone, if (tel != null) "Llamar" else "Sin teléfono", Modifier.weight(1f), enabled = tel != null) { tel?.let(::dial) }
                        Action(Icons.Outlined.Mail, if (mailTo != null) "Correo" else "Sin correo", Modifier.weight(1f), enabled = mailTo != null) { mailTo?.let(::mail) }
                    }
                }

                // Cifras de trabajo: tres en un renglón (maqueta); si hay una cuarta, dos y dos.
                val s = p.stats
                val stats = buildList {
                    add(Triple("Tareas abiertas", s.openTasks.toString(), false))
                    add(Triple(if (s.overdueTasks == 1) "Vencida" else "Vencidas", s.overdueTasks.toString(), s.overdueTasks > 0))
                    // R8 (defecto 19): en un renglón (con espacios duros) como las otras dos; «en» sobraba.
                    add(Triple("Hechas · 30 días", s.doneTasks30.toString(), false))
                    if (s.authorizedThisMonth > 0 || (s.authorizedAmountThisMonth ?: 0.0) > 0.0) {
                        add(Triple("Autorizó este mes", s.authorizedAmountThisMonth?.let { moneyShort(it) } ?: "${s.authorizedThisMonth} órdenes", false))
                    }
                }
                Column(Modifier.padding(horizontal = 16.dp, vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    stats.chunked(if (stats.size == 3) 3 else 2).forEach { row ->
                        // Las tarjetas de un renglón miden lo mismo aunque una etiqueta pase a dos líneas.
                        Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            row.forEach { (label, value, alert) -> Stat(label, value, alert, Modifier.weight(1f).fillMaxHeight()) }
                        }
                    }
                }

                p.pending?.let { pending ->
                    // «Lo que le toca»: lo más próximo a vencer primero; lo que no tiene fecha, al final.
                    val ordered = pending.sortedWith(compareBy({ dueDate(it.dueAt) ?: LocalDate.MAX }, { it.dueAt ?: "" }, { it.title }))
                    val today = todayInArta()
                    Box(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                        FlatCard {
                            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    if (self) "Lo que te toca" else "Lo que le toca",
                                    style = TextStyle(fontSize = 17.sp, lineHeight = 24.sp, fontWeight = FontWeight.Medium),
                                    color = ArtaColors.Text,
                                    modifier = Modifier.weight(1f).semantics { heading() },
                                )
                                if (ordered.isNotEmpty()) {
                                    Text(
                                        "Ver todas",
                                        color = ModuleTint.Inicio.asText(),
                                        style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium),
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(20.dp))
                                            .clickable(role = Role.Button, onClick = openTasks)
                                            .heightIn(min = 40.dp)
                                            .padding(horizontal = 12.dp, vertical = 10.dp),
                                    )
                                }
                            }
                            if (ordered.isEmpty()) {
                                Text(
                                    "Nada pendiente. Todo al día.",
                                    color = ArtaColors.Muted,
                                    fontSize = 15.sp,
                                    modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 16.dp),
                                )
                            } else {
                                ordered.forEachIndexed { i, t ->
                                    if (i > 0) ArtaDivider()
                                    // Misma fila que en Tareas: círculo, título y la etiqueta en palabras («Venció ayer», «lun 7 dic»).
                                    TaskCheckRow(
                                        t = TaskDto(id = t.id, title = t.title, status = t.status, dueAt = t.dueAt, event = t.event, assigneeIds = listOf(userId)),
                                        today = today,
                                        showAssignee = false,
                                        canReview = false,
                                        onClick = { openTask(t.id) },
                                    )
                                }
                            }
                        }
                    }
                }

                val facts = buildList<Triple<String, String, (() -> Unit)?>> {
                    p.email?.takeIf { it.isNotBlank() }?.let { m -> add(Triple("Correo", m, { mail(m) })) }
                    p.phone?.takeIf { it.isNotBlank() }?.let { tel -> add(Triple("Teléfono", tel, { dial(tel) })) }
                    // El puesto ya sale bajo el nombre: aquí no se repite (R6, defecto 12).
                }
                if (facts.isNotEmpty()) GroupLabel("Contacto")
                if (facts.isNotEmpty()) Group {
                    facts.forEachIndexed { i, (label, value, onClick) ->
                        if (i > 0) ArtaDivider()
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
                                .heightIn(min = 56.dp)
                                .padding(horizontal = 16.dp, vertical = 8.dp),
                            verticalArrangement = Arrangement.Center,
                        ) {
                            Text(label, fontSize = 13.sp, color = ArtaColors.Tertiary)
                            Text(value, fontSize = 17.sp, color = if (onClick != null) linkBlue else ArtaColors.Text)
                        }
                    }
                }
            }
        }
        // R12 (defecto 4): la flecha de atrás es fija bajo la barra de estado mientras la portada se ve (antes subía con ella, quedaba
        // pegada a la hora y a los 175 px desaparecía: sin forma de volver hasta que salía la barra de abajo). Círculo translúcido para
        // que se lea sobre cualquier color de portada; en el mismo sitio que la flecha de la barra de después, así el cambio no salta.
        AnimatedVisibility(
            visible = p != null && overCover,
            modifier = Modifier.align(Alignment.TopStart),
            enter = fadeIn(),
            exit = fadeOut(),
        ) {
            Row(
                // Primero en el orden de lectura de TalkBack aunque se dibuje encima de la lista.
                Modifier.statusBarsPadding().height(PROFILE_BAR).padding(horizontal = 4.dp).semantics { traversalIndex = -1f },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(
                    onClick = onBack,
                    colors = IconButtonDefaults.iconButtonColors(containerColor = Color.Black.copy(alpha = 0.28f), contentColor = Color.White),
                ) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Atrás") }
            }
        }
        // Barra superior cuando la portada ya salió: del color de la pantalla, con la flecha de regreso y, si el nombre del cuerpo ya
        // subió bajo ella, el nombre. Lo que sube no se dibuja debajo de la hora ni de los íconos (que vuelven a ser oscuros).
        AnimatedVisibility(
            visible = p != null && !overCover,
            modifier = Modifier.align(Alignment.TopStart),
            enter = fadeIn(),
            exit = fadeOut(),
        ) {
            Surface(Modifier.fillMaxWidth(), color = ArtaColors.Bg, shadowElevation = 1.dp) {
                Row(
                    Modifier.statusBarsPadding().height(PROFILE_BAR).padding(horizontal = 4.dp).semantics { traversalIndex = -1f },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Atrás", tint = ArtaColors.Text) }
                    if (barShowsName && p != null) {
                        Text(
                            p.fullName,
                            style = MaterialTheme.typography.titleMedium,
                            color = ArtaColors.Text,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f).padding(end = 12.dp),
                        )
                    }
                }
            }
        }
    }
}

/** Alto de la portada bajo la barra de estado. */
private val COVER_BODY = 104.dp

/** Alto de la barra superior (sin la barra de estado) cuando la portada ya salió. */
private val PROFILE_BAR = 56.dp

/** Flecha atrás sobre la portada (blanca) o sobre el papel (en el error). */
@Composable
private fun BackBar(onBack: () -> Unit, tint: Color, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 4.dp)) {
        IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Atrás", tint = tint) }
    }
}

/** Esqueleto con la forma del perfil: portada, foto, nombre y tres atajos. */
@Composable
private fun ProfileSkeleton() {
    Column(Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxWidth().height(WindowInsets.statusBars.asPaddingValues().calculateTopPadding() + 104.dp).skeleton(RoundedCornerShape(0.dp)))
        Box(Modifier.padding(top = 12.dp).align(Alignment.CenterHorizontally).size(92.dp).skeleton(CircleShape))
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            SkeletonBlock(height = 20, widthFraction = 0.5f, modifier = Modifier.align(Alignment.CenterHorizontally))
            SkeletonBlock(height = 12, widthFraction = 0.4f, modifier = Modifier.align(Alignment.CenterHorizontally))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                repeat(3) { Box(Modifier.weight(1f).height(64.dp).skeleton(RoundedCornerShape(14.dp))) }
            }
        }
    }
}

/** Azul de los enlaces y atajos: el de Arta en claro y, en el tema oscuro de Auditorio, uno claro (6.8:1 sobre la tarjeta `#2A2A2D`; el azul del tema claro daba 2.24:1). */
private val LINK_BLUE_DARK = Color(0xFF8AB4F8)

private val linkBlue: Color
    @Composable
    @ReadOnlyComposable
    get() = if (LocalArtaTokens.current.isDark) LINK_BLUE_DARK else ArtaBlue

@Composable
private fun Chip(text: String, color: Color = ArtaColors.Muted) {
    Text(
        text,
        style = TextStyle(fontSize = 12.5.sp, lineHeight = 16.sp, fontWeight = FontWeight.SemiBold),
        color = color,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(LocalArtaTokens.current.surface)
            .padding(horizontal = 10.dp, vertical = 4.dp),
    )
}

/** Atajo de la maqueta: tarjeta blanca de 64 con ícono y nombre en azul; sin dato (sin teléfono, sin correo) queda apagado. */
@Composable
private fun Action(icon: ImageVector, label: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    val color = if (enabled) linkBlue else ArtaColors.Tertiary
    Column(
        modifier
            .clip(RoundedCornerShape(14.dp))
            .background(ArtaColors.BgElev)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .heightIn(min = 64.dp)
            .padding(vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
    ) {
        Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size(20.dp))
        Text(label, fontSize = 13.sp, color = color, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

@Composable
private fun Stat(label: String, value: String, alert: Boolean, modifier: Modifier = Modifier) {
    Column(
        modifier.clip(RoundedCornerShape(14.dp)).background(ArtaColors.BgElev).padding(horizontal = 10.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(
            value,
            style = TextStyle(fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.Medium, fontFeatureSettings = "tnum"),
            color = if (alert) ArtaColors.Danger else ArtaColors.Text,
            maxLines = 1,
        )
        Text(label, fontSize = 12.sp, lineHeight = 16.sp, color = ArtaColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun GroupLabel(text: String) {
    Text(
        text,
        color = ArtaColors.Muted,
        fontSize = 14.sp,
        fontWeight = FontWeight.Medium,
        modifier = Modifier.padding(start = 32.dp, end = 16.dp, top = 16.dp, bottom = 8.dp).semantics { heading() },
    )
}

@Composable
private fun Group(content: @Composable () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp).clip(RoundedCornerShape(16.dp)).background(ArtaColors.BgElev)) { content() }
}
