'use client';

import { askConfirm } from '@/components/ui/AskDialog';
import { FileViewer, PdfEditor, SheetEditor } from '@/components/files/lazy';
import { FormEvent, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell/AppShell';
import { FileGroup, FileItem, FileTile, fileDay, fileKindOf } from '@/components/files/FileList';
import { Menu as TaskMenu } from '@/components/ui/Menu';
import { EmptyLite, Pill } from '@/components/ui/Lite';
import { ErrorState } from '@/components/ui/LoadState';
import { LoadingBlock } from '@/components/ui/LoadingBlock';
import { Modal } from '@/components/ui/Modal';
import { UploadButton } from '@/components/ui/UploadButton';
import { FieldCheck, FieldSearch, FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { replaceFolderFile } from '@/lib/file-save';
import { api, ApiError, userMessage } from '@/lib/api';
import { useUser } from '@/lib/user-context';
import { userHasPermission } from '@/lib/access-matrix';
import { ALL_ROLES, isDirectionRole, roleLabel } from '@arta/rbac';

/**
 * Roles con los que se puede compartir una carpeta. Dirección y la administración de la
 * plataforma ven todas las carpetas, así que no se ofrecen como opción.
 */
const SHARE_ROLES: string[] = ALL_ROLES.filter((r) => !isDirectionRole(r));

function isSheet(name: string) {
  return /\.(xlsx?|csv)$/i.test(name);
}

function isPdf(name: string) {
  return /\.pdf$/i.test(name);
}

function isImage(name: string) {
  return /\.(png|jpe?g|gif|webp)$/i.test(name);
}

function plural(n: number, one: string, many: string) {
  return `${n.toLocaleString('es-MX')} ${n === 1 ? one : many}`;
}

type Folder = {
  id: string;
  name: string;
  description?: string | null;
  allowedRoles: string[];
  entity: string;
  _count?: { files: number };
};

type FolderDetail = Folder & {
  files: Array<{ id: string; fileName: string; url: string; createdAt: string }>;
};

function ChevronIcon() {
  return (
    <svg className="fd-row__chev" viewBox="0 0 24 24" width="16" height="16" aria-hidden focusable="false">
      <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Carpetas generales (megapasada 17): lo que no es de un solo evento (contratos marco, planos,
 * permisos, manuales). La lista de carpetas vive en un mosaico, con la tinta para cuánto hay
 * guardado; al abrir una, sus archivos en la misma lista de archivos que el evento.
 */
/** `useSearchParams` (el aviso que lleva a un día o a una carpeta) pide Suspense en el build. */
export default function FoldersPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Carpetas">
          <LoadingBlock rows={6} label="Cargando carpetas…" />
        </AppShell>
      }
    >
      <FoldersPageInner />
    </Suspense>
  );
}

function FoldersPageInner() {
  const { entity, user } = useUser();
  const [folders, setFolders] = useState<Folder[]>([]);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [active, setActive] = useState<FolderDetail | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [msg, setMsg] = useState<{ text: string; variant: 'success' | 'error' } | null>(null);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [openFileId, setOpenFileId] = useState<string | null>(null);
  const [editFileId, setEditFileId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  /**
   * Edición de la carpeta abierta: nombre, descripción y con qué roles se comparte.
   * `extraRoles`: los que ya traía la carpeta y no salen como casilla (dirección, roles retirados); se conservan al guardar.
   */
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    name: '',
    description: '',
    allowedRoles: [] as string[],
    extraRoles: [] as string[],
  });
  const [savingFolder, setSavingFolder] = useState(false);

  const canEdit = user ? userHasPermission(user.roleKey, user.permissions, ['folders.edit', 'everything']) : false;
  const entityName = entity === 'ARTA' ? 'de Arta' : 'del Auditorio';

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setFolders(await api<Folder[]>(`/folders?entity=${entity}`));
      setLoadError(null);
    } catch (e) {
      // La falla se dice en su lugar, con «Reintentar»; nunca se pinta como «no hay carpetas».
      setLoadError(e);
    } finally {
      setLoading(false);
    }
  }, [entity]);

  useEffect(() => {
    void load();
    setActive(null);
  }, [load]);

  // La carpeta abierta vive en la URL (`?folder=`): el aviso la abre directo, «atrás» regresa a la
  // lista y la liga se puede compartir.
  const router = useRouter();
  const focusFolder = useSearchParams()?.get('folder') ?? null;
  useEffect(() => {
    if (focusFolder) openFolder(focusFolder).catch(() => undefined);
    else setActive(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusFolder, entity]);
  const goFolder = (id: string | null) => router.push(id ? `/folders?folder=${encodeURIComponent(id)}` : '/folders');

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!n) return folders;
    return folders.filter((f) => f.name.toLowerCase().includes(n) || (f.description || '').toLowerCase().includes(n));
  }, [folders, q]);

  const totalFiles = useMemo(() => folders.reduce((sum, f) => sum + (f._count?.files ?? 0), 0), [folders]);
  const fullest = useMemo(
    () => folders.reduce<Folder | null>((top, f) => ((f._count?.files ?? 0) > (top?._count?.files ?? 0) ? f : top), null),
    [folders],
  );

  async function openFolder(id: string) {
    try {
      setActive(await api<FolderDetail>(`/folders/${id}`));
      setOpenFileId(null);
      setEditFileId(null);
      setEditing(false);
    } catch (e) {
      setMsg({ text: userMessage(e, 'abrir la carpeta'), variant: 'error' });
    }
  }

  function startEdit(folder: FolderDetail) {
    const current = folder.allowedRoles || [];
    setEditForm({
      name: folder.name,
      description: folder.description || '',
      allowedRoles: current.filter((r) => SHARE_ROLES.includes(r)),
      extraRoles: current.filter((r) => !SHARE_ROLES.includes(r)),
    });
    setFormError('');
    setEditing(true);
  }

  function toggleShareRole(role: string, on: boolean) {
    setEditForm((f) => ({
      ...f,
      allowedRoles: on ? [...f.allowedRoles.filter((r) => r !== role), role] : f.allowedRoles.filter((r) => r !== role),
    }));
  }

  /** `PATCH /folders/:id`: el servidor avisa a quien gana acceso con el cambio de roles. */
  async function saveFolder(e: FormEvent) {
    e.preventDefault();
    if (!active || !editForm.name.trim()) return;
    setSavingFolder(true);
    setFormError('');
    try {
      await api(`/folders/${active.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editForm.name.trim(),
          description: editForm.description.trim(),
          // Casillas + lo que ya traía y no se ofrece como casilla: no se pierde ningún rol al guardar.
          allowedRoles: Array.from(new Set([...editForm.extraRoles, ...editForm.allowedRoles])),
        }),
      });
      setMsg({ text: 'Carpeta actualizada', variant: 'success' });
      await openFolder(active.id);
      await load();
    } catch (err) {
      setFormError(userMessage(err, 'guardar la carpeta'));
    } finally {
      setSavingFolder(false);
    }
  }

  async function createFolder(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setFormError('');
    try {
      await api('/folders', {
        method: 'POST',
        body: JSON.stringify({ entity, name: name.trim(), description: description.trim() || undefined, allowedRoles: [] }),
      });
      setMsg({ text: `Carpeta «${name.trim()}» creada`, variant: 'success' });
      setName('');
      setDescription('');
      setCreating(false);
      await load();
    } catch (err) {
      setFormError(userMessage(err, 'crear la carpeta'));
    } finally {
      setBusy(false);
    }
  }

  async function uploadToFolder(file: File) {
    if (!active) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const uploaded = await api<{ url: string; fileName: string; mimeType?: string; sizeBytes?: number }>('/uploads', {
        method: 'POST',
        body: fd,
      });
      await api(`/folders/${active.id}/files`, {
        method: 'POST',
        body: JSON.stringify({
          fileName: uploaded.fileName || file.name,
          url: uploaded.url,
          mimeType: uploaded.mimeType,
          sizeBytes: uploaded.sizeBytes,
        }),
      });
      await openFolder(active.id);
      setMsg({ text: `«${file.name}» quedó en la carpeta`, variant: 'success' });
    } catch (e) {
      // El 403 del servidor llega como «Forbidden»: aquí se dice qué pasó.
      const text =
        e instanceof ApiError && e.status === 403
          ? 'No tienes permiso para subir archivos aquí. Pídeselo a dirección.'
          : userMessage(e, 'subir el archivo');
      setMsg({ text, variant: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function removeFile(fileId: string, fileName: string) {
    if (!active) return;
    const ok = await askConfirm({
      title: `¿Quitar «${fileName}» de la carpeta?`,
      body: 'Deja de verse aquí para todo el equipo.',
      confirmLabel: 'Quitar archivo',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/folders/${active.id}/files/${fileId}`, { method: 'DELETE' });
      await openFolder(active.id);
      setMsg({ text: `«${fileName}» se quitó de la carpeta`, variant: 'success' });
    } catch (e) {
      setMsg({ text: userMessage(e, 'quitar el archivo'), variant: 'error' });
    }
  }

  async function removeFolder(folder: Folder) {
    const ok = await askConfirm({
      title: `¿Eliminar la carpeta «${folder.name}»?`,
      body: 'Se borran también sus archivos.',
      confirmLabel: 'Eliminar carpeta',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/folders/${folder.id}`, { method: 'DELETE' });
      setActive(null);
      router.replace('/folders');
      setMsg({ text: `Carpeta «${folder.name}» eliminada`, variant: 'success' });
      await load();
    } catch (e) {
      setMsg({ text: userMessage(e, 'eliminar la carpeta'), variant: 'error' });
    }
  }

  const flash = msg ? (
    <FlashMessage variant={msg.variant} onDismiss={() => setMsg(null)}>
      {msg.text}
    </FlashMessage>
  ) : null;

  function openCreate() {
    setFormError('');
    setCreating(true);
  }

  const createModal = (
    <Modal
      open={creating}
      title="Nueva carpeta"
      size="sm"
      busy={busy}
      onClose={() => setCreating(false)}
      footer={
        <>
          <button className="btn ghost" type="button" onClick={() => setCreating(false)} disabled={busy}>
            Cancelar
          </button>
          <button className="btn" type="submit" form="fd-create" disabled={busy || !name.trim()} aria-busy={busy || undefined}>
            {busy ? 'Creando…' : 'Crear carpeta'}
          </button>
        </>
      }
    >
      <form id="fd-create" className="fx fd-form" onSubmit={createFolder}>
        <label>
          Nombre
          <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Ej.: Contratos marco 2026" />
        </label>
        <label>
          Descripción <span className="fx-hint">(opcional)</span>
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Qué se guarda aquí" />
        </label>
        <p className="fd-form__hint">La ve todo el equipo {entityName}, menos practicantes. Puedes limitarla después.</p>
        {formError ? (
          <p className="fl-error" role="alert">
            {formError}
          </p>
        ) : null}
      </form>
    </Modal>
  );

  if (active) {
    const editForms = (
      <Modal
        open={editing && canEdit}
        title="Editar carpeta"
        busy={savingFolder}
        onClose={() => setEditing(false)}
        footer={
          <>
            <button className="btn ghost" type="button" onClick={() => setEditing(false)} disabled={savingFolder}>
              Cancelar
            </button>
            <button className="btn" type="submit" form="fd-edit" disabled={savingFolder || !editForm.name.trim()}>
              {savingFolder ? 'Guardando…' : 'Guardar cambios'}
            </button>
          </>
        }
      >
        <form id="fd-edit" className="fx fd-form" onSubmit={saveFolder} aria-label="Editar carpeta">
          <label>
            Nombre
            <input value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} required />
          </label>
          <label>
            Descripción <span className="fx-hint">(opcional)</span>
            <input
              value={editForm.description}
              onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
            />
          </label>
          <div className="fx-field">
            <span>Compartir con</span>
            <p className="fd-form__hint">
              Sin roles marcados la ve todo el equipo de la entidad, menos practicantes. Dirección la ve siempre. A quien gane
              acceso le llega un aviso.
            </p>
            <div className="fd-roles" role="group" aria-label="Compartir con">
              {SHARE_ROLES.map((role) => (
                <FieldCheck
                  key={role}
                  checked={editForm.allowedRoles.includes(role)}
                  onChange={(on) => toggleShareRole(role, on)}
                  label={roleLabel(role)}
                />
              ))}
            </div>
          </div>
          {formError ? (
            <p className="fl-error" role="alert">
              {formError}
            </p>
          ) : null}
        </form>
      </Modal>
    );

    return (
      <AppShell title={active.name}>
        <div className="sx-stack page-workspace fd-page">
          <button className="btn-quiet fd-crumb back-link" type="button" onClick={() => goFolder(null)}>
            Carpetas
          </button>
          <PageHeader
            className="fd-head"
            title={active.name}
            description={[active.description, plural(active.files.length, 'archivo', 'archivos')].filter(Boolean).join(' · ')}
            below={
              active.allowedRoles?.length ? (
                <div className="fd-shared" role="group" aria-label="Compartida con">
                  <span className="t-muted t-small">Compartida con</span>
                  {active.allowedRoles.map((r) => (
                    <Pill key={r} tone="quiet">
                      {roleLabel(r)}
                    </Pill>
                  ))}
                </div>
              ) : null
            }
          >
            {canEdit ? (
              <>
                <TaskMenu
                  label="Más acciones de la carpeta"
                  items={[
                    { label: 'Editar carpeta', onSelect: () => startEdit(active) },
                    { label: 'Eliminar carpeta', danger: true, onSelect: () => void removeFolder(active) },
                  ]}
                />
                <UploadButton variant="primary" size="sm" busy={busy} onPick={([f]) => uploadToFolder(f)}>
                  Subir archivo
                </UploadButton>
              </>
            ) : null}
          </PageHeader>

          {flash}
          {editForms}

          {!active.files.length ? (
            <div className="surface">
              <EmptyLite
                icon="▤"
                title="Esta carpeta está vacía"
                text={canEdit ? 'Sube contratos, planos o lo que el equipo necesite tener a la mano.' : 'Cuando alguien suba archivos, aparecerán aquí.'}
              >
                {canEdit ? (
                  <UploadButton busy={busy} onPick={([f]) => uploadToFolder(f)}>
                    Subir el primer archivo
                  </UploadButton>
                ) : null}
              </EmptyLite>
            </div>
          ) : (
            <FileTile label={`Archivos de ${active.name}`}>
              <FileGroup>
                {active.files.map((file) => {
                  const viewing = openFileId === file.id;
                  const isEditing = editFileId === file.id;
                  const embeddable = isSheet(file.fileName) || isPdf(file.fileName) || isImage(file.fileName);
                  const editable = canEdit && (isSheet(file.fileName) || isPdf(file.fileName));
                  const inline = `/api/folders/files/${file.id}/inline`;
                  return (
                    <FileItem
                      key={file.id}
                      kind={fileKindOf(file.fileName)}
                      name={file.fileName}
                      meta={fileDay(file.createdAt)}
                      open={viewing || isEditing}
                      acts={
                        embeddable || editable
                          ? [
                              embeddable
                                ? {
                                    label: viewing ? 'Ocultar' : 'Ver',
                                    expanded: viewing,
                                    onClick: () => {
                                      setEditFileId(null);
                                      setOpenFileId(viewing ? null : file.id);
                                    },
                                  }
                                : null,
                              editable
                                ? {
                                    label: isEditing ? 'Cerrar' : 'Editar',
                                    expanded: isEditing,
                                    phone: isSheet(file.fileName),
                                    onClick: () => {
                                      setOpenFileId(null);
                                      setEditFileId(isEditing ? null : file.id);
                                    },
                                  }
                                : null,
                            ]
                          : undefined
                      }
                      onOpen={
                        embeddable
                          ? () => {
                              setEditFileId(null);
                              setOpenFileId(viewing ? null : file.id);
                            }
                          : undefined
                      }
                      menu={[
                        { label: 'Descargar', onSelect: () => window.open(file.url || inline, '_blank', 'noopener') },
                        ...(canEdit
                          ? [{ label: 'Quitar de la carpeta', danger: true, onSelect: () => void removeFile(file.id, file.fileName) }]
                          : []),
                      ]}
                    >
                      {viewing ? <FileViewer url={inline} fileName={file.fileName} /> : null}
                      {isEditing ? (
                        isSheet(file.fileName) ? (
                          <SheetEditor
                            key={file.id}
                            url={inline}
                            fileName={file.fileName}
                            canEdit={canEdit}
                            onSave={replaceFolderFile(file.id)}
                            onSaved={() => openFolder(active.id)}
                          />
                        ) : (
                          <PdfEditor
                            key={file.id}
                            url={inline}
                            fileName={file.fileName}
                            canEdit={canEdit}
                            onSave={replaceFolderFile(file.id)}
                            onSaved={() => openFolder(active.id)}
                          />
                        )
                      ) : null}
                    </FileItem>
                  );
                })}
              </FileGroup>
            </FileTile>
          )}
        </div>
      </AppShell>
    );
  }

  const empty = !loading && !loadError && !folders.length;

  return (
    <AppShell title="Carpetas">
      <div className="sx-stack page-workspace fd-page">
        <PageHeader title="Carpetas" description={`Carpetas generales ${entityName}`}>
          {folders.length > 6 ? (
            <FieldSearch value={q} onChange={setQ} placeholder="Buscar carpeta…" label="Buscar carpeta" maxWidth={220} />
          ) : null}
          {canEdit && !empty && !loadError ? (
            <button className="btn btn-sm" type="button" onClick={openCreate}>
              Crear carpeta
            </button>
          ) : null}
        </PageHeader>

        {flash}
        {createModal}

        {loading && !folders.length ? (
          <LoadingBlock rows={4} label="Cargando carpetas…" />
        ) : loadError ? (
          <ErrorState title="No pudimos cargar las carpetas" error={loadError} onRetry={load} />
        ) : empty ? (
          <div className="surface">
            <EmptyLite
              icon="▤"
              title="Aún no hay carpetas generales"
              text="Aquí se guardan los documentos de la entidad que no son de un solo evento: contratos marco, planos, permisos y manuales."
            >
              {canEdit ? (
                <button className="btn" type="button" onClick={openCreate}>
                  Crear carpeta
                </button>
              ) : null}
            </EmptyLite>
          </div>
        ) : (
          <div className="fd-top">
            <section className="fd-ink" aria-label="Lo guardado">
              <p className="fd-ink__label">Archivos guardados</p>
              <p className="fd-ink__value">{totalFiles.toLocaleString('es-MX')}</p>
              <p className="fd-ink__sub">
                En {plural(folders.length, 'carpeta', 'carpetas')}
                {fullest && (fullest._count?.files ?? 0) > 0 ? ` · la más llena: ${fullest.name}` : ''}
              </p>
            </section>
            {!filtered.length ? (
              <div className="surface">
                <EmptyLite icon="▤" title="Ninguna carpeta con ese nombre" text="Prueba con otra palabra o borra la búsqueda." />
              </div>
            ) : (
              <ul className="fd-list" aria-label="Carpetas">
                {filtered.map((f) => {
                  const n = f._count?.files ?? 0;
                  return (
                    <li key={f.id}>
                      <button type="button" className="fd-row" onClick={() => goFolder(f.id)}>
                        <span className="fd-row__main">
                          <span className="fd-row__name">{f.name}</span>
                          {f.description ? <span className="fd-row__desc">{f.description}</span> : null}
                        </span>
                        <span className="fd-row__count">{plural(n, 'archivo', 'archivos')}</span>
                        <ChevronIcon />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
