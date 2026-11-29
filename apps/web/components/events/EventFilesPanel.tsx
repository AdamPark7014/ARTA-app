'use client';

import { DocEditor, FileViewer, PdfEditor, SheetEditor } from '@/components/files/lazy';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
// Solo el tipo: no arrastra el módulo al bundle.
import type { EventDocumentRow } from '@/components/files/DocEditor';
import { FileGroup, FileItem, FileTile, fileDay, fileKindOf } from '@/components/files/FileList';
import { TaskMenu } from '@/components/tasks/TaskMenu';
import { pdfToBlocks } from '@/lib/pdf-to-blocks';
import { patchEventFileCells, replaceEventFile } from '@/lib/file-save';
import { CAMPAIGN_FILE_MODULE, CHECKLIST_FILE_MODULE, FINANCE_FILE_MODULE } from '@/lib/file-modules';
import { EmptyLite, SectionHead } from '@/components/ui/Lite';
import { ErrorState } from '@/components/ui/LoadState';
import { UploadButton } from '@/components/ui/UploadButton';
import { api, userMessage } from '@/lib/api';
import type { EventDetail } from '@/components/events/event-detail.types';

type EventFile = EventDetail['files'][0];

type EventFilesPanelProps = {
  eventId: string;
  closed: boolean;
  files: EventFile[];
  /** Para etiquetar adjuntos de checklist con el nombre del formato. */
  checklists?: Array<{ id: string; title: string }>;
  previewFile: EventFile | null;
  setPreviewFile: (file: EventFile | null) => void;
  onUpload: (file: File) => Promise<void>;
  onDeleteFile: (fileId: string) => Promise<void>;
  onFilesChanged: () => void | Promise<void>;
};

type SectionKey = 'finance' | 'campaign' | 'checklist' | 'sponsors' | 'oc' | 'general';

/** Orden de los grupos: lo que más se abre primero. */
const SECTION_LABEL: Record<SectionKey, string> = {
  finance: 'Corrida',
  campaign: 'Campaña',
  checklist: 'Formatos',
  sponsors: 'Convenios',
  oc: 'Órdenes de compra',
  general: 'Generales',
};

function isSheet(f: EventFile) {
  return f.kind === 'excel' || /\.(xlsx?|csv)$/i.test(f.fileName);
}

function isPdf(f: EventFile) {
  return f.kind === 'pdf' || /\.pdf$/i.test(f.fileName);
}

function sectionOf(f: EventFile): SectionKey {
  if (f.module === CAMPAIGN_FILE_MODULE) return 'campaign';
  if (f.module === FINANCE_FILE_MODULE) return 'finance';
  if (f.module === CHECKLIST_FILE_MODULE || f.checklistId) return 'checklist';
  if (f.module === 'oc' || f.kind === 'proof') return 'oc';
  if (f.module === 'sponsors') return 'sponsors';
  return 'general';
}

const DOCX_ACCEPT = '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/**
 * Documentos del evento (megapasada 16).
 *
 * Una sola lista en un mosaico, agrupada por sección («Escritos», «Corrida», «Campaña»…).
 * Cada renglón enseña a lo más «Ver» y la edición; convertir, descargar y mandar a la
 * papelera viven en «⋯». El visor o el editor se abre debajo del renglón. Un solo botón
 * principal («Subir archivo»); escribir o importar un documento, en «⋯» junto a él.
 */
export function EventFilesPanel({
  eventId,
  closed,
  files,
  checklists = [],
  previewFile,
  setPreviewFile,
  onUpload,
  onDeleteFile,
  onFilesChanged,
}: EventFilesPanelProps) {
  const [editing, setEditing] = useState<EventFile | null>(null);
  const [docs, setDocs] = useState<EventDocumentRow[]>([]);
  const [docsError, setDocsError] = useState<unknown>(null);
  const [openDoc, setOpenDoc] = useState<EventDocumentRow | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const docxRef = useRef<HTMLInputElement | null>(null);

  const canEdit = !closed;
  const checklistTitle = useMemo(() => {
    const map = new Map(checklists.map((c) => [c.id, c.title]));
    return (id?: string | null) => (id ? map.get(id) : undefined);
  }, [checklists]);

  const groups = useMemo(() => {
    const acc = new Map<SectionKey, EventFile[]>();
    for (const f of files) {
      const k = sectionOf(f);
      acc.set(k, [...(acc.get(k) ?? []), f]);
    }
    return (Object.keys(SECTION_LABEL) as SectionKey[])
      .filter((k) => acc.get(k)?.length)
      .map((k) => ({ key: k, label: SECTION_LABEL[k], files: acc.get(k)! }));
  }, [files]);

  // La falla de los escritos no se esconde como lista vacía: se dice en una línea y se reintenta.
  const loadDocs = useCallback(async () => {
    try {
      setDocs(await api<EventDocumentRow[]>(`/documents/event/${eventId}`));
      setDocsError(null);
    } catch (e) {
      setDocsError(e);
    }
  }, [eventId]);

  useEffect(() => {
    void loadDocs();
  }, [loadDocs]);

  // El aviso de un documento (`?doc=`) o de un archivo (`?file=`) lo abre aquí, a la vista.
  const params = useSearchParams();
  const focusDoc = params?.get('doc') ?? null;
  const focusFile = params?.get('file') ?? null;
  useEffect(() => {
    if (!focusDoc) return;
    const doc = docs.find((d) => d.id === focusDoc);
    if (!doc) return;
    setOpenDoc(doc);
    const t = window.setTimeout(() => document.getElementById(`doc-${doc.id}`)?.scrollIntoView({ block: 'center' }), 80);
    return () => window.clearTimeout(t);
  }, [focusDoc, docs]);
  useEffect(() => {
    if (!focusFile) return;
    const file = files.find((f) => f.id === focusFile);
    if (!file) return;
    setPreviewFile(file);
    const t = window.setTimeout(() => document.getElementById(`file-${file.id}`)?.scrollIntoView({ block: 'center' }), 80);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusFile, files]);

  async function importDocx(file: File) {
    setBusy('docx');
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('eventId', eventId);
      fd.append('module', 'general');
      fd.append('title', file.name.replace(/\.docx$/i, ''));
      const doc = await api<EventDocumentRow>('/documents/import-docx', { method: 'POST', body: fd });
      setDocs((prev) => [doc, ...prev]);
      setOpenDoc(doc);
    } catch (e) {
      setError(userMessage(e, 'importar el Word'));
    } finally {
      setBusy('');
    }
  }

  async function createDoc() {
    setBusy('doc');
    setError('');
    try {
      const doc = await api<EventDocumentRow>('/documents', {
        method: 'POST',
        body: JSON.stringify({ eventId, title: 'Documento sin título' }),
      });
      setDocs((prev) => [doc, ...prev]);
      setOpenDoc(doc);
    } catch (e) {
      setError(userMessage(e, 'crear el documento'));
    } finally {
      setBusy('');
    }
  }

  async function pdfToDoc(file: EventFile) {
    setBusy(file.id);
    setError('');
    try {
      const blocks = await pdfToBlocks(file.url);
      if (
        !blocks.some(
          (b: any) =>
            (b?.type === 'table' && Array.isArray((b as any).rows) && (b as any).rows.flat().some((s: any) => String(s || '').trim())) ||
            (typeof (b as any)?.text === 'string' && (b as any).text.trim()),
        )
      ) {
        setError(`«${file.fileName}» no trae texto seleccionable (parece escaneado). Súbelo como Word o escríbelo como documento.`);
        return;
      }
      const doc = await api<EventDocumentRow>('/documents', {
        method: 'POST',
        body: JSON.stringify({
          eventId,
          title: file.fileName.replace(/\.pdf$/i, ''),
          module: file.module || undefined,
          sourceFileId: file.id,
          blocks,
        }),
      });
      setDocs((prev) => [doc, ...prev]);
      setOpenDoc(doc);
      setEditing(null);
      setPreviewFile(null);
    } catch (e) {
      setError(userMessage(e, 'convertir el PDF'));
    } finally {
      setBusy('');
    }
  }

  const total = docs.length + files.length;
  const nothing = !total && !docsError;

  return (
    <div className="sx-stack fl-panel">
      <SectionHead
        title="Documentos"
        sub={total ? `${total} ${total === 1 ? 'documento' : 'documentos'}` : undefined}
      >
        {canEdit ? (
          <>
            <TaskMenu
              label="Más formas de agregar"
              items={[
                { label: 'Escribir documento', onSelect: () => void createDoc() },
                { label: 'Importar Word', onSelect: () => docxRef.current?.click() },
              ]}
            />
            {/* El Word se elige desde «⋯»; el campo vive aquí, oculto. */}
            <label className="fl-hidden-input" aria-hidden>
              Importar Word
              <input
                ref={docxRef}
                type="file"
                hidden
                tabIndex={-1}
                accept={DOCX_ACCEPT}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void importDocx(f);
                }}
              />
            </label>
            <UploadButton variant="primary" size="sm" accept=".pdf,.xlsx,.xls,.csv,image/*" onPick={([f]) => onUpload(f)}>
              Subir archivo
            </UploadButton>
          </>
        ) : null}
      </SectionHead>

      {busy === 'doc' || busy === 'docx' ? (
        <p className="fl-status" role="status">
          {busy === 'doc' ? 'Creando el documento…' : 'Importando el Word…'}
        </p>
      ) : null}

      {error ? (
        <p className="fl-error" role="alert">
          {error}
        </p>
      ) : null}

      {nothing ? (
        <div className="surface">
          <EmptyLite
            icon="▤"
            title="Aún no hay documentos del evento"
            text={
              canEdit
                ? 'Aquí viven la corrida, la campaña, los contratos y las actas. Sube el primero o escribe un acta en «⋯».'
                : 'Cuando el equipo suba la corrida, la campaña o los contratos, aparecerán aquí.'
            }
          >
            {canEdit ? (
              <UploadButton accept=".pdf,.xlsx,.xls,.csv,image/*" onPick={([f]) => onUpload(f)}>
                Subir el primer archivo
              </UploadButton>
            ) : null}
          </EmptyLite>
        </div>
      ) : (
        <FileTile label="Documentos del evento">
          {docsError ? (
            <ErrorState compact title="No pudimos cargar los escritos del evento" error={docsError} onRetry={loadDocs} />
          ) : null}

          {docs.length ? (
            <FileGroup title="Escritos" count={docs.length}>
              {docs.map((d) => {
                const open = openDoc?.id === d.id;
                return (
                  <FileItem
                    key={d.id}
                    id={`doc-${d.id}`}
                    kind="doc"
                    name={d.title}
                    meta={[`v${d.version}`, d.updatedBy?.fullName].filter(Boolean).join(' · ')}
                    open={open}
                    actions={
                      <button className="btn-quiet" type="button" aria-expanded={open} onClick={() => setOpenDoc(open ? null : d)}>
                        {open ? 'Cerrar' : canEdit ? 'Escribir' : 'Ver'}
                      </button>
                    }
                    menu={
                      d.pdfUrl
                        ? [{ label: 'Descargar PDF', onSelect: () => window.open(d.pdfUrl!, '_blank', 'noopener') }]
                        : undefined
                    }
                  >
                    {open ? (
                      <DocEditor
                        doc={d}
                        canEdit={canEdit}
                        onSaved={(saved) => {
                          setOpenDoc(saved);
                          setDocs((prev) => prev.map((x) => (x.id === saved.id ? saved : x)));
                          void onFilesChanged();
                        }}
                        onDeleted={(id) => {
                          setDocs((prev) => prev.filter((x) => x.id !== id));
                          setOpenDoc(null);
                          void onFilesChanged();
                        }}
                        onClose={() => setOpenDoc(null)}
                      />
                    ) : null}
                  </FileItem>
                );
              })}
            </FileGroup>
          ) : null}

          {groups.map((g) => (
            <FileGroup key={g.key} title={g.label} count={g.files.length}>
              {g.files.map((f) => {
                const previewing = previewFile?.id === f.id;
                const isEditing = editing?.id === f.id;
                const editable = canEdit && (isSheet(f) || isPdf(f));
                const label = checklistTitle(f.checklistId);
                const menu = [
                  ...(isPdf(f) && canEdit
                    ? [{ label: busy === f.id ? 'Convirtiendo…' : 'Convertir a documento', onSelect: () => void pdfToDoc(f) }]
                    : []),
                  { label: 'Descargar', onSelect: () => window.open(f.url, '_blank', 'noopener') },
                  ...(canEdit ? [{ label: 'Mover a la papelera', danger: true, onSelect: () => void onDeleteFile(f.id) }] : []),
                ];
                return (
                  <FileItem
                    key={f.id}
                    id={`file-${f.id}`}
                    kind={fileKindOf(f.fileName, f.kind)}
                    name={f.fileName}
                    meta={[label, fileDay(f.createdAt)].filter(Boolean).join(' · ')}
                    open={previewing || isEditing}
                    actions={
                      <>
                        <button
                          className="btn-quiet"
                          type="button"
                          aria-expanded={previewing && !isEditing}
                          onClick={() => {
                            setEditing(null);
                            setPreviewFile(previewing ? null : f);
                          }}
                        >
                          {previewing && !isEditing ? 'Ocultar' : 'Ver'}
                        </button>
                        {editable ? (
                          <button
                            className="btn-quiet"
                            type="button"
                            aria-expanded={isEditing}
                            onClick={() => {
                              setPreviewFile(null);
                              setEditing(isEditing ? null : f);
                            }}
                          >
                            {isEditing ? 'Cerrar' : isSheet(f) ? 'Editar' : 'Escribir encima'}
                          </button>
                        ) : null}
                      </>
                    }
                    menu={menu}
                  >
                    {isEditing ? (
                      isSheet(f) ? (
                        <SheetEditor
                          key={f.id}
                          url={f.url}
                          fileName={f.fileName}
                          fileId={f.id}
                          canEdit={canEdit}
                          variant={
                            f.module === CAMPAIGN_FILE_MODULE ? 'campaign' : f.module === FINANCE_FILE_MODULE ? 'finance' : 'default'
                          }
                          onSave={replaceEventFile(f.id)}
                          onSaveCells={patchEventFileCells(f.id)}
                          panelEditable={f.panelEditable !== false}
                          blockReason={f.panelBlockReason}
                          onSaved={onFilesChanged}
                        />
                      ) : (
                        <PdfEditor
                          key={f.id}
                          url={f.url}
                          fileName={f.fileName}
                          canEdit={canEdit}
                          onSave={replaceEventFile(f.id)}
                          onSaved={onFilesChanged}
                        />
                      )
                    ) : previewing ? (
                      <FileViewer url={f.url} fileName={f.fileName} kind={f.kind} cacheKey={f.createdAt} fileId={f.id} />
                    ) : null}
                  </FileItem>
                );
              })}
            </FileGroup>
          ))}
        </FileTile>
      )}

      {canEdit ? <TrashBlock eventId={eventId} onFilesChanged={onFilesChanged} /> : null}
    </div>
  );
}

type TrashRow = { id: string; fileName: string; deletedAt?: string | null };

/** Papelera: la lista se pide la primera vez que se abre, no en cada visita a la pestaña. */
function TrashBlock({ eventId, onFilesChanged }: { eventId: string; onFilesChanged: () => void | Promise<void> }) {
  const [rows, setRows] = useState<TrashRow[] | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [busy, setBusy] = useState('');
  const [rowError, setRowError] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await api<TrashRow[]>(`/uploads/event/${eventId}/deleted`);
      setRows(Array.isArray(r) ? r : []);
      setLoadError(null);
    } catch (e) {
      setLoadError(e);
    }
  }, [eventId]);

  async function restore(f: TrashRow) {
    setBusy(f.id);
    setRowError('');
    try {
      await api(`/uploads/${f.id}/restore`, { method: 'POST' });
      await load();
      await onFilesChanged();
    } catch (e) {
      setRowError(userMessage(e, `restaurar «${f.fileName}»`));
    } finally {
      setBusy('');
    }
  }

  return (
    <details
      className="disclose fl-trash"
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open && rows === null) void load();
      }}
    >
      <summary>Papelera{rows?.length ? ` (${rows.length})` : ''}</summary>
      <div className="fl-trash__body">
        {loadError ? (
          <ErrorState compact title="No pudimos abrir la papelera" error={loadError} onRetry={load} />
        ) : rows === null ? (
          <p className="fl-status" role="status">
            Abriendo la papelera…
          </p>
        ) : !rows.length ? (
          <p className="fl-status">La papelera está vacía. Lo que mandes aquí se puede restaurar.</p>
        ) : (
          <FileTile label="Papelera">
            {rowError ? (
              <p className="fl-error" role="alert">
                {rowError}
              </p>
            ) : null}
            <FileGroup>
              {rows.map((f) => (
                <FileItem
                  key={f.id}
                  kind={fileKindOf(f.fileName)}
                  name={f.fileName}
                  meta={f.deletedAt ? `Se quitó el ${fileDay(f.deletedAt)}` : undefined}
                  actions={
                    <button className="btn-quiet" type="button" disabled={busy === f.id} onClick={() => void restore(f)}>
                      {busy === f.id ? 'Restaurando…' : 'Restaurar'}
                    </button>
                  }
                />
              ))}
            </FileGroup>
          </FileTile>
        )}
      </div>
    </details>
  );
}
