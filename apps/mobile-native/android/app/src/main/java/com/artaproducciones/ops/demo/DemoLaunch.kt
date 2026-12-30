package com.artaproducciones.ops.demo

import android.content.Intent
import android.util.Log
import com.artaproducciones.ops.data.BizEntity
import com.artaproducciones.ops.ui.DeepLink
import com.artaproducciones.ops.ui.Tab

/**
 * Extras de arranque del modo demo (capturas de tienda sin login ni red). Solo los atiende la
 * variante debug (`MainActivity` lo comprueba con `BuildConfig.DEBUG`): en la de tienda cualquier
 * app podría mandarlos, y ahí el demo se abre con el botón de la entrada.
 *
 *   adb shell am start -S -n com.artaproducciones.ops/.MainActivity --ez arta_demo true --es arta_demo_tab chats
 *
 * - `arta_demo` (boolean): enciende el modo demo sin pastilla (hasta «Cerrar sesión» en Más). Solo
 *   cuenta en el primer arranque del proceso (`-S` lo reinicia): a media sesión real mezclaría datos
 *   de los dos.
 * - `arta_demo_tab`: home | chats | tasks | notifications | more | approvals | events
 *   (también inicio, tareas, avisos, mas, aprobaciones, eventos).
 * - `arta_demo_channel` / `arta_demo_task` / `arta_demo_event`: abre esa conversación, tarea o evento.
 * - `arta_demo_path`: cualquier ruta del panel que la app sepa abrir (`/events/<id>?tab=tasks`).
 * - `arta_demo_state`: `empty` | `loading` | `error` fuerza ese estado en las listas de Eventos, Tareas, Chat y Avisos (capturas de
 *   apoyo de la matriz del capataz); sin el extra, o con otro valor, las listas traen sus datos de siempre.
 * - `arta_demo_entity`: `auditorio` (el tema oscuro) o `arta`: la entidad con la que arranca la sesión de la demo (R9: la matriz del
 *   capataz en oscuro recorre todas las pantallas sin tocar el selector de Todo). Solo cuenta en el arranque con `-S`.
 *
 * - `arta_demo_role`: `contabilidad` o `dir_general`: la sesión de la demo entra con ese rol (lo que ve Administración).
 *
 * Con el modo ya encendido, otro `am start` sin `-S` cambia de pantalla sin reiniciar.
 */
object DemoLaunch {
    private const val TAG = "ArtaDemo"
    const val EXTRA_DEMO = "arta_demo"
    const val EXTRA_TAB = "arta_demo_tab"
    const val EXTRA_CHANNEL = "arta_demo_channel"
    const val EXTRA_TASK = "arta_demo_task"
    const val EXTRA_EVENT = "arta_demo_event"
    const val EXTRA_PATH = "arta_demo_path"
    const val EXTRA_STATE = "arta_demo_state"
    const val EXTRA_ENTITY = "arta_demo_entity"
    const val EXTRA_ROLE = "arta_demo_role"

    @Volatile
    private var first = true

    /**
     * [fresh] = false al recrear la actividad (girar el teléfono): el demo sigue encendido, pero ni el estado forzado ni la entidad de
     * arranque se vuelven a pedir (R12: pisaban la entidad que la persona ya había cambiado y no hay liga que seguir).
     */
    fun onIntent(intent: Intent, fresh: Boolean = true): DeepLink? {
        val wants = intent.getBooleanExtra(EXTRA_DEMO, false)
        if (first) {
            first = false
            if (wants) {
                DemoMode.launchRole = intent.getStringExtra(EXTRA_ROLE)?.trim()?.lowercase()?.takeIf { it.isNotEmpty() }
                DemoMode.activateFromLaunch()
                Log.i(TAG, "Modo demo encendido: datos de assets/fixtures, sin red")
            }
        } else if (wants && !DemoMode.isActive) {
            Log.w(TAG, "arta_demo se ignora con la app ya abierta: arranca con `am start -S`")
        }
        if (!DemoMode.isActive) return null
        if (!fresh) return null
        DemoMode.forcedState = when (intent.getStringExtra(EXTRA_STATE)?.trim()?.lowercase()) {
            "empty", "vacio", "vacío" -> DemoMode.ForcedState.EMPTY
            "loading", "carga", "cargando" -> DemoMode.ForcedState.LOADING
            "error" -> DemoMode.ForcedState.ERROR
            else -> null
        }
        DemoMode.launchEntity = when (intent.getStringExtra(EXTRA_ENTITY)?.trim()?.lowercase()) {
            "auditorio", "explanada", "oscuro", "dark" -> BizEntity.EXPLANADA
            "arta", "claro" -> BizEntity.ARTA
            else -> null
        }
        return linkFrom(intent)
    }

    private fun linkFrom(intent: Intent): DeepLink? {
        fun extra(name: String) = intent.getStringExtra(name)?.trim()?.takeIf { it.isNotEmpty() }
        extra(EXTRA_CHANNEL)?.let { return DeepLink.Chat(it, null) }
        extra(EXTRA_TASK)?.let { return DeepLink.Task(it) }
        extra(EXTRA_EVENT)?.let { return DeepLink.Event(it) }
        extra(EXTRA_PATH)?.let { return DeepLink.parse(it) }
        return when (extra(EXTRA_TAB)?.lowercase()) {
            null -> null
            "home", "inicio" -> DeepLink.Section(Tab.Inicio)
            "chats", "chat" -> DeepLink.Section(Tab.Chats)
            "tasks", "tareas" -> DeepLink.Section(Tab.Tareas)
            "notifications", "avisos" -> DeepLink.Notices
            "more", "mas", "más", "todo" -> DeepLink.Section(Tab.Mas)
            "approvals", "aprobaciones" -> DeepLink.Approvals
            "events", "eventos" -> DeepLink.Section(Tab.Eventos)
            "calendar" -> DeepLink.Events
            else -> null.also { Log.w(TAG, "arta_demo_tab desconocida: ${intent.getStringExtra(EXTRA_TAB)}") }
        }
    }
}
