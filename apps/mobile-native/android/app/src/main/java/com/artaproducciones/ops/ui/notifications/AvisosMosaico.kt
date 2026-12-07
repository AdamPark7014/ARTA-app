package com.artaproducciones.ops.ui.notifications

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.data.NoticeKinds
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.DoneAll
import androidx.compose.material3.Icon
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.runtime.setValue
import com.artaproducciones.ops.ui.modules.rememberHaptics
import com.artaproducciones.ops.ui.theme.ArtaDivider
import com.artaproducciones.ops.ui.theme.ArtaTile
import com.artaproducciones.ops.ui.theme.ConceptIcon
import com.artaproducciones.ops.data.api.NotificationDto
import com.artaproducciones.ops.ui.DeepLink
import com.artaproducciones.ops.ui.more.moduleColor
import com.artaproducciones.ops.ui.theme.ArtaActionButton
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaIconTile
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.asText
import com.artaproducciones.ops.ui.theme.tinted
import java.time.Instant
import java.util.Locale

/*
 * Revisión 05-12-2026 (maqueta de Android aprobada por Adam): cada aviso en tarjeta blanca (ya no una losa negra), con el
 * ícono del color de su módulo, título, detalle, tiempo y botones con verbo claro («Autorizar», «Aprobar», «Abrir tarea»,
 * «Pagar») en el color del módulo más «Ver». La misma forma de tarjeta en todos los filtros.
 */

private val TASK_TO_DELIVER = setOf(
    "task.assigned", "task.reassigned", "task.rejected", "task.reopened", "task.due_soon", "task.overdue", "chat.ref.task",
)

private val ACTION_VERB = mapOf(
    "po.requested" to "Autorizar",
    "po.updated" to "Autorizar",
    "po.authorized" to "Pagar",
    "po.to_pay" to "Pagar",
    "advance.requested" to "Aprobar",
    "advance.to_pay" to "Pagar",
    "advance.approved" to "Pagar",
    "checklist.assigned" to "Llenar",
    "checklist.signature_needed" to "Firmar",
)

/** `noticeAction` de la web con los verbos de la maqueta; lo que solo informa no lleva botón principal. */
internal fun noticeVerb(n: NotificationDto): String? {
    if (n.readAt != null) return null
    val t = n.type.lowercase(Locale.ROOT)
    val link = n.linkUrl.orEmpty()
    val task = Regex("[?&]task=([^&#]+)").find(link) != null
    if (task && t in TASK_TO_DELIVER) return "Abrir tarea"
    if (task && t == "task.submitted") return "Revisar"
    if (link.isNotEmpty()) ACTION_VERB[t]?.let { return it }
    if (link.isNotEmpty() && NoticeKinds.channelOf(t).key == "approvals" && !t.startsWith("campaign.") && !t.startsWith("convenios.")) return "Revisar"
    return null
}

/** Color del módulo al que pertenece el aviso: Órdenes, Anticipos, Finanzas, Tareas, Chat, Eventos, Carpetas… */
internal fun noticeTint(type: String?): Color {
    val t = type.orEmpty().lowercase(Locale.ROOT)
    return when {
        t.startsWith("po.") -> ModuleTint.Ordenes
        // R12 (igual que iOS, ronda 13): los anticipos llevan el color de su módulo (verde bosque), no el de Finanzas.
        t.startsWith("advance.") -> ModuleTint.Anticipos
        t.startsWith("finance.") || t.endsWith(".paid") -> ModuleTint.Finanzas
        t.startsWith("task.") || t == "chat.ref.task" -> ModuleTint.Tareas
        t.startsWith("chat.") -> ModuleTint.Chat
        t.startsWith("event.") || t.startsWith("ticketing.") || t.startsWith("checklist.") -> ModuleTint.Eventos
        t.startsWith("campaign.") || t.startsWith("convenios.") -> moduleColor("/campaigns")
        t.startsWith("document.") || t.startsWith("file.") || t.startsWith("folder.") || t.startsWith("slot.") -> ModuleTint.Carpetas
        else -> ModuleTint.Inicio
    }
}

/** Un ícono por concepto (ronda 5): OC = documento, anticipo = dinero, tarea = casilla, evento = calendario de línea, chat = burbuja. */
private fun noticeIcon(n: NotificationDto): ImageVector {
    val t = n.type.lowercase(Locale.ROOT)
    return when {
        NoticeKinds.isSeenReceipt(n.type) -> Icons.Outlined.Visibility
        t.startsWith("po.") -> ConceptIcon.Orden
        t.startsWith("advance.") -> ConceptIcon.Anticipo
        t.startsWith("task.") || t == "chat.ref.task" -> ConceptIcon.Tarea
        t.startsWith("event.") || t.startsWith("ticketing.") -> ConceptIcon.Evento
        t.startsWith("chat.") -> Icons.Outlined.ChatBubbleOutline
        else -> NoticeKinds.channelOf(n.type).icon()
    }
}

/**
 * El detalle sin «·» huérfano al inicio de un renglón: el punto medio queda pegado solo a lo que viene antes. R10 (defecto 4): pegarlo
 * también a lo de después juntaba «hospedaje · $8,400 · Noche» en una cadena sin cortes y el motor de texto partía «Noch/e» a media
 * palabra con letra 2.0; así la palabra siguiente sí puede bajar al renglón de abajo.
 */
internal fun glueDots(text: String): String = text.replace(" · ", "\u00A0· ")

/** Renglones del detalle de un aviso: con letra muy grande (más de 1.5) el nombre que cierra «la pidió …» ya no se pierde (R10, defecto 11). */
internal fun noticeBodyMaxLines(fontScale: Float): Int = if (fontScale > NOTICE_BODY_FONT_SCALE) 4 else 3

private const val NOTICE_BODY_FONT_SCALE = 1.5f

/**
 * La tarjeta blanca de un grupo de avisos hecha de rebanadas: la primera redondea arriba y la última abajo. Cada aviso
 * sigue siendo su propio renglón de la lista (así se reporta como visto el que está a la vista).
 */
@Composable
internal fun Modifier.noticeCardSlice(first: Boolean, last: Boolean): Modifier {
    val r = 16.dp
    val shape = RoundedCornerShape(topStart = if (first) r else 0.dp, topEnd = if (first) r else 0.dp, bottomStart = if (last) r else 0.dp, bottomEnd = if (last) r else 0.dp)
    return this.padding(horizontal = 16.dp).clip(shape).background(LocalArtaTokens.current.surface)
}

/**
 * Un aviso en la tarjeta de la maqueta: mosaico de color (40, como en Inicio), título, detalle y tiempo; debajo el verbo en el
 * color del módulo y «Ver» (si lleva a otro lado que el verbo). Marcar leído: el ícono de arriba (todos), deslizar la fila a
 * cualquier lado o mantenerla apretada (menú). Ya no hay «Leído» en cada fila (ronda 5).
 * [onSee]: null si «Ver» llevaría al mismo lugar que el verbo.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
internal fun NoticeCard(
    n: NotificationDto,
    now: Instant,
    onOpen: () -> Unit,
    onSee: (() -> Unit)?,
    onMarkRead: () -> Unit,
    divider: Boolean,
    modifier: Modifier = Modifier,
) {
    val t = LocalArtaTokens.current
    val haptics = rememberHaptics()
    val unread = n.readAt == null
    val verb = noticeVerb(n)
    val tint = noticeTint(n.type)
    val bodyLines = noticeBodyMaxLines(LocalDensity.current.fontScale)
    var menu by remember { mutableStateOf(false) }
    // El estado del deslizamiento vive más que esta composición: siempre lo último.
    val latestUnread by rememberUpdatedState(unread)
    val latestMark by rememberUpdatedState(onMarkRead)
    val swipe = rememberSwipeToDismissBoxState(
        confirmValueChange = { value ->
            if (value != SwipeToDismissBoxValue.Settled && latestUnread) {
                haptics.confirm()
                latestMark()
            }
            false
        },
        positionalThreshold = { distance -> distance * 0.32f },
    )
    val swiping = swipe.dismissDirection != SwipeToDismissBoxValue.Settled
    SwipeToDismissBox(
        state = swipe,
        modifier = modifier,
        enableDismissFromStartToEnd = unread,
        enableDismissFromEndToStart = unread,
        backgroundContent = {
            if (swiping) {
                val toStart = swipe.dismissDirection == SwipeToDismissBoxValue.EndToStart
                Row(
                    Modifier.fillMaxSize().background(t.fill).padding(horizontal = 24.dp),
                    horizontalArrangement = if (toStart) Arrangement.End else Arrangement.Start,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Outlined.DoneAll, contentDescription = null, tint = t.text, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Leído", color = t.text, style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium))
                }
            }
        },
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                // R7 (defecto 15) y R8 (defecto 2): todas las filas son blancas (`t.surface`) para que la tarjeta se distinga
                // del fondo de la pantalla; la tinta gris de las no leídas la fundía con él (1.01:1). Lo no leído se marca con
                // título en seminegrita, el punto en su columna fija, una barra de 4 dp a la izquierda en el color del módulo
                // y «Sin leer» para el lector de pantalla (el punto solo se diferenciaba por color).
                .background(t.surface)
                .drawBehind { if (unread) drawRect(tint, size = androidx.compose.ui.geometry.Size(UNREAD_BAR.toPx(), size.height)) }
                .semantics {
                    if (unread) {
                        stateDescription = "Sin leer"
                        customActions = listOf(CustomAccessibilityAction("Marcar como leído") { onMarkRead(); true })
                    }
                },
        ) {
            if (divider) ArtaDivider()
            Box {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .combinedClickable(
                            onClickLabel = "Abrir aviso",
                            onClick = onOpen,
                            onLongClickLabel = if (unread) "Marcar como leído" else null,
                            onLongClick = if (unread) ({ haptics.tick(); menu = true }) else null,
                        )
                        .padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = if (verb != null) 4.dp else 12.dp),
                    verticalAlignment = Alignment.Top,
                ) {
                    ArtaIconTile(noticeIcon(n), tint, size = ArtaTile.Row, corner = 11.dp, iconSize = 22.dp)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(verticalAlignment = Alignment.Top) {
                            // Los renglones se reparten parejo: «compra» o «Azul» no quedan solos en el último.
                            Text(
                                n.title,
                                color = ArtaColors.Text,
                                style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = if (unread) FontWeight.SemiBold else FontWeight.Medium, lineBreak = LineBreak.Heading),
                                maxLines = 3,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            // El punto de «sin leer» siempre en la misma columna (borde derecho, a la altura del primer renglón); la
                            // columna se reserva también en los leídos para que el texto no cambie de ancho.
                            Box(Modifier.padding(start = 8.dp, top = 6.dp).size(8.dp)) {
                                if (unread) Box(Modifier.fillMaxSize().background(tint.asText(), CircleShape))
                            }
                        }
                        n.body?.takeIf { it.isNotBlank() }?.let {
                            Text(glueDots(it), color = t.secondary, style = TextStyle(fontSize = 13.5.sp, lineHeight = 19.sp), maxLines = bodyLines, overflow = TextOverflow.Ellipsis)
                        }
                        Text(
                            NoticeKinds.age(n.createdAt, now),
                            color = t.tertiary,
                            style = TextStyle(fontSize = 12.5.sp, lineHeight = 16.sp),
                            maxLines = 1,
                            modifier = Modifier.padding(top = 2.dp),
                        )
                    }
                }
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }, containerColor = t.surface) {
                    DropdownMenuItem(text = { Text("Abrir") }, onClick = { menu = false; onOpen() })
                    DropdownMenuItem(text = { Text("Marcar como leído") }, onClick = { menu = false; onMarkRead() })
                }
            }
            if (verb != null) {
                Row(
                    Modifier.padding(start = 68.dp, end = 16.dp, top = 4.dp, bottom = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ArtaActionButton(verb, onClick = onOpen, color = tint)
                    if (onSee != null) ArtaActionButton("Ver", onClick = onSee)
                }
            }
        }
    }
}

/** Ancho de la barra de lo no leído, a la izquierda de la fila. */
private val UNREAD_BAR = 4.dp

/** Si «Ver» lleva a otro lugar que el verbo (la OC en su página web y no en Aprobaciones), la liga de «Ver»; si no, null. */
internal fun noticeSeeLink(n: NotificationDto): DeepLink? {
    val doLink = DeepLink.from(null, null, n.linkUrl, type = n.type)
    val seeLink = DeepLink.from(null, null, n.linkUrl, type = null)
    seeLink?.takeIf { it != doLink }?.let { return it }
    // R7 (defecto 15): «Pagar» y «Autorizar» también llevan «Ver», como en Inicio: la orden completa en su página.
    val po = Regex("[?&]po=([^&#]+)").find(n.linkUrl.orEmpty())?.groupValues?.get(1)
    if (po != null && n.type.lowercase(Locale.ROOT).startsWith("po.") && noticeVerb(n) != null) {
        return DeepLink.Web("/purchase-orders/$po", "Orden de compra").takeIf { it != doLink }
    }
    return null
}
