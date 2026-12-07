'use client';

import { askConfirm } from '@/components/ui/AskDialog';
import { useEffect, useMemo, useState } from 'react';
import { ActionMenu, type ActionMenuItem } from '@/components/ticketing/ActionMenu';
import { InkSummary, reviewSteps } from '@/components/ticketing/InkSummary';
import { EmptyLite, FileRow, Pill, Seg } from '@/components/ui/Lite';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { UploadButton } from '@/components/ui/UploadButton';
import { api, userMessage } from '@/lib/api';
import { moneyKpi } from '@/lib/format';
import {
  CONVENIO_CATALOG,
  cleanConvenioRows,
  convenioLineTotal,
  convenioZoneTotal,
  convenioZones,
  conveniosFileName,
  conveniosTotal,
  normalizeConvenioRow,
} from '@/lib/campaign-concepts';
import { clearDraft, readDraft, writeDraft } from '@/lib/draft-store';
import { downloadBlob } from '@/lib/pdf-kit';
import { mxn, normalizeConcept, numOrNull } from '@/lib/price-list';
import { reviewEditable, reviewStep, type ReviewStep } from '@/lib/review-flow';
import {
  SPONSOR_CONTRIBUTION_TYPES,
  SPONSOR_STATUSES,
  SPONSOR_STATUS_LABELS,
  SPONSOR_TIERS,
  emptySponsorForm,
  sponsorStatusLabel,
  sponsorStatusTone,
  type SponsorFormState,
} from '@/lib/sponsor-constants';
import { ReviewActions } from './ReviewActions';
import {
  SPONSORS_FILE_MODULE,
  type ConvenioRow,
  type ConvenioZone,
  type EventFile,
  type EventPanelProps,
  type Sponsor,
} from './event-detail.types';

/**
 * Convenios (junta 11-09-2026).
 *
 * «No hay precio interno ni externo: va zona, cantidad, precio y total». Los
 * medios se pagan en especie —cortesías—, así que la zona sugiere las de la
 * boletera y trae su precio. De la tabla sale la campaña de convenios (Excel +
 * PDF) y tiene su propia revisión.
 *
 * Junta 23-10-2026: un convenio lleva varias zonas, cada una con su cantidad
 * y su precio, y hay dos PDFs: el externo (convenio, descripción, zona y
 * cantidad, sin montos) y el interno (además precio y total).
 *
 * Megapasada 15: arriba el mosaico de tinta (monto en convenios, boletos por zona y el paso); los
 * patrocinadores de siempre van en su propia sección del segmentado, no plegados al fondo.
 */

type Props = EventPanelProps & {
  /** Patrocinadores: permiso de edición operativa. */
  canEdit: boolean;
  /** Campaña de convenios: se guarda en la campaña, pide `campaign.edit`. */
  canCampaignEdit: boolean;
  canApprove: boolean;
  canMarkPaid: boolean;
};

const STEP_OK: Record<ReviewStep, string> = {
  DRAFT: 'Convenios de vuelta en borrador',
  REVIEW: 'Convenios enviados a revisión',
  AUTHORIZED: 'Convenios autorizados',
  PAID: 'Convenios marcados como pagados',
};

function blankZone(): ConvenioZone {
  return { zona: '', qty: null, price: null };
}

function blank(): ConvenioRow {
  return { concept: '', description: '', zonas: [blankZone()] };
}

function pillTone(tone: string) {
  return tone === 'ok' ? 'ok' : tone === 'warn' ? 'review' : tone === 'danger' ? 'danger' : 'draft';
}

function isoDate(v?: string | null) {
  return v ? String(v).slice(0, 10) : '';
}

export function EventSponsorsPanel({
  event,
  closed,
  canEdit,
  canCampaignEdit,
  canApprove,
  canMarkPaid,
  onChanged,
  flash,
}: Props) {
  // Lo guardado con una sola zona por renglón se lee como un convenio de una zona.
  const saved = useMemo<ConvenioRow[]>(
    () => (event.campaign?.dataJson?.convenios || []).map(normalizeConvenioRow),
    [event.campaign?.dataJson],
  );
  const draftKey = `arta.draft.convenios.${event.id}`;
  const [rows, setRows] = useState<ConvenioRow[]>(
    () => readDraft<ConvenioRow[]>(draftKey)?.map(normalizeConvenioRow) ?? saved,
  );
  const [dirty, setDirty] = useState(() => readDraft(draftKey) !== null);
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState<'convenios' | 'patrocinadores'>('convenios');
  /** Convenio que se edita en la hoja del teléfono. */
  const [editRow, setEditRow] = useState<number | null>(null);

  // Lo tecleado sin guardar sobrevive a cambiar de pestaña.
  useEffect(() => {
    if (dirty) writeDraft(draftKey, rows);
    else clearDraft(draftKey);
  }, [draftKey, dirty, rows]);

  useEffect(() => {
    if (!dirty) setRows(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);

  const step = reviewStep(event.campaign?.convenioStatus);
  const editable = canCampaignEdit && !closed && reviewEditable(step);
  const filled = rows.filter((r) => r.concept.trim());
  const total = conveniosTotal(filled);
  const zones = useMemo(
    () => (event.ticketingSetups?.[0]?.zonesJson || []).filter((z) => z.zona?.trim()),
    [event.ticketingSetups],
  );
  const byZone = convenioZones(filled);
  const conveniosFile = event.files
    .filter((f) => f.module === SPONSORS_FILE_MODULE && /^CONVENIOS-/i.test(f.fileName))
    .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime())[0];

  function patch(i: number, next: Partial<ConvenioRow>) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...next } : r)));
    setDirty(true);
  }

  function setConcept(i: number, value: string) {
    const match = CONVENIO_CATALOG.find((c) => normalizeConcept(c.concept) === normalizeConcept(value));
    patch(i, { concept: value, ...(match && !rows[i].description ? { description: match.description } : {}) });
  }

  function patchZone(i: number, k: number, next: Partial<ConvenioZone>) {
    setRows((prev) =>
      prev.map((r, idx) =>
        idx === i ? { ...r, zonas: (r.zonas || []).map((z, zi) => (zi === k ? { ...z, ...next } : z)) } : r,
      ),
    );
    setDirty(true);
  }

  /** La zona de la boletera trae su precio, si el renglón aún no tiene uno. */
  function setZona(i: number, k: number, value: string) {
    const zone = zones.find((z) => z.zona.trim().toUpperCase() === value.trim().toUpperCase());
    const current = rows[i].zonas?.[k];
    patchZone(i, k, { zona: value, ...(zone && current?.price == null ? { price: Number(zone.precio) || null } : {}) });
  }

  function addZone(i: number) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, zonas: [...(r.zonas || []), blankZone()] } : r)));
    setDirty(true);
  }

  function removeZone(i: number, k: number) {
    setRows((prev) =>
      prev.map((r, idx) => (idx === i ? { ...r, zonas: (r.zonas || []).filter((_, zi) => zi !== k) } : r)),
    );
    setDirty(true);
  }

  async function removeConvenio(i: number) {
    const r = rows[i];
    const hasData = r.concept.trim() || (r.description || '').trim() || (r.zonas || []).some((z) => z.zona.trim() || z.qty != null);
    if (hasData && !(await askConfirm({ title: `¿Quitar ${r.concept.trim() || 'este convenio'} con sus zonas?`, confirmLabel: 'Quitar', danger: true }))) return;
    setRows((prev) => prev.filter((_, idx) => idx !== i));
    setDirty(true);
  }

  async function save(quiet = false) {
    setBusy(true);
    try {
      await api(`/campaigns/event/${event.id}`, {
        method: 'POST',
        body: JSON.stringify({ dataJson: { convenios: cleanConvenioRows(rows) } }),
      });
      setDirty(false);
      if (!quiet) flash('Convenios guardados');
      await onChanged();
      return true;
    } catch (e) {
      flash(userMessage(e, 'guardar los convenios'), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function move(next: ReviewStep) {
    if (dirty && !(await save(true))) return;
    setBusy(true);
    try {
      await api(`/campaigns/event/${event.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: next, scope: 'convenios' }),
      });
      flash(STEP_OK[next]);
      await onChanged();
    } catch (e) {
      flash(userMessage(e, 'cambiar el estado de los convenios'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function generate() {
    if (!filled.length) return;
    if (dirty && !(await save(true))) return;
    setBusy(true);
    try {
      const { buildConveniosWorkbook, workbookToXlsxBlob } = await import('@/lib/campaign-sheet-template');
      const wb = buildConveniosWorkbook(
        {
          eventName: event.name,
          venue: event.venue,
          city: event.city,
          startsAt: event.startsAt,
          endsAt: event.endsAt,
          schedule: event.schedule,
          promoter: event.promoter || 'ARTA PRODUCCIONES',
        },
        cleanConvenioRows(rows),
      );
      const fd = new FormData();
      fd.append('file', workbookToXlsxBlob(wb), conveniosFileName(event.name));
      if (conveniosFile) {
        await api(`/uploads/${conveniosFile.id}/content`, { method: 'PUT', body: fd });
      } else {
        fd.append('eventId', event.id);
        fd.append('module', SPONSORS_FILE_MODULE);
        await api('/uploads', { method: 'POST', body: fd });
      }
      flash('Campaña de convenios generada');
      await onChanged();
    } catch (e) {
      flash(userMessage(e, 'generar el Excel de convenios'), 'error');
    } finally {
      setBusy(false);
    }
  }

  /** Externo: convenio, descripción, zona y cantidad. Interno: además precio y total. */
  async function pdf(kind: 'interno' | 'externo') {
    try {
      const { buildConveniosPdf, conveniosPdfName } = await import('@/lib/campaign-pdf');
      await downloadBlob(await buildConveniosPdf({ event, rows, kind }), conveniosPdfName(event.name, kind));
    } catch (e) {
      flash(userMessage(e, 'generar el PDF'), 'error');
    }
  }

  const sponsors = event.sponsors || [];
  const sponsorTotal = sponsors.reduce((acc, sp) => acc + (Number(sp.amount) || 0), 0);
  const tickets = byZone.reduce((acc, z) => acc + z.qty, 0);
  const pdfItems: ActionMenuItem[] = [
    { label: 'Interno', hint: 'Con precio y total', disabled: !filled.length, onSelect: () => void pdf('interno') },
    { label: 'Externo', hint: 'Convenio, descripción, zona y cantidad · sin montos', disabled: !filled.length, onSelect: () => void pdf('externo') },
  ];
  const canGenerate = canCampaignEdit && !closed;
  const moreItems: ActionMenuItem[] = [
    ...pdfItems.map((it) => ({ ...it, label: `PDF ${it.label.toLowerCase()}`, phoneOnly: true })),
    ...(canGenerate
      ? [{ label: 'Generar Excel de convenios', disabled: busy || !filled.length, phoneOnly: true, onSelect: () => void generate() }]
      : []),
  ];
  const editing = editRow !== null && rows[editRow] ? rows[editRow] : null;

  function addConvenio(openSheet = false) {
    const at = rows.length;
    setRows((prev) => [...prev, blank()]);
    setDirty(true);
    if (openSheet) setEditRow(at);
  }

  return (
    <div className="sx-stack convenios">
      <InkSummary
        label="En convenios con medios"
        value={filled.length ? moneyKpi(total) : null}
        sub={
          filled.length
            ? `${filled.length} ${filled.length === 1 ? 'medio' : 'medios'}${tickets ? ` · ${tickets.toLocaleString('es-MX')} boletos en cortesía` : ''}`
            : 'Se pagan en cortesías: zona, cantidad y precio'
        }
        aside={sponsors.length ? [{ label: `Patrocinios · ${sponsors.length} ${sponsors.length === 1 ? 'marca' : 'marcas'}`, value: moneyKpi(sponsorTotal) }] : undefined}
        steps={reviewSteps('convenios', step)}
        actions={
          <ReviewActions
            step={step}
            closed={closed}
            canEdit={canCampaignEdit}
            canApprove={canApprove}
            canMarkPaid={canMarkPaid}
            canSubmit={filled.length > 0}
            busy={busy}
            onMove={move}
          />
        }
      >
        {byZone.length && tickets ? (
          <div className="ink-split">
            <span className="ink-split__bar" aria-hidden>
              {byZone.map((z) => (
                <i key={z.zona} style={{ flexGrow: z.qty }} />
              ))}
            </span>
            <ul className="ink-split__legend" aria-label="Boletos en cortesía por zona">
              {byZone.map((z) => (
                <li key={z.zona}>
                  <span>{z.zona}</span>
                  <strong>{z.qty.toLocaleString('es-MX')}</strong>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </InkSummary>

      <div className="toolbar-row cmp-toolbar">
        <Seg
          label="Convenios y patrocinadores"
          value={section}
          onChange={setSection}
          options={[
            { key: 'convenios', label: 'Convenios', count: filled.length },
            { key: 'patrocinadores', label: 'Patrocinadores', count: sponsors.length },
          ]}
        />
        {section === 'convenios' ? (
          <div className="sx-actions">
            {canGenerate ? (
              <button className="btn ghost btn-sm cmp-toolbar__gen" type="button" disabled={busy || !filled.length} onClick={generate}>
                Generar Excel
              </button>
            ) : null}
            <ActionMenu label="PDF" title="Descargar PDF" items={pdfItems} className="amenu--desk" />
            <ActionMenu title="Más acciones de convenios" items={moreItems} />
          </div>
        ) : null}
      </div>

      {section === 'patrocinadores' ? (
        <Sponsors event={event} closed={closed} canEdit={canEdit} onChanged={onChanged} flash={flash} />
      ) : (
        <>
      {!rows.length ? (
        <div className="surface">
          <EmptyLite
            icon="⇄"
            title="Sin convenios"
            text={
              editable
                ? 'Agrega los medios con los que se hace convenio: se pagan en cortesías por zona.'
                : 'Cuando se capturen convenios con medios, aquí verás sus cortesías y su monto.'
            }
          >
            {editable ? (
              <button className="btn btn-sm" type="button" onClick={() => addConvenio(true)}>
                Agregar convenio
              </button>
            ) : null}
          </EmptyLite>
        </div>
      ) : (
        <>
        <div className="dtable-wrap cmp-table-wrap">
          <datalist id="convenio-catalog">
            {CONVENIO_CATALOG.map((c) => (
              <option key={c.concept} value={c.concept} />
            ))}
          </datalist>
          <datalist id="convenio-zones">
            {zones.map((z) => (
              <option key={z.zona} value={z.zona} />
            ))}
          </datalist>
          <table className="dtable convenios-table" aria-label="Convenios con medios">
            <thead>
              <tr>
                <th scope="col">Convenio</th>
                <th scope="col">Descripción</th>
                <th scope="col">Zona</th>
                <th scope="col" className="num">
                  Cantidad
                </th>
                <th scope="col" className="num">
                  Precio
                </th>
                <th scope="col" className="num">
                  Total
                </th>
                {editable ? (
                  <th scope="col" className="col-act">
                    <span className="sr-only">Quitar</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            {rows.map((r, i) => {
              const zonas = r.zonas || [];
              // Al menos una línea; el pie lleva «+ Zona» (al editar) y el total del convenio (si hay varias).
              const lines: Array<ConvenioZone | null> = zonas.length ? zonas : [null];
              const foot = editable || zonas.length > 1;
              const span = lines.length + (foot ? 1 : 0);
              const label = r.concept.trim() || `convenio ${i + 1}`;
              return (
                <tbody key={i} className="convenio-group">
                  {lines.map((z, k) => {
                    const t = z ? convenioZoneTotal(z) : null;
                    return (
                      <tr key={k}>
                        {k === 0 ? (
                          <>
                            <td className="c-name" rowSpan={span}>
                              {editable ? (
                                <input
                                  className="cell"
                                  list="convenio-catalog"
                                  value={r.concept}
                                  placeholder="Medio"
                                  aria-label={`Convenio ${i + 1}`}
                                  onChange={(e) => setConcept(i, e.target.value)}
                                />
                              ) : (
                                <strong>{r.concept}</strong>
                              )}
                            </td>
                            <td className="c-desc" rowSpan={span}>
                              {editable ? (
                                <textarea
                                  className="cell"
                                  rows={Math.max(1, Math.min(4, span))}
                                  value={r.description || ''}
                                  placeholder="Qué entrega"
                                  aria-label={`Descripción de ${label}`}
                                  onChange={(e) => patch(i, { description: e.target.value })}
                                />
                              ) : (
                                <span className="is-muted">{r.description}</span>
                              )}
                            </td>
                          </>
                        ) : null}
                        {z ? (
                          <>
                            <td className="c-zone">
                              {editable ? (
                                <input
                                  className="cell"
                                  list="convenio-zones"
                                  value={z.zona}
                                  placeholder="Zona"
                                  aria-label={`Zona ${k + 1} de ${label}`}
                                  onChange={(e) => setZona(i, k, e.target.value)}
                                />
                              ) : (
                                z.zona || <span className="is-muted">—</span>
                              )}
                            </td>
                            <td className="num c-qty">
                              {editable ? (
                                <input
                                  className="cell num"
                                  type="number"
                                  min={0}
                                  step={1}
                                  value={z.qty ?? ''}
                                  placeholder="—"
                                  aria-label={`Cantidad, zona ${k + 1} de ${label}`}
                                  onChange={(e) => patchZone(i, k, { qty: numOrNull(e.target.value) })}
                                />
                              ) : (
                                z.qty ?? '—'
                              )}
                            </td>
                            <td className="num c-price">
                              {editable ? (
                                <input
                                  className="cell num"
                                  type="number"
                                  min={0}
                                  step="any"
                                  value={z.price ?? ''}
                                  placeholder="—"
                                  aria-label={`Precio, zona ${k + 1} de ${label}`}
                                  onChange={(e) => patchZone(i, k, { price: numOrNull(e.target.value) })}
                                />
                              ) : z.price == null ? (
                                '—'
                              ) : (
                                mxn(z.price)
                              )}
                            </td>
                            <td className="num">{t == null ? <span className="is-muted">—</span> : mxn(t)}</td>
                          </>
                        ) : (
                          <td colSpan={4} className="is-muted t-small">
                            Sin zonas
                          </td>
                        )}
                        {editable ? (
                          <td className="col-act">
                            {z && zonas.length > 1 ? (
                              <button
                                className="icon-btn icon-btn--danger"
                                type="button"
                                aria-label={`Quitar zona ${z.zona || k + 1} de ${label}`}
                                onClick={() => removeZone(i, k)}
                              >
                                ×
                              </button>
                            ) : null}
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                  {foot ? (
                    <tr className="convenio-group__foot">
                      <td colSpan={3}>
                        {editable ? (
                          <div className="sx-actions">
                            <button className="btn-quiet btn-quiet--accent" type="button" onClick={() => addZone(i)}>
                              + Zona
                            </button>
                            <button className="btn-quiet" type="button" onClick={() => removeConvenio(i)}>
                              Quitar convenio
                            </button>
                          </div>
                        ) : (
                          <span className="is-muted t-small">Total del convenio</span>
                        )}
                      </td>
                      <td className="num t-money">{zonas.length > 1 ? mxn(convenioLineTotal(r) ?? 0) : null}</td>
                      {editable ? <td /> : null}
                    </tr>
                  ) : null}
                </tbody>
              );
            })}
            <tfoot>
              <tr>
                <td colSpan={5}>
                  {editable ? (
                    <button className="btn-quiet btn-quiet--accent" type="button" onClick={() => addConvenio()}>
                      + Convenio
                    </button>
                  ) : (
                    <span className="is-muted t-small">Total</span>
                  )}
                </td>
                <td className="num t-money">{mxn(total)}</td>
                {editable ? <td /> : null}
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Teléfono: cada convenio en dos renglones; tocarlo abre su hoja. */}
        <section className="surface cmp-rows" aria-label="Convenios con medios">
          <ul className="cmp-rows__list">
            {rows.map((r, i) => {
              const zonas = (r.zonas || []).filter((z) => z.zona.trim() || z.qty != null);
              const qty = zonas.reduce((acc, z) => acc + (Number(z.qty) || 0), 0);
              const where = zonas.length === 1 ? zonas[0].zona.trim() || 'Sin zona' : zonas.length ? `${zonas.length} zonas` : 'Sin zonas';
              const t = convenioLineTotal(r);
              const body = (
                <>
                  <span className="cmp-rows__main">
                    <span className="cmp-rows__name" title={r.concept.trim() || undefined}>
                      {r.concept.trim() || 'Convenio sin nombre'}
                    </span>
                    <span className="cmp-rows__meta">
                      {where}
                      {qty ? ` · ${qty.toLocaleString('es-MX')} boletos` : ''}
                    </span>
                  </span>
                  <span className="cmp-rows__fig">
                    <span className="cmp-rows__total">{t == null ? '—' : moneyKpi(t)}</span>
                  </span>
                </>
              );
              return (
                <li key={i}>
                  {editable ? (
                    <button type="button" className="cmp-rows__row" onClick={() => setEditRow(i)}>
                      {body}
                    </button>
                  ) : (
                    <div className="cmp-rows__row">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
          {editable ? (
            <div className="cmp-rows__foot">
              <button className="btn-quiet btn-quiet--accent" type="button" onClick={() => addConvenio(true)}>
                + Convenio
              </button>
            </div>
          ) : null}
        </section>
        </>
      )}

      {conveniosFile ? (
        <FileRow kind="xlsx" name={conveniosFile.fileName} meta="Excel de convenios">
          <a className="btn-quiet" href={conveniosFile.url} download={conveniosFile.fileName}>
            Descargar
          </a>
        </FileRow>
      ) : null}
        </>
      )}

      <Modal
        open={!!editing && editable}
        title={editing?.concept.trim() || 'Nuevo convenio'}
        onClose={() => setEditRow(null)}
        footer={
          <>
            <button
              className="btn-quiet btn-danger"
              type="button"
              onClick={() => {
                const at = editRow;
                setEditRow(null);
                if (at !== null) void removeConvenio(at);
              }}
            >
              Quitar convenio
            </button>
            <button className="btn" type="button" onClick={() => setEditRow(null)}>
              Listo
            </button>
          </>
        }
      >
        {editing && editRow !== null ? (
          <div className="cmp-sheet">
            <Field label="Medio">
              <input className="field" list="convenio-catalog" value={editing.concept} onChange={(e) => setConcept(editRow, e.target.value)} />
            </Field>
            <Field label="Qué entrega" optional>
              <textarea className="field" rows={2} value={editing.description || ''} onChange={(e) => patch(editRow, { description: e.target.value })} />
            </Field>
            {(editing.zonas || []).map((z, k) => (
              <fieldset key={k} className="cmp-sheet__zone">
                <legend>Zona {k + 1}</legend>
                <Field label="Zona">
                  <input className="field" list="convenio-zones" value={z.zona} onChange={(e) => setZona(editRow, k, e.target.value)} />
                </Field>
                <div className="cmp-sheet__pair">
                  <Field label="Cantidad">
                    <input
                      className="field"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={z.qty ?? ''}
                      onChange={(e) => patchZone(editRow, k, { qty: numOrNull(e.target.value) })}
                    />
                  </Field>
                  <Field label="Precio">
                    <input
                      className="field"
                      type="number"
                      min={0}
                      step="any"
                      inputMode="decimal"
                      value={z.price ?? ''}
                      onChange={(e) => patchZone(editRow, k, { price: numOrNull(e.target.value) })}
                    />
                  </Field>
                </div>
                {(editing.zonas || []).length > 1 ? (
                  <button className="btn-quiet cmp-sheet__rm" type="button" onClick={() => removeZone(editRow, k)}>
                    Quitar zona {k + 1}
                  </button>
                ) : null}
              </fieldset>
            ))}
            <button className="btn-quiet btn-quiet--accent" type="button" onClick={() => addZone(editRow)}>
              + Zona
            </button>
            <p className="cmp-sheet__total">
              Total del convenio <strong>{mxn(convenioLineTotal(editing) ?? 0)}</strong>
            </p>
          </div>
        ) : null}
      </Modal>

      {dirty ? (
        <div className="savebar" role="status">
          <span className="savebar__text">Cambios sin guardar</span>
          <div className="sx-actions">
            <button
              className="btn-quiet"
              type="button"
              onClick={() => {
                setRows(saved);
                setDirty(false);
              }}
            >
              Descartar
            </button>
            <button className="btn btn-sm" type="button" disabled={busy} onClick={() => save()}>
              {busy ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ── Patrocinadores (marcas; su propia sección del segmentado) ───────────── */

function toForm(s: Sponsor): SponsorFormState {
  return {
    name: s.name,
    tier: s.tier || 'Plata',
    status: s.status || 'PROPOSED',
    contactName: s.contactName || '',
    contactEmail: s.contactEmail || '',
    contactPhone: s.contactPhone || '',
    contact: s.contact || '',
    contribution: s.contribution || 'Efectivo',
    amount: s.amount != null ? String(s.amount) : '',
    benefits: s.benefits || '',
    deliverables: s.deliverables || '',
    paymentTerms: s.paymentTerms || '',
    validFrom: isoDate(s.validFrom),
    validUntil: isoDate(s.validUntil),
    notes: s.notes || '',
  };
}

function payload(f: SponsorFormState) {
  return {
    name: f.name.trim(),
    tier: f.tier || undefined,
    status: f.status || undefined,
    contactName: f.contactName || undefined,
    contactEmail: f.contactEmail || undefined,
    contactPhone: f.contactPhone || undefined,
    contact: f.contactPhone || f.contactEmail || f.contactName || undefined,
    contribution: f.contribution || undefined,
    amount: f.amount ? Number(f.amount) : undefined,
    benefits: f.benefits || undefined,
    deliverables: f.deliverables || undefined,
    paymentTerms: f.paymentTerms || undefined,
    validFrom: f.validFrom || undefined,
    validUntil: f.validUntil || undefined,
    notes: f.notes || undefined,
  };
}

function SponsorForm({
  value,
  onChange,
  onCancel,
  onSave,
  busy,
}: {
  value: SponsorFormState;
  onChange: (v: SponsorFormState) => void;
  onCancel: () => void;
  onSave: () => void;
  busy: boolean;
}) {
  const set = (p: Partial<SponsorFormState>) => onChange({ ...value, ...p });
  return (
    <div className="surface surface--pad">
      <div className="fx">
        <div className="fx-grid">
          <label>
            Marca
            <input value={value.name} onChange={(e) => set({ name: e.target.value })} autoFocus />
          </label>
          <label>
            Nivel
            <select value={value.tier} onChange={(e) => set({ tier: e.target.value })}>
              {SPONSOR_TIERS.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Estatus
            <select value={value.status} onChange={(e) => set({ status: e.target.value })}>
              {SPONSOR_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {SPONSOR_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Aportación
            <select value={value.contribution} onChange={(e) => set({ contribution: e.target.value })}>
              {SPONSOR_CONTRIBUTION_TYPES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Monto
            <input type="number" min={0} value={value.amount} onChange={(e) => set({ amount: e.target.value })} />
          </label>
          <label>
            Contacto
            <input value={value.contactName} onChange={(e) => set({ contactName: e.target.value })} />
          </label>
          <label>
            Correo
            <input type="email" value={value.contactEmail} onChange={(e) => set({ contactEmail: e.target.value })} />
          </label>
          <label>
            Teléfono
            <input value={value.contactPhone} onChange={(e) => set({ contactPhone: e.target.value })} />
          </label>
        </div>
        <div className="fx-grid">
          <label>
            Beneficios para la marca
            <textarea rows={2} value={value.benefits} onChange={(e) => set({ benefits: e.target.value })} />
          </label>
          <label>
            Entregables
            <textarea rows={2} value={value.deliverables} onChange={(e) => set({ deliverables: e.target.value })} />
          </label>
        </div>
        <div className="fx-actions">
          <button className="btn ghost btn-sm" type="button" onClick={onCancel}>
            Cancelar
          </button>
          <button className="btn btn-sm" type="button" disabled={busy || !value.name.trim()} onClick={onSave}>
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

function Sponsors({
  event,
  closed,
  canEdit,
  onChanged,
  flash,
}: Pick<Props, 'event' | 'closed' | 'canEdit' | 'onChanged' | 'flash'>) {
  const sponsors = event.sponsors || [];
  const files = event.files.filter((f: EventFile) => f.module === SPONSORS_FILE_MODULE && !/^CONVENIOS-/i.test(f.fileName));
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState<SponsorFormState>(emptySponsorForm());
  const [busy, setBusy] = useState(false);
  const editable = canEdit && !closed;

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await fn();
      flash(ok);
      setEditing(null);
      await onChanged();
    } catch (e) {
      flash(userMessage(e, 'guardar el cambio'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function pdf(s: Sponsor) {
    const { buildSponsorConvenioPdfBlob, sponsorConvenioPdfFileName } = await import('@/lib/sponsor-convenio-template');
    const blob = await buildSponsorConvenioPdfBlob({
      eventName: event.name,
      venue: event.venue,
      city: event.city,
      startsAt: event.startsAt,
      promoter: event.promoter,
      sponsor: { ...payload(toForm(s)), amount: s.amount ?? null },
    });
    await downloadBlob(blob, sponsorConvenioPdfFileName(s.name, event.name));
  }

  function upload(file: File) {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('eventId', event.id);
    fd.append('module', SPONSORS_FILE_MODULE);
    return run(() => api('/uploads', { method: 'POST', body: fd }), `${file.name} guardado`);
  }

  return (
    <div className="sx-stack sponsors">
        {!sponsors.length && editing !== 'new' ? (
          <div className="surface">
            <EmptyLite
              icon="✦"
              title="Sin patrocinadores"
              text={editable ? 'Agrega las marcas que patrocinan el evento, con su nivel, aportación y monto.' : 'Aún no hay marcas patrocinando este evento.'}
            >
              {editable ? (
                <button
                  className="btn btn-sm"
                  type="button"
                  onClick={() => {
                    setForm(emptySponsorForm());
                    setEditing('new');
                  }}
                >
                  Agregar patrocinador
                </button>
              ) : null}
              {editable && !files.length ? (
                <UploadButton size="sm" accept=".pdf,.xlsx,.xls,.docx,image/*" onPick={([f]) => (f ? upload(f) : undefined)}>
                  Subir convenio firmado
                </UploadButton>
              ) : null}
            </EmptyLite>
          </div>
        ) : null}
        {editing === 'new' ? (
          <SponsorForm
            value={form}
            onChange={setForm}
            busy={busy}
            onCancel={() => setEditing(null)}
            onSave={() =>
              run(
                () => api('/sponsors', { method: 'POST', body: JSON.stringify({ eventId: event.id, ...payload(form) }) }),
                'Patrocinador agregado',
              )
            }
          />
        ) : null}

        {sponsors.length ? (
          <div className="dtable-wrap">
            <table className="dtable sponsors-table" aria-label="Patrocinadores">
              <tbody>
                {sponsors.map((s) =>
                  editing === s.id ? (
                    <tr key={s.id}>
                      <td colSpan={4} className="dtable__detail">
                        <SponsorForm
                          value={form}
                          onChange={setForm}
                          busy={busy}
                          onCancel={() => setEditing(null)}
                          onSave={() =>
                            run(
                              () => api(`/sponsors/${s.id}`, { method: 'PATCH', body: JSON.stringify(payload(form)) }),
                              'Patrocinador actualizado',
                            )
                          }
                        />
                      </td>
                    </tr>
                  ) : (
                    <tr key={s.id}>
                      <td>
                        <strong>{s.name}</strong>
                        <div className="is-muted t-small">{[s.tier, s.contribution].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td className="num">{s.amount != null ? mxn(Number(s.amount)) : <span className="is-muted">—</span>}</td>
                      <td>
                        <Pill tone={pillTone(sponsorStatusTone(s.status))}>{sponsorStatusLabel(s.status)}</Pill>
                      </td>
                      <td className="col-act">
                        <button className="btn-quiet" type="button" aria-label={`PDF del convenio de ${s.name}`} onClick={() => void pdf(s)}>
                          PDF
                        </button>
                        {editable ? (
                          <>
                            <button
                              className="btn-quiet"
                              type="button"
                              onClick={() => {
                                setForm(toForm(s));
                                setEditing(s.id);
                              }}
                            >
                              Editar
                            </button>
                            <button
                              className="icon-btn icon-btn--danger"
                              type="button"
                              aria-label={`Quitar ${s.name}`}
                              onClick={async () => {
                                if (await askConfirm({ title: `¿Quitar a ${s.name}?`, confirmLabel: 'Quitar', danger: true })) {
                                  void run(() => api(`/sponsors/${s.id}`, { method: 'DELETE' }), 'Patrocinador quitado');
                                }
                              }}
                            >
                              ×
                            </button>
                          </>
                        ) : null}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        ) : null}

        {files.map((f) => (
          <FileRow key={f.id} kind={/\.pdf$/i.test(f.fileName) ? 'pdf' : /\.xlsx?$/i.test(f.fileName) ? 'xlsx' : 'file'} name={f.fileName}>
            <a className="btn-quiet" href={f.url} target="_blank" rel="noreferrer">
              Abrir
            </a>
          </FileRow>
        ))}

        {editable && (sponsors.length || files.length) ? (
          <div className="sx-actions sponsors__add">
            {editing !== 'new' ? (
              <button
                className="btn-quiet btn-quiet--accent"
                type="button"
                onClick={() => {
                  setForm(emptySponsorForm());
                  setEditing('new');
                }}
              >
                + Patrocinador
              </button>
            ) : null}
            <UploadButton variant="quiet" size="sm" accept=".pdf,.xlsx,.xls,.docx,image/*" onPick={([f]) => (f ? upload(f) : undefined)}>
              Subir convenio firmado
            </UploadButton>
          </div>
        ) : null}
    </div>
  );
}
