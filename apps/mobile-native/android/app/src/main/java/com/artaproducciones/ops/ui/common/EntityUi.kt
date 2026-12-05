package com.artaproducciones.ops.ui.common

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Business
import androidx.compose.material.icons.outlined.SwapHoriz
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.data.ActiveEntity
import com.artaproducciones.ops.data.BizEntity
import com.artaproducciones.ops.ui.modules.Dot
import com.artaproducciones.ops.ui.modules.ModulesStore
import com.artaproducciones.ops.ui.modules.rememberHaptics
import com.artaproducciones.ops.ui.theme.LocalActiveEntity
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.ArtaSegmented
import com.artaproducciones.ops.ui.theme.ModuleTint
import androidx.compose.foundation.layout.Arrangement

/**
 * Cambia la entidad activa (docs/entidades-arta-auditorio.md). La caché de listas era de la
 * otra entidad: se tira para que ninguna pantalla enseñe un instante lo que no toca.
 * El aviso «Ahora en …» y la recarga de los globos los hace el cascarón al ver el cambio.
 */
fun switchEntity(target: BizEntity): Boolean {
    if (!ActiveEntity.select(target)) return false
    ModulesStore.clear()
    return true
}

/** Arta ⇄ Auditorio. Null si la persona no es híbrida (no cambia nada). */
fun toggleEntity(): BizEntity? = ActiveEntity.current.other.takeIf { switchEntity(it) }

/** Texto del aviso breve tras cambiar. */
fun entitySwitchedMessage(entity: BizEntity): String = "Ahora en ${entity.short}"

/**
 * Chip de entidad del encabezado de Inicio: «● Arta» (píldora tinta) o «● Auditorio» (plata,
 * recto). Para un híbrido es un botón que cambia de entidad; para los demás solo dice dónde está.
 */
@Composable
fun EntityChip(modifier: Modifier = Modifier) {
    // R6 (defecto 21): la maqueta solo trae lupa y campana. El cambio de entidad solo se ofrece a quien tiene más de una (a los
    // demás la marca de la barra ya dice dónde están), como `AssistChip` con ícono de entidad (no un punto azul arbitrario).
    if (!ActiveEntity.isHybrid) return
    val entity = LocalActiveEntity.current
    val haptics = rememberHaptics()
    androidx.compose.material3.AssistChip(
        onClick = { if (toggleEntity() != null) haptics.confirm() },
        label = { Text(entity.short, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis) },
        leadingIcon = { Icon(Icons.Outlined.Business, contentDescription = null, modifier = Modifier.size(18.dp)) },
        trailingIcon = { Icon(Icons.Outlined.SwapHoriz, contentDescription = null, modifier = Modifier.size(16.dp)) },
        modifier = modifier.semantics { onClick(label = "Cambiar a ${entity.other.short}", action = null) },
    )
}

/**
 * Selector «Arta | Auditorio» de Todo (solo híbridos). Revisión 05-12-2026 (maqueta de Android): chips con palomita en vez
 * del segmentado estilo iOS.
 */
@Composable
fun EntitySelector(modifier: Modifier = Modifier) {
    val entity = LocalActiveEntity.current
    val options = ActiveEntity.available
    val haptics = rememberHaptics()
    ArtaSegmented(
        options = options.map { it.short },
        selected = options.indexOf(entity).coerceAtLeast(0),
        onSelect = { i -> if (switchEntity(options[i])) haptics.confirm() },
        modifier = modifier,
    )
}

/** Azul del sistema del panel web (#006AD6, el azul con contraste AA), el mismo punto de la píldora en iOS. */
private val SystemBlueChip = Color(0xFF006AD6)
