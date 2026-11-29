'use client';

import { askConfirm, askPrompt } from '@/components/ui/AskDialog';
import { useEffect, useMemo, useState } from 'react';
import { FileViewer, SheetEditor } from '@/components/files/lazy';
import { FigureStrip } from '@/components/ui/FigureStrip';
import { EmptyLite, FileRow, Pill, SectionHead } from '@/components/ui/Lite';
import { UploadButton } from '@/components/ui/UploadButton';
import { api, userMessage } from '@/lib/api';
import { moneyKpi } from '@/lib/format';
import { patchEventFileCells, replaceEventFile } from '@/lib/file-save';
import { FINANCE_FILE_MODULE, type EventFile, type EventPanelProps, type FinanceData } from './event-detail.types';

/**
 * Corrida financiera.
 *
 * Junta 11-09-2026: «solo debe haber 1 corrida»; aquí no se genera ninguna
 * hoja: el Excel se sube una vez y se reemplaza con versión. Adam (24-09): «a
 * los Excel les falta accesibilidad a la edición», así que la corrida se abre
 * **en el editor de hoja**, en sitio, para quien puede editar; el PDF sale
 * desde ahí. Ver solo lectura para el resto.
 */

function isSheet(f: EventFile) {
  return f.kind === 'excel' || /\.(xlsx?|csv)$/i.test(f.fileName);
}

function stamp(f: EventFile) {
  return new Date(f.updatedAt || f.createdAt || 0).getTime();
}

function when(iso?: string) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** La pérdida se escribe «−$34,000», con el signo antes del peso. */
const signed = (v: number) => (v < 0 ? `−${moneyKpi(Math.abs(v))}` : moneyKpi(v));

/**
 * Totales de la corrida capturada (los mismos que usa Corridas: `financeTotals` del API suma los
 * renglones por tipo). Sin renglones con monto no hay cifras: nunca se inventan.
 */
function runTotals(event: EventPanelProps['event']) {
  const run = event.financeRuns?.[0];
  const data = (run?.dataJson || {}) as Partial<FinanceData>;
  const rows = Array.isArray(data.rows) ? data.rows : [];
  const amount = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  const income = rows.filter((r) => r?.type === 'income').reduce((s, r) => s + amount(r.amount), 0);
  const expense = rows.filter((r) => r?.type === 'expense').reduce((s, r) => s + amount(r.amount), 0);
  if (!income && !expense) return null;
  return { income, expense, net: income - expense, title: run?.title || null, locked: !!run?.locked };
}

export function EventFinancePanel({
  event,
  closed,
  canEdit,
  canUpload,
  onChanged,
  flash,
}: EventPanelProps & {
  /** Modificar y generar: Chacho y Arturo. */
  canEdit: boolean;
  /** Subir la que hicieron fuera: también Leida y Sol, que no la modifican. */
  canUpload: boolean;
}) {
  const [busy, setBusy] = useState(false);
  /**
   * La hoja abierta o plegada. En el teléfono arranca plegada (la rejilla solo enseña la columna A):
   * primero las cifras y la ficha, y la hoja cuando se pide. `null` = aún no se sabe el ancho.
   */
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    setOpen((v) => (v === null ? !window.matchMedia('(max-width: 640px)').matches : v));
  }, []);
  const slot = (event.slots || []).find((s) => s.kind === 'CORRIDA') || null;
  const replaced = slot?.status === 'REPLACED';

  const files = useMemo(
    () => event.files.filter((f) => f.module === FINANCE_FILE_MODULE).sort((a, b) => stamp(b) - stamp(a)),
    [event.files],
  );
  // La corrida es el Excel más reciente; si solo hay PDF, ese.
  const corrida = files.find(isSheet) || files[0] || null;
  const older = files.filter((f) => f.id !== corrida?.id);
  const editable = canEdit && !closed;
  const uploadable = canUpload && !closed;

  const totals = useMemo(() => runTotals(event), [event]);
  const poPaid = (event.purchaseOrders ?? []).filter((p) => p.status === 'PAID').reduce((s, p) => s + Number(p.amount || 0), 0);
  const margin = totals && totals.income > 0 ? Math.round((totals.net / totals.income) * 100) : null;

  const generate = () =>
    run(
      () => api(`/finance/event/${event.id}/generate`, { method: 'POST', body: '{}' }).then(() => undefined),
      'Corrida generada desde el machote',
      'generar la corrida',
    );

  async function run(fn: () => Promise<void>, ok: string, action: string) {
    setBusy(true);
    try {
      await fn();
      flash(ok, 'success');
      await onChanged();
    } catch (e) {
      flash(userMessage(e, action), 'error');
    } finally {
      setBusy(false);
    }
  }

  function upload(file: File) {
    if (replaced) {
      flash('La corrida fue reemplazada por un documento externo: reactívala para subir otra versión.', 'error');
      return Promise.resolve();
    }
    return run(
      async () => {
        const fd = new FormData();
        fd.append('file', file);
        if (corrida) {
          // Una sola corrida: reemplazar conserva el historial de versiones.
          await api(`/uploads/${corrida.id}/content`, { method: 'PUT', body: fd });
        } else {
          fd.append('eventId', event.id);
          fd.append('module', FINANCE_FILE_MODULE);
          await api('/uploads', { method: 'POST', body: fd });
        }
      },
      corrida ? 'Nueva versión de la corrida guardada' : 'Corrida cargada',
      'subir la corrida',
    );
  }

  async function replaceExternal(f: File) {
    const note = await askPrompt({ title: 'Reemplazar por documento externo', label: 'Motivo', confirmLabel: 'Reemplazar' });
    if (note === null) return;
    try {
      const fd = new FormData();
      fd.append('file', f);
      fd.append('eventId', event.id);
      fd.append('module', FINANCE_FILE_MODULE);
      const uploaded = await api<EventFile>('/uploads', { method: 'POST', body: fd });
      await api(`/slots/event/${event.id}/replace`, {
        method: 'POST',
        body: JSON.stringify({ kind: 'CORRIDA', fileId: uploaded.id, note }),
      });
      flash('Corrida reemplazada por el documento externo', 'success');
      await onChanged();
    } catch (e) {
      flash(userMessage(e, 'reemplazar la corrida'), 'error');
    }
  }

  async function restoreInternal() {
    const note = await askPrompt({ title: 'Reactivar la corrida interna', label: 'Motivo (dirección)', confirmLabel: 'Reactivar' });
    if (note === null) return;
    try {
      await api(`/slots/event/${event.id}/restore`, {
        method: 'POST',
        body: JSON.stringify({ kind: 'CORRIDA', note }),
      });
      flash('Corrida interna reactivada', 'success');
      await onChanged();
    } catch (e) {
      flash(userMessage(e, 'reactivar la corrida'), 'error');
    }
  }

  function remove(f: EventFile) {
    void askConfirm({ title: `¿Eliminar «${f.fileName}»?`, body: 'Se va a la papelera de este evento.', danger: true }).then((ok) => {
      if (ok) void run(() => api(`/uploads/${f.id}`, { method: 'DELETE' }).then(() => undefined), 'Archivo eliminado', 'eliminar el archivo');
    });
  }

  const accept = '.xlsx,.xls,.csv,.pdf';
  const meta = corrida
    ? [
        replaced ? 'Documento externo' : 'Corrida interna',
        corrida.version && corrida.version > 1 ? `versión ${corrida.version}` : null,
        `actualizada ${when(corrida.updatedAt || corrida.createdAt)}`,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  /**
   * Sustituir la corrida interna por un Excel hecho fuera. Con corrida ya cargada vive en la ficha del
   * archivo, junto a «Subir nueva versión» (no compite arriba como si fuera la tarea de la pestaña).
   */
  const externalButton = (size: 'sm' | 'quiet') => (
    <UploadButton
      accept=".xlsx,.xls"
      size="sm"
      variant={size === 'quiet' ? 'quiet' : undefined}
      title="Sustituye la corrida interna por un Excel hecho fuera del panel; se pide el motivo"
      onPick={([f]) => replaceExternal(f)}
    >
      Reemplazar por externo
    </UploadButton>
  );

  return (
    <div className="sx-stack fin-run">
      <SectionHead
        title="Corrida"
        sub={
          replaced ? (
            <Pill tone="warn">Reemplazada por documento externo</Pill>
          ) : editable ? (
            'Una sola por evento. Se edita aquí, como Excel, y sale en PDF.'
          ) : uploadable && !corrida ? (
            'Sube el Excel o PDF de la corrida. Modificarla es de dirección.'
          ) : (
            'Una sola por evento.'
          )
        }
      >
        {editable && !replaced && !corrida ? externalButton('sm') : null}
        {editable && replaced ? (
          <button className="btn ghost btn-sm" type="button" onClick={() => void restoreInternal()}>
            Revertir a interno
          </button>
        ) : null}
      </SectionHead>

      {totals ? (
        <FigureStrip
          label="Cifras de la corrida"
          items={[
            {
              label: 'Utilidad estimada',
              value: signed(totals.net),
              tone: totals.net < 0 ? 'danger' : undefined,
              sub: margin == null ? 'Sin ingresos capturados' : `Margen de ${margin} %`,
            },
            {
              label: 'Ingresos',
              value: moneyKpi(totals.income),
              // El nombre de la corrida ya está en la ficha del archivo: aquí solo su estado.
              sub: totals.locked ? 'Corrida cerrada' : 'Corrida abierta',
            },
            {
              label: 'Egresos',
              value: moneyKpi(totals.expense),
              meter: totals.income > 0 ? Math.min(100, (totals.expense / totals.income) * 100) : undefined,
              // Dos datos en dos renglones: el peso sobre ingresos y lo pagado en OC, que va aparte.
              sub: (
                <>
                  {totals.income > 0 ? (
                    <span className="fin-run__sub-line">{Math.round((totals.expense / totals.income) * 100)} % de ingresos</span>
                  ) : null}
                  <span className="fin-run__sub-line">
                    {poPaid ? `+ ${moneyKpi(poPaid)} pagado en OC` : 'Sin contar órdenes de compra'}
                  </span>
                </>
              ),
            },
          ]}
        />
      ) : null}

      {!corrida ? (
        <div className="surface">
          <EmptyLite
            icon="≡"
            title="Sin corrida"
            text={
              editable && !replaced
                ? 'Genera una corrida desde el machote estándar o sube el Excel que ya tengas.'
                : uploadable && !replaced
                  ? 'Sube el Excel o PDF de la corrida.'
                  : 'Cuando la suban, aparecerá aquí.'
            }
          >
            {editable && !replaced ? (
              <button className="btn" type="button" disabled={busy} onClick={generate}>
                Generar corrida
              </button>
            ) : null}
            {uploadable && !replaced ? (
              <UploadButton accept={accept} variant={editable ? 'ghost' : 'primary'} busy={busy || undefined} onPick={([f]) => upload(f)}>
                Subir corrida
              </UploadButton>
            ) : null}
          </EmptyLite>
        </div>
      ) : (
        <>
          <div className="fin-run__file">
            <FileRow kind={isSheet(corrida) ? 'xlsx' : 'pdf'} name={corrida.fileName} meta={meta}>
              <button className="btn-quiet" type="button" aria-expanded={!!open} onClick={() => setOpen((v) => !v)}>
                {open ? 'Ocultar hoja' : 'Ver hoja'}
              </button>
              <a className="btn-quiet" href={corrida.url} download={corrida.fileName}>
                Descargar
              </a>
              {editable && !replaced && !isSheet(corrida) ? (
                <button className="btn btn-sm" type="button" disabled={busy} onClick={generate}>
                  Generar en Excel
                </button>
              ) : null}
              {editable && !replaced ? (
                <UploadButton accept={accept} variant="quiet" size="sm" busy={busy || undefined} onPick={([f]) => upload(f)}>
                  Subir nueva versión
                </UploadButton>
              ) : null}
              {editable && !replaced ? externalButton('quiet') : null}
            </FileRow>
          </div>

          {open ? (
            <div className="surface finance-viewer">
              {editable && isSheet(corrida) && !replaced ? (
                <SheetEditor
                  key={`${corrida.id}-${corrida.version ?? 1}`}
                  url={corrida.url}
                  fileName={corrida.fileName}
                  fileId={corrida.id}
                  canEdit
                  variant="finance"
                  onSave={replaceEventFile(corrida.id)}
                  onSaveCells={patchEventFileCells(corrida.id)}
                  panelEditable={corrida.panelEditable !== false}
                  blockReason={corrida.panelBlockReason}
                  onSaved={onChanged}
                />
              ) : (
                <FileViewer
                  url={corrida.url}
                  fileName={corrida.fileName}
                  kind={corrida.kind}
                  cacheKey={corrida.updatedAt || corrida.createdAt}
                  fileId={corrida.id}
                />
              )}
            </div>
          ) : open === false ? (
            <button type="button" className="surface fin-run__fold" onClick={() => setOpen(true)}>
              <span className="fin-run__fold-title">Ver la hoja completa</span>
              <span className="fin-run__fold-sub">
                {editable && isSheet(corrida) && !replaced ? 'Se edita como Excel; mejor en pantalla grande.' : 'Solo lectura.'}
              </span>
            </button>
          ) : null}
        </>
      )}

      {older.length ? (
        <details className="disclose">
          <summary>Versiones anteriores ({older.length})</summary>
          <div className="sx-stack">
            <TrashBlock eventId={event.id} />
            {older.map((f) => (
              <FileRow key={f.id} kind={isSheet(f) ? 'xlsx' : 'pdf'} name={f.fileName} meta={when(f.createdAt)}>
                <a className="btn-quiet" href={f.url} download={f.fileName}>
                  Descargar
                </a>
                {editable ? (
                  <button
                    className="icon-btn icon-btn--danger"
                    type="button"
                    aria-label={`Eliminar ${f.fileName}`}
                    onClick={() => remove(f)}
                  >
                    ×
                  </button>
                ) : null}
              </FileRow>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}

function TrashBlock({ eventId }: { eventId: string }) {
  const [rows, setRows] = useState<Array<{ id: string; fileName: string; deletedAt?: string | null }>>([]);
  const [busy, setBusy] = useState<string>('');
  useEffect(() => {
    let alive = true;
    api(`/uploads/event/${eventId}/deleted`)
      .then((r) => {
        if (alive) setRows(Array.isArray(r) ? r : []);
      })
      .catch(() => setRows([]));
    return () => {
      alive = false;
    };
  }, [eventId]);
  if (!rows.length) return null;
  return (
    <div className="surface">
      <h4 className="surface__title">Papelera</h4>
      <div className="dtable-wrap">
        <table className="dtable">
          <tbody>
            {rows.map((f) => (
              <tr key={f.id}>
                <td>{f.fileName}</td>
                <td className="is-muted t-small">
                  {f.deletedAt ? new Date(f.deletedAt).toLocaleString('es-MX') : ''}
                </td>
                <td className="col-act">
                  <button
                    className="btn-quiet"
                    type="button"
                    disabled={busy === f.id}
                    onClick={async () => {
                      setBusy(f.id);
                      try {
                        await api(`/uploads/${f.id}/restore`, { method: 'POST' });
                        const next = await api(`/uploads/event/${eventId}/deleted`);
                        setRows(Array.isArray(next) ? next : []);
                      } finally {
                        setBusy('');
                      }
                    }}
                  >
                    {busy === f.id ? 'Restaurando…' : 'Restaurar'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
