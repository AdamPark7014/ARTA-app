'use client';

import { askConfirm, askPrompt } from '@/components/ui/AskDialog';
import { useEffect, useMemo, useState } from 'react';
import { FileViewer, SheetEditor } from '@/components/files/lazy';
import { ActionMenu, type ActionMenuItem } from '@/components/ticketing/ActionMenu';
import { MoneyInput, PautaCell, priceLabel, rangeLabel } from '@/components/ticketing/CampaignCells';
import { InkSummary, reviewSteps } from '@/components/ticketing/InkSummary';
import { EmptyLite, FileRow, Seg } from '@/components/ui/Lite';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { UploadButton } from '@/components/ui/UploadButton';
import { api, userMessage } from '@/lib/api';
import { moneyKpi, shortDateTime } from '@/lib/format';
import { useUser } from '@/lib/user-context';
import {
  campaignRowsFrom,
  campaignTotals,
  cleanCampaignRows,
  cleanFinalNotes,
  conceptLineTotal,
  conceptsWithOnePrice,
  finalNoteWhen,
} from '@/lib/campaign-concepts';
import { clearDraft, poHandoffKey, readDraft, writeDraft } from '@/lib/draft-store';
import { patchEventFileCells, replaceEventFile } from '@/lib/file-save';
import { downloadBlob } from '@/lib/pdf-kit';
import { PRICE_LIST, findPrice, mxn, numOrNull } from '@/lib/price-list';
import { reviewEditable, reviewStep, type ReviewStep } from '@/lib/review-flow';
import { CampaignTimeline } from './CampaignTimeline';
import { ReviewActions } from './ReviewActions';
import {
  CAMPAIGN_FILE_MODULE,
  type CampaignConceptRow,
  type CampaignFinalNote,
  type EventFile,
  type EventPanelProps,
} from './event-detail.types';
import { userHasPermission } from '@/lib/access-matrix';

/**
 * Campaña publicitaria (junta 11-09-2026).
 *
 * Se arma con conceptos de la lista de precios —cantidad, fechas, precio
 * interno y externo—, se ve en tabla o en calendario, se envía a revisión, se
 * autoriza y se marca pagada. De la tabla salen el archivo de campaña (Excel,
 * que es donde Arta la trabaja) y dos PDFs independientes: interna y externa.
 */

type Props = EventPanelProps & {
  canEdit: boolean;
  canApprove: boolean;
  canMarkPaid: boolean;
  /** Lleva a Órdenes de compra con las partidas de la campaña ya puestas. */
  onCreatePo?: () => void;
};

const STEP_OK: Record<ReviewStep, string> = {
  DRAFT: 'Campaña de vuelta en borrador',
  REVIEW: 'Campaña enviada a revisión',
  AUTHORIZED: 'Campaña autorizada',
  PAID: 'Campaña marcada como pagada',
};

function isSheet(f: EventFile) {
  return f.kind === 'excel' || /\.(xlsx?|csv)$/i.test(f.fileName);
}

function stamp(f: EventFile) {
  return new Date(f.updatedAt || f.createdAt || 0).getTime();
}

function blankRow(): CampaignConceptRow {
  return { concept: '', qty: 1, from: null, to: null, precioInterno: null, precioExterno: null };
}

function blankNote(): CampaignFinalNote {
  return { from: null, to: null, text: '' };
}

export function EventCampaignPanel({
  event,
  closed,
  canEdit,
  canApprove,
  canMarkPaid,
  onCreatePo,
  onChanged,
  flash,
}: Props) {
  const slot = useMemo(() => (event.slots || []).find((s) => s.kind === 'CAMPAIGN') || null, [event.slots]);
  const replaced = slot?.status === 'REPLACED';
  const saved = useMemo(() => campaignRowsFrom(event.campaign?.dataJson?.concepts), [event.campaign?.dataJson]);
  const savedNotes = useMemo(() => cleanFinalNotes(event.campaign?.dataJson?.finalNotes), [event.campaign?.dataJson]);
  const draftKey = `arta.draft.campaign.${event.id}`;
  const notesDraftKey = `arta.draft.campaign-notes.${event.id}`;
  const [rows, setRows] = useState<CampaignConceptRow[]>(() => readDraft<CampaignConceptRow[]>(draftKey) ?? saved);
  const [notes, setNotes] = useState<CampaignFinalNote[]>(() => readDraft<CampaignFinalNote[]>(notesDraftKey) ?? savedNotes);
  const [dirty, setDirty] = useState(() => readDraft(draftKey) !== null || readDraft(notesDraftKey) !== null);

  // Lo tecleado sin guardar sobrevive a cambiar de pestaña.
  useEffect(() => {
    if (dirty) {
      writeDraft(draftKey, rows);
      writeDraft(notesDraftKey, notes);
    } else {
      clearDraft(draftKey);
      clearDraft(notesDraftKey);
    }
  }, [draftKey, notesDraftKey, dirty, rows, notes]);
  const [view, setView] = useState<'conceptos' | 'calendario'>('conceptos');
  const [busy, setBusy] = useState(false);
  const [uploadingDocs, setUploadingDocs] = useState(false);
  const [picker, setPicker] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [sheetMode, setSheetMode] = useState<'view' | 'edit' | null>(null);
  /** Concepto que se edita en la hoja del teléfono. */
  const [editRow, setEditRow] = useState<number | null>(null);
  const [othersOpen, setOthersOpen] = useState(false);
  const { user } = useUser();
  // El historial lo contesta el API solo a dirección (`users.manage`): a los demás ni se les pide.
  const canAudit = !!user && userHasPermission(user.roleKey, user.permissions, ['users.manage', 'everything']);

  useEffect(() => {
    if (!dirty) {
      setRows(saved);
      setNotes(savedNotes);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved, savedNotes]);

  const step = reviewStep(event.campaign?.status, event.campaign?.authorized);
  const editable = canEdit && !closed && reviewEditable(step);
  const filled = rows.filter((r) => r.concept.trim());
  const totals = campaignTotals(filled);
  const onePrice = conceptsWithOnePrice(filled);
  const shownNotes = cleanFinalNotes(notes);

  const campaignFiles = useMemo(
    () => event.files.filter((f) => f.module === CAMPAIGN_FILE_MODULE).sort((a, b) => stamp(b) - stamp(a)),
    [event.files],
  );
  const sheet = campaignFiles.find(isSheet) || null;

  // El Excel de campaña abre ya en el editor (Adam, 24-09: «les falta
  // accesibilidad a la edición»); antes había que pedir «Ver / Editar».
  useEffect(() => {
    // En el teléfono queda plegado: la hoja no cabe y repetía los conceptos de la lista (critica-2-16).
    const phone = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 760px)').matches;
    if (sheet && sheetMode === null && !phone) setSheetMode(canEdit && !closed ? 'edit' : 'view');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet?.id]);
  const others = campaignFiles.filter((f) => f.id !== sheet?.id);

  function patch(i: number, next: Partial<CampaignConceptRow>) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...next } : r)));
    setDirty(true);
  }

  function setConcept(i: number, value: string) {
    const row = rows[i];
    const price = findPrice(value);
    patch(i, {
      concept: value,
      ...(price && row.precioInterno == null && row.precioExterno == null
        ? { precioInterno: price.interno, precioExterno: price.externo }
        : {}),
    });
  }

  function addRows(list: CampaignConceptRow[]) {
    setRows((prev) => [...prev.filter((r) => r.concept.trim()), ...list]);
    setDirty(true);
  }

  function patchNote(i: number, next: Partial<CampaignFinalNote>) {
    setNotes((prev) => prev.map((n, idx) => (idx === i ? { ...n, ...next } : n)));
    setDirty(true);
  }

  function addNote() {
    setNotes((prev) => [...prev, blankNote()]);
    setDirty(true);
  }

  function removeNote(i: number) {
    setNotes((prev) => prev.filter((_, idx) => idx !== i));
    setDirty(true);
  }

  function addFromList() {
    const add = PRICE_LIST.filter((p) => picked.has(p.concept)).map((p) => ({
      ...blankRow(),
      concept: p.concept,
      precioInterno: p.interno,
      precioExterno: p.externo,
    }));
    if (add.length) addRows(add);
    setPicked(new Set());
    setPicker(false);
  }

  async function save(quiet = false): Promise<boolean> {
    setBusy(true);
    try {
      await api(`/campaigns/event/${event.id}`, {
        method: 'POST',
        body: JSON.stringify({ dataJson: { concepts: cleanCampaignRows(rows), finalNotes: cleanFinalNotes(notes) } }),
      });
      setDirty(false);
      if (!quiet) flash('Campaña guardada');
      await onChanged();
      return true;
    } catch (e) {
      flash(userMessage(e, 'guardar la campaña'), 'error');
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
        body: JSON.stringify({ status: next, scope: 'campaign' }),
      });
      flash(STEP_OK[next]);
      await onChanged();
    } catch (e) {
      flash(userMessage(e, 'cambiar el estado de la campaña'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function generate() {
    if (replaced) {
      flash('La campaña fue reemplazada por un documento externo', 'error');
      return;
    }
    if (!filled.length) {
      flash('Agrega al menos un concepto', 'warn');
      return;
    }
    if (dirty && !(await save(true))) return;
    setBusy(true);
    try {
      await api(`/campaigns/event/${event.id}/export`, {
        method: 'POST',
        body: JSON.stringify({ rows: cleanCampaignRows(rows) }),
      });
      flash('Archivo de campaña generado · ábrelo abajo, en «Archivo de campaña»', 'success');
      setSheetMode('view');
      await onChanged();
    } catch (e) {
      flash(userMessage(e, 'generar el archivo de campaña'), 'error');
    } finally {
      setBusy(false);
    }
  }
  async function replaceExternal(file: File) {
    // Subir archivo y marcar el slot como REPLACED
    const note = await askPrompt({ title: 'Reemplazar por documento externo', label: 'Motivo', confirmLabel: 'Reemplazar' });
    if (note === null) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('eventId', event.id);
      fd.append('module', CAMPAIGN_FILE_MODULE);
      const uploaded = await api<EventFile>('/uploads', { method: 'POST', body: fd });
      await api(`/slots/event/${event.id}/replace`, {
        method: 'POST',
        body: JSON.stringify({ kind: 'CAMPAIGN', fileId: uploaded.id, note }),
      });
      flash('Campaña reemplazada por documento externo', 'success');
      await onChanged();
    } catch (e) {
      flash(userMessage(e, 'reemplazar la campaña'), 'error');
    }
  }
  /** Documentos de la campaña (cotizaciones, contratos, testigos): se suben a la sección sin tocar el Excel (Leida, 23-11). */
  async function uploadDocs(files: File[]) {
    if (!files.length) return;
    setUploadingDocs(true);
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('eventId', event.id);
        fd.append('module', CAMPAIGN_FILE_MODULE);
        await api<EventFile>('/uploads', { method: 'POST', body: fd });
      }
      flash(files.length === 1 ? 'Documento subido a la campaña' : `${files.length} documentos subidos a la campaña`, 'success');
      await onChanged();
    } catch (e) {
      flash(userMessage(e, 'subir el documento'), 'error');
    } finally {
      setUploadingDocs(false);
    }
  }
  async function restoreInternal() {
    const note = await askPrompt({ title: 'Reactivar la campaña interna', label: 'Motivo (dirección)', confirmLabel: 'Reactivar' });
    if (note === null) return;
    try {
      await api(`/slots/event/${event.id}/restore`, {
        method: 'POST',
        body: JSON.stringify({ kind: 'CAMPAIGN', note }),
      });
      flash('Campaña interna reactivada', 'success');
      await onChanged();
    } catch (e) {
      flash(userMessage(e, 'reactivar la campaña interna'), 'error');
    }
  }

  /** Orden de compra con los conceptos a precio interno (lo que Arta paga). */
  function createPo() {
    const lines = filled
      .filter((r) => r.precioInterno != null && r.precioInterno > 0)
      .map((r) => ({ concept: r.concept, qty: r.qty ?? 1, unitPrice: r.precioInterno ?? null }));
    if (!lines.length) {
      flash('Ningún concepto tiene precio interno', 'warn');
      return;
    }
    writeDraft(poHandoffKey(event.id), {
      rubro: 'publicidad',
      description: `Campaña publicitaria · ${event.name}`,
      lines,
    });
    onCreatePo?.();
  }

  /**
   * Las campañas se trabajan en Excel: esto trae a la tabla lo que cambió en
   * el archivo, para que los PDFs y el calendario no se queden atrás.
   */
  async function importFromSheet() {
    if (!sheet) return;
    if (filled.length && !(await askConfirm({ title: '¿Actualizar la tabla desde el Excel?', body: 'Los conceptos de la tabla se reemplazan con los del Excel. Revisa y guarda.', confirmLabel: 'Actualizar' }))) return;
    setBusy(true);
    try {
      const { parseCampaignWorkbook } = await import('@/lib/campaign-sheet-template');
      const buffer = await fetch(sheet.url, { credentials: 'include', cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error('No se pudo leer el Excel');
        return r.arrayBuffer();
      });
      const parsed = parseCampaignWorkbook(buffer);
      if (!parsed.length) {
        flash('El Excel no tiene conceptos con el formato de campaña', 'warn');
        return;
      }
      setRows(parsed);
      setDirty(true);
      setView('conceptos');
      flash(`${parsed.length} conceptos traídos del Excel · revisa y guarda`, 'info');
    } catch (e) {
      flash(userMessage(e, 'leer el Excel'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function pdf(kind: 'interna' | 'externa') {
    try {
      const { buildCampaignPdf, campaignPdfName } = await import('@/lib/campaign-pdf');
      const blob = await buildCampaignPdf({ event, rows, kind, finalNotes: notes });
      await downloadBlob(blob, campaignPdfName(event.name, kind));
    } catch (e) {
      flash(userMessage(e, 'generar el PDF'), 'error');
    }
  }

  function removeRow(i: number) {
    setRows((prev) => prev.filter((_, idx) => idx !== i));
    setDirty(true);
  }

  /** En el teléfono, «+ Concepto» agrega el renglón y abre su hoja. */
  function addAndEdit() {
    const at = filled.length;
    addRows([blankRow()]);
    setEditRow(at);
  }

  const canGenerate = canEdit && !closed && !replaced;
  const pdfItems: ActionMenuItem[] = [
    { label: 'Interna', hint: 'Con precio interno, al cliente y ahorro', disabled: !filled.length, onSelect: () => void pdf('interna') },
    { label: 'Externa', hint: 'Para el cliente: sin costos internos', disabled: !filled.length, onSelect: () => void pdf('externa') },
  ];
  // En el teléfono los PDF viven en «⋯» (no cabe un botón más junto a Conceptos · Calendario).
  const moreItems: ActionMenuItem[] = [
    ...pdfItems.map((it) => ({ ...it, label: `PDF ${it.label.toLowerCase()}`, phoneOnly: true })),
    ...(canGenerate ? [{ label: 'Generar Excel de campaña', disabled: busy || !filled.length, phoneOnly: true, onSelect: () => void generate() }] : []),
  ];
  if (sheet && editable) {
    moreItems.push({
      label: 'Actualizar tabla desde Excel',
      hint: 'Trae los conceptos del archivo de campaña',
      disabled: busy,
      separatorBefore: true,
      onSelect: () => void importFromSheet(),
    });
  }
  if (editable && !picker) {
    moreItems.push({ label: 'Agregar desde lista de precios', onSelect: () => setPicker(true) });
  }
  if (!closed && !replaced) {
    moreItems.push({
      label: 'Usar archivo propio',
      hint: 'Sube un Excel hecho fuera del panel',
      separatorBefore: moreItems.length > 0,
      file: { accept: '.xlsx,.xls', onPick: (f) => void replaceExternal(f) },
    });
  }
  if (!closed && replaced) {
    moreItems.push({ label: 'Revertir a interno', separatorBefore: moreItems.length > 0, onSelect: () => void restoreInternal() });
  }
  const canPo = !!onCreatePo && !closed && (step === 'AUTHORIZED' || step === 'PAID');
  const sub = filled.length
    ? `${filled.length} ${filled.length === 1 ? 'concepto' : 'conceptos'}${onePrice ? ` · ${onePrice} con un solo precio` : ''}${replaced ? ' · reemplazada por documento externo' : ''}`
    : replaced
      ? 'Reemplazada por documento externo'
      : 'Aún sin conceptos';
  const editing = editRow !== null && rows[editRow] ? rows[editRow] : null;

  return (
    <div className="sx-stack campaign">
      <InkSummary
        label="Costo interno de la campaña"
        value={filled.length ? moneyKpi(totals.interno) : null}
        sub={sub}
        aside={
          filled.length
            ? [
                { label: 'Se cobra al cliente', value: moneyKpi(totals.externo) },
                { label: 'Ahorro', value: moneyKpi(totals.ahorro) },
              ]
            : undefined
        }
        steps={reviewSteps('campaign', step)}
        actions={
          <>
            <ReviewActions
              step={step}
              closed={closed}
              canEdit={canEdit}
              canApprove={canApprove}
              canMarkPaid={canMarkPaid}
              canSubmit={filled.length > 0}
              busy={busy}
              onMove={move}
            />
            {canPo ? (
              <button className="btn ghost btn-sm" type="button" disabled={!filled.length} onClick={createPo}>
                Crear OC
              </button>
            ) : null}
          </>
        }
      />

      <div className="toolbar-row cmp-toolbar">
        <Seg
          label="Vista de la campaña"
          value={view}
          onChange={setView}
          options={[
            { key: 'conceptos', label: 'Conceptos', count: filled.length },
            { key: 'calendario', label: 'Calendario' },
          ]}
        />
        <div className="sx-actions">
          {canGenerate ? (
            <button className="btn ghost btn-sm cmp-toolbar__gen" type="button" disabled={busy || !filled.length} onClick={generate}>
              Generar Excel
            </button>
          ) : null}
          <ActionMenu label="PDF" title="Descargar PDF" items={pdfItems} className="amenu--desk" />
          <ActionMenu title="Más acciones de la campaña" items={moreItems} />
        </div>
      </div>

      <Modal
        open={picker && editable}
        title="Lista de precios"
        description="Elige los conceptos; entran con su precio interno y al cliente."
        size="lg"
        onClose={() => {
          setPicked(new Set());
          setPicker(false);
        }}
        footer={
          <>
            <button
              className="btn ghost"
              type="button"
              onClick={() => {
                setPicked(new Set());
                setPicker(false);
              }}
            >
              Cancelar
            </button>
            <button className="btn" type="button" disabled={!picked.size} onClick={addFromList}>
              {picked.size ? `Agregar ${picked.size} ${picked.size === 1 ? 'concepto' : 'conceptos'}` : 'Agregar'}
            </button>
          </>
        }
      >
        <div className="price-picker__grid">
          {PRICE_LIST.map((p) => {
            const on = picked.has(p.concept);
            return (
              <button
                key={p.concept}
                type="button"
                className={`price-picker__item ${on ? 'is-on' : ''}`}
                aria-pressed={on}
                onClick={() =>
                  setPicked((prev) => {
                    const next = new Set(prev);
                    if (next.has(p.concept)) next.delete(p.concept);
                    else next.add(p.concept);
                    return next;
                  })
                }
              >
                <span className="price-picker__name">{p.concept}</span>
                <span className="price-picker__prices">
                  {p.interno == null ? '—' : priceLabel(p.interno)} interno · {p.externo == null ? '—' : priceLabel(p.externo)} al cliente
                </span>
              </button>
            );
          })}
        </div>
      </Modal>

      {view === 'calendario' ? (
        <CampaignTimeline
          rows={filled.map((r, i) => ({
            key: `${i}-${r.concept}`,
            label: r.concept,
            sub: r.qty && r.qty > 1 ? `${r.qty.toLocaleString('es-MX')} piezas` : undefined,
            from: r.from,
            to: r.to,
          }))}
          showDate={event.startsAt}
        />
      ) : !rows.length ? (
        <div className="surface">
          <EmptyLite
            icon="✦"
            title={editable ? 'Arma la campaña' : 'Aún no hay conceptos'}
            text={
              editable
                ? 'Elige conceptos de la lista de precios o agrégalos a mano. Después la envías a autorizar.'
                : 'Cuando producción agregue conceptos, aquí verás su costo y su pauta.'
            }
          >
            {editable ? (
              <>
                <button className="btn btn-sm" type="button" onClick={() => setPicker(true)}>
                  Elegir de la lista de precios
                </button>
                <button className="btn ghost btn-sm" type="button" onClick={() => addRows([blankRow()])}>
                  Concepto a mano
                </button>
              </>
            ) : null}
          </EmptyLite>
        </div>
      ) : (
        <>
          <div className="dtable-wrap cmp-table-wrap">
            <datalist id="campaign-price-list">
              {PRICE_LIST.map((p) => (
                <option key={p.concept} value={p.concept} />
              ))}
            </datalist>
            <table className="dtable campaign-table" aria-label="Conceptos de la campaña">
              <thead>
                <tr>
                  <th scope="col">Concepto</th>
                  <th scope="col" className="num">
                    Cantidad
                  </th>
                  <th scope="col">Pauta</th>
                  <th scope="col" className="num">
                    Precio interno
                  </th>
                  <th scope="col" className="num">
                    Precio al cliente
                  </th>
                  <th scope="col" className="num">
                    Total interno
                  </th>
                  <th scope="col" className="num">
                    Total al cliente
                  </th>
                  {editable ? (
                    <th scope="col" className="col-act">
                      <span className="sr-only">Quitar</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const ti = conceptLineTotal(r, 'interno');
                  const te = conceptLineTotal(r, 'externo');
                  const name = r.concept.trim() || `concepto ${i + 1}`;
                  return (
                    <tr key={i}>
                      <td className="c-concept">
                        {editable ? (
                          <input
                            className="cell"
                            list="campaign-price-list"
                            value={r.concept}
                            placeholder="Concepto"
                            aria-label={`Concepto ${i + 1}`}
                            title={r.concept}
                            onChange={(e) => setConcept(i, e.target.value)}
                          />
                        ) : (
                          <span className="c-concept__name" title={r.concept}>
                            {r.concept}
                          </span>
                        )}
                      </td>
                      <td className="num c-qty">
                        {editable ? (
                          <input
                            className="cell num"
                            type="number"
                            min={0}
                            step="any"
                            inputMode="decimal"
                            value={r.qty ?? ''}
                            aria-label={`Cantidad de ${name}`}
                            onChange={(e) => patch(i, { qty: numOrNull(e.target.value) })}
                          />
                        ) : (
                          (r.qty ?? 1).toLocaleString('es-MX')
                        )}
                      </td>
                      <td className="c-date">
                        {editable ? (
                          <PautaCell from={r.from ?? null} to={r.to ?? null} name={name} onChange={(next) => patch(i, next)} />
                        ) : (
                          rangeLabel(r.from, r.to) || <span className="is-muted">Sin fechas</span>
                        )}
                      </td>
                      <td className="num c-price">
                        {editable ? (
                          <MoneyInput value={r.precioInterno} label={`Precio interno de ${name}`} onChange={(v) => patch(i, { precioInterno: v })} />
                        ) : r.precioInterno == null ? (
                          <span className="is-muted">—</span>
                        ) : (
                          priceLabel(r.precioInterno)
                        )}
                      </td>
                      <td className="num c-price">
                        {editable ? (
                          <MoneyInput value={r.precioExterno} label={`Precio al cliente de ${name}`} onChange={(v) => patch(i, { precioExterno: v })} />
                        ) : r.precioExterno == null ? (
                          <span className="is-muted">—</span>
                        ) : (
                          priceLabel(r.precioExterno)
                        )}
                      </td>
                      <td className="num c-total">{ti == null ? <span className="is-muted">—</span> : mxn(ti)}</td>
                      <td className="num c-total">{te == null ? <span className="is-muted">—</span> : mxn(te)}</td>
                      {editable ? (
                        <td className="col-act">
                          <button className="icon-btn icon-btn--danger" type="button" aria-label={`Quitar ${name}`} onClick={() => removeRow(i)}>
                            ×
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={5}>
                    {editable ? (
                      <div className="sx-actions">
                        <button className="btn-quiet btn-quiet--accent" type="button" onClick={() => addRows([blankRow()])}>
                          + Concepto
                        </button>
                        {!notes.length ? (
                          <button className="btn-quiet" type="button" onClick={addNote}>
                            + Nota final
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <span className="is-muted">Total</span>
                    )}
                  </td>
                  <td className="num t-money">{mxn(totals.interno)}</td>
                  <td className="num t-money">{mxn(totals.externo)}</td>
                  {editable ? <td /> : null}
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Teléfono: cada concepto en dos renglones; tocarlo abre su hoja para editar. */}
          <section className="surface cmp-rows" aria-label="Conceptos de la campaña">
            <ul className="cmp-rows__list">
              {rows.map((r, i) => {
                const ti = conceptLineTotal(r, 'interno');
                const te = conceptLineTotal(r, 'externo');
                const when = rangeLabel(r.from, r.to);
                const meta = [
                  r.precioInterno != null ? `${(r.qty ?? 1).toLocaleString('es-MX')} × ${priceLabel(r.precioInterno)}` : null,
                  when || 'Sin fechas',
                ]
                  .filter(Boolean)
                  .join(' · ');
                const body = (
                  <>
                    <span className="cmp-rows__main">
                      <span className="cmp-rows__name" title={r.concept.trim() || undefined}>
                      {r.concept.trim() || 'Concepto sin nombre'}
                    </span>
                      <span className="cmp-rows__meta">{meta}</span>
                    </span>
                    <span className="cmp-rows__fig">
                      <span className="cmp-rows__total">{ti == null ? '—' : moneyKpi(ti)}</span>
                      <span className="cmp-rows__ext">{te == null ? 'sin precio al cliente' : `${moneyKpi(te)} al cliente`}</span>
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
                <button className="btn-quiet btn-quiet--accent" type="button" onClick={addAndEdit}>
                  + Concepto
                </button>
                {!notes.length ? (
                  <button className="btn-quiet" type="button" onClick={addNote}>
                    + Nota final
                  </button>
                ) : null}
              </div>
            ) : null}
          </section>
        </>
      )}

      <Modal
        open={!!editing && editable}
        title={editing?.concept.trim() || 'Nuevo concepto'}
        onClose={() => setEditRow(null)}
        footer={
          <>
            <button
              className="btn-quiet btn-danger"
              type="button"
              onClick={() => {
                if (editRow !== null) removeRow(editRow);
                setEditRow(null);
              }}
            >
              Quitar concepto
            </button>
            <button className="btn" type="button" onClick={() => setEditRow(null)}>
              Listo
            </button>
          </>
        }
      >
        {editing && editRow !== null ? (
          <div className="cmp-sheet">
            <Field label="Concepto">
              <input className="field" list="campaign-price-list" value={editing.concept} onChange={(e) => setConcept(editRow, e.target.value)} />
            </Field>
            <div className="cmp-sheet__pair">
              <Field label="Cantidad">
                <input
                  className="field"
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  value={editing.qty ?? ''}
                  onChange={(e) => patch(editRow, { qty: numOrNull(e.target.value) })}
                />
              </Field>
              <span />
              <Field label="Desde">
                <input className="field" type="date" value={editing.from || ''} onChange={(e) => patch(editRow, { from: e.target.value || null })} />
              </Field>
              <Field label="Hasta" optional>
                <input
                  className="field"
                  type="date"
                  min={editing.from || undefined}
                  value={editing.to || ''}
                  onChange={(e) => patch(editRow, { to: e.target.value || null })}
                />
              </Field>
              <Field label="Precio interno">
                <MoneyInput className="field num" value={editing.precioInterno} onChange={(v) => patch(editRow, { precioInterno: v })} />
              </Field>
              <Field label="Precio al cliente">
                <MoneyInput className="field num" value={editing.precioExterno} onChange={(v) => patch(editRow, { precioExterno: v })} />
              </Field>
            </div>
            <p className="cmp-sheet__total">
              Total interno <strong>{mxn(conceptLineTotal(editing, 'interno') ?? 0)}</strong>
            </p>
          </div>
        ) : null}
      </Modal>

      {view === 'conceptos' && (notes.length > 0 || (!editable && shownNotes.length > 0)) ? (
        <section className="surface" aria-labelledby="cmp-notes-title">
          <div className="surface__head">
            <h2 className="surface__title" id="cmp-notes-title">
              Notas finales
            </h2>
            <span className="is-muted t-small">Van al final de los PDF interna y externa</span>
          </div>
          <div className="surface__body final-notes">
            {editable ? (
              <>
                {notes.map((n, i) => (
                  <div key={i} className="final-notes__row">
                    <input
                      type="date"
                      value={n.from || ''}
                      aria-label={`Nota ${i + 1}: desde`}
                      onChange={(e) => patchNote(i, { from: e.target.value || null })}
                    />
                    <input
                      type="date"
                      min={n.from || undefined}
                      value={n.to || ''}
                      aria-label={`Nota ${i + 1}: hasta (opcional)`}
                      onChange={(e) => patchNote(i, { to: e.target.value || null })}
                    />
                    <input
                      className="final-notes__text"
                      value={n.text}
                      placeholder="Ej. Propuesta válida en estas fechas · fecha límite de pago"
                      aria-label={`Nota ${i + 1}`}
                      onChange={(e) => patchNote(i, { text: e.target.value })}
                    />
                    <button className="icon-btn icon-btn--danger" type="button" aria-label={`Quitar nota ${i + 1}`} onClick={() => removeNote(i)}>
                      ×
                    </button>
                  </div>
                ))}
                <div className="sx-actions">
                  <button className="btn-quiet btn-quiet--accent" type="button" onClick={addNote}>
                    + Nota final
                  </button>
                </div>
              </>
            ) : (
              shownNotes.map((n, i) => (
                <div key={i} className="final-notes__read">
                  <span className="final-notes__when">{finalNoteWhen(n) || '—'}</span>
                  <span>{n.text}</span>
                </div>
              ))
            )}
          </div>
        </section>
      ) : null}

      {dirty ? (
        <div className="savebar" role="status">
          <span className="savebar__text">Cambios sin guardar</span>
          <div className="sx-actions">
            <button
              className="btn-quiet"
              type="button"
              onClick={() => {
                setRows(saved);
                setNotes(savedNotes);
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

      {sheet ? (
        <div className="sx-stack">
          <FileRow
            kind="xlsx"
            name={sheet.fileName}
            meta={`Archivo de campaña · ${shortDateTime(sheet.updatedAt || sheet.createdAt || new Date())}`}
          >
            <button
              className="btn-quiet"
              type="button"
              aria-expanded={!!sheetMode}
              onClick={() => setSheetMode(sheetMode ? null : canEdit && !closed ? 'edit' : 'view')}
            >
              {sheetMode ? 'Cerrar' : 'Abrir'}
            </button>
            <a className="btn-quiet" href={sheet.url} download={sheet.fileName}>
              Descargar
            </a>
          </FileRow>
          {sheetMode ? (
            <div className="surface finance-viewer">
              {sheetMode === 'edit' ? (
                <SheetEditor
                  key={sheet.id}
                  url={sheet.url}
                  fileName={sheet.fileName}
                  fileId={sheet.id}
                  canEdit
                  variant="campaign"
                  onSave={replaceEventFile(sheet.id)}
                  onSaveCells={patchEventFileCells(sheet.id)}
                  panelEditable={sheet.panelEditable !== false}
                  blockReason={sheet.panelBlockReason}
                  onSaved={onChanged}
                />
              ) : (
                <FileViewer
                  url={sheet.url}
                  fileName={sheet.fileName}
                  kind={sheet.kind}
                  cacheKey={sheet.updatedAt || sheet.createdAt}
                  fileId={sheet.id}
                />
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      <section className="surface cmp-docs" aria-labelledby="cmp-docs-title">
        <div className="surface__head">
          <h2 className="surface__title" id="cmp-docs-title">
            Documentos de la campaña
          </h2>
          {canEdit && !closed ? (
            <UploadButton
              size="sm"
              multiple
              accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp"
              busy={uploadingDocs}
              busyLabel="Subiendo…"
              onPick={uploadDocs}
            >
              Subir documento
            </UploadButton>
          ) : null}
        </div>
        <div className="sx-stack">
          {others.length ? (
            others.map((f) => (
              <FileRow key={f.id} kind={isSheet(f) ? 'xlsx' : /\.pdf$/i.test(f.fileName) ? 'pdf' : 'file'} name={f.fileName}>
                <a className="btn-quiet" href={f.url} target="_blank" rel="noreferrer">
                  Abrir
                </a>
              </FileRow>
            ))
          ) : (
            <p className="is-muted t-small">
              Cotizaciones, contratos o testigos de la campaña. También aparecen en Documentos del evento.
            </p>
          )}
        </div>
      </section>

      {canAudit ? (
        <details className="disclose" onToggle={(e) => setOthersOpen(e.currentTarget.open)}>
          <summary>Historial de la campaña</summary>
          <div className="sx-stack">
            {othersOpen ? <AuditBlock eventId={event.id} campaignId={event.campaign?.id ?? null} /> : null}
          </div>
        </details>
      ) : null}
    </div>
  );
}

type AuditRow = { id: string; action: string; createdAt: string; user?: { fullName?: string | null } | null; metaJson?: unknown };

/**
 * Historial de la campaña. Lo de la campaña se registra con `resource=Campaign` y su
 * propio id, y lo del evento con `resource=Event`: se piden los dos y se mezclan por
 * fecha. Quien no es dirección recibe 403 y el bloque simplemente no aparece.
 */
function AuditBlock({ eventId, campaignId }: { eventId: string; campaignId?: string | null }) {
  const [rows, setRows] = useState<AuditRow[]>([]);
  useEffect(() => {
    let alive = true;
    const fetchRows = (resource: string, resourceId: string) =>
      api<AuditRow[]>(`/audit?resource=${resource}&resourceId=${encodeURIComponent(resourceId)}&take=50`).then((r) =>
        Array.isArray(r) ? r : [],
      );
    Promise.all([fetchRows('Event', eventId), campaignId ? fetchRows('Campaign', campaignId) : Promise.resolve([] as AuditRow[])])
      .then(([ofEvent, ofCampaign]) => {
        if (!alive) return;
        const seen = new Set<string>();
        const merged: AuditRow[] = [];
        for (const a of [...ofEvent, ...ofCampaign]) {
          if (seen.has(a.id)) continue;
          seen.add(a.id);
          merged.push(a);
        }
        merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setRows(merged);
      })
      .catch(() => {
        if (alive) setRows([]);
      });
    return () => {
      alive = false;
    };
  }, [eventId, campaignId]);
  if (!rows.length) return null;
  return (
    <div className="surface">
      <h4 className="surface__title">Historial</h4>
      <div className="dtable-wrap">
        <table className="dtable">
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="is-muted t-small">{new Date(a.createdAt).toLocaleString('es-MX')}</td>
                <td>{a.user?.fullName || '—'}</td>
                <td className="is-muted">{a.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
