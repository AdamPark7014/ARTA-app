'use client';

import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { ErrorState, Skeleton, useLoad } from '@/components/ui/LoadState';
import { EmptyLite } from '@/components/ui/Lite';
import { api, userMessage } from '@/lib/api';

type TemplateRow = { id: string; key: string; name: string };

type Props = {
  open: boolean;
  eventId: string;
  entity: string;
  /** Formatos que el evento ya tiene: su plantilla sale marcada y apagada. */
  existing: Array<{ title: string; template?: { key?: string | null; name?: string | null } | null }>;
  onClose: () => void;
  /** Se agregaron `count` formatos (ya en el evento). */
  onAdded: (count: number) => void | Promise<void>;
};

const plural = (n: number) => (n === 1 ? '1 formato' : `${n} formatos`);

/**
 * Agregar formatos al evento de un jalón: todas las plantillas de la entidad en
 * casillas, las que ya están en el evento marcadas y apagadas, «Seleccionar todas»
 * y un solo botón «Agregar N formatos». Antes era un formato por viaje.
 */
export function FormatAddModal({ open, eventId, entity, existing, onClose, onAdded }: Props) {
  const templates = useLoad(
    // Plantillas generales + las de la entidad del evento (Arta o Auditorio).
    () => api<TemplateRow[]>(`/checklists/templates?entity=${encodeURIComponent(entity)}`),
    [entity, open],
    { enabled: open },
  );
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setPicked(new Set());
      setError('');
    }
  }, [open]);

  // La clave CUSTOM la comparten las plantillas hechas a mano: esas se reconocen por nombre.
  const isUsed = useMemo(() => {
    const keys = new Set(existing.map((c) => c.template?.key).filter((k): k is string => !!k && k !== 'CUSTOM'));
    const names = new Set(existing.flatMap((c) => [c.title, c.template?.name ?? '']).map((n) => n.trim().toLowerCase()));
    return (t: TemplateRow) => (t.key !== 'CUSTOM' && keys.has(t.key)) || names.has(t.name.trim().toLowerCase());
  }, [existing]);
  const rows = templates.data ?? [];
  const available = rows.filter((t) => !isUsed(t));
  const allOn = available.length > 0 && available.every((t) => picked.has(t.id));

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submit() {
    if (!picked.size || busy) return;
    setBusy(true);
    setError('');
    const queue = available.filter((t) => picked.has(t.id));
    let added = 0;
    try {
      for (const t of queue) {
        await api(`/checklists/event/${eventId}/from-template`, {
          method: 'POST',
          body: JSON.stringify({ templateId: t.id }),
        });
        added += 1;
        setPicked((prev) => {
          const next = new Set(prev);
          next.delete(t.id);
          return next;
        });
      }
      await onAdded(added);
    } catch (e) {
      const failed = queue[added];
      setError(
        `${added ? `Se agregaron ${plural(added)}. ` : ''}No se pudo agregar «${failed?.name ?? 'el formato'}»: ${userMessage(e)}`,
      );
      if (added) await onAdded(added);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      title="Agregar formatos"
      description="Elige los formatos que el equipo debe llenar para este evento."
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button className="btn ghost" type="button" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button
            className="btn"
            type="button"
            disabled={!picked.size || busy}
            aria-busy={busy || undefined}
            onClick={() => void submit()}
          >
            {busy ? 'Agregando…' : picked.size ? `Agregar ${plural(picked.size)}` : 'Agregar formatos'}
          </button>
        </>
      }
    >
      {templates.status === 'loading' ? (
        <Skeleton shape="list" count={5} label="Cargando plantillas" />
      ) : templates.status === 'error' ? (
        <ErrorState title="No pudimos cargar las plantillas" error={templates.error} onRetry={templates.reload} />
      ) : !rows.length ? (
        <EmptyLite
          icon="▤"
          title="No hay plantillas para esta entidad"
          text="Dirección las da de alta en Plantillas de formatos."
        />
      ) : (
        <div className="fmt-pick">
          {available.length > 1 ? (
            <label className="fmt-pick__row fmt-pick__row--all">
              <input
                type="checkbox"
                checked={allOn}
                onChange={() => setPicked(allOn ? new Set() : new Set(available.map((t) => t.id)))}
              />
              <span className="fmt-pick__name">Seleccionar todas ({available.length})</span>
            </label>
          ) : null}
          <ul className="fmt-pick__list" role="list">
            {rows.map((t) => {
              const inEvent = isUsed(t);
              return (
                <li key={t.id}>
                  <label className={`fmt-pick__row ${inEvent ? 'is-used' : ''}`}>
                    <input
                      type="checkbox"
                      checked={inEvent || picked.has(t.id)}
                      disabled={inEvent || busy}
                      onChange={() => toggle(t.id)}
                    />
                    <span className="fmt-pick__name">{t.name}</span>
                    {inEvent ? <span className="fmt-pick__note">Ya está en el evento</span> : null}
                  </label>
                </li>
              );
            })}
          </ul>
          {!available.length ? <p className="fmt-pick__done">Este evento ya tiene todos los formatos.</p> : null}
        </div>
      )}
      {error ? (
        <p className="fx-problem" role="alert">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}
