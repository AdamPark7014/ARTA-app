package com.artaproducciones.ops.ui.theme

import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import com.artaproducciones.ops.R

/**
 * Íconos 3D de los módulos (Adam, 01-01-2027: «que sean premium como de las otras apps»). Los mismos que la web y el iPhone; ARTA
 * lleva la versión clara y el Auditorio la oscura. Fuentes y cómo regenerarlos: docs/ICONOS.md.
 */
object ModuleIcons {
    private val BY_ROUTE = listOf(
        "/events/new" to "crear",
        "/studio/practicantes" to "practicantes",
        "/maintenance/inventario-limpieza" to "inventario",
        "/dashboard" to "inicio",
        "/administracion" to "administracion",
        "/finanzas" to "administracion",
        "/events" to "eventos",
        "/calendar" to "calendario",
        "/chat" to "chat",
        "/tasks" to "tareas",
        "/purchase-orders" to "ordenes",
        "/ubicacion" to "ubicacion",
        "/campaigns" to "campanas",
        "/ticketing" to "boletera",
        "/studio" to "studio",
        "/testigos" to "testigos",
        "/site" to "sitio",
        "/users" to "usuarios",
        "/perfil" to "perfil",
        "/settings" to "ajustes",
        "/organizations" to "organizaciones",
        "/security" to "seguridad",
        "/audit" to "auditoria",
        "/webhooks" to "integraciones",
        "/digests" to "resumenes",
        "/checklists" to "formatos",
        "/folders" to "carpetas",
        "/finance" to "finanzas",
        "/advances" to "anticipos",
        "/hospitality" to "hospedaje",
        "/transport" to "transporte",
        "/catering" to "catering",
        "/press" to "prensa",
        "/arts" to "artes",
        "/pendones" to "pendones",
        "/risk" to "riesgos",
        "/maintenance" to "mantenimiento",
        "/vendor" to "proveedores",
        "/notifications" to "avisos",
    )

    /** El ícono del módulo de una ruta; sin uno propio, el de «Todo». */
    fun idFor(path: String): String {
        if (path.startsWith("/events") && path.contains("scope=past")) return "pasados"
        val base = path.substringBefore('?')
        return BY_ROUTE.firstOrNull { (route, _) -> base == route || base.startsWith("$route/") }?.second ?: "todo"
    }

    /** Por nombre y no por `getIdentifier`: así el compilador ve cada archivo y el APK no los descarta. */
    @DrawableRes
    fun res(id: String, dark: Boolean): Int = when (id) {
        "acc_admin" -> if (dark) R.drawable.ico_acc_admin_osc else R.drawable.ico_acc_admin
        "acc_crear" -> if (dark) R.drawable.ico_acc_crear_osc else R.drawable.ico_acc_crear
        "acc_eventos" -> if (dark) R.drawable.ico_acc_eventos_osc else R.drawable.ico_acc_eventos
        "acc_pasados" -> if (dark) R.drawable.ico_acc_pasados_osc else R.drawable.ico_acc_pasados
        "addendums" -> if (dark) R.drawable.ico_addendums_osc else R.drawable.ico_addendums
        "administracion" -> if (dark) R.drawable.ico_administracion_osc else R.drawable.ico_administracion
        "ajustes" -> if (dark) R.drawable.ico_ajustes_osc else R.drawable.ico_ajustes
        "anticipos" -> if (dark) R.drawable.ico_anticipos_osc else R.drawable.ico_anticipos
        "artes" -> if (dark) R.drawable.ico_artes_osc else R.drawable.ico_artes
        "auditoria" -> if (dark) R.drawable.ico_auditoria_osc else R.drawable.ico_auditoria
        "avisos" -> if (dark) R.drawable.ico_avisos_osc else R.drawable.ico_avisos
        "bloqueados" -> if (dark) R.drawable.ico_bloqueados_osc else R.drawable.ico_bloqueados
        "boletera" -> if (dark) R.drawable.ico_boletera_osc else R.drawable.ico_boletera
        "calendario" -> if (dark) R.drawable.ico_calendario_osc else R.drawable.ico_calendario
        "campanas" -> if (dark) R.drawable.ico_campanas_osc else R.drawable.ico_campanas
        "carpetas" -> if (dark) R.drawable.ico_carpetas_osc else R.drawable.ico_carpetas
        "catering" -> if (dark) R.drawable.ico_catering_osc else R.drawable.ico_catering
        "chat" -> if (dark) R.drawable.ico_chat_osc else R.drawable.ico_chat
        "comprobantes" -> if (dark) R.drawable.ico_comprobantes_osc else R.drawable.ico_comprobantes
        "crear" -> if (dark) R.drawable.ico_crear_osc else R.drawable.ico_crear
        "eventos" -> if (dark) R.drawable.ico_eventos_osc else R.drawable.ico_eventos
        "excel" -> if (dark) R.drawable.ico_excel_osc else R.drawable.ico_excel
        "finanzas" -> if (dark) R.drawable.ico_finanzas_osc else R.drawable.ico_finanzas
        "formatos" -> if (dark) R.drawable.ico_formatos_osc else R.drawable.ico_formatos
        "hospedaje" -> if (dark) R.drawable.ico_hospedaje_osc else R.drawable.ico_hospedaje
        "inicio" -> if (dark) R.drawable.ico_inicio_osc else R.drawable.ico_inicio
        "integraciones" -> if (dark) R.drawable.ico_integraciones_osc else R.drawable.ico_integraciones
        "inventario" -> if (dark) R.drawable.ico_inventario_osc else R.drawable.ico_inventario
        "mantenimiento" -> if (dark) R.drawable.ico_mantenimiento_osc else R.drawable.ico_mantenimiento
        "nomolestar" -> if (dark) R.drawable.ico_nomolestar_osc else R.drawable.ico_nomolestar
        "ordenes" -> if (dark) R.drawable.ico_ordenes_osc else R.drawable.ico_ordenes
        "organizaciones" -> if (dark) R.drawable.ico_organizaciones_osc else R.drawable.ico_organizaciones
        "pasados" -> if (dark) R.drawable.ico_pasados_osc else R.drawable.ico_pasados
        "perfil" -> if (dark) R.drawable.ico_perfil_osc else R.drawable.ico_perfil
        "pendones" -> if (dark) R.drawable.ico_pendones_osc else R.drawable.ico_pendones
        "practicantes" -> if (dark) R.drawable.ico_practicantes_osc else R.drawable.ico_practicantes
        "prensa" -> if (dark) R.drawable.ico_prensa_osc else R.drawable.ico_prensa
        "proveedores" -> if (dark) R.drawable.ico_proveedores_osc else R.drawable.ico_proveedores
        "resumenes" -> if (dark) R.drawable.ico_resumenes_osc else R.drawable.ico_resumenes
        "riesgos" -> if (dark) R.drawable.ico_riesgos_osc else R.drawable.ico_riesgos
        "salir" -> if (dark) R.drawable.ico_salir_osc else R.drawable.ico_salir
        "seguridad" -> if (dark) R.drawable.ico_seguridad_osc else R.drawable.ico_seguridad
        "sitio" -> if (dark) R.drawable.ico_sitio_osc else R.drawable.ico_sitio
        "soporte" -> if (dark) R.drawable.ico_soporte_osc else R.drawable.ico_soporte
        "studio" -> if (dark) R.drawable.ico_studio_osc else R.drawable.ico_studio
        "tareas" -> if (dark) R.drawable.ico_tareas_osc else R.drawable.ico_tareas
        "terminos" -> if (dark) R.drawable.ico_terminos_osc else R.drawable.ico_terminos
        "testigos" -> if (dark) R.drawable.ico_testigos_osc else R.drawable.ico_testigos
        "transporte" -> if (dark) R.drawable.ico_transporte_osc else R.drawable.ico_transporte
        "ubicacion" -> if (dark) R.drawable.ico_ubicacion_osc else R.drawable.ico_ubicacion
        "usuarios" -> if (dark) R.drawable.ico_usuarios_osc else R.drawable.ico_usuarios
        else -> if (dark) R.drawable.ico_todo_osc else R.drawable.ico_todo
    }
}

/** Un ícono 3D por su nombre (`ordenes`, `acc_crear`…). Es adorno: el rótulo lo da el texto de al lado. */
@Composable
fun ModuleIcon(id: String, size: Dp, modifier: Modifier = Modifier) {
    Image(painterResource(ModuleIcons.res(id, LocalArtaTokens.current.isDark)), contentDescription = null, modifier = modifier.size(size))
}
