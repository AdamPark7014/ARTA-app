package com.artaproducciones.ops.ui.modules

import com.artaproducciones.ops.ui.common.artaNow
import com.artaproducciones.ops.ui.common.todayInArta
import com.artaproducciones.ops.data.api.EventChecklistRef
import java.time.Instant
import java.time.LocalDate

/**
 * Responsable y fecha del formato (paridad web 21-11-2026: «Responsable: … · vence…»).
 * Reusa [dueLabel] del mismo paquete; la web lo muestra en minúsculas.
 */
fun checklistAssignmentLine(
    ownerName: String?,
    dueAtIso: String?,
    today: LocalDate = todayInArta(),
    now: Instant = artaNow(),
): String {
    val who = ownerName?.trim()?.takeIf { it.isNotEmpty() }?.let { "Responsable: $it" } ?: "Sin responsable"
    val due = dueAtIso?.let { dueLabel(it, today, now) }?.replaceFirstChar { it.lowercase() }
    return if (due.isNullOrBlank()) who else "$who · $due"
}

fun EventChecklistRef.assignmentLine(today: LocalDate = todayInArta(), now: Instant = artaNow()): String =
    checklistAssignmentLine(owner?.fullName, dueAt, today, now)
