'use client';

import { useMemo, useState } from 'react';
import { userMessage } from '@/lib/api';
import { shortDate } from '@/lib/format';
import { EmptyLite } from '@/components/ui/Lite';
import { DOC_STATUS_LABEL } from '@/components/ui/DocStatusControl';
import type { Checklist } from './event-detail.types';

/** Grupo del formato para filtrar la lista: falta trabajo, por autorizar o listo. */
export type ChecklistBucket = 'todo' | 'review' | 'ready';

export function checklistBucket(c: Checklist, eventDone = false): ChecklistBucket {
  if (c.status === 'SEALED' || c.status === 'APPROVED' || c.authorizedAt) return 'ready';
  if (c.status === 'REVIEW' || c.deliveredAt) return 'review';
  // Evento cerrado o pasado: ya no queda nada «por completar» (Adam, 07-11-2026).
  return eventDone ? 'ready' : 'todo';
}

/**
 * Una sola etiqueta por formato: el estado que importa ahora mismo. Mismos nombres
 * que la píldora del formato abierto (`DOC_STATUS_LABEL`): se entrega, se autoriza, se sella.
 */
export function checklistState(c: Checklist): { label: string; tone: string } {
  if (c.status === 'SEALED') return { label: DOC_STATUS_LABEL.SEALED, tone: 'paid' };
  if (c.status === 'APPROVED' || c.authorizedAt) return { label: DOC_STATUS_LABEL.APPROVED, tone: 'ok' };
  if (c.status === 'REVIEW' || c.deliveredAt) return { label: DOC_STATUS_LABEL.REVIEW, tone: 'review' };
  if (c.progressPct >= 100) return { label: 'Completo', tone: 'info' };
  if (c.progressPct > 0) return { label: 'En llenado', tone: 'draft' };
  return { label: 'Sin empezar', tone: 'draft' };
}

export type AssignPerson = { id: string; fullName: string };
export type AssignPatch = { ownerId?: string | null; dueAt?: string | null };

type Props = {
  checklists: Checklist[];
  activeId?: string | null;
  onSelect: (c: Checklist) => void;
  compact?: boolean;
  /** Con esto cada formato enseña su responsable y deja cambiarlo (quien dirige el evento). */
  assign?: { people: AssignPerson[]; onAssign: (c: Checklist, patch: AssignPatch) => Promise<void> };
  /** Autorizar desde la lista un formato entregado, si quien mira puede. */
  authorize?: { can: (c: Checklist) => boolean; onAuthorize: (c: Checklist) => Promise<void> };
  /** Evento cerrado o pasado: nada queda por llenar. */
  eventDone?: boolean;
};

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** «vence 4 dic», «vence hoy», «venció 2 dic»: solo importa mientras el formato no esté listo. */
export function dueLabel(c: Pick<Checklist, 'dueAt'>): { text: string; late: boolean } | null {
  if (!c.dueAt) return null;
  const d = new Date(c.dueAt);
  if (Number.isNaN(d.getTime())) return null;
  const day = new Date(d);
  day.setHours(0, 0, 0, 0);
  const diff = Math.round((day.getTime() - startOfToday()) / 86400000);
  if (diff === 0) return { text: 'vence hoy', late: false };
  if (diff === 1) return { text: 'vence mañana', late: false };
  return { text: `${diff < 0 ? 'venció' : 'vence'} ${shortDate(c.dueAt)}`, late: diff < 0 };
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

const firstName = (name?: string | null) => (name || '').trim().split(/\s+/)[0] || '';

/** `2026-12-04` para `<input type="date">`, en hora local. */
export function dateInputValue(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Una fecha del `<input type="date">` a las 18:00 locales: «vence el 4» no se vuelve el 3 por la zona horaria. */
export function dueFromInput(value: string): string | null {
  return value ? new Date(`${value}T18:00:00`).toISOString() : null;
}

/** La línea de contexto de un formato entregado o listo: quién y cuándo, en una frase. */
function doneLine(c: Checklist, bucket: ChecklistBucket): string {
  if (bucket === 'review') {
    const who = firstName(c.deliveredBy?.fullName || c.deliveredSignature?.signerName || c.lastEditedBy?.fullName);
    const when = shortDate(c.deliveredAt || c.submittedAt || c.lastEditedAt);
    return ['Entregado', who ? `por ${who}` : '', when ? `el ${when}` : ''].filter(Boolean).join(' ');
  }
  if (c.status === 'SEALED') {
    const who = firstName(c.sealedBy?.fullName);
    const when = shortDate(c.sealedAt);
    return ['Sellado', who ? `por ${who}` : '', when ? `el ${when}` : ''].filter(Boolean).join(' ');
  }
  if (c.status === 'APPROVED' || c.authorizedAt) {
    const who = firstName(c.authorizedBy?.fullName || c.authorizedSignature?.signerName);
    const when = shortDate(c.authorizedAt || c.approvedAt);
    return ['Autorizado', who ? `por ${who}` : '', when ? `el ${when}` : ''].filter(Boolean).join(' ');
  }
  const editor = firstName(c.lastEditedBy?.fullName);
  return editor ? `Lo editó ${editor}${c.lastEditedAt ? ` el ${shortDate(c.lastEditedAt)}` : ''}` : '';
}

/**
 * Lista de formatos del evento: un renglón plano de 64 px por formato dentro del
 * mosaico (nombre, a quién le toca y para cuándo; avance y estado a la derecha).
 * El renglón entero abre el formato; asignar y autorizar son botones aparte.
 */
export function ChecklistPicker({ checklists, activeId, onSelect, compact, assign, authorize, eventDone = false }: Props) {
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function save(c: Checklist, patch: AssignPatch) {
    if (!assign) return;
    setBusy(c.id);
    setError('');
    try {
      await assign.onAssign(c, patch);
    } catch (e) {
      setError(userMessage(e, 'guardar el responsable'));
    } finally {
      setBusy(null);
    }
  }

  async function approve(c: Checklist) {
    if (!authorize) return;
    setBusy(c.id);
    setError('');
    try {
      await authorize.onAuthorize(c);
    } catch (e) {
      setError(userMessage(e, 'autorizar el formato'));
    } finally {
      setBusy(null);
    }
  }

  const sorted = useMemo(() => {
    const list = [...checklists];
    list.sort((a, b) => a.progressPct - b.progressPct || a.title.localeCompare(b.title, 'es'));
    return list;
  }, [checklists]);

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!n) return sorted;
    return sorted.filter(
      (c) => c.title.toLowerCase().includes(n) || (c.template?.key || '').toLowerCase().includes(n),
    );
  }, [sorted, q]);

  if (!checklists.length) {
    return <EmptyLite icon="✓" title="Sin formatos" text={compact ? undefined : 'No hay formatos en este grupo.'} />;
  }

  return (
    <div className={`fmt-picker ${compact ? 'fmt-picker--compact' : ''}`}>
      {!compact && checklists.length > 8 ? (
        <input
          className="hub-search"
          type="search"
          placeholder="Buscar formato…"
          aria-label="Buscar formato"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      ) : null}

      {error ? (
        <p className="fx-problem fmt-picker__error" role="alert">
          {error}
        </p>
      ) : null}

      <ul className="fmt-list" role="list">
        {filtered.map((c) => {
          const state = checklistState(c);
          const bucket = checklistBucket(c, eventDone);
          const active = activeId === c.id;
          const pct = Math.max(0, Math.min(100, Math.round(c.progressPct || 0)));
          const due = bucket === 'todo' ? dueLabel(c) : null;
          const open = editing === c.id;
          const canAuth = bucket === 'review' && !!authorize?.can(c);
          const meta =
            bucket === 'todo' ? (
              <>
                {c.owner ? (
                  <span className="fmt-owner__who">
                    <span className="fmt-owner__face" aria-hidden>
                      {initials(c.owner.fullName)}
                    </span>
                    <span className="fmt-owner__name">{c.owner.fullName}</span>
                  </span>
                ) : (
                  <span className="fmt-owner__who fmt-owner__who--none">Sin responsable</span>
                )}
                {due ? <span className={`fmt-owner__due ${due.late ? 'is-late' : ''}`}>{due.text}</span> : null}
              </>
            ) : (
              <span className="fmt-owner__who">{doneLine(c, bucket)}</span>
            );
          return (
            <li
              key={c.id}
              className={`fmt-item ${due?.late ? 'is-late' : ''} ${active ? 'is-active' : ''} ${open ? 'is-open' : ''}`}
            >
              <button
                type="button"
                className="fmt-row"
                aria-current={active ? 'true' : undefined}
                onClick={() => onSelect(c)}
              >
                <span className="fmt-row__main">
                  <span className="fmt-row__name">{c.title}</span>
                  {!compact ? <span className="fmt-row__meta fmt-owner">{meta}</span> : null}
                </span>
                <span className="fmt-row__progress">
                  <span className={`hub-bar ${pct >= 100 ? 'is-done' : ''}`} aria-hidden>
                    <span style={{ width: `${pct}%` }} />
                  </span>
                  <span className="fmt-row__pct">
                    {pct}%<span className="sr-only"> completo</span>
                  </span>
                </span>
                <span className={`fmt-state fmt-state--${state.tone}`}>{state.label}</span>
              </button>
              {!compact ? (
                <span className="fmt-item__acts">
                  {canAuth ? (
                    <button
                      type="button"
                      className="btn ghost btn-sm"
                      disabled={busy === c.id}
                      aria-busy={busy === c.id || undefined}
                      aria-label={`Autorizar ${c.title}`}
                      onClick={() => void approve(c)}
                    >
                      {busy === c.id ? 'Autorizando…' : 'Autorizar'}
                    </button>
                  ) : null}
                  {assign && bucket === 'todo' ? (
                    <button
                      type="button"
                      className="btn-quiet fmt-owner__edit"
                      aria-expanded={open}
                      aria-label={`${c.owner ? 'Cambiar' : 'Asignar'} responsable de ${c.title}`}
                      onClick={() => {
                        setError('');
                        setEditing(open ? null : c.id);
                      }}
                    >
                      {open ? 'Listo' : c.owner ? 'Cambiar' : 'Asignar'}
                    </button>
                  ) : null}
                </span>
              ) : null}
              {open && assign ? (
                <div className="fmt-assign">
                  <label>
                    <span>Responsable</span>
                    <select
                      value={c.ownerId ?? c.owner?.id ?? ''}
                      disabled={busy === c.id}
                      onChange={(e) => void save(c, { ownerId: e.target.value || null })}
                    >
                      <option value="">Sin responsable</option>
                      {assign.people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.fullName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Fecha límite</span>
                    <input
                      type="date"
                      value={dateInputValue(c.dueAt)}
                      disabled={busy === c.id}
                      onChange={(e) => void save(c, { dueAt: dueFromInput(e.target.value) })}
                    />
                  </label>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      {!filtered.length ? (
        <EmptyLite icon="≡" title={`Ningún formato coincide con «${q}»`}>
          <button className="btn ghost" type="button" onClick={() => setQ('')}>
            Quitar búsqueda
          </button>
        </EmptyLite>
      ) : null}
    </div>
  );
}
