package com.artaproducciones.ops.ui.common

import org.junit.Assert.assertEquals
import org.junit.Test

/** El mismo nombre cae en el mismo color que en la web (`apps/web/lib/person-tone.ts`). */
class PersonToneTest {
    @Test
    fun matchesWebTones() {
        // Valores calculados con el `toneFor` de la web.
        assertEquals(5, toneFor("Adam Pozo"))
        assertEquals(5, toneFor("Arturo Taja"))
        assertEquals(7, toneFor("Leida Ruiz"))
        assertEquals(6, toneFor("María José Ñúñez"))
    }
}

/** R9 (defecto 10): una persona tiene el mismo color en la lista, el hilo, el perfil y el equipo. */
class PersonTonesRegistryTest {
    // El equipo del demo, con los ids de `users__directory.json`.
    private val team = listOf(
        "cff66a001f339cdbbe0796ce0" to "Daniela Reyes Montes",
        "c56ea4d06e6e4b57237532cd4" to "Lucía Méndez Arriaga",
        "c7c0ae50aaa46fda9060d0947" to "Mateo Ríos Calderón",
        "ce08d1dd4a18c703877519be3" to "Valeria Ortega Luna",
    )

    @org.junit.After
    fun limpiar() = PersonTones.clear()

    @Test
    fun beforeTheDirectoryArrivesEveryoneKeepsTheirStableTone() {
        PersonTones.clear()
        team.forEach { (_, name) -> assertEquals(personColor(name), personColor(name)) }
        assertEquals(null, PersonTones.forName("Valeria Ortega Luna"))
    }

    @Test
    fun theListAndTheThreadReadTheSameColorForEachPerson() {
        PersonTones.load(team)
        val hilo = assignPersonTones(team)
        team.forEach { (id, name) ->
            // La lista (por nombre) y el hilo (por id) leen el mismo mapa.
            assertEquals("$name", PersonTones.forId(id), personColor(name))
            assertEquals("$name", hilo.getValue(id), personColor(name))
        }
    }

    @Test
    fun noTwoPeopleOfTheTeamShareAColor() {
        PersonTones.load(team)
        val colors = team.map { (_, name) -> personColor(name) }
        assertEquals(colors.size, colors.toSet().size)
    }

    @Test
    fun theAssignmentDoesNotDependOnTheOrderPeopleArrive() {
        PersonTones.load(team)
        val a = team.map { (_, n) -> personColor(n) }
        PersonTones.load(team.reversed())
        val b = team.map { (_, n) -> personColor(n) }
        assertEquals(a, b)
    }
}
