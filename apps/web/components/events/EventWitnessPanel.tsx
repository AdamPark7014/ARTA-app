'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { askConfirm } from '@/components/ui/AskDialog';
import { EmptyLite, Pill, SectionHead, Seg } from '@/components/ui/Lite';
import { ErrorState } from '@/components/ui/LoadState';
import { LoadingBlock } from '@/components/ui/LoadingBlock';
import { Modal } from '@/components/ui/Modal';
import { FilePick } from '@/components/ui/UploadButton';
import { TaskMenu, type TaskMenuItem } from '@/components/tasks/TaskMenu';
import { api, userMessage } from '@/lib/api';
import { openPendingTab } from '@/lib/open-tab';

/** Medios del API (`TESTIGO_MEDIA`), en el orden en que se piensan. */
export const WITNESS_MEDIA = [
  ['ESPECTACULAR', 'Espectaculares'],
  ['PENDON', 'Pendones'],
  ['PRENSA', 'Prensa'],
  ['RADIO', 'Radio'],
  ['TV', 'Televisión'],
  ['REDES', 'Redes sociales'],
  ['WEB', 'Web'],
  ['OTRO', 'Otros'],
] as const;

const MEDIUM_LABEL: Record<string, string> = Object.fromEntries(WITNESS_MEDIA);

export type Witness = {
  id: string;
  medium: string;
  title: string;
  note?: string | null;
  link?: string | null;
  fileUrl?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  publishedAt?: string | null;
  isPublic?: boolean;
  createdAt: string;
  createdBy?: { id: string; fullName: string } | null;
};

const emptyForm = { title: '', medium: 'ESPECTACULAR', note: '', link: '', publishedAt: '', isPublic: false };

function dayLabel(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).replace('.', '');
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** Ícono de línea por medio, para las tarjetas sin foto. */
const MEDIUM_ICON: Record<string, string> = {
  ESPECTACULAR: 'M3 5h18v10H3zM8 15v5M16 15v5',
  PENDON: 'M7 3h10v14l-5-3-5 3z',
  PRENSA: 'M5 4h12v16H7a2 2 0 0 1-2-2zM17 8h2v10a2 2 0 0 1-2 2M8 8h6M8 12h6M8 16h4',
  RADIO: 'M4 9h16v11H4zM8 9l9-5M8 14.5h.01M14 13h3M14 16h3',
  TV: 'M3 6h18v12H3zM8 21h8',
  REDES: 'M8 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM21 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM21 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM7.5 11l9-4M7.5 13l9 4',
  WEB: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.7 2.5 15.3 0 18M12 3c-2.5 2.7-2.5 15.3 0 18',
  OTRO: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6',
};

function MediumIcon({ medium }: { medium: string }) {
  return (
    <span className="wt-card__icon" aria-hidden>
      <svg viewBox="0 0 24 24" width="20" height="20" focusable="false">
        <path
          d={MEDIUM_ICON[medium] ?? MEDIUM_ICON.OTRO}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

type Props = {
  eventId: string;
  closed: boolean;
  canEdit: boolean;
  flash: (text: string, variant?: 'success' | 'error' | 'info' | 'warn') => void;
  /**
   * En /testigos la pantalla ya lleva el título: el panel no lo repite y pone a la izquierda de
   * sus botones lo que la pantalla le pase (el selector de evento).
   */
  lead?: ReactNode;
};

/**
 * Testigos de publicidad (megapasada 16): la prueba de que cada anuncio salió. Los practicantes los van
 * subiendo y al final se arma un solo PDF por evento. Lo mandado al sitio cae como borrador en la galería
 * de Studio. Un mosaico de tinta con cuántos hay; las tarjetas son mosaicos con la foto a sangre.
 */
export function EventWitnessPanel({ eventId, closed, canEdit, flash, lead }: Props) {
  const [rows, setRows] = useState<Witness[] | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [filter, setFilter] = useState('all');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [making, setMaking] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Set<string>>(() => new Set());
  const editable = canEdit && !closed;
  const file = files[0] ?? null;

  const load = useCallback(async () => {
    try {
      setRows(await api<Witness[]>(`/testigos/event/${eventId}`));
      setLoadError(null);
    } catch (e) {
      // La falla se dice en su lugar: nunca «Sin testigos todavía», que haría volver a subirlos.
      setLoadError(e);
    }
  }, [eventId]);

  useEffect(() => {
    setRows(null);
    setLoadError(null);
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows ?? []) map.set(r.medium, (map.get(r.medium) ?? 0) + 1);
    return map;
  }, [rows]);

  const options = useMemo(
    () => [
      { key: 'all', label: 'Todos', count: rows?.length ?? 0 },
      ...WITNESS_MEDIA.filter(([k]) => counts.has(k)).map(([key, label]) => ({
        key: key as string,
        label,
        count: counts.get(key) ?? 0,
      })),
    ],
    [rows, counts],
  );

  const visible = (rows ?? []).filter((r) => filter === 'all' || r.medium === filter);
  const onSite = (rows ?? []).filter((r) => r.isPublic).length;
  const problem = !file && !form.link.trim() ? 'Sube una foto o archivo, o pega una liga' : '';

  function openForm() {
    setFormError('');
    setAdding(true);
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (problem || busy) return;
    setBusy(true);
    setFormError('');
    try {
      const fd = new FormData();
      if (file) fd.append('file', file);
      if (form.title.trim()) fd.append('title', form.title.trim());
      fd.append('medium', form.medium);
      if (form.note.trim()) fd.append('note', form.note.trim());
      if (form.link.trim()) fd.append('link', form.link.trim());
      if (form.publishedAt) fd.append('publishedAt', new Date(`${form.publishedAt}T12:00:00`).toISOString());
      if (form.isPublic) fd.append('isPublic', 'true');
      await api(`/testigos/event/${eventId}`, { method: 'POST', body: fd });
      setForm({ ...emptyForm, medium: form.medium });
      setFiles([]);
      setAdding(false);
      const total = (rows?.length ?? 0) + 1;
      flash(`Testigo agregado · ${plural(total, 'testigo', 'testigos')} en este evento`);
      await load();
    } catch (err) {
      // En la ventana, junto al botón: lo escrito sigue ahí para volver a intentar.
      setFormError(userMessage(err, 'agregar el testigo'));
    } finally {
      setBusy(false);
    }
  }

  async function togglePublic(row: Witness) {
    try {
      await api(`/testigos/${row.id}`, { method: 'PATCH', body: JSON.stringify({ isPublic: !row.isPublic }) });
      flash(row.isPublic ? 'Ya no se manda a la galería del sitio' : 'En la galería de Studio, listo para publicar');
      await load();
    } catch (err) {
      flash(userMessage(err, 'cambiarlo'), 'error');
    }
  }

  async function remove(row: Witness) {
    const ok = await askConfirm({
      title: `¿Eliminar el testigo «${row.title}»?`,
      body: 'Sale del PDF de testigos y de la galería del sitio.',
      confirmLabel: 'Eliminar testigo',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/testigos/${row.id}`, { method: 'DELETE' });
      flash('Testigo eliminado');
      await load();
    } catch (err) {
      flash(userMessage(err, 'eliminar el testigo'), 'error');
    }
  }

  async function makeFile() {
    setMaking(true);
    // Safari solo abre pestañas dentro del clic: se abre antes del primer `await`.
    const tab = openPendingTab('Armando el PDF de testigos…');
    try {
      const done = await api<{ url: string }>(`/testigos/event/${eventId}/pdf`, { method: 'POST', body: '{}' });
      tab.go(done.url);
      flash('PDF de testigos listo: se abrió en otra pestaña');
    } catch (err) {
      tab.close();
      flash(userMessage(err, 'generar el PDF de testigos'), 'error');
    } finally {
      setMaking(false);
    }
  }

  const actions = (
    <>
      {rows?.length ? (
        <button className="btn ghost btn-sm" type="button" disabled={making} aria-busy={making || undefined} onClick={() => void makeFile()}>
          {making ? 'Generando…' : 'Generar PDF de testigos'}
        </button>
      ) : null}
      {editable ? (
        <button className="btn btn-sm" type="button" onClick={openForm}>
          Agregar testigo
        </button>
      ) : null}
    </>
  );

  return (
    <div className="sx-stack wt-panel">
      {lead !== undefined ? (
        <div className="wt-bar">
          <div className="wt-bar__lead">{lead}</div>
          <div className="wt-bar__acts">{actions}</div>
        </div>
      ) : (
        <SectionHead title="Testigos de publicidad" sub="Foto o captura de cada anuncio publicado; al final se arma un solo PDF.">
          {actions}
        </SectionHead>
      )}

      <Modal
        open={adding && editable}
        title="Agregar testigo"
        description="La foto, la captura o la liga de un anuncio que ya salió."
        busy={busy}
        onClose={() => setAdding(false)}
        footer={
          <>
            <button className="btn ghost" type="button" disabled={busy} onClick={() => setAdding(false)}>
              Cancelar
            </button>
            <button className="btn" type="submit" form="wt-form" disabled={busy || !!problem} aria-busy={busy || undefined}>
              {busy ? 'Subiendo…' : 'Agregar'}
            </button>
          </>
        }
      >
        <form id="wt-form" className="fx wt-form" onSubmit={create}>
          <FilePick
            label="Foto o archivo"
            files={files}
            onChange={setFiles}
            accept="image/*,video/*,.pdf"
            hint="Foto del espectacular, captura de la publicación o PDF de la nota."
          />
          <label>
            Liga (redes, nota, video)
            <input
              type="url"
              value={form.link}
              onChange={(e) => setForm({ ...form, link: e.target.value })}
              placeholder="https://…"
              maxLength={500}
            />
          </label>
          <div className="wt-form__pair">
            <label>
              Medio
              <select value={form.medium} onChange={(e) => setForm({ ...form, medium: e.target.value })}>
                {WITNESS_MEDIA.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Fecha en que salió <span className="fx-hint">(opcional)</span>
              <input type="date" value={form.publishedAt} onChange={(e) => setForm({ ...form, publishedAt: e.target.value })} />
            </label>
          </div>
          <label>
            Título <span className="fx-hint">(opcional)</span>
            <input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Espectacular Vía Atlixcáyotl"
              maxLength={200}
            />
          </label>
          <label>
            Nota <span className="fx-hint">(opcional)</span>
            <input
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              placeholder="Proveedor, ubicación o lo que ayude a ubicarlo"
              maxLength={1000}
            />
          </label>
          <label className="wt-form__check">
            <input type="checkbox" checked={form.isPublic} onChange={(e) => setForm({ ...form, isPublic: e.target.checked })} />
            <span>Mandar la foto a la galería del sitio (queda como borrador en Studio)</span>
          </label>
          {problem ? <p className="wt-form__problem">{problem}</p> : null}
          {formError ? (
            <p className="fl-error" role="alert">
              {formError}
            </p>
          ) : null}
        </form>
      </Modal>

      {loadError ? (
        <ErrorState title="No pudimos cargar los testigos" error={loadError} onRetry={load} />
      ) : rows === null ? (
        <LoadingBlock shape="grid" rows={3} label="Cargando testigos…" />
      ) : !rows.length ? (
        <div className="surface">
          <EmptyLite
            icon="+"
            title="Sin testigos todavía"
            text={
              editable
                ? 'Sube la foto del espectacular o pega la liga de la publicación; al final se arma un solo PDF.'
                : 'Cuando el equipo suba las fotos de los anuncios, aparecerán aquí.'
            }
          >
            {editable ? (
              <button className="btn ghost" type="button" onClick={openForm}>
                Subir el primer testigo
              </button>
            ) : null}
          </EmptyLite>
        </div>
      ) : (
        <>
          <section className="wt-ink" aria-label="Testigos del evento">
            <p className="wt-ink__value">{rows.length}</p>
            <p className="wt-ink__label">{rows.length === 1 ? 'testigo en este evento' : 'testigos en este evento'}</p>
            <p className="wt-ink__sub">
              {plural(counts.size, 'medio', 'medios')} · {onSite ? `${onSite} en la galería de Studio, por publicar` : 'ninguno mandado al sitio'}
            </p>
          </section>
          {options.length > 2 ? <Seg options={options} value={filter} onChange={setFilter} label="Filtrar por medio" /> : null}
          <div className="wt-grid">
            {visible.map((row) => {
              const isImage = !!row.fileUrl && !!row.mimeType?.startsWith('image/') && !brokenImages.has(row.id);
              const menu: TaskMenuItem[] = [];
              if (editable) {
                if (row.fileUrl && row.mimeType?.startsWith('image/')) {
                  menu.push({
                    label: row.isPublic ? 'Ocultar del sitio' : 'Mandar al sitio',
                    onSelect: () => void togglePublic(row),
                  });
                }
                menu.push({ label: 'Eliminar testigo', danger: true, onSelect: () => void remove(row) });
              }
              return (
                <article key={row.id} className="wt-card">
                  {isImage ? (
                    <a className="wt-card__media" href={row.fileUrl!} target="_blank" rel="noreferrer" aria-label={`Ver la foto de ${row.title}`}>
                      {/* Fotos subidas por el equipo: tamaño libre y sin optimizador. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={row.fileUrl!}
                        alt=""
                        loading="lazy"
                        onError={() => setBrokenImages((prev) => new Set(prev).add(row.id))}
                      />
                    </a>
                  ) : null}
                  <div className="wt-card__body">
                    <div className="wt-card__head">
                      {!isImage ? <MediumIcon medium={row.medium} /> : null}
                      <div className="wt-card__copy">
                        <h4 className="wt-card__title">{row.title}</h4>
                        <p className="wt-card__meta">
                          {[filter === 'all' ? MEDIUM_LABEL[row.medium] ?? row.medium : null, dayLabel(row.publishedAt), row.createdBy?.fullName]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      {menu.length ? (
                        <span className="wt-card__more">
                          <TaskMenu items={menu} label={`Más acciones de ${row.title}`} />
                        </span>
                      ) : null}
                    </div>
                    {row.note ? <p className="wt-card__note">{row.note}</p> : null}
                    {row.isPublic || (row.fileUrl && !isImage) || row.link ? (
                      <div className="wt-card__foot">
                        {row.fileUrl && !isImage ? (
                          <a className="btn-quiet" href={row.fileUrl} target="_blank" rel="noreferrer">
                            {row.mimeType?.startsWith('image/') ? 'Abrir la foto' : row.fileName || 'Abrir archivo'}
                          </a>
                        ) : null}
                        {row.link ? (
                          <a className="btn-quiet" href={row.link} target="_blank" rel="noreferrer">
                            Abrir liga
                          </a>
                        ) : null}
                        {row.isPublic ? <Pill tone="ok">En Studio</Pill> : null}
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
