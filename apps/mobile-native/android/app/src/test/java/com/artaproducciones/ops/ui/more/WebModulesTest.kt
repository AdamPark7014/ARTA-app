package com.artaproducciones.ops.ui.more

import com.artaproducciones.ops.data.api.UserDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** El menú Más respeta `apps/web/lib/access-matrix.ts`. */
class WebModulesTest {
    private val both = listOf("ARTA", "EXPLANADA")

    private fun menu(role: String, entity: String = "ARTA", extra: List<String> = emptyList()) =
        WebModules.visibleFor(UserDto(id = "u1", roleKey = role, entities = both, permissions = extra), entity)

    private fun paths(role: String, entity: String = "ARTA", extra: List<String> = emptyList()) =
        menu(role, entity, extra).map { it.path }.toSet()

    /** Minuta 09-12-2026: Finanzas, OC generales, Campañas, Boletera, Corridas, Conexiones y Resúmenes salen del menú aunque haya permiso. */
    @Test
    fun theMinutaRetiresModulesEvenWithPermission() {
        val demo = WebModules.visibleFor(
            UserDto(id = "d", roleKey = "enlace_gobierno", entities = both, permissions = listOf("po.authorize", "finanzas.view", "campaign.view", "ticketing.view")),
            "ARTA",
            includeNative = true,
        ).map { it.path }.toSet()
        for (path in listOf("/calendar", "/folders", "/site", "/security")) assertTrue("$path debe verse en Todo", path in demo)
        for (path in listOf("/finanzas", "/purchase-orders", "/campaigns", "/ticketing")) assertFalse("$path ya no va en el menú", path in demo)
        for (role in listOf("dir_general", "super_admin", "contabilidad", "compras")) {
            val all = paths(role)
            for (path in listOf("/finanzas", "/purchase-orders", "/campaigns", "/ticketing", "/finance", "/webhooks", "/digests", "/advances", "/vendor")) {
                assertFalse("$path no debe verlo $role", path in all)
            }
        }
    }

    @Test
    fun sessionsAndNotificationsKeepTheMinutaNames() {
        assertEquals("Sesiones", menu("dir_general").first { it.path == "/security" }.label)
        // Adam (12-12-2026): «Notificaciones» sale del menú (ya están la campana y «Ajustes de avisos»).
        assertTrue(menu("dir_general").none { it.path == "/settings" })
    }

    @Test
    fun onlyTopRolesManageUsers() {
        assertTrue("/users" in paths("dir_general"))
        assertTrue("/users" in paths("super_admin"))
        assertFalse("/users" in paths("dir_adjunta"))
        // Ni con el permiso: el rol también cuenta.
        assertFalse("/users" in paths("dir_adjunta", extra = listOf("users.manage")))
    }

    @Test
    fun foldersNeitherForContentCateringNorInterns() {
        assertFalse("/folders" in paths("contenido"))
        // Catering sí trae `checklist.edit`: lo que lo deja fuera es la regla de carpetas.
        assertFalse("/folders" in paths("catering"))
        assertFalse("/folders" in paths("practicante"))
        assertTrue("/folders" in paths("compras"))
    }

    @Test
    fun theInternSeesTestigosCalendarAndStudio() {
        val items = menu("practicante")
        val testigos = items.first { it.path == "/testigos" }
        assertFalse(testigos.hidden)
        assertEquals("Eventos", testigos.group)
        val paths = items.map { it.path }.toSet()
        assertTrue("/calendar" in paths)
        assertTrue("/studio" in paths)
        assertFalse("/events?scope=active" in paths)
        assertFalse("/purchase-orders" in paths)
        // Para los demás sigue en «Más herramientas».
        assertTrue(menu("dir_general").first { it.path == "/testigos" }.hidden)
    }

    /** Adam (30-12-2026): Administración es solo de contabilidad y de los dos directores; nadie más, ni con permisos extra. */
    @Test
    fun onlyAccountingAndTheDirectorsSeeAdministracion() {
        for (role in listOf("contabilidad", "dir_general")) for (entity in both) assertTrue(role, "/administracion" in paths(role, entity))
        assertEquals("Administración", menu("contabilidad").first { it.path == "/administracion" }.label)
        for (role in listOf("super_admin", "dir_adjunta", "gerente_arta", "dir_auditorio", "logistica", "compras", "enlace_gobierno", "practicante")) {
            assertFalse(role, "/administracion" in paths(role, extra = listOf("everything", "finanzas.view")))
        }
    }

    @Test
    fun onlyChachoAndArturoSeeTheTeamLocation() {
        assertTrue("/ubicacion" in paths("dir_general"))
        assertTrue("/ubicacion" in paths("super_admin"))
        assertTrue("/ubicacion" in paths("dir_general", "EXPLANADA"))
        // En Más dice «Ubicación» con «Equipo» debajo (MoreScreen.kt).
        assertEquals("Ubicación", menu("dir_general").first { it.path == "/ubicacion" }.label)
        assertFalse("/ubicacion" in paths("dir_adjunta"))
        assertFalse("/ubicacion" in paths("compras"))
        // Ni con permisos extra: es dato sensible.
        assertFalse("/ubicacion" in paths("dir_adjunta", extra = listOf("everything")))
    }
}
