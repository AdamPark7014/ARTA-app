'use client';

import { askConfirm } from '@/components/ui/AskDialog';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { ErrorState, Skeleton, useLoad } from '@/components/ui/LoadState';
import { EmptyLite, Seg, Tile } from '@/components/ui/Lite';
import { FieldSearch, FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { UploadButton } from '@/components/ui/UploadButton';
import { api, userMessage } from '@/lib/api';
import { shortDateTime } from '@/lib/format';
import { useStickyState } from '@/lib/use-sticky-state';
import { useUser } from '@/lib/user-context';
import { TemplateSchemaEditor } from '@/components/checklists/TemplateSchemaEditor';
import type { SchemaSection } from '@/components/checklists/TemplateSchemaEditor';

type TemplateVersion = {
  id: string;
  version: number;
  note?: string | null;
  createdAt: string;
  editedBy?: { fullName: string } | null;
};

type Template = {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  /** Puede no venir en el detalle: un dato opcional ausente no tumba la pantalla. */
  entities?: string[] | null;
  active: boolean;
  version: number;
  excelTemplateUrl?: string | null;
  versions?: TemplateVersion[];
  schemaJson?: {
    sections?: Array<{
      id: string;
      title: string;
      items?: Array<{ id: string; label: string; type?: string; options?: string[] }>;
    }>;
  } | null;
};

type Scope = 'all' | 'active' | 'inactive';
type Notice = { text: ReactNode; variant: 'success' | 'error' | 'info' | 'warn' } | null;
type Preview = { id: string; edit: boolean; status: 'loading' | 'ok' | 'error'; error?: unknown; data?: Template };

const TYPE_LABEL: Record<string, string> = {
  check: 'Casilla',
  text: 'Texto',
  longtext: 'Texto largo',
  number: 'Número',
  date: 'Fecha',
  time: 'Hora',
  yesno: 'Sí / No',
  select: 'Opciones',
  table: 'Tabla',
  attachment: 'Adjunto',
  signature: 'Firma',
  paragraph: 'Texto fijo',
};

function entityLabel(entities: string[] | null | undefined = []) {
  const list = entities ?? [];
  const arta = !list.length || list.includes('ARTA');
  const aud = !list.length || list.includes('EXPLANADA');
  if (arta && aud) return 'Arta y Auditorio';
  if (aud) return 'solo Auditorio';
  return 'solo Arta';
}

function fieldCount(t: Template) {
  return (t.schemaJson?.sections || []).reduce((n, s) => n + (s.items?.length || 0), 0);
}

/** «7 campos, Arta y Auditorio, versión 3»: sin puntos medios, en una frase. */
function templateMeta(t: Template) {
  const n = fieldCount(t);
  return [
    t.excelTemplateUrl ? 'Hoja de Excel' : n ? `${n} ${n === 1 ? 'campo' : 'campos'}` : 'Sin campos todavía',
    entityLabel(t.entities),
    `versión ${t.version}`,
  ].join(', ');
}

function MoreIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden focusable="false">
      <path d="M5 12h.01M12 12h.01M19 12h.01" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export default function ChecklistsTemplatesPage() {
  const { entity, user } = useUser();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [restoring, setRestoring] = useState(false);
  const [q, setQ] = useState('');
  const [scope, setScope] = useStickyState<Scope>('templates.scope', 'all');
  const [busy, setBusy] = useState('');
  const previewRef = useRef<HTMLElement | null>(null);

  const canManage =
    !!user &&
    (user.roleKey === 'dir_general' ||
      user.roleKey === 'dir_adjunta' ||
      user.roleKey === 'super_admin' ||
      user.roleKey === 'gerente_arta' ||
      user.roleKey === 'dir_auditorio' ||
      user.permissions.includes('everything') ||
      user.permissions.includes('users.manage'));

  const entityName = entity === 'ARTA' ? 'Arta' : 'Auditorio';

  // Plantillas generales + las de la entidad activa (Arta o Auditorio); el API filtra.
  // Sin sesión resuelta la entidad aún es la de por defecto: se espera.
  const load = useLoad(
    async () => {
      const qs = new URLSearchParams({ entity });
      if (canManage) qs.set('all', '1');
      const list = await api<Template[]>(`/checklists/templates?${qs.toString()}`);
      return list.filter((t) => !t.entities?.length || t.entities.includes(entity));
    },
    [entity, canManage, user?.id],
    { enabled: !!user },
  );
  const templates = useMemo(() => load.data ?? [], [load.data]);
  const [local, setLocal] = useState<Template[] | null>(null);
  useEffect(() => setLocal(null), [load.data]);
  const rows = local ?? templates;

  const counts = {
    active: rows.filter((t) => t.active).length,
    inactive: rows.filter((t) => !t.active).length,
  };

  const filtered = useMemo(() => {
    let list = rows;
    if (scope === 'active') list = list.filter((t) => t.active);
    if (scope === 'inactive') list = list.filter((t) => !t.active);
    if (!q.trim()) return list;
    const n = q.toLowerCase();
    return list.filter(
      (t) =>
        t.name.toLowerCase().includes(n) ||
        t.key.toLowerCase().includes(n) ||
        (t.description || '').toLowerCase().includes(n),
    );
  }, [rows, q, scope]);

  async function openPreview(t: Pick<Template, 'id'>, edit = false) {
    setPreview({ id: t.id, edit: edit && canManage, status: 'loading' });
    // En el teléfono la ficha queda debajo de la lista: se lleva la vista hasta ella.
    requestAnimationFrame(() => {
      if (window.matchMedia?.('(max-width: 1100px)').matches) {
        previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    try {
      const full = await api<Template>(`/checklists/templates/${t.id}`);
      setPreview((p) => (p && p.id === t.id ? { ...p, status: 'ok', data: full } : p));
    } catch (e) {
      setPreview((p) => (p && p.id === t.id ? { ...p, status: 'error', error: e } : p));
    }
  }

  async function createBlank() {
    if (!canManage) return;
    setBusy('new');
    setNotice(null);
    try {
      const created = await api<Template>('/checklists/templates', {
        method: 'POST',
        body: JSON.stringify({ name: 'Plantilla sin título', schemaJson: { sections: [] } }),
      });
      await load.reload();
      await openPreview(created, true);
      setNotice({ text: 'Plantilla creada. Llénala y actívala para que salga en los eventos nuevos.', variant: 'success' });
    } catch (e) {
      setNotice({ text: userMessage(e, 'crear la plantilla'), variant: 'error' });
    } finally {
      setBusy('');
    }
  }

  async function importFile(file: File, kind: 'docx' | 'xlsx') {
    if (!canManage) return;
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const created = await api<Template>(`/checklists/templates/import-${kind}`, { method: 'POST', body: fd });
      await load.reload();
      await openPreview(created, kind === 'docx');
      setNotice({
        text:
          kind === 'docx'
            ? 'Plantilla importada del Word. Revisa los campos y guárdala.'
            : 'Plantilla de Excel importada. Se copiará a cada evento nuevo.',
        variant: 'success',
      });
    } catch (e) {
      setNotice({ text: userMessage(e, kind === 'docx' ? 'importar el Word' : 'importar el Excel'), variant: 'error' });
    }
  }

  async function replaceExcel(file: File) {
    const current = preview?.data;
    if (!canManage || !current) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      const updated = await api<Template>(`/checklists/templates/${current.id}/excel`, { method: 'POST', body: fd });
      setPreview((p) => (p ? { ...p, data: updated } : p));
      setNotice({ text: 'Excel reemplazado. Los eventos nuevos usarán este.', variant: 'success' });
    } catch (e) {
      setNotice({ text: userMessage(e, 'reemplazar el Excel'), variant: 'error' });
    }
  }

  async function toggleActive(t: Template) {
    if (!canManage) return;
    const next = !t.active;
    const snapshot = rows;
    // Optimista: activar una plantilla no justifica recargar el catálogo.
    setLocal(rows.map((x) => (x.id === t.id ? { ...x, active: next } : x)));
    setPreview((p) => (p?.data && p.id === t.id ? { ...p, data: { ...p.data, active: next } } : p));
    try {
      await api(`/checklists/templates/${t.id}`, { method: 'PATCH', body: JSON.stringify({ active: next }) });
      setNotice({
        text: next
          ? `«${t.name}» quedó activa: sale en los eventos nuevos.`
          : `«${t.name}» quedó inactiva: ya no sale en los eventos nuevos.`,
        variant: next ? 'success' : 'info',
      });
    } catch (e) {
      setLocal(snapshot);
      setPreview((p) => (p?.data && p.id === t.id ? { ...p, data: { ...p.data, active: t.active } } : p));
      setNotice({ text: userMessage(e, next ? 'activar la plantilla' : 'desactivar la plantilla'), variant: 'error' });
    }
  }

  async function restoreVersion(versionId: string) {
    const current = preview?.data;
    if (!current || !canManage) return;
    if (
      !(await askConfirm({
        title: '¿Restaurar esta versión?',
        body: 'Se guarda un respaldo de la actual. Solo cambia los eventos que se creen después.',
        confirmLabel: 'Restaurar',
      }))
    )
      return;
    setRestoring(true);
    try {
      const full = await api<Template>(`/checklists/templates/${current.id}/restore/${versionId}`, { method: 'POST' });
      setPreview({ id: full.id, edit: false, status: 'ok', data: full });
      setNotice({ text: 'Versión restaurada. Aplica a los eventos nuevos.', variant: 'success' });
      await load.reload();
    } catch (e) {
      setNotice({ text: userMessage(e, 'restaurar la versión'), variant: 'error' });
    } finally {
      setRestoring(false);
    }
  }

  const data = preview?.data;

  const imports = canManage ? (
    <>
      <UploadButton
        variant="quiet"
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onPick={async ([f]) => {
          if (f) await importFile(f, 'docx');
        }}
      >
        Importar Word
      </UploadButton>
      <UploadButton
        variant="quiet"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onPick={async ([f]) => {
          if (f) await importFile(f, 'xlsx');
        }}
      >
        Importar Excel
      </UploadButton>
    </>
  ) : null;

  return (
    <AppShell title="Plantillas">
      <div className="stack page-workspace tpl-page">
        <PageHeader
          title="Plantillas de formatos"
          description={`Cada plantilla se copia a los eventos nuevos de ${entityName} y el equipo la llena en pantalla.`}
        >
          {canManage ? (
            <>
              {imports}
              <button className="btn" type="button" disabled={busy === 'new'} aria-busy={busy === 'new' || undefined} onClick={createBlank}>
                {busy === 'new' ? 'Creando…' : 'Nueva plantilla'}
              </button>
            </>
          ) : null}
        </PageHeader>

        {load.status === 'loading' ? (
          <>
            <Skeleton shape="figs" count={2} label="Cargando plantillas" />
            <Skeleton shape="list" count={6} label="Cargando plantillas" />
          </>
        ) : load.status === 'error' ? (
          <ErrorState title="No pudimos cargar las plantillas" error={load.error} onRetry={load.reload} />
        ) : !rows.length ? (
          <section className="surface surface--pad tpl-tile">
            <EmptyLite
              icon="▤"
              title={`Aún no hay plantillas para ${entityName}`}
              text="Una plantilla se copia a cada evento nuevo para que el equipo la llene. Créala aquí o impórtala de un Word o un Excel."
            >
              {imports}
            </EmptyLite>
          </section>
        ) : (
          <>
            <div className="tiles tpl-tiles">
              <Tile
                label="Plantillas activas"
                value={counts.active}
                sub={`Se copian a cada evento nuevo de ${entityName}`}
              />
              <Tile
                label="Inactivas"
                value={counts.inactive}
                sub={counts.inactive ? 'No salen en los eventos nuevos' : 'Todas están en uso'}
              />
            </div>

            <div className={preview ? 'studio-split tpl-split' : 'tpl-split'}>
              <section className="surface tpl-tile tpl-listbox" aria-label="Plantillas">
                <div className="tpl-tools">
                  <FieldSearch value={q} onChange={setQ} placeholder="Buscar plantilla…" label="Buscar plantillas" />
                  <Seg
                    label="Filtrar plantillas"
                    value={scope}
                    onChange={setScope}
                    options={[
                      { key: 'all', label: 'Todas', count: rows.length },
                      { key: 'active', label: 'Activas', count: counts.active },
                      { key: 'inactive', label: 'Inactivas', count: counts.inactive },
                    ]}
                  />
                </div>
                {!filtered.length ? (
                  <EmptyLite
                    icon="≡"
                    title={q.trim() ? `Ninguna plantilla coincide con «${q.trim()}»` : 'No hay plantillas inactivas'}
                  >
                    <button
                      className="btn ghost"
                      type="button"
                      onClick={() => {
                        setQ('');
                        setScope('all');
                      }}
                    >
                      {q.trim() ? 'Quitar búsqueda' : 'Ver todas'}
                    </button>
                  </EmptyLite>
                ) : (
                  <ul className="tpl-list" role="list">
                    {filtered.map((t) => (
                      <li key={t.id} className={`tpl-row ${t.active ? '' : 'is-off'} ${preview?.id === t.id ? 'is-open' : ''}`}>
                        <button
                          type="button"
                          className="tpl-row__main"
                          aria-current={preview?.id === t.id ? 'true' : undefined}
                          onClick={() => void openPreview(t, false)}
                        >
                          <span className="tpl-row__name">{t.name}</span>
                          <span className="tpl-row__meta">{templateMeta(t)}</span>
                        </button>
                        {!t.active ? <span className="pill doc-pill tpl-row__state">Inactiva</span> : null}
                        {canManage ? (
                          <span className="tpl-row__acts">
                            {!t.excelTemplateUrl ? (
                              <button
                                className="btn ghost btn-sm tpl-row__edit"
                                type="button"
                                aria-label={`Editar ${t.name}`}
                                onClick={() => void openPreview(t, true)}
                              >
                                Editar
                              </button>
                            ) : null}
                            <details className="ev-more tpl-row__more">
                              <summary className="icon-btn" aria-label={`Más acciones de ${t.name}`}>
                                <MoreIcon />
                              </summary>
                              <div className="ev-more__menu">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.currentTarget.closest('details')?.removeAttribute('open');
                                    void toggleActive(t);
                                  }}
                                >
                                  {t.active ? 'Desactivar' : 'Activar'}
                                </button>
                              </div>
                            </details>
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {preview ? (
                <section className="surface tpl-tile tpl-preview-pane" ref={previewRef} aria-label="Plantilla abierta">
                  {preview.status === 'loading' ? (
                    <Skeleton shape="text" label="Abriendo la plantilla" />
                  ) : preview.status === 'error' || !data ? (
                    <ErrorState
                      title="No pudimos abrir la plantilla"
                      error={preview.error}
                      onRetry={() => openPreview({ id: preview.id }, preview.edit)}
                    >
                      <button className="btn-quiet" type="button" onClick={() => setPreview(null)}>
                        Cerrar
                      </button>
                    </ErrorState>
                  ) : (
                    <>
                      <div className="tpl-pv__head">
                        <div className="tpl-pv__copy">
                          <h2 className="tpl-pv__title">{data.name}</h2>
                          <p className="tpl-pv__meta">
                            {data.description ? `${data.description}. ` : ''}
                            {templateMeta(data)}
                            {data.active ? '' : '. Inactiva'}
                          </p>
                        </div>
                        <div className="tpl-pv__acts">
                          {canManage && !preview.edit && !data.excelTemplateUrl ? (
                            <button
                              className="btn ghost btn-sm"
                              type="button"
                              onClick={() => setPreview({ ...preview, edit: true })}
                            >
                              Editar
                            </button>
                          ) : null}
                          <button
                            className="icon-btn"
                            type="button"
                            aria-label="Cerrar la plantilla"
                            onClick={() => setPreview(null)}
                          >
                            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden focusable="false">
                              <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                            </svg>
                          </button>
                        </div>
                      </div>

                      {data.excelTemplateUrl ? (
                        <div className="tpl-pv__excel">
                          <p className="tpl-pv__text">
                            Es una hoja de Excel: se copia a cada evento como hoja editable en el panel y sale en PDF. No
                            tiene editor de campos.
                          </p>
                          <div className="tpl-pv__row">
                            <a className="btn-quiet" href={data.excelTemplateUrl} target="_blank" rel="noreferrer">
                              Descargar el Excel
                            </a>
                            {canManage ? (
                              <UploadButton
                                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                                onPick={async ([f]) => {
                                  if (f) await replaceExcel(f);
                                }}
                              >
                                Reemplazar el Excel
                              </UploadButton>
                            ) : null}
                          </div>
                        </div>
                      ) : preview.edit && canManage ? (
                        <TemplateSchemaEditor
                          key={`${data.id}-${data.version}`}
                          templateId={data.id}
                          initial={{
                            sections: (data.schemaJson?.sections || []).map((s) => ({
                              ...s,
                              items: s.items || [],
                            })) as SchemaSection[],
                          }}
                          onSaved={async () => {
                            try {
                              const full = await api<Template>(`/checklists/templates/${data.id}`);
                              setPreview((p) => (p ? { ...p, data: full } : p));
                            } catch {
                              /* lo guardado ya está; la ficha se refresca al volver a abrirla */
                            }
                            await load.reload();
                          }}
                        />
                      ) : (data.schemaJson?.sections || []).length ? (
                        <div className="tpl-pv__sections">
                          {(data.schemaJson?.sections || []).map((s) => (
                            <section key={s.id} className="tpl-pv__sec">
                              <h3 className="tpl-pv__sec-title">{s.title || 'Sin título'}</h3>
                              <ul className="tpl-pv__items" role="list">
                                {(s.items || []).map((it) => (
                                  <li key={it.id}>
                                    <span>{it.label || 'Sin etiqueta'}</span>
                                    <span className="tpl-pv__type">{TYPE_LABEL[it.type || 'check'] || 'Campo'}</span>
                                  </li>
                                ))}
                              </ul>
                            </section>
                          ))}
                        </div>
                      ) : (
                        <EmptyLite icon="✎" title="Esta plantilla aún no tiene campos" text="Ábrela en Editar para agregarlos." />
                      )}

                      {canManage && !preview.edit ? (
                        <section className="tpl-pv__sec">
                          <h3 className="tpl-pv__sec-title">Versiones anteriores</h3>
                          {(data.versions || []).length ? (
                            <ul className="fmt-versions" role="list">
                              {(data.versions || []).map((v) => (
                                <li key={v.id} className="fmt-versions__row">
                                  <span className="fmt-versions__main">
                                    <span className="fmt-versions__who">
                                      Versión {v.version}, {v.editedBy?.fullName || 'sin nombre'}
                                    </span>
                                    <span className="fmt-versions__meta">
                                      {shortDateTime(v.createdAt)}
                                      {v.note ? `, ${v.note}` : ''}
                                    </span>
                                  </span>
                                  <button
                                    className="btn-quiet"
                                    type="button"
                                    disabled={restoring}
                                    onClick={() => void restoreVersion(v.id)}
                                  >
                                    Restaurar
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="tpl-pv__text">Aún no hay versiones anteriores: aparecen al guardar cambios.</p>
                          )}
                        </section>
                      ) : null}
                    </>
                  )}
                </section>
              ) : null}
            </div>
          </>
        )}

        {notice ? (
          <FlashMessage variant={notice.variant} onDismiss={() => setNotice(null)}>
            {notice.text}
          </FlashMessage>
        ) : null}
      </div>
    </AppShell>
  );
}
