'use client';

import { askConfirm } from '@/components/ui/AskDialog';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { api, userMessage } from '@/lib/api';
import { openGeneratedTab } from '@/lib/open-tab';
import { clearDraft, poHandoffKey, readDraft } from '@/lib/draft-store';
import { EmptyLite, Pill, quietTone, SectionHead, Seg } from '@/components/ui/Lite';
import { FigureStrip } from '@/components/ui/FigureStrip';
import { Modal } from '@/components/ui/Modal';
import { focusFirstInvalid } from '@/components/ui/Field';
import { UploadButton } from '@/components/ui/UploadButton';
import { TaskMenu, type TaskMenuItem } from '@/components/tasks/TaskMenu';
import { PayDaysNote } from '@/components/purchase-orders/PoWindowBanner';
import { PoStateChips } from '@/components/purchase-orders/PoStateChips';
import { PoProofsBlock, uploadPoProof } from '@/components/purchase-orders/PoProofsBlock';
import type { EventPanelProps, Po } from '@/components/events/event-detail.types';
import { groupAccount } from '@/components/events/EventAdendumPanel';
import { findPrice, mxn, numOrNull, PRICE_LIST } from '@/lib/price-list';
import { payBlockedLabel, payDaysLabel, usePoWindow } from '@/lib/po-window';
import {
  PO_PAYEE_LABELS,
  PO_PAYEE_TYPES,
  PO_PAYMENT_CHOICES,
  PO_PAYMENT_LABELS,
  isPoPaymentMethod,
  joinPoDescription,
  poDateShort,
  poInSection,
  poIsPending,
  poLineTotal,
  poNeedsProof,
  poPaymentLabel,
  poQtyLabel,
  poSavedTotals,
  poSectionOf,
  poSectionOptions,
  poSectionStats,
  poStateChips,
  poStatePill,
  poStateView,
  type PoStateKey,
  poTotals,
  splitPoDescription,
  type PoPayeeType,
  type PoSection,
} from '@/lib/po-payment';
import {
  PO_RUBRO_KEYS,
  PO_RUBRO_LABELS,
  parsePoRubro,
  poRubroLabel,
  resolvePoRubro,
} from '@/lib/po-rubro';
import { moneyKpi } from '@/lib/format';

/**
 * Órdenes de compra del evento (revisión 11-09-2026).
 *
 * Una lista por secciones —por autorizar, por pagar, pagadas, todas— y el
 * machote del cliente como formulario. El panel es autónomo: guarda por su
 * cuenta, avisa con `flash` y pide recargar con `onChanged`.
 */

/* ── Borrador del formulario ─────────────────────────────────────────────── */

type DraftLine = { key: string; concept: string; qty: number | null; unitPrice: number | null };

type PoDraft = {
  vendorName: string;
  payeeType: PoPayeeType;
  /** Clave del catálogo; si es «otro», el nombre real va en rubroOther. */
  rubro: string;
  rubroOther: string;
  paymentMethod: string;
  /** Legado: nota de «Forma de pago: …» de órdenes en OTRO. */
  paymentOther: string;
  adendumPerson: string;
  adendumAccount: string;
  adendumFileUrl: string;
  adendumFileName: string;
  withIva: boolean;
  /** Observaciones. */
  description: string;
  lines: DraftLine[];
};

let lineSeq = 0;

function newLine(over: Partial<Omit<DraftLine, 'key'>> = {}): DraftLine {
  lineSeq += 1;
  // El precio nace vacío: el «0» pintado fue una de las correcciones pedidas.
  return { key: `ln-${lineSeq}`, concept: '', qty: 1, unitPrice: null, ...over };
}

function emptyDraft(): PoDraft {
  return {
    vendorName: '',
    payeeType: 'PROVEEDOR',
    rubro: 'audio',
    rubroOther: '',
    paymentMethod: 'TRANSFERENCIA',
    paymentOther: '',
    adendumPerson: '',
    adendumAccount: '',
    adendumFileUrl: '',
    adendumFileName: '',
    withIva: false,
    description: '',
    lines: [newLine()],
  };
}

function draftFromPo(po: Po): PoDraft {
  const rubro = parsePoRubro(po.rubro);
  const desc = splitPoDescription(po.description);
  return {
    vendorName: po.vendorName || '',
    payeeType: po.payeeType === 'OTRO' ? 'OTRO' : 'PROVEEDOR',
    rubro: rubro.key,
    rubroOther: rubro.other,
    paymentMethod: po.paymentMethod || 'TRANSFERENCIA',
    paymentOther: desc.paymentOther,
    adendumPerson: po.adendumPerson || '',
    adendumAccount: po.adendumAccount || '',
    adendumFileUrl: po.adendumFileUrl || '',
    adendumFileName: po.adendumFileName || '',
    withIva: !!po.withIva,
    description: desc.description,
    lines: po.lines?.length
      ? po.lines.map((l) => {
          const qty = l.qty === null || l.qty === undefined ? null : Number(l.qty);
          const price = Number(l.unitPrice);
          return newLine({
            concept: l.concept,
            qty: qty !== null && Number.isFinite(qty) ? qty : null,
            unitPrice: Number.isFinite(price) && price > 0 ? price : null,
          });
        })
      : [newLine()],
  };
}

function draftPayload(d: PoDraft) {
  return {
    rubro: resolvePoRubro(d.rubro, d.rubroOther) || d.rubro,
    vendorName: d.vendorName.trim(),
    payeeType: d.payeeType,
    withIva: d.withIva,
    paymentMethod: d.paymentMethod,
    ...(d.paymentMethod === 'ADENDUM'
      ? {
          adendumPerson: d.adendumPerson.trim(),
          adendumAccount: d.adendumAccount.trim(),
          adendumFileUrl: d.adendumFileUrl,
          adendumFileName: d.adendumFileName,
        }
      : {}),
    description: joinPoDescription(d.paymentMethod, d.paymentOther, d.description) ?? '',
    // Las partidas sin descripción no se guardan.
    lines: d.lines
      .filter((l) => l.concept.trim())
      .map((l) => ({ concept: l.concept.trim(), qty: l.qty ?? 0, unitPrice: l.unitPrice ?? 0 })),
  };
}

function dateLong(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Montos del formulario: «—» en lugar de «$0». */
const moneyOrDash = (n: number) => (n > 0 ? mxn(n) : '—');

/**
 * Rubro legible. El catálogo ya trae su etiqueta; un rubro escrito a mano o guardado sin acento
 * («produccion») se muestra con mayúscula y acento, nunca como sale de la base.
 */
const RUBRO_FIX: Record<string, string> = {
  produccion: 'Producción',
  'producción': 'Producción',
  logistica: 'Logística',
  musicos: 'Músicos',
  tecnico: 'Técnico',
  promocion: 'Promoción',
  difusion: 'Difusión',
  iluminacion: 'Iluminación',
  escenografia: 'Escenografía',
  seguridad: 'Seguridad',
  staff: 'Staff',
};

function rubroText(rubro?: string | null): string {
  const label = poRubroLabel(rubro);
  const key = label.trim().toLowerCase();
  if (RUBRO_FIX[key]) return RUBRO_FIX[key];
  return label ? label.charAt(0).toLocaleUpperCase('es-MX') + label.slice(1) : 'Sin rubro';
}

/**
 * «Autorizada · sin comprobante»: en el teléfono, junto al botón que ya nombra lo que falta
 * («Comprobante»), basta la primera parte; el resto queda para lector y escritorio.
 */
function pillText(label: string): ReactNode {
  const at = label.indexOf(' · ');
  if (at < 0) return label;
  return (
    <>
      {label.slice(0, at)}
      <span className="oc-pill__rest">{label.slice(at)}</span>
    </>
  );
}

/** Rechazada o cancelada no está vencida: píldora neutra (el rojo es solo para lo vencido). */
function stateTone(key: string, tone: string) {
  return key === 'rejected' || key === 'cancelled' ? 'quiet' : tone;
}

/* ── Formulario (crear y editar) ─────────────────────────────────────────── */

type PoFormProps = {
  mode: 'create' | 'edit';
  initial: PoDraft;
  /** Una línea bajo el título con lo automático del machote: evento, quién la pide y cuándo. */
  description: string;
  eventId: string;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (draft: PoDraft) => void | Promise<void>;
};

function PoForm({ mode, initial, description, eventId, busy, onCancel, onSubmit }: PoFormProps) {
  const [d, setD] = useState<PoDraft>(initial);
  const [uploadingAdendum, setUploadingAdendum] = useState(false);
  const [adendumError, setAdendumError] = useState('');
  /** Ya intentó crear con faltantes: el campo que falta se marca y el aviso pasa a error. */
  const [tried, setTried] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const uid = useId();
  const listId = `${uid}-conceptos`;
  const formId = `${uid}-form`;
  const dirty = JSON.stringify({ ...d, lines: d.lines.map(({ key: _k, ...l }) => l) }) !==
    JSON.stringify({ ...initial, lines: initial.lines.map(({ key: _k, ...l }) => l) });

  /** Cerrar con cambios pregunta antes: un clic fuera no debe tirar una orden a medio capturar. */
  async function close() {
    if (busy) return;
    if (dirty && !(await askConfirm({ title: mode === 'create' ? '¿Descartar esta orden?' : '¿Descartar los cambios?', body: 'Lo que capturaste se pierde.', confirmLabel: 'Descartar', danger: true }))) {
      return;
    }
    onCancel();
  }

  // Tarjeta u «otro» de órdenes viejas se siguen viendo y conservando.
  const methods = useMemo(() => {
    const base: string[] = [...PO_PAYMENT_CHOICES];
    if (initial.paymentMethod && !base.includes(initial.paymentMethod)) base.push(initial.paymentMethod);
    return base;
  }, [initial.paymentMethod]);

  function patch(p: Partial<PoDraft>) {
    setD((prev) => ({ ...prev, ...p }));
  }

  function patchLine(key: string, p: Partial<DraftLine>) {
    setD((prev) => ({
      ...prev,
      lines: prev.lines.map((l) => (l.key === key ? { ...l, ...p } : l)),
    }));
  }

  function setConcept(line: DraftLine, value: string) {
    const p: Partial<DraftLine> = { concept: value };
    if (line.unitPrice === null) {
      const hit = findPrice(value);
      if (hit?.interno) p.unitPrice = hit.interno;
    }
    patchLine(line.key, p);
  }

  function removeLine(key: string) {
    setD((prev) => {
      const rest = prev.lines.filter((l) => l.key !== key);
      return { ...prev, lines: rest.length ? rest : [newLine()] };
    });
  }

  const filled = d.lines.filter((l) => l.concept.trim());
  const totals = poTotals(filled, d.withIva);
  const rubro = resolvePoRubro(d.rubro, d.rubroOther);
  const reason = !filled.length
    ? 'Agrega una partida'
    : totals.subtotal <= 0
      ? 'Falta cantidad o precio'
      : !rubro
        ? 'Escribe el rubro'
        : // Sin esto se colaban órdenes «Sin proveedor» y proveedores llamados «pa» (recorrido 11-11-2026).
          d.paymentMethod !== 'ADENDUM' && d.vendorName.trim().length < 3
          ? 'Escribe el nombre del proveedor'
          : d.paymentMethod === 'ADENDUM' && (!d.adendumPerson.trim() || !d.adendumAccount.trim())
          ? 'Falta la persona o la cuenta del adendum'
          : '';
  // El campo que hay que corregir según el aviso: se marca con aria-invalid y recibe el foco al enviar.
  const firstLine = filled[0] ?? d.lines[0];
  const invalid = !tried
    ? ''
    : !filled.length
      ? `desc:${d.lines[0]?.key}`
      : totals.subtotal <= 0
        ? `${firstLine && firstLine.unitPrice !== null && firstLine.unitPrice > 0 ? 'qty' : 'price'}:${firstLine?.key}`
        : !rubro
          ? 'rubro'
          : reason === 'Escribe el nombre del proveedor'
            ? 'vendor'
            : reason
              ? d.adendumPerson.trim()
                ? 'adAccount'
                : 'adPerson'
              : '';
  const inv = (key: string) => (invalid === key ? true : undefined);

  async function uploadAdendum(file: File) {
    setUploadingAdendum(true);
    setAdendumError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('eventId', eventId);
      fd.append('module', 'oc');
      const up = await api<{ url: string; fileName: string }>('/uploads', { method: 'POST', body: fd });
      patch({ adendumFileUrl: up.url, adendumFileName: up.fileName || file.name });
    } catch (e) {
      setAdendumError(userMessage(e, 'subir el archivo'));
    } finally {
      setUploadingAdendum(false);
    }
  }

  /** El botón nunca se apaga para validar: al enviar con faltantes se marca el campo y no se manda nada. */
  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (reason) {
      setTried(true);
      requestAnimationFrame(() => focusFirstInvalid(formRef.current));
      return;
    }
    void onSubmit(d);
  }

  /** Enter en una celda no debe crear la orden a medias. */
  function blockEnter(e: KeyboardEvent<HTMLFormElement>) {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault();
  }

  const footer = (
    <div className="oc-foot">
      <div className="oc-foot__sum" aria-live="polite">
        {d.withIva && totals.subtotal > 0 ? (
          <span className="oc-foot__detail">
            Subtotal {mxn(totals.subtotal)} · IVA {mxn(totals.iva)}
          </span>
        ) : null}
        <span className="oc-foot__total">
          <span className="oc-foot__label">Total</span>
          <strong className="oc-foot__value">{moneyOrDash(totals.total)}</strong>
        </span>
      </div>
      <div className="oc-foot__acts">
        {reason ? (
          <span className={`oc-reason ${tried ? 'is-error' : ''}`} id={`${uid}-reason`} role={tried ? 'alert' : undefined}>
            {reason}
          </span>
        ) : null}
        <button type="button" className="btn ghost" onClick={() => void close()} disabled={busy}>
          Cancelar
        </button>
        <button
          type="submit"
          form={formId}
          className="btn"
          disabled={busy}
          aria-busy={busy || undefined}
          aria-describedby={reason ? `${uid}-reason` : undefined}
        >
          {busy
            ? 'Guardando…'
            : `${mode === 'create' ? (d.paymentMethod === 'ADENDUM' ? 'Crear adendum' : 'Crear orden') : 'Guardar'}${totals.total > 0 ? ` · ${mxn(totals.total)}` : ''}`}
        </button>
      </div>
    </div>
  );

  return (
    <Modal
      open
      // Desde Adendums la ventana dice lo que es (Adam, 12-12-2026): un adendum se autoriza como OC, pero se llama adendum.
      title={mode === 'create' ? (d.paymentMethod === 'ADENDUM' ? 'Nuevo adendum' : 'Solicitar orden de compra') : d.paymentMethod === 'ADENDUM' ? 'Editar adendum' : 'Editar orden de compra'}
      description={description}
      onClose={() => void close()}
      busy={busy}
      size="lg"
      className="oc-modal"
      footer={footer}
    >
    <form id={formId} ref={formRef} className="fx oc-form" onSubmit={submit} onKeyDown={blockEnter} noValidate>

      <div className="fx-grid oc-form__head">
        <label>
          {d.paymentMethod === 'ADENDUM' ? 'Concepto (opcional)' : 'Nombre de proveedor'}
          <input
            value={d.vendorName}
            onChange={(e) => patch({ vendorName: e.target.value })}
            placeholder={d.paymentMethod === 'ADENDUM' ? 'Ej. Pago al artista' : 'Razón social o nombre'}
            autoComplete="organization"
            aria-invalid={inv('vendor')}
            aria-describedby={inv('vendor') ? `${uid}-reason` : undefined}
          />
        </label>
        <div className="fx-field">
          <span>Se paga a</span>
          <div className="choice" role="radiogroup" aria-label="Se paga a">
            {PO_PAYEE_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={d.payeeType === t}
                className={`choice__opt ${d.payeeType === t ? 'is-on' : ''}`}
                onClick={() => patch({ payeeType: t })}
              >
                {PO_PAYEE_LABELS[t]}
              </button>
            ))}
          </div>
        </div>
        <label>
          Rubro
          <span className="oc-rubro">
            <select
              value={d.rubro}
              onChange={(e) =>
                patch({ rubro: e.target.value, rubroOther: e.target.value === 'otro' ? d.rubroOther : '' })
              }
            >
              {PO_RUBRO_KEYS.map((r) => (
                <option key={r} value={r}>
                  {r === 'otro' ? 'Otro…' : PO_RUBRO_LABELS[r]}
                </option>
              ))}
            </select>
            {d.rubro === 'otro' ? (
              <input
                value={d.rubroOther}
                onChange={(e) => patch({ rubroOther: e.target.value })}
                placeholder="¿Cuál?"
                aria-label="Nombre del rubro"
                aria-invalid={inv('rubro')}
                autoComplete="off"
              />
            ) : null}
          </span>
        </label>
      </div>

      <div className="oc-lines">
        <div className="dtable-wrap">
          <table className="dtable oc-lines__table">
            <thead>
              <tr>
                <th className="num oc-col-qty">Cantidad</th>
                <th className="oc-col-desc">Descripción</th>
                <th className="num oc-col-price">Precio</th>
                <th className="num oc-col-total">Total</th>
                <th className="col-act">
                  <span className="sr-only">Quitar</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {d.lines.map((line, i) => {
                const total = poLineTotal(line);
                const n = i + 1;
                return (
                  <tr key={line.key} className="oc-line">
                    <td className="oc-line__qty" data-label="Cantidad">
                      <input
                        className="cell num"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="any"
                        value={line.qty ?? ''}
                        onChange={(e) => patchLine(line.key, { qty: numOrNull(e.target.value) })}
                        aria-label={`Cantidad, partida ${n}`}
                        aria-invalid={inv(`qty:${line.key}`)}
                      />
                    </td>
                    <td className="oc-line__desc" data-label="Descripción">
                      <input
                        className="cell"
                        list={listId}
                        value={line.concept}
                        onChange={(e) => setConcept(line, e.target.value)}
                        placeholder="Qué se compra"
                        aria-label={`Descripción, partida ${n}`}
                        aria-invalid={inv(`desc:${line.key}`)}
                        autoComplete="off"
                      />
                    </td>
                    <td className="oc-line__price" data-label="Precio">
                      <input
                        className="cell num"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="any"
                        value={line.unitPrice ?? ''}
                        onChange={(e) => patchLine(line.key, { unitPrice: numOrNull(e.target.value) })}
                        placeholder="$"
                        aria-label={`Precio, partida ${n}`}
                        aria-invalid={inv(`price:${line.key}`)}
                      />
                    </td>
                    <td className="num t-money oc-line__total" data-label="Total">
                      {total !== null && total > 0 ? mxn(total) : <span className="t-muted">—</span>}
                    </td>
                    <td className="col-act oc-line__rm">
                      <button
                        type="button"
                        className="icon-btn oc-line__rm-btn"
                        onClick={() => removeLine(line.key)}
                        aria-label={`Quitar partida ${n}`}
                      >
                        <span aria-hidden className="oc-line__rm-x">
                          ×
                        </span>
                        <span aria-hidden className="oc-line__rm-text">
                          Quitar
                        </span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <datalist id={listId}>
          {PRICE_LIST.map((p) => (
            <option key={p.concept} value={p.concept} />
          ))}
        </datalist>
        <button type="button" className="btn ghost btn-sm oc-lines__add" onClick={() => patch({ lines: [...d.lines, newLine()] })}>
          Agregar partida
        </button>
      </div>

      <div className="oc-form__pay">
        <div className="fx-field">
          <span>Forma de pago</span>
          <div className="choice" role="radiogroup" aria-label="Forma de pago">
            {methods.map((m) => {
              const on = d.paymentMethod === m;
              return (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={`choice__opt ${on ? 'is-on' : ''}`}
                  onClick={() => patch({ paymentMethod: m })}
                >
                  {m === 'OTRO'
                    ? poPaymentLabel('OTRO', d.paymentOther)
                    : isPoPaymentMethod(m)
                      ? PO_PAYMENT_LABELS[m]
                      : m}
                </button>
              );
            })}
          </div>
          <p className="fx-hint">
            {poNeedsProof(d.paymentMethod)
              ? 'Al liquidar se pedirá el comprobante.'
              : 'En esta forma de pago no se pide comprobante.'}
          </p>
        </div>
        {d.paymentMethod === 'ADENDUM' ? (
          <div className="oc-adendum">
            <label className="fx-field">
              <span>Persona</span>
              <input
                value={d.adendumPerson}
                onChange={(e) => patch({ adendumPerson: e.target.value })}
                placeholder="Nombre de quien recibe"
                maxLength={160}
                aria-invalid={inv('adPerson')}
              />
            </label>
            <label className="fx-field">
              <span>Cuenta</span>
              <input
                value={d.adendumAccount}
                onChange={(e) => patch({ adendumAccount: e.target.value })}
                placeholder="Cuenta o CLABE"
                maxLength={80}
                aria-invalid={inv('adAccount')}
              />
            </label>
            <div className="fx-field">
              <span>Imagen o PDF</span>
              <div className="oc-adendum__file">
                <UploadButton
                  accept="image/*,.pdf"
                  size="sm"
                  busy={uploadingAdendum}
                  onPick={([f]) => uploadAdendum(f)}
                >
                  {d.adendumFileUrl ? 'Cambiar archivo' : 'Subir archivo'}
                </UploadButton>
                {d.adendumFileUrl ? (
                  <a className="btn-quiet" href={d.adendumFileUrl} target="_blank" rel="noreferrer">
                    {d.adendumFileName || 'Ver archivo'}
                  </a>
                ) : null}
              </div>
              {adendumError ? <p className="fx-problem" role="alert">{adendumError}</p> : null}
            </div>
            <p className="fx-hint">El monto del adendum es el total de esta orden.</p>
          </div>
        ) : null}
        <button
          type="button"
          role="switch"
          aria-checked={d.withIva}
          className={`oc-switch ${d.withIva ? 'is-on' : ''}`}
          onClick={() => patch({ withIva: !d.withIva })}
        >
          <span className="oc-switch__track" aria-hidden>
            <span className="oc-switch__knob" />
          </span>
          Agregar IVA 16 %
        </button>
      </div>

      <label>
        Observaciones
        <textarea
          rows={2}
          value={d.description}
          onChange={(e) => patch({ description: e.target.value })}
          placeholder="Opcional"
        />
      </label>

    </form>
    </Modal>
  );
}

/* ── Detalle de una orden (lo comparte la torre de OC) ──────────────────── */

export function PoDetail({
  po,
  eventId,
  closed,
  onProofsChange,
  hideTrail = false,
  hideProofUpload = false,
  children,
}: {
  po: Po;
  eventId: string;
  closed: boolean;
  onProofsChange: () => void | Promise<void>;
  /** La página propia de la orden ya enseña quién, cuándo y cómo se paga en «Datos». */
  hideTrail?: boolean;
  /** La acción «Subir comprobante» ya está arriba como la acción de la página: no se repite abajo. */
  hideProofUpload?: boolean;
  /** Acciones secundarias al pie (Rechazar, PDF…). */
  children?: ReactNode;
}) {
  const { description, paymentOther } = splitPoDescription(po.description);
  const method = po.paymentMethod || 'TRANSFERENCIA';
  const needsProof = poNeedsProof(method);
  const hasProof = !!po.proofs?.length;
  const lines = po.lines ?? [];
  const t = poSavedTotals(po);
  const payee = po.payeeType === 'OTRO' ? 'OTRO' : 'PROVEEDOR';

  const trail = [
    po.createdBy?.fullName
      ? `Solicitó ${po.createdBy.fullName}${po.createdAt ? `, ${poDateShort(po.createdAt)}` : ''}`
      : po.createdAt
        ? `Solicitada ${poDateShort(po.createdAt)}`
        : '',
    po.authorizedBy?.fullName
      ? `Autorizó ${po.authorizedBy.fullName}${po.authorizedAt ? `, ${poDateShort(po.authorizedAt)}` : ''}`
      : '',
    po.paidAt ? `Pagada ${poDateShort(po.paidAt)}` : '',
    `Se paga a ${PO_PAYEE_LABELS[payee].toLowerCase()}, ${poPaymentLabel(method, paymentOther).toLowerCase()}${needsProof ? '' : ', sin comprobante'}`,
  ].filter(Boolean);

  const showProofs = needsProof && (po.status === 'AUTHORIZED' || po.status === 'PAID' || hasProof);
  const state = poStateView(po);

  return (
    <div className="oc-detail">
      {state.hint ? (
        <p className={`oc-next ${state.missing ? 'is-missing' : ''}`}>
          <span className="oc-next__label">{state.label}</span>
          <span>{state.hint}</span>
        </p>
      ) : null}
      {lines.length ? (
        <table className="oc-mini">
          <thead>
            <tr>
              <th className="num">Cant.</th>
              <th>Descripción</th>
              <th className="num">Precio</th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const price = Number(l.unitPrice);
              const lt = poLineTotal(l);
              return (
                <tr key={l.id || i}>
                  <td className="num">{poQtyLabel(l.qty) || '—'}</td>
                  <td>
                    <span className="oc-mini__concept">{l.concept}</span>
                    {Number.isFinite(price) && price > 0 ? (
                      <span className="oc-mini__each">
                        {poQtyLabel(l.qty) || '1'} × {mxn(price)}
                      </span>
                    ) : null}
                  </td>
                  <td className="num">{Number.isFinite(price) && price > 0 ? mxn(price) : '—'}</td>
                  <td className="num">{lt !== null && lt > 0 ? mxn(lt) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            {po.withIva ? (
              <>
                <tr>
                  <td colSpan={3}>Subtotal</td>
                  <td className="num">{mxn(t.subtotal)}</td>
                </tr>
                <tr>
                  <td colSpan={3}>IVA 16 %</td>
                  <td className="num">{mxn(t.iva)}</td>
                </tr>
              </>
            ) : null}
            <tr className="is-total">
              <td colSpan={3}>Total</td>
              <td className="num">{mxn(t.total)}</td>
            </tr>
          </tfoot>
        </table>
      ) : null}

      {description ? (
        <p className="oc-notes">
          <span>Observaciones</span>
          {description}
        </p>
      ) : null}

      {method === 'ADENDUM' ? (
        <dl className="ev-facts oc-adendum-facts">
          <div>
            <dt>Persona</dt>
            <dd>{po.adendumPerson || '—'}</dd>
          </div>
          <div>
            <dt>Cuenta</dt>
            <dd className="oc-account">{groupAccount(po.adendumAccount) || '—'}</dd>
          </div>
          <div>
            <dt>Monto</dt>
            <dd>{mxn(t.total)}</dd>
          </div>
          <div>
            <dt>Archivo</dt>
            <dd>
              {po.adendumFileUrl ? (
                <a href={po.adendumFileUrl} target="_blank" rel="noreferrer">
                  {po.adendumFileName || 'Ver archivo'}
                </a>
              ) : (
                '—'
              )}
            </dd>
          </div>
        </dl>
      ) : null}

      {hideTrail ? null : (
      <p className="oc-trail">
        {trail.map((f, i) => (
          <span key={i}>{f}</span>
        ))}
      </p>
      )}

      {showProofs ? (
        <PoProofsBlock
          poId={po.id}
          eventId={eventId}
          poAmount={Number(po.amount)}
          proofs={po.proofs}
          canUpload={!closed && po.status === 'AUTHORIZED' && !hideProofUpload}
          required={po.status === 'AUTHORIZED'}
          onChange={onProofsChange}
        />
      ) : null}

      {children ? <div className="oc-detail__foot">{children}</div> : null}
    </div>
  );
}

/* ── Panel ───────────────────────────────────────────────────────────────── */

const EMPTY_SECTION: Record<PoSection, string> = {
  auth: 'Nada por autorizar.',
  pay: 'Nada por pagar.',
  paid: 'Aún no hay órdenes pagadas.',
  all: 'Sin órdenes.',
};

export function EventPurchaseOrdersPanel({
  event,
  closed,
  canCreate,
  canAuthorize,
  canMarkPaid,
  currentUserName,
  onChanged,
  flash,
}: EventPanelProps & {
  canCreate: boolean;
  canAuthorize: boolean;
  canMarkPaid: boolean;
  currentUserName: string;
}) {
  const orders = useMemo(
    () =>
      [...(event.purchaseOrders ?? [])].sort((a, b) =>
        (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
      ),
    [event.purchaseOrders],
  );
  const stats = useMemo(() => poSectionStats(orders), [orders]);
  const win = usePoWindow();
  const blocked = payBlockedLabel(win);
  const editable = canCreate && !closed;

  // Abre en lo que toca hacer: autorizar, luego pagar; «Todas» solo si no hay nada pendiente.
  const [section, setSection] = useState<PoSection>(() =>
    stats.auth.count > 0 ? 'auth' : stats.pay.count > 0 ? 'pay' : 'all',
  );
  // Desde Campaña o Adendum: «Crear OC» deja las partidas listas y abre el formulario.
  const [handoff] = useState<Partial<PoDraft> | null>(() =>
    editable ? readDraft<Partial<PoDraft>>(poHandoffKey(event.id)) : null,
  );
  // `?nueva=1` (el selector de evento de la torre) abre solo el formulario de la orden nueva (flujos-11).
  const searchParams = useSearchParams();
  const [creating, setCreating] = useState(() => !!handoff || (editable && searchParams?.get('nueva') === '1'));
  useEffect(() => {
    clearDraft(poHandoffKey(event.id));
  }, [event.id]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  /** 'create' · id de la orden · `pdf-<id>` */
  const [busy, setBusy] = useState<string | null>(null);

  /** Chip de estado preciso; se quita al cambiar de sección. */
  const [stateFilter, setStateFilter] = useState<PoStateKey | null>(null);

  // El aviso de una OC (`?po=`) la abre aquí, a la vista, sin filtros que la escondan.
  const focusPo = searchParams?.get('po') ?? null;
  useEffect(() => {
    if (!focusPo || !orders.some((o) => o.id === focusPo)) return;
    setSection('all');
    setStateFilter(null);
    setCreating(false);
    setEditingId(null);
    setOpenId(focusPo);
    const t = window.setTimeout(
      () => document.getElementById(`po-${focusPo}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
      80,
    );
    return () => window.clearTimeout(t);
  }, [focusPo, orders]);
  const inSection = orders.filter((po) => poInSection(po.status, section));
  // En «Todas» la lista va agrupada por sección: una segunda tira de chips repetiría el segmentado.
  const chips = section === 'all' ? [] : poStateChips(inSection.map((po) => poStateView(po)));
  const visible = inSection.filter((po) => !stateFilter || poStateView(po).key === stateFilter);
  const groups: Array<{ key: string; label: string; list: Po[] }> =
    section === 'all'
      ? [
          { key: 'auth', label: 'Por autorizar', list: visible.filter((po) => poSectionOf(po.status) === 'auth') },
          { key: 'pay', label: 'Por pagar', list: visible.filter((po) => poSectionOf(po.status) === 'pay') },
          { key: 'paid', label: 'Pagadas', list: visible.filter((po) => poSectionOf(po.status) === 'paid') },
          { key: 'closed', label: 'No autorizadas', list: visible.filter((po) => poSectionOf(po.status) === null) },
        ].filter((g) => g.list.length)
      : [{ key: section, label: '', list: visible }];
  const editingPo = editingId ? orders.find((o) => o.id === editingId && poIsPending(o.status)) ?? null : null;

  /** Por pagar = autorizadas sin pagar (lo mismo que en Finanzas); a cuántas les falta el comprobante. */
  const payNoProof = orders.filter(
    (po) => po.status === 'AUTHORIZED' && poNeedsProof(po.paymentMethod || 'TRANSFERENCIA') && !po.proofs?.length,
  ).length;
  const payAdendum = orders.filter((po) => po.status === 'AUTHORIZED' && po.paymentMethod === 'ADENDUM').length;

  async function run(
    key: string,
    work: () => Promise<unknown>,
    ok: string,
    action: string,
    next?: { label: string; href: string },
  ) {
    setBusy(key);
    try {
      await work();
    } catch (e) {
      flash(userMessage(e, action), 'error');
      setBusy(null);
      return false;
    }
    flash(ok, 'success', next);
    try {
      await onChanged();
    } finally {
      setBusy(null);
    }
    return true;
  }

  function openCreate() {
    setCreating(true);
    setEditingId(null);
  }

  function toggle(id: string) {
    setOpenId((cur) => (cur === id ? null : id));
  }

  function startEdit(po: Po) {
    setCreating(false);
    setEditingId(po.id);
  }

  async function createPo(d: PoDraft) {
    const p = draftPayload(d);
    const total = poTotals(p.lines, p.withIva).total;
    const ok = await run(
      'create',
      () =>
        api('/purchase-orders', {
          method: 'POST',
          body: JSON.stringify({
            eventId: event.id,
            ...p,
            vendorName: p.vendorName || undefined,
            description: p.description || undefined,
          }),
        }),
      `Orden de ${p.vendorName || p.rubro} por ${mxn(total)} enviada. Dirección ya tiene el aviso.`,
      'crear la orden',
    );
    if (ok) {
      setCreating(false);
      setSection('auth');
      setStateFilter(null);
    }
  }

  async function saveEdit(po: Po, d: PoDraft) {
    const ok = await run(
      po.id,
      () => api(`/purchase-orders/${po.id}`, { method: 'PATCH', body: JSON.stringify(draftPayload(d)) }),
      `Orden de ${d.vendorName.trim() || 'este proveedor'} actualizada`,
      'guardar la orden',
    );
    if (ok) setEditingId(null);
  }

  /** Cada aviso dice qué pasó con qué orden y qué sigue, como en la torre (flujos-12, flujos-14). */
  function setStatus(po: Po, status: 'AUTHORIZED' | 'PAID' | 'REJECTED') {
    const who = po.vendorName || 'este proveedor';
    const payDays = payDaysLabel(win);
    const asker = po.createdBy?.fullName?.split(' ')[0] || 'quien la pidió';
    const ok = {
      AUTHORIZED: `Autorizaste la orden de ${who}. Ya está en «Por pagar»${payDays ? `; se paga ${payDays}` : ''}.`,
      PAID: `Registraste el pago de ${who} por ${mxn(Number(po.amount || 0))}. Ya está en «Pagadas».`,
      REJECTED: `Orden no autorizada: queda registrada así. Dile a ${asker} qué cambiar.`,
    }[status];
    const next =
      status === 'REJECTED' && po.createdById
        ? { label: 'Escribirle', href: `/chat?with=dm:${encodeURIComponent(po.createdById)}` }
        : undefined;
    return run(
      po.id,
      () => api(`/purchase-orders/${po.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
      ok,
      'cambiar el estado de la orden',
      next,
    );
  }

  /** El comprobante se sube desde la fila; de paso se abre el detalle para ver qué falta (formularios-30). */
  async function uploadProof(po: Po, file: File) {
    await run(
      po.id,
      () => uploadPoProof({ poId: po.id, eventId: event.id, amount: Number(po.amount || 0), file }),
      `Comprobante de ${po.vendorName || 'la orden'} subido. Ya se puede marcar como pagada.`,
      'subir el comprobante',
    );
  }

  async function rejectPo(po: Po) {
    if (!(await askConfirm({ title: `¿Marcar como no autorizada la orden de ${po.vendorName || 'este proveedor'}?`, confirmLabel: 'No autorizar', danger: true }))) return;
    await setStatus(po, 'REJECTED');
  }

  async function removePo(po: Po) {
    if (!(await askConfirm({ title: `¿Eliminar la orden de ${po.vendorName || 'este proveedor'}?`, body: 'No se puede deshacer.', danger: true }))) {
      return;
    }
    const ok = await run(
      po.id,
      () => api(`/purchase-orders/${po.id}`, { method: 'DELETE' }),
      `Orden de ${po.vendorName || 'este proveedor'} eliminada`,
      'eliminar la orden',
    );
    if (ok && openId === po.id) setOpenId(null);
  }

  async function downloadPdf(po: Po) {
    setBusy(`pdf-${po.id}`);
    try {
      // Safari: la pestaña se abre dentro del clic, no después del await.
      await openGeneratedTab(
        async () =>
          (await api<{ url: string }>(`/purchase-orders/${po.id}/export`, { method: 'POST', body: JSON.stringify({}) }))
            .url,
      );
    } catch (e) {
      flash(userMessage(e, 'generar el PDF'), 'error');
    } finally {
      setBusy(null);
    }
  }

  /**
   * La acción que le toca a la orden, en contorno: el único relleno de la pantalla es «Nueva orden de
   * compra» (o «Autorizar» dentro del detalle abierto).
   */
  function primaryAction(po: Po): ReactNode {
    if (closed) return null;
    const rowBusy = busy === po.id;
    const who = po.vendorName || 'este proveedor';
    if (poIsPending(po.status) && canAuthorize) {
      return (
        <button
          type="button"
          className="btn ghost btn-sm"
          disabled={rowBusy}
          aria-label={`Autorizar la orden de ${who}`}
          onClick={() => setStatus(po, 'AUTHORIZED')}
        >
          Autorizar
        </button>
      );
    }
    if (po.status === 'AUTHORIZED' && canMarkPaid) {
      if (poNeedsProof(po.paymentMethod || 'TRANSFERENCIA') && !po.proofs?.length) {
        return (
          <span className="oc-upload" onClickCapture={() => setOpenId(po.id)}>
            <UploadButton
              size="sm"
              accept="image/*,application/pdf"
              busy={rowBusy}
              aria-label={`Subir comprobante de ${who}`}
              onPick={([file]) => uploadProof(po, file)}
            >
              Subir comprobante
            </UploadButton>
          </span>
        );
      }
      if (blocked) {
        return (
          <span className="oc-wait" title="Los pagos se registran solo en días de cobro">
            {blocked}
          </span>
        );
      }
      return (
        <button type="button" className="btn ghost btn-sm" disabled={rowBusy} onClick={() => setStatus(po, 'PAID')}>
          Marcar pagada
        </button>
      );
    }
    return null;
  }

  function menuOf(po: Po): TaskMenuItem[] {
    const items: TaskMenuItem[] = [{ label: 'Descargar PDF', onSelect: () => void downloadPdf(po) }];
    if (editable && poIsPending(po.status) && busy !== po.id) {
      items.push({ label: 'Editar', onSelect: () => startEdit(po) });
      items.push({ label: 'Eliminar', danger: true, onSelect: () => void removePo(po) });
    }
    return items;
  }

  function renderRow(po: Po): ReactNode {
    const open = openId === po.id;
    const pending = poIsPending(po.status);
    const state = poStateView(po);
    const pill = poStatePill(state);
    const method = po.paymentMethod || 'TRANSFERENCIA';
    const { paymentOther } = splitPoDescription(po.description);
    const rowBusy = busy === po.id;
    // Un solo relleno por fila: si hay botón de acción, el estado va en contorno.
    const act = primaryAction(po);
    const tone = stateTone(state.key, act ? quietTone(pill.tone) : pill.tone);
    return (
      <Fragment key={po.id}>
        <tr id={`po-${po.id}`} className={`oc-row ${open ? 'is-open' : ''}`} onClick={() => toggle(po.id)}>
          <td className="oc-cell-vendor">
            <button
              type="button"
              className="oc-vendor"
              aria-expanded={open}
              onClick={(e) => {
                e.stopPropagation();
                toggle(po.id);
              }}
            >
              <span className="oc-vendor__name" title={po.vendorName || undefined}>
                {po.vendorName || 'Sin proveedor'}
              </span>
              <span className="oc-vendor__sub" title={`${rubroText(po.rubro)} · ${poDateShort(po.createdAt)}`}>
                {rubroText(po.rubro)}
                <span className="oc-vendor__when"> · {poDateShort(po.createdAt)}</span>
              </span>
            </button>
          </td>
          <td className="oc-hide-sm t-muted t-small">{poDateShort(po.createdAt)}</td>
          <td className="oc-hide-sm t-small">{poPaymentLabel(method, paymentOther)}</td>
          <td className="num t-money oc-amount">{mxn(Number(po.amount))}</td>
          <td className={`oc-cell-state ${act ? 'has-act' : ''}`} title={state.hint || undefined}>
            <Pill tone={tone}>{pillText(pill.label)}</Pill>
          </td>
          <td className="col-act" onClick={(e) => e.stopPropagation()}>
            <div className="oc-actions">
              {act}
              <TaskMenu label={`Más acciones de la orden de ${po.vendorName || 'este proveedor'}`} items={menuOf(po)} />
            </div>
          </td>
        </tr>
        {open ? (
          <tr className="oc-detail-row">
            <td className="dtable__detail" colSpan={6}>
              <PoDetail po={po} eventId={event.id} closed={closed} onProofsChange={onChanged}>
                {!closed && canAuthorize && pending ? (
                  <>
                    <button
                      type="button"
                      className="btn ghost oc-reject"
                      disabled={rowBusy}
                      onClick={() => rejectPo(po)}
                    >
                      No autorizar
                    </button>
                    <button type="button" className="btn" disabled={rowBusy} onClick={() => setStatus(po, 'AUTHORIZED')}>
                      Autorizar {mxn(Number(po.amount))}
                    </button>
                  </>
                ) : null}
                <Link className="btn-quiet oc-full" href={`/purchase-orders/${po.id}`}>
                  Ver orden completa
                </Link>
              </PoDetail>
            </td>
          </tr>
        ) : null}
      </Fragment>
    );
  }

  const newButton = (big: boolean) => (
    <button type="button" className={`${big ? 'btn' : 'btn btn-sm'} oc-new`} aria-label="Solicitar orden de compra" onClick={openCreate}>
      <span className="oc-new__long">Solicitar orden de compra</span>
      <span className="oc-new__short" aria-hidden>
        Solicitar OC
      </span>
    </button>
  );

  return (
    <div className="sx-stack oc-panel">
      <SectionHead title="Órdenes de compra" sub={<PayDaysNote state={win} />}>
        {/* Adam (12-12-2026): sin «Pedir anticipo» aparte; el anticipo se registra dentro de la orden. */}
        {editable && orders.length > 0 ? newButton(false) : null}
      </SectionHead>

      {creating && editable ? (
        <PoForm
          mode="create"
          initial={
            handoff
              ? {
                  ...emptyDraft(),
                  ...handoff,
                  lines: handoff.lines?.length
                    ? handoff.lines.map((l) => newLine({ concept: l.concept, qty: l.qty, unitPrice: l.unitPrice }))
                    : [newLine()],
                }
              : emptyDraft()
          }
          description={`Para ${event.name}. La pide ${currentUserName || 'tú'}, ${poDateShort(new Date().toISOString())}.`}
          eventId={event.id}
          busy={busy === 'create'}
          onCancel={() => setCreating(false)}
          onSubmit={createPo}
        />
      ) : null}

      {editingPo && editable ? (
        <PoForm
          key={`edit-${editingPo.id}`}
          mode="edit"
          initial={draftFromPo(editingPo)}
          description={`Solicitó ${editingPo.createdBy?.fullName || 'alguien del equipo'}${editingPo.createdAt ? `, ${dateLong(editingPo.createdAt)}` : ''}.`}
          busy={busy === editingPo.id}
          onCancel={() => setEditingId(null)}
          eventId={event.id}
          onSubmit={(d) => saveEdit(editingPo, d)}
        />
      ) : null}

      {!orders.length ? (
        <div className="surface oc-empty">
          <EmptyLite
            icon="$"
            title="Sin órdenes de compra"
            text={editable ? 'Pide aquí lo que el evento necesita comprar; dirección la autoriza y luego se paga.' : 'Cuando alguien pida una, aparecerá aquí.'}
          >
            {editable ? newButton(true) : null}
          </EmptyLite>
        </div>
      ) : null}

      {orders.length ? (
        <>
          <FigureStrip
            label="Dinero de las órdenes del evento"
            items={[
              {
                label: 'Por pagar',
                value: moneyKpi(stats.pay.amount),
                // Rótulo exacto: autorizadas sin pagar, con las adendas (son OC); igual que en Finanzas.
                sub: stats.pay.count
                  ? `${stats.pay.count} ${stats.pay.count === 1 ? 'autorizada' : 'autorizadas'} sin pagar${
                      payAdendum ? `, ${payAdendum === 1 ? 'incluye 1 adendum' : `incluye ${payAdendum} adendums`}` : ''
                    }${payNoProof ? ` · ${payNoProof} sin comprobante` : ''}`
                  : 'Nada autorizado pendiente',
              },
              {
                label: 'Por autorizar',
                value: moneyKpi(stats.auth.amount),
                sub: stats.auth.count ? `${stats.auth.count} ${stats.auth.count === 1 ? 'orden' : 'órdenes'}` : 'Ninguna',
              },
              {
                label: 'Pagado',
                value: moneyKpi(stats.paid.amount),
                sub: `${stats.paid.count} ${stats.paid.count === 1 ? 'orden' : 'órdenes'}`,
              },
            ]}
          />
          <Seg
            label="Secciones de órdenes de compra"
            value={section}
            options={poSectionOptions(stats)}
            onChange={(k) => {
              setSection(k);
              setStateFilter(null);
            }}
          />
          {chips.length > 1 || stateFilter ? (
            <PoStateChips chips={chips} value={stateFilter} onChange={setStateFilter} />
          ) : null}
          <div className="dtable-wrap oc-list">
            <table className={`dtable oc-table dtable--cards oc-table--event oc-table--${section}`}>
              <thead>
                <tr>
                  <th>Proveedor</th>
                  <th className="oc-hide-sm">Solicitud</th>
                  <th className="oc-hide-sm">Pago</th>
                  <th className="num">Total</th>
                  <th>Estado</th>
                  <th className="col-act">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <Fragment key={g.key}>
                    {g.label ? (
                      <tr className="grp-row oc-grp">
                        <td colSpan={6}>
                          <span className="grp-row__name">{g.label}</span>
                          <span className="grp-row__meta">
                            {g.list.length} · {moneyKpi(g.list.reduce((sum, po) => sum + Number(po.amount || 0), 0))}
                          </span>
                        </td>
                      </tr>
                    ) : null}
                    {g.list.map((po) => renderRow(po))}
                  </Fragment>
                ))}
                {!visible.length ? (
                  <tr>
                    <td colSpan={6} className="oc-empty-row">
                      {stateFilter ? 'Ninguna orden de esta sección está en ese estado.' : EMPTY_SECTION[section]}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
