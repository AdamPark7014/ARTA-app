package com.artaproducciones.ops.ui.more

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.Mail
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.Phone
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.data.api.ApiClient
import com.artaproducciones.ops.data.api.DirectBody
import com.artaproducciones.ops.data.api.ModulesClient
import com.artaproducciones.ops.data.api.ProfileDto
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.ui.common.initialsOf
import com.artaproducciones.ops.ui.common.personColor
import com.artaproducciones.ops.ui.modules.DetailTopBar
import com.artaproducciones.ops.ui.modules.ErrorState
import com.artaproducciones.ops.ui.modules.SkeletonList
import com.artaproducciones.ops.ui.modules.bottomInset
import com.artaproducciones.ops.ui.modules.dueLabel
import com.artaproducciones.ops.ui.modules.money
import com.artaproducciones.ops.ui.modules.toast
import com.artaproducciones.ops.ui.theme.ArtaColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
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

    Column(Modifier.fillMaxSize().background(ArtaColors.Bg)) {
        DetailTopBar(title = profile?.fullName ?: "Perfil", onBack = onBack)
        val p = profile
        when {
            p == null && error != null -> ErrorState(error!!, onRetry = { tick++ })
            p == null -> SkeletonList(5)
            else -> Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = bottomInset()),
            ) {
                // Portada con el color de la persona y la foto montada encima, como Contactos de iOS.
                val tone = personColor(p.fullName)
                Box(Modifier.fillMaxWidth().height(196.dp)) {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .height(120.dp)
                            .background(Brush.verticalGradient(listOf(tone.copy(alpha = 0.30f), tone.copy(alpha = 0.08f)))),
                    )
                    Box(
                        Modifier
                            .align(Alignment.BottomCenter)
                            .size(104.dp)
                            .clip(RoundedCornerShape(52.dp))
                            .background(ArtaColors.Bg)
                            .padding(4.dp)
                            .clip(RoundedCornerShape(48.dp))
                            .background(tone),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(initialsOf(p.fullName), color = Color.White, fontSize = 38.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
                Column(
                    Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        p.fullName,
                        fontSize = 26.sp,
                        lineHeight = 32.sp,
                        fontWeight = FontWeight.Bold,
                        color = ArtaColors.Text,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.semantics { heading() },
                    )
                    val since = p.createdAt?.let { runCatching { OffsetDateTime.parse(it).year }.getOrNull() }
                    Text(
                        listOfNotNull(p.title?.takeIf { it.isNotBlank() } ?: p.roleLabel, since?.let { "en ARTA desde $it" }).joinToString(" · "),
                        fontSize = 15.sp,
                        color = ArtaColors.Muted,
                        textAlign = TextAlign.Center,
                    )
                    FlowRow(
                        Modifier.padding(top = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        p.entities.forEach { Chip(ENTITY_LABEL[it] ?: it) }
                        if (!p.title.isNullOrBlank() && p.roleLabel != null && p.roleLabel != p.title) Chip(p.roleLabel)
                        if (!p.active) Chip("Sin acceso", ArtaColors.Danger)
                    }
                }

                // Atajos: a uno mismo, lo suyo; a otro, escribirle, llamarle o mandarle correo.
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (self) {
                        Action(Icons.Outlined.CheckBox, "Mis tareas", Modifier.weight(1f), onClick = openTasks)
                        Action(Icons.Outlined.NotificationsActive, "Avisos", Modifier.weight(1f), onClick = openNotificationPrefs)
                    } else {
                        Action(Icons.Outlined.ChatBubbleOutline, if (opening) "Abriendo…" else "Mensaje", Modifier.weight(1f), onClick = ::message)
                        p.phone?.takeIf { it.isNotBlank() }?.let { tel -> Action(Icons.Outlined.Phone, "Llamar", Modifier.weight(1f)) { dial(tel) } }
                        p.email?.takeIf { it.isNotBlank() }?.let { m -> Action(Icons.Outlined.Mail, "Correo", Modifier.weight(1f)) { mail(m) } }
                    }
                }

                // Cifras de trabajo, en rejilla de dos.
                val s = p.stats
                val stats = buildList {
                    add(Triple("Tareas abiertas", s.openTasks.toString(), false))
                    add(Triple("Vencidas", s.overdueTasks.toString(), s.overdueTasks > 0))
                    add(Triple("Hechas en 30 días", s.doneTasks30.toString(), false))
                    if (s.authorizedThisMonth > 0 || (s.authorizedAmountThisMonth ?: 0.0) > 0.0) {
                        add(Triple("Autorizó este mes", s.authorizedAmountThisMonth?.let { money(it) } ?: "${s.authorizedThisMonth} OC", false))
                    }
                }
                Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    // Tres cifras en un renglón; cuatro en dos de dos (sin tarjeta huérfana, revisión 05-12-2026).
                    stats.chunked(if (stats.size == 3) 3 else 2).forEach { row ->
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            row.forEach { (label, value, alert) -> Stat(label, value, alert, Modifier.weight(1f)) }
                        }
                    }
                }

                p.pending?.let { pending ->
                    GroupLabel(if (self) "Lo que te toca" else "Lo que le toca")
                    Group {
                        if (pending.isEmpty()) {
                            Text(
                                "Nada pendiente. Todo al día.",
                                color = ArtaColors.Muted,
                                fontSize = 15.sp,
                                modifier = Modifier.padding(16.dp),
                            )
                        } else {
                            pending.forEachIndexed { i, t ->
                                if (i > 0) HorizontalDivider(color = ArtaColors.Line, modifier = Modifier.padding(start = 52.dp))
                                Row(
                                    Modifier
                                        .fillMaxWidth()
                                        .clickable(role = Role.Button) { openTask(t.id) }
                                        .heightIn(min = 60.dp)
                                        .padding(start = 16.dp, end = 12.dp, top = 10.dp, bottom = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Box(
                                        Modifier.size(24.dp).clip(RoundedCornerShape(6.dp)).background(TASKS_ORANGE),
                                        contentAlignment = Alignment.Center,
                                    ) { Icon(Icons.Outlined.CheckBox, null, tint = Color.White, modifier = Modifier.size(16.dp)) }
                                    Column(Modifier.weight(1f)) {
                                        Text(t.title, fontSize = 17.sp, lineHeight = 22.sp, color = ArtaColors.Text, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                        Text(
                                            listOfNotNull(dueLabel(t.dueAt).ifBlank { "Sin fecha" }, t.event?.name).joinToString(" · "),
                                            fontSize = 13.sp,
                                            color = ArtaColors.Tertiary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, tint = ArtaColors.Tertiary.copy(alpha = 0.6f), modifier = Modifier.size(20.dp))
                                }
                            }
                        }
                    }
                }

                GroupLabel("Contacto")
                val facts = buildList<Triple<String, String, (() -> Unit)?>> {
                    p.email?.takeIf { it.isNotBlank() }?.let { m -> add(Triple("Correo", m, { mail(m) })) }
                    p.phone?.takeIf { it.isNotBlank() }?.let { tel -> add(Triple("Teléfono", tel, { dial(tel) })) }
                    add(Triple("Puesto", p.roleLabel ?: p.title ?: "—", null))
                }
                Group {
                    facts.forEachIndexed { i, (label, value, onClick) ->
                        if (i > 0) HorizontalDivider(color = ArtaColors.Line, modifier = Modifier.padding(start = 16.dp))
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
                                .heightIn(min = 56.dp)
                                .padding(horizontal = 16.dp, vertical = 8.dp),
                            verticalArrangement = Arrangement.Center,
                        ) {
                            Text(label, fontSize = 13.sp, color = ArtaColors.Tertiary)
                            Text(value, fontSize = 17.sp, color = if (onClick != null) LINK_BLUE else ArtaColors.Text)
                        }
                    }
                }
            }
        }
    }
}

private val TASKS_ORANGE = Color(0xFFFF9500)
private val LINK_BLUE = Color(0xFF006AD6)

@Composable
private fun Chip(text: String, color: Color = ArtaColors.Muted) {
    Text(
        text,
        fontSize = 13.sp,
        color = color,
        modifier = Modifier.clip(RoundedCornerShape(50)).background(ArtaColors.Surface2).padding(horizontal = 10.dp, vertical = 4.dp),
    )
}

/** Botón de atajo como los de Contactos de iOS: ícono arriba, nombre abajo, en tarjeta. */
@Composable
private fun Action(icon: ImageVector, label: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Column(
        modifier
            .clip(RoundedCornerShape(12.dp))
            .background(ArtaColors.BgElev)
            .clickable(role = Role.Button, onClick = onClick)
            .heightIn(min = 64.dp)
            .padding(vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
    ) {
        Icon(icon, contentDescription = null, tint = LINK_BLUE, modifier = Modifier.size(22.dp))
        Text(label, fontSize = 13.sp, color = LINK_BLUE, fontWeight = FontWeight.Medium, maxLines = 1)
    }
}

@Composable
private fun Stat(label: String, value: String, alert: Boolean, modifier: Modifier = Modifier) {
    Column(
        modifier.clip(RoundedCornerShape(12.dp)).background(ArtaColors.BgElev).padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(value, fontSize = 24.sp, lineHeight = 30.sp, fontWeight = FontWeight.Bold, color = if (alert) ArtaColors.Danger else ArtaColors.Text, maxLines = 1)
        Text(label, fontSize = 13.sp, lineHeight = 16.sp, color = ArtaColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun GroupLabel(text: String) {
    Text(
        text,
        color = ArtaColors.Tertiary,
        fontSize = 15.sp,
        modifier = Modifier.padding(start = 32.dp, end = 16.dp, top = 24.dp, bottom = 8.dp).semantics { heading() },
    )
}

@Composable
private fun Group(content: @Composable () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp).clip(RoundedCornerShape(10.dp)).background(ArtaColors.BgElev)) { content() }
}
