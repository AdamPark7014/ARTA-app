package com.artaproducciones.ops.ui.modules

import com.artaproducciones.ops.data.api.EventCampaignDto
import com.artaproducciones.ops.data.api.EventChecklistRef
import com.artaproducciones.ops.data.api.EventDetailDto
import com.artaproducciones.ops.data.api.EventPoLineRef
import com.artaproducciones.ops.data.api.EventPoRef
import com.artaproducciones.ops.data.api.PersonRef
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalDate

/**
 * Checklist, Campaña y Órdenes del evento como paneles nativos (Adam, 12-12-2026: «todo debe ser nativo»): las reglas que no son
 * pantalla. Igual que la web (`ChecklistPicker.tsx`, `EventChecklistsPanel.tsx`, `EventCampaignPanel.tsx`, `lib/campaign-concepts.ts`).
 */
class EventSectionsTest {
    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    /** El sábado 5 de diciembre de 2026, 09:41 de México: el reloj congelado de la demo. */
    private val today: LocalDate = LocalDate.of(2026, 12, 5)
    private val now: Instant = Instant.parse("2026-12-05T15:41:00Z")

    private fun fmt(
        id: String,
        title: String?,
        pct: Double?,
        status: String? = "IN_PROGRESS",
        owner: String? = null,
        due: String? = null,
    ) = EventChecklistRef(id = id, title = title, progressPct = pct, status = status, owner = owner?.let { PersonRef(id = "u-$it", fullName = it) }, dueAt = due)

    private fun po(
        id: String,
        status: String,
        amount: String?,
        method: String? = "TRANSFERENCIA",
        vendor: String? = "Sonido Quetzal Pro",
        created: String? = "2026-12-05T15:18:00.000Z",
        rubro: String? = "audio",
        lines: Int = 0,
        description: String? = null,
    ) = EventPoRef(
        id = id,
        status = status,
        amount = amount,
        vendorName = vendor,
        paymentMethod = method,
        createdAt = created,
        rubro = rubro,
        description = description,
        lines = List(lines) { EventPoLineRef(id = "l$it") },
    )

    private fun campaign(
        status: String? = "REVIEW",
        authorized: Boolean? = false,
        data: Any? = null,
        submitted: String? = "2026-12-09T17:00:00.000Z",
    ) = EventCampaignDto(id = "c1", authorized = authorized, status = status, submittedAt = submitted, dataJson = data)

    /** La campaña de la demo (Noche de Boleros), tal cual llega del API. */
    private val demoCampaignJson = """
        {
          "id": "ccamp7a1b2c3d4e5f60718293a", "authorized": false, "type": "ESTANDAR", "notes": null, "status": "REVIEW",
          "submittedAt": "2026-12-09T17:00:00.000Z", "authorizedAt": null, "paidAt": null, "convenioStatus": "DRAFT",
          "updatedAt": "2026-12-09T17:00:00.000Z",
          "dataJson": {
            "concepts": [
              { "concept": "Espectacular en Vía Atlixcáyotl", "qty": 1, "from": "2026-12-01", "to": "2026-12-16", "precioInterno": 18000, "precioExterno": 24000 },
              { "concept": "Pauta en Instagram y Facebook", "qty": 2, "from": "2026-12-05", "to": "2026-12-16", "precioInterno": 6500, "precioExterno": 9000 },
              { "concept": "Spots en radio (20 s)", "qty": 30, "from": "2026-12-08", "to": "2026-12-15", "precioInterno": 350, "precioExterno": 500 },
              { "concept": "Carteles en cafeterías del centro", "qty": 40, "from": "2026-12-03", "to": "2026-12-16", "precioInterno": 45, "precioExterno": 70 }
            ],
            "finalNotes": [ { "from": "2026-12-01", "to": "2026-12-16", "text": "Precios válidos del 1 al 16 de diciembre de 2026." } ],
            "convenios": [ { "zona": "Preferente", "qty": 10, "price": 650 }, { "zona": "General", "qty": 20, "price": 380 } ]
          }
        }
    """.trimIndent()

    private fun demoCampaign(): EventCampaignDto = moshi.adapter(EventCampaignDto::class.java).fromJson(demoCampaignJson)!!

    // ─── Checklist: grupos, orden y resumen ─────────────────────────────────

    @Test
    fun formatsAreGroupedLikeTheWebAndEmptyGroupsAreLeftOut() {
        val list = listOf(
            fmt("a", "Seguridad", 15.0, "IN_PROGRESS"),
            fmt("b", "Ficha técnica", 100.0, "SEALED"),
            fmt("c", "Rider técnico", 100.0, "APPROVED"),
            fmt("d", "Protección civil", 100.0, "REVIEW"),
            fmt("e", "Comunicación", 20.0, "DRAFT"),
        )
        val groups = ChecklistSection.groups(list, eventDone = false)
        assertEquals(listOf("Por completar", "Por autorizar", "Listos"), groups.map { it.title })
        assertEquals(listOf(ChecklistBucket.TODO, ChecklistBucket.REVIEW, ChecklistBucket.READY), groups.map { it.bucket })
        assertEquals(listOf("a", "e"), groups[0].items.map { it.id })
        assertEquals(listOf("d"), groups[1].items.map { it.id })
        assertEquals(listOf("b", "c"), groups[2].items.map { it.id })

        // Sin nada por autorizar, ese grupo no sale.
        val noReview = ChecklistSection.groups(list.filter { it.id != "d" }, eventDone = false)
        assertEquals(listOf("Por completar", "Listos"), noReview.map { it.title })
        assertTrue(ChecklistSection.groups(emptyList(), eventDone = false).isEmpty())
    }

    @Test
    fun aClosedEventHasNothingLeftToFill() {
        val list = listOf(fmt("a", "Seguridad", 15.0, "IN_PROGRESS"), fmt("d", "Protección civil", 100.0, "REVIEW"))
        val groups = ChecklistSection.groups(list, eventDone = true)
        // Lo que esperaba autorización sigue esperándola; lo que faltaba por llenar ya no cuenta como pendiente (igual que la web).
        assertEquals(listOf(ChecklistBucket.REVIEW, ChecklistBucket.READY), groups.map { it.bucket })
        assertEquals(1, ChecklistSection.summarize(list, eventDone = true).ready)
        assertEquals(0, ChecklistSection.summarize(list, eventDone = true).todo)
    }

    @Test
    fun formatsAreSortedByLeastProgressThenByName() {
        val list = listOf(
            fmt("1", "Zeta", 50.0),
            fmt("2", "Álvaro", 50.0),
            fmt("3", "Beta", 10.0),
            fmt("4", "Sin avance", null),
        )
        assertEquals(listOf("4", "3", "2", "1"), ChecklistSection.sorted(list).map { it.id })
    }

    @Test
    fun theSummaryCountsReadyOfTotalAndSaysWhatIsMissing() {
        val list = listOf(
            fmt("1", "Ficha", 100.0, "SEALED"),
            fmt("2", "Rider", 100.0, "APPROVED"),
            fmt("3", "Plan", 100.0, "APPROVED"),
            fmt("4", "Seguridad", 15.0, owner = "Mateo"),
            fmt("5", "Logística", 45.0),
            fmt("6", "Prensa", 20.0, "DRAFT"),
            fmt("7", "Entregado", 100.0, "REVIEW"),
            fmt("8", "Hospedaje", 35.0, owner = "Valeria"),
        )
        val s = ChecklistSection.summarize(list, eventDone = false)
        assertEquals(8, s.total)
        assertEquals(3, s.ready)
        assertEquals(1, s.review)
        assertEquals(4, s.todo)
        assertEquals(2, s.withoutOwner)
        assertEquals(3f / 8f, s.fraction, 0.0001f)
        assertEquals("1 espera autorización", s.caption)
        assertEquals("2 sin responsable", s.detail)
        assertEquals("3 de 8 formatos listos", s.spoken)
    }

    @Test
    fun theSummaryCaptionFollowsTheWeb() {
        assertEquals("2 faltan por llenar", ChecklistSection.Summary(5, 3, 0, 2, 0).caption)
        assertEquals("1 falta por llenar", ChecklistSection.Summary(5, 4, 0, 1, 0).caption)
        assertEquals("2 esperan autorización", ChecklistSection.Summary(5, 3, 2, 0, 0).caption)
        assertEquals("Todos entregados y autorizados", ChecklistSection.Summary(5, 5, 0, 0, 0).caption)
        assertNull(ChecklistSection.Summary(5, 3, 0, 2, 0).detail)
        assertEquals(0f, ChecklistSection.Summary(0, 0, 0, 0, 0).fraction, 0f)
    }

    @Test
    fun theStateLabelIsTheOneThatMattersNow() {
        assertEquals("Sellado", ChecklistSection.state(fmt("a", "A", 100.0, "SEALED")).label)
        assertEquals("Autorizado", ChecklistSection.state(fmt("a", "A", 100.0, "APPROVED")).label)
        assertEquals("Por autorizar", ChecklistSection.state(fmt("a", "A", 100.0, "REVIEW")).label)
        assertEquals(ChecklistSection.Emphasis.ACTION, ChecklistSection.state(fmt("a", "A", 100.0, "REVIEW")).emphasis)
        assertEquals(ChecklistSection.Emphasis.DONE, ChecklistSection.state(fmt("a", "A", 100.0, "SEALED")).emphasis)
        assertEquals("Completo", ChecklistSection.state(fmt("a", "A", 100.0, "IN_PROGRESS")).label)
        assertEquals("En llenado", ChecklistSection.state(fmt("a", "A", 15.0, "IN_PROGRESS")).label)
        assertEquals("Sin empezar", ChecklistSection.state(fmt("a", "A", 0.0, "DRAFT")).label)
        assertEquals("Sin empezar", ChecklistSection.state(fmt("a", "A", null, null)).label)
        assertEquals(ChecklistSection.Emphasis.QUIET, ChecklistSection.state(fmt("a", "A", 15.0)).emphasis)
    }

    @Test
    fun theProgressIsAWholePercentBetweenZeroAndOneHundred() {
        assertEquals(0, ChecklistSection.percent(fmt("a", "A", null)))
        assertEquals(0, ChecklistSection.percent(fmt("a", "A", Double.NaN)))
        assertEquals(0, ChecklistSection.percent(fmt("a", "A", -5.0)))
        assertEquals(100, ChecklistSection.percent(fmt("a", "A", 150.0)))
        assertEquals(45, ChecklistSection.percent(fmt("a", "A", 44.5)))
        assertEquals(30, ChecklistSection.percent(fmt("a", "A", 30.0)))
    }

    @Test
    fun theOwnerAndDueLineOnlyMattersWhileTheFormatIsMissing() {
        val todo = fmt("a", "Protección civil", 30.0, owner = "Lucía Méndez Arriaga", due = "2026-12-08T00:00:00.000Z")
        assertEquals("Responsable: Lucía Méndez Arriaga · vence en 3 días", ChecklistSection.metaLine(todo, ChecklistBucket.TODO, today, now))
        // Entregado o listo: ya no se anuncia la fecha de un plazo que dejó de importar.
        assertEquals("Responsable: Lucía Méndez Arriaga", ChecklistSection.metaLine(todo, ChecklistBucket.REVIEW, today, now))
        assertEquals("Responsable: Lucía Méndez Arriaga", ChecklistSection.metaLine(todo, ChecklistBucket.READY, today, now))
        // Sin responsable ni fecha, nada (sin la leyenda «Sin responsable»).
        assertEquals("", ChecklistSection.metaLine(fmt("b", "B", 10.0), ChecklistBucket.TODO, today, now))
        assertEquals("Vence mañana", ChecklistSection.metaLine(fmt("c", "C", 10.0, due = "2026-12-06T00:00:00.000Z"), ChecklistBucket.TODO, today, now))
    }

    @Test
    fun aMissedDeadlineIsLateOnlyWhileTheFormatIsMissing() {
        val late = fmt("a", "A", 10.0, due = "2026-12-02T00:00:00.000Z")
        assertTrue(ChecklistSection.isLate(late, ChecklistBucket.TODO, today))
        assertFalse(ChecklistSection.isLate(late, ChecklistBucket.REVIEW, today))
        assertFalse(ChecklistSection.isLate(late, ChecklistBucket.READY, today))
        assertFalse(ChecklistSection.isLate(fmt("b", "B", 10.0, due = "2026-12-05T00:00:00.000Z"), ChecklistBucket.TODO, today))
        assertFalse(ChecklistSection.isLate(fmt("c", "C", 10.0), ChecklistBucket.TODO, today))
    }

    @Test
    fun openingAFormatGoesToTheWebEditorAndAddingStaysThere() {
        assertEquals("/events/e1?tab=checklists&checklist=k1", ChecklistSection.openPath("e1", "k1"))
        assertEquals("/events/e1?tab=checklists&ver=agregar", ChecklistSection.addPath("e1"))
        assertTrue(ChecklistSection.canAdd(canCreateFormats = true, closed = false))
        assertFalse(ChecklistSection.canAdd(canCreateFormats = true, closed = true))
        assertFalse(ChecklistSection.canAdd(canCreateFormats = false, closed = false))
        assertEquals("Elige de las plantillas los que lleva el evento.", ChecklistSection.emptyText(true))
        assertTrue(ChecklistSection.emptyText(false).startsWith("Quien dirige el evento"))
    }

    // ─── Campaña: estados, fechas y totales ─────────────────────────────────

    @Test
    fun theCampaignStepsAreNamedInSpanish() {
        assertEquals("Borrador", Campaigns.step("DRAFT", null).label)
        assertEquals("Por autorizar", Campaigns.step("REVIEW", null).label)
        assertEquals("Autorizada", Campaigns.step("AUTHORIZED", null).label)
        assertEquals("Pagada", Campaigns.step("PAID", null).label)
        // Sin estado, o con uno desconocido, cuenta si ya se autorizó.
        assertEquals(Campaigns.Step.DRAFT, Campaigns.step(null, null))
        assertEquals(Campaigns.Step.DRAFT, Campaigns.step("¿?", false))
        assertEquals(Campaigns.Step.AUTHORIZED, Campaigns.step(null, true))
        assertEquals(Campaigns.Step.PAID, Campaigns.step(" paid ", false))
    }

    @Test
    fun readsTheDemoCampaignAsItComesFromTheApi() {
        val view = Campaigns.parse(demoCampaign())!!
        assertEquals(Campaigns.Step.REVIEW, view.step)
        assertEquals(Campaigns.Step.DRAFT, view.convenioStep)
        assertFalse(view.isEmpty)
        assertEquals(4, view.concepts.size)
        assertEquals("Espectacular en Vía Atlixcáyotl", view.concepts[0].name)
        assertEquals(LocalDate.of(2026, 12, 1), view.concepts[0].from)
        assertEquals(LocalDate.of(2026, 12, 16), view.concepts[0].to)
        assertEquals(2.0, view.concepts[1].qty, 0.0)
        assertEquals(1, view.notes.size)
        assertEquals("Precios válidos del 1 al 16 de diciembre de 2026.", view.notes[0].text)
        assertEquals("Del 1 de diciembre al 16 de diciembre de 2026", view.notes[0].whenLabel)
        // El convenio de una sola zona (formato de antes del 23-10-2026) se lee como un convenio de una zona.
        assertEquals(2, view.convenios.size)
        assertEquals("Preferente", view.convenios[0].zones.single().name)
        assertEquals(6500.0, view.convenios[0].total!!, 0.0)
        assertEquals(7600.0, view.convenios[1].total!!, 0.0)
        assertEquals(14100.0, view.conveniosTotal!!, 0.0)
    }

    @Test
    fun theTotalsAreExactAndTheSavingsAreExternalMinusInternal() {
        val totals = Campaigns.parse(demoCampaign())!!.totals
        assertEquals(59_800.0, totals.external, 0.0)
        assertEquals(43_300.0, totals.internal, 0.0)
        assertEquals(16_500.0, totals.savings, 0.0)
        assertEquals(0, totals.onePrice)
    }

    @Test
    fun aNegativeSavingAndConceptsWithOnePriceAreKeptAsTheyAre() {
        val data = mapOf(
            "concepts" to listOf(
                mapOf("concept" to "Caro por dentro", "qty" to 1, "precioInterno" to 1000, "precioExterno" to 800),
                mapOf("concept" to "Solo interno", "qty" to 2, "precioInterno" to 100),
                mapOf("concept" to "Solo externo", "qty" to 1, "precioExterno" to 50),
            ),
        )
        val totals = Campaigns.parse(campaign(data = data))!!.totals
        assertEquals(850.0, totals.external, 0.0)
        assertEquals(1200.0, totals.internal, 0.0)
        assertEquals(-350.0, totals.savings, 0.0)
        assertEquals(2, totals.onePrice)
    }

    @Test
    fun theTotalsAddCentsWithoutFloatingPointNoise() {
        val data = mapOf(
            "concepts" to listOf(
                mapOf("concept" to "A", "qty" to 3, "precioExterno" to 0.1, "precioInterno" to 0.1),
                mapOf("concept" to "B", "qty" to 1, "precioExterno" to 0.2, "precioInterno" to 0.2),
            ),
        )
        val totals = Campaigns.parse(campaign(data = data))!!.totals
        assertEquals(0.5, totals.external, 0.0)
        assertEquals(0.0, totals.savings, 0.0)
    }

    @Test
    fun dateRangesAlwaysCarryTheYear() {
        fun d(m: Int, day: Int, y: Int = 2026) = LocalDate.of(y, m, day)
        assertEquals("1 – 16 dic 2026", Campaigns.rangeLabel(d(12, 1), d(12, 16)))
        assertEquals("28 nov – 3 dic 2026", Campaigns.rangeLabel(d(11, 28), d(12, 3)))
        assertEquals("28 dic 2026 – 3 ene 2027", Campaigns.rangeLabel(d(12, 28), d(1, 3, 2027)))
        assertEquals("5 dic 2026", Campaigns.rangeLabel(d(12, 5), d(12, 5)))
        // Con una sola fecha cuenta como un día.
        assertEquals("5 dic 2026", Campaigns.rangeLabel(d(12, 5), null))
        assertEquals("16 dic 2026", Campaigns.rangeLabel(null, d(12, 16)))
        // Un rango al revés se voltea; sin fechas, vacío.
        assertEquals("1 – 16 dic 2026", Campaigns.rangeLabel(d(12, 16), d(12, 1)))
        assertEquals("", Campaigns.rangeLabel(null, null))
    }

    @Test
    fun finalNotesReadLikeTheWebSentence() {
        fun d(m: Int, day: Int, y: Int = 2026) = LocalDate.of(y, m, day)
        assertEquals("Del 1 de noviembre al 15 de noviembre de 2026", Campaigns.noteWhen(d(11, 1), d(11, 15)))
        assertEquals("Del 1 de noviembre al 15 de diciembre de 2026", Campaigns.noteWhen(d(11, 1), d(12, 15)))
        assertEquals("Del 20 de diciembre de 2026 al 5 de enero de 2027", Campaigns.noteWhen(d(12, 20), d(1, 5, 2027)))
        assertEquals("1 de noviembre de 2026", Campaigns.noteWhen(d(11, 1), null))
        assertEquals("1 de noviembre de 2026", Campaigns.noteWhen(d(11, 1), d(11, 1)))
        assertEquals("Hasta el 15 de noviembre de 2026", Campaigns.noteWhen(null, d(11, 15)))
        assertEquals("", Campaigns.noteWhen(null, null))
    }

    @Test
    fun theSubmitAndAuthorizeDatesAreShownWithTheYear() {
        val view = Campaigns.parse(
            EventCampaignDto(
                status = "PAID",
                submittedAt = "2026-12-09T17:00:00.000Z",
                authorizedAt = "2026-12-10T18:30:00.000Z",
                paidAt = "2026-12-11",
            ),
        )!!
        assertEquals(
            listOf("Enviada a revisión · mié 9 dic 2026", "Autorizada · jue 10 dic 2026", "Pagada · vie 11 dic 2026"),
            view.stepDates,
        )
        assertTrue(view.isEmpty)
        assertTrue(Campaigns.parse(EventCampaignDto(status = "DRAFT"))!!.stepDates.isEmpty())
    }

    // ─── Campaña: lectura tolerante de dataJson ─────────────────────────────

    @Test
    fun numbersThatComeAsTextAreRead() {
        val data = mapOf(
            "concepts" to listOf(
                mapOf("concept" to "  Pauta  ", "qty" to "2", "precioInterno" to "6,500", "precioExterno" to "\$9,000.50", "from" to "2026-12-05T00:00:00.000Z", "to" to "2026-12-16"),
            ),
        )
        val c = Campaigns.parse(campaign(data = data))!!.concepts.single()
        assertEquals("Pauta", c.name)
        assertEquals(2.0, c.qty, 0.0)
        assertEquals(6500.0, c.internalPrice!!, 0.0)
        assertEquals(9000.5, c.externalPrice!!, 0.0)
        assertEquals(18_001.0, c.externalTotal!!, 0.0)
        assertEquals("5 – 16 dic 2026", c.range)
    }

    @Test
    fun missingFieldsFallBackWithoutBreaking() {
        val data = mapOf(
            "concepts" to listOf(
                mapOf("concept" to "Sin cantidad", "precioExterno" to 100),
                mapOf("concept" to "Sin nada", "qty" to null),
                mapOf("concept" to "Roto", "qty" to "mucho", "precioExterno" to "caro", "from" to "pronto", "to" to "2026-02-31"),
            ),
        )
        val concepts = Campaigns.parse(campaign(data = data))!!.concepts
        assertEquals(3, concepts.size)
        assertEquals(1.0, concepts[0].qty, 0.0)
        assertEquals(100.0, concepts[0].externalTotal!!, 0.0)
        assertNull(concepts[0].internalTotal)
        assertEquals("", concepts[0].range)
        assertNull(concepts[1].externalTotal)
        assertEquals(1.0, concepts[2].qty, 0.0)
        assertNull(concepts[2].externalPrice)
        assertNull(concepts[2].from)
        assertNull(concepts[2].to)
    }

    @Test
    fun legacyRowsAndTheBaseCatalogAreLeftOut() {
        val data = mapOf(
            "concepts" to listOf(
                // El catálogo base que se guardaba entero, sin cantidad ni precio: relleno, no cuenta.
                mapOf("concept" to "META (FACEBOOK E INSTAGRAM)"),
                mapOf("concept" to "Convenio viejo", "qty" to 1, "convenio" to true, "precioExterno" to 500),
                mapOf("concept" to "Fuera del show", "qty" to 1, "included" to false, "precioExterno" to 500),
                mapOf("concept" to "   ", "qty" to 1, "precioExterno" to 500),
                mapOf("concept" to "Vigente", "qty" to 1, "precioExterno" to 500),
            ),
        )
        assertEquals(listOf("Vigente"), Campaigns.parse(campaign(data = data))!!.concepts.map { it.name })
    }

    @Test
    fun aReversedRangeIsFlippedInNotesAndConcepts() {
        val data = mapOf(
            "concepts" to listOf(mapOf("concept" to "X", "qty" to 1, "precioExterno" to 1, "from" to "2026-12-16", "to" to "2026-12-01")),
            "finalNotes" to listOf(mapOf("from" to "2026-12-16", "to" to "2026-12-01", "text" to "Pago")),
        )
        val view = Campaigns.parse(campaign(data = data))!!
        assertEquals("1 – 16 dic 2026", view.concepts[0].range)
        assertEquals(LocalDate.of(2026, 12, 1), view.notes[0].from)
        assertEquals(LocalDate.of(2026, 12, 16), view.notes[0].to)
    }

    @Test
    fun notesNeedATextOrADate() {
        val data = mapOf(
            "finalNotes" to listOf(
                mapOf("text" to "  "),
                mapOf("text" to "Pagar antes del corte", "from" to null, "to" to "2026-12-14"),
                mapOf("from" to "2026-12-01"),
            ),
        )
        val notes = Campaigns.parse(campaign(data = data))!!.notes
        assertEquals(2, notes.size)
        assertEquals("Hasta el 14 de diciembre de 2026", notes[0].whenLabel)
        assertEquals("", notes[1].text)
        assertEquals("1 de diciembre de 2026", notes[1].whenLabel)
    }

    @Test
    fun conveniosReadBothShapesAndDropEmptyZones() {
        val data = mapOf(
            "convenios" to listOf(
                mapOf(
                    "concept" to "TV Azteca",
                    "description" to "Difusión en redes",
                    "zonas" to listOf(mapOf("zona" to "VIP", "qty" to 4, "price" to 1000), mapOf("zona" to "", "qty" to null, "price" to null), mapOf("zona" to "General", "qty" to 10)),
                ),
                mapOf("zona" to "Palco", "qty" to "2", "price" to "250"),
                mapOf("zona" to "", "qty" to null, "price" to null),
            ),
        )
        val convenios = Campaigns.parse(campaign(data = data))!!.convenios
        assertEquals(2, convenios.size)
        assertEquals("TV Azteca", convenios[0].concept)
        assertEquals("Difusión en redes", convenios[0].description)
        assertEquals(listOf("VIP", "General"), convenios[0].zones.map { it.name })
        assertEquals(4000.0, convenios[0].zones[0].total!!, 0.0)
        // Sin precio no hay total de la zona; el del convenio es la suma de las zonas que lo tienen.
        assertNull(convenios[0].zones[1].total)
        assertEquals(4000.0, convenios[0].total!!, 0.0)
        assertNull(convenios[1].concept)
        assertEquals(500.0, convenios[1].total!!, 0.0)
    }

    @Test
    fun theDataCanComeAsTextOrBeMissing() {
        val asText = Campaigns.parse(campaign(data = """{"concepts":[{"concept":"Radio","qty":3,"precioExterno":500}]}"""))!!
        assertEquals(1500.0, asText.concepts.single().externalTotal!!, 0.0)
        for (bad in listOf<Any?>(null, "no es json", 42, listOf(1, 2), mapOf("concepts" to "x"), mapOf("concepts" to listOf("x", 1)))) {
            val view = Campaigns.parse(campaign(data = bad))!!
            assertTrue("data=$bad", view.isEmpty)
        }
        assertNull(Campaigns.parse(null))
    }

    // ─── Campaña: permisos, frases y rutas ──────────────────────────────────

    @Test
    fun internalPricesAndTheEditorAreForWhoEditsTheCampaign() {
        assertTrue(Campaigns.showsInternalPrices(canEdit = true))
        assertFalse(Campaigns.showsInternalPrices(canEdit = false))
        assertTrue(Campaigns.canOpenEditor(canEdit = true, closed = false))
        assertFalse(Campaigns.canOpenEditor(canEdit = true, closed = true))
        assertFalse(Campaigns.canOpenEditor(canEdit = false, closed = false))
        assertEquals("/events/e1?tab=campaign&editar=1", Campaigns.editPath("e1"))
        assertTrue(Campaigns.emptyText(true).contains("en la web"))
        assertFalse(Campaigns.emptyText(false).contains("web"))
    }

    @Test
    fun quantityAndPriceReadWellOnScreenAndAloud() {
        assertEquals("2 × \$9,000", Campaigns.quantityPrice(2.0, 9000.0))
        assertEquals("2 por \$9,000", Campaigns.quantityPrice(2.0, 9000.0, spoken = true))
        assertEquals("30 × \$500", Campaigns.quantityPrice(30.0, 500.0))
        assertEquals("1,200 × \$1.50", Campaigns.quantityPrice(1200.0, 1.5))
        assertEquals("2.5 × \$100", Campaigns.quantityPrice(2.5, 100.0))
        assertNull(Campaigns.quantityPrice(2.0, null))
    }

    @Test
    fun aConceptCardIsOneSentenceForTheScreenReader() {
        val c = Campaigns.parse(demoCampaign())!!.concepts[1]
        assertEquals("2 × \$9,000 al cliente", Campaigns.externalLine(c))
        assertEquals("2 × \$6,500 interno", Campaigns.internalLine(c))
        assertEquals(
            "Pauta en Instagram y Facebook. 5 – 16 dic 2026. 2 por \$9,000 al cliente, total \$18,000",
            Campaigns.spoken(c, withInternal = false),
        )
        assertTrue(Campaigns.spoken(c, withInternal = true).endsWith("2 por \$6,500 interno, total \$13,000"))
        val bare = Campaigns.Concept("Mantas", 1.0, null, null, null, null, "Colgadas en el foro")
        assertEquals("Sin precio al cliente", Campaigns.externalLine(bare))
        assertEquals("Sin precio interno", Campaigns.internalLine(bare))
        assertEquals("Mantas. Sin fechas. Sin precio al cliente. Colgadas en el foro", Campaigns.spoken(bare, withInternal = false))
    }

    // ─── Órdenes de compra ──────────────────────────────────────────────────

    @Test
    fun adendumsAreNotOrdersAndTheNewestComesFirst() {
        val all = listOf(
            po("a", "PAID", "100", created = "2026-12-01T10:00:00.000Z"),
            po("b", "AUTHORIZED", "5000", method = "ADENDUM", created = "2026-12-07T16:00:00.000Z"),
            po("c", "PENDING_AUTH", "37700", created = "2026-12-05T15:18:00.000Z"),
            po("d", "PENDING_AUTH", "10", created = null),
        )
        assertEquals(listOf("c", "a", "d"), OrdersSection.regular(all).map { it.id })
        assertTrue(OrdersSection.regular(listOf(po("x", "PAID", "1", method = "ADENDUM"))).isEmpty())
        // Una orden sin forma de pago (API viejo) es una orden de compra.
        assertEquals(listOf("n"), OrdersSection.regular(listOf(po("n", "PAID", "1", method = null))).map { it.id })
    }

    @Test
    fun theThreeFiguresAddCentsByStatus() {
        val orders = listOf(
            po("1", "PENDING_AUTH", "37700"),
            po("2", "DRAFT", "300.10"),
            po("3", "AUTHORIZED", "1000.20"),
            po("4", "PAID", "250"),
            po("5", "PAID", "0.05"),
            po("6", "REJECTED", "9999"),
            po("7", "CANCELLED", "9999"),
            po("8", "PAID", null),
        )
        val tiles = OrdersSection.tiles(orders)
        assertEquals(listOf("Por autorizar", "Por pagar", "Pagadas"), tiles.map { it.stage.label })
        assertEquals(2, tiles[0].count)
        assertEquals(38_000.10, tiles[0].amount, 0.0)
        assertEquals(1, tiles[1].count)
        assertEquals(1000.20, tiles[1].amount, 0.0)
        assertEquals(3, tiles[2].count)
        assertEquals(250.05, tiles[2].amount, 0.0)
        assertEquals("2 órdenes", tiles[0].countLabel)
        assertEquals("1 orden", tiles[1].countLabel)
        // Siempre las tres, aunque no haya nada.
        val none = OrdersSection.tiles(emptyList())
        assertEquals(3, none.size)
        assertEquals("Ninguna", none[0].countLabel)
        assertEquals(0.0, none[0].amount, 0.0)
    }

    @Test
    fun theOrderLineSaysRubroPartidasAndTheDateWithYear() {
        assertEquals("Audio · 3 partidas · sáb 5 dic 2026", OrdersSection.metaLine(po("a", "PAID", "1", lines = 3)))
        assertEquals("Audio · 1 partida · sáb 5 dic 2026", OrdersSection.metaLine(po("a", "PAID", "1", lines = 1)))
        assertEquals("Audio · sáb 5 dic 2026", OrdersSection.metaLine(po("a", "PAID", "1")))
        assertEquals("sáb 5 dic 2026", OrdersSection.metaLine(po("a", "PAID", "1", rubro = null)))
        assertEquals("Publicidad / campaña", OrdersSection.metaLine(po("a", "PAID", "1", rubro = "publicidad", created = null)))
        assertEquals("", OrdersSection.metaLine(po("a", "PAID", "1", rubro = " ", created = "ayer")))
        assertEquals("Sonido Quetzal Pro", OrdersSection.vendor(po("a", "PAID", "1")))
        assertEquals("Sin proveedor", OrdersSection.vendor(po("a", "PAID", "1", vendor = "  ")))
    }

    @Test
    fun whoCanDecideOpensTheNativeApprovalsAndTheRestTheWeb() {
        val pending = po("p", "PENDING_AUTH", "1")
        val toPay = po("t", "AUTHORIZED", "1")
        val paid = po("d", "PAID", "1")
        val rejected = po("r", "REJECTED", "1")
        assertEquals(OrdersSection.Destination.APPROVALS, OrdersSection.destination(pending, canAuthorize = true, canMarkPaid = false))
        assertEquals(OrdersSection.Destination.APPROVALS, OrdersSection.destination(po("x", "DRAFT", "1"), canAuthorize = true, canMarkPaid = false))
        assertEquals(OrdersSection.Destination.WEB, OrdersSection.destination(pending, canAuthorize = false, canMarkPaid = true))
        assertEquals(OrdersSection.Destination.APPROVALS, OrdersSection.destination(toPay, canAuthorize = false, canMarkPaid = true))
        assertEquals(OrdersSection.Destination.WEB, OrdersSection.destination(toPay, canAuthorize = true, canMarkPaid = false))
        assertEquals(OrdersSection.Destination.WEB, OrdersSection.destination(paid, canAuthorize = true, canMarkPaid = true))
        assertEquals(OrdersSection.Destination.WEB, OrdersSection.destination(rejected, canAuthorize = true, canMarkPaid = true))
    }

    @Test
    fun requestingAnOrderNeedsPoEditAndAnOpenEvent() {
        assertTrue(OrdersSection.canRequest(canMakePo = true, closed = false))
        assertFalse(OrdersSection.canRequest(canMakePo = true, closed = true))
        assertFalse(OrdersSection.canRequest(canMakePo = false, closed = false))
        assertEquals("/events/e1?tab=ocs&nueva=1", OrdersSection.newPath("e1"))
        assertEquals("/events/e1?tab=ocs&po=p1", OrdersSection.orderPath("e1", "p1"))
        assertTrue(OrdersSection.emptyText(true).startsWith("Pide aquí"))
        assertEquals("Cuando se pida una, aparecerá aquí.", OrdersSection.emptyText(false))
    }

    @Test
    fun theFiguresStackBeforeAnyAmountIsCut() {
        val small = OrdersSection.tiles(listOf(po("1", "PENDING_AUTH", "37700")))
        assertFalse(OrdersSection.tilesStacked(fontScale = 1.0f, widthDp = 411f, tiles = small))
        assertFalse(OrdersSection.tilesStacked(fontScale = 1.15f, widthDp = 360f, tiles = small))
        assertTrue(OrdersSection.tilesStacked(fontScale = 1.3f, widthDp = 411f, tiles = small))
        assertTrue(OrdersSection.tilesStacked(fontScale = 1.0f, widthDp = 320f, tiles = small))
        val big = OrdersSection.tiles(listOf(po("1", "PENDING_AUTH", "1250000")))
        assertTrue(OrdersSection.tilesStacked(fontScale = 1.0f, widthDp = 411f, tiles = big))
    }

    // ─── Lo que llega del API ───────────────────────────────────────────────

    @Test
    fun theEventDecodesTheCampaignOrdersAndFormatsFromTheApi() {
        val event = moshi.adapter(EventDetailDto::class.java).fromJson(
            """
            {
              "id": "e1", "name": "Noche de Boleros", "status": "ACTIVE", "entity": "ARTA",
              "checklists": [ { "id": "k1", "title": "Seguridad", "progressPct": 15, "status": "IN_PROGRESS", "owner": { "id": "u1", "fullName": "Mateo" }, "dueAt": "2026-12-07T00:00:00.000Z" } ],
              "purchaseOrders": [
                { "id": "p1", "status": "PENDING_AUTH", "amount": "37700", "rubro": "audio", "vendorName": "Sonido", "paymentMethod": "TRANSFERENCIA",
                  "description": "Audio", "createdAt": "2026-12-05T15:18:00.000Z",
                  "lines": [ { "id": "l1", "concept": "Consola", "qty": "1", "unitPrice": "9500", "total": "9500" }, { "concept": "Sin id", "qty": 2 } ] },
                { "id": "p2", "status": "PAID", "amount": 120.5 }
              ],
              "campaign": $demoCampaignJson
            }
            """.trimIndent(),
        )!!
        val orders = event.purchaseOrders
        assertEquals("audio", orders[0].rubro)
        assertEquals("Audio", orders[0].description)
        assertEquals(2, orders[0].lines.size)
        assertEquals("Consola", orders[0].lines[0].concept)
        assertEquals("", orders[0].lines[1].id)
        assertEquals("120.5", orders[1].amount)
        assertTrue(orders[1].lines.isEmpty())
        val view = Campaigns.parse(event.campaign)!!
        assertEquals(Campaigns.Step.REVIEW, view.step)
        assertEquals(4, view.concepts.size)
        assertEquals(59_800.0, view.totals.external, 0.0)
        assertEquals(1, event.checklists.size)
    }

    @Test
    fun anOldEventWithoutCampaignOrOrderDetailsStillWorks() {
        val event = moshi.adapter(EventDetailDto::class.java).fromJson(
            """{ "id": "e1", "name": "Show", "purchaseOrders": [ { "id": "p1", "status": "PAID", "amount": "10.00" } ] }""",
        )!!
        assertNull(event.campaign)
        assertNull(Campaigns.parse(event.campaign))
        val order = event.purchaseOrders.single()
        assertNull(order.rubro)
        assertNull(order.description)
        assertTrue(order.lines.isEmpty())
        assertEquals("", OrdersSection.metaLine(order))
        assertNotNull(OrdersSection.tiles(event.purchaseOrders))
    }

    @Test
    fun aCampaignWithOddTypesDoesNotBreakTheEvent() {
        val event = moshi.adapter(EventDetailDto::class.java).fromJson(
            """{ "id": "e1", "campaign": { "status": "REVIEW", "authorized": null, "dataJson": "{\"concepts\":[{\"concept\":\"Radio\",\"qty\":\"3\",\"precioExterno\":\"500\"}]}" } }""",
        )!!
        val view = Campaigns.parse(event.campaign)!!
        assertEquals(1500.0, view.totals.external, 0.0)
        assertEquals(Campaigns.Step.REVIEW, view.step)
    }
}
