package com.artaproducciones.ops.ui.common

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat

/** La actividad que contiene a [this], sin importar cuántos `ContextWrapper` (tema, Compose) haya en medio. */
internal fun Context.findActivity(): Activity? =
    generateSequence(this) { (it as? ContextWrapper)?.baseContext }.filterIsInstance<Activity>().firstOrNull()

/**
 * Íconos claros en la barra de estado mientras [enabled] (hay una portada o un héroe oscuro detrás); al salir devuelve el estilo
 * que tenía. En ARTA la barra es de íconos oscuros (tema claro): sobre la foto del evento quedaban negros sobre café oscuro
 * (1.15:1, R10 defecto 1) y no se veía ni la hora ni la batería.
 */
@Composable
internal fun LightStatusIconsOverCover(enabled: Boolean) {
    val view = LocalView.current
    DisposableEffect(enabled) {
        val window = view.context.findActivity()?.window
        val controller = window?.let { WindowCompat.getInsetsController(it, view) }
        val before = controller?.isAppearanceLightStatusBars
        if (enabled) controller?.isAppearanceLightStatusBars = false
        onDispose { if (before != null) controller.isAppearanceLightStatusBars = before }
    }
}
