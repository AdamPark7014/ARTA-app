'use client';

import { askPrompt } from '@/components/ui/AskDialog';
import { FileViewer, PdfEditor } from '@/components/files/lazy';
import { ExpandBox } from '@/components/ui/ExpandBox';
import { FormatSheet, FormatSignatures, GrowingText, type SignPermissions } from '@/components/events/FormatSheet';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  canAddFormatImages,
  canApproveFormat,
  canCreateFormats,
  canEditFormat,
  formatRuleKey,
  type AccessUser,
} from '@arta/rbac';
import { createEventFile } from '@/lib/file-save';
import { userHasPermission } from '@/lib/access-matrix';
import { EmptyLite, FileRow, Seg, Tile } from '@/components/ui/Lite';
import { FlashMessage } from '@/components/ui/PageChrome';
import { UploadButton } from '@/components/ui/UploadButton';
import { SaveStatus } from '@/components/ui/SaveStatus';
import { RevisionHistory } from '@/components/ui/RevisionHistory';
import { ChecklistPicker, checklistBucket, type ChecklistBucket } from '@/components/events/ChecklistPicker';
import { FormatAddModal } from '@/components/events/FormatAddModal';
import { FormatAssignModal } from '@/components/events/FormatAssignModal';
import { CHECKLIST_FILE_MODULE } from '@/lib/file-modules';
import { api, userMessage } from '@/lib/api';
import { shortDate, shortDateTime } from '@/lib/format';
import { openGeneratedTab } from '@/lib/open-tab';
import { useAutosave } from '@/lib/use-autosave';
import { useDirtyGuard } from '@/lib/use-dirty-guard';
import { useSaveHotkey } from '@/lib/use-save-hotkey';
import { DocStatusBadge, DocStatusControl, canUnsealDoc } from '@/components/ui/DocStatusControl';
import { checklistProgress, isEventDone } from '@/components/events/checklist-progress';
import {
  isCheckItem,
  isItemDone,
  isParagraphItem,
  isScoringItem,
  signatureLabels,
  type Checklist,
  type ChecklistItem,
  type ChecklistSection,
  type DocStatus,
  type EventDetail,
  type EventFile,
} from '@/components/events/event-detail.types';
import { AttachmentField, TableField, YesNoField } from '@/components/events/ChecklistFieldControls';

type Section = ChecklistSection;
type Item = ChecklistItem;

type EventChecklistsPanelProps = {
  event: EventDetail;
  activeChecklist: Checklist | null;
  closed: boolean;
  /** Quién mira: qué formato edita, aprueba o a cuál solo sube imágenes (docs/ROLES-Y-PERMISOS.md). */
  access: AccessUser;
  saving: boolean;
  userFullName: string;
  /** Sube cuando el checklist llega del servidor: re-sincroniza el autoguardado. */
  revision: number;
  onOpenChecklist: (c: Checklist) => Promise<void>;
  onClearChecklist: () => void;
  onSaveChecklist: () => Promise<void>;
  /** Cambiar el estado del formato (Borrador → Por autorizar → Autorizado → Sellado). */
  onChangeStatus?: (next: DocStatus, reason?: string) => Promise<void> | void;
  /** Rol de quien mira: decide qué botones de estado tienen sentido enseñar. */
  roleKey?: string;
  /** Guardado silencioso: sin regenerar PDF ni crear versión. */
  onAutosaveChecklist: (dataJson: Checklist['dataJson']) => Promise<void>;
  onRegeneratePdf: () => Promise<void>;
  /** Sube un adjunto al formato abierto; devuelve el archivo para enlazarlo a un campo. */
  onUpload: (file: File) => Promise<EventFile | void>;
  onUpdateItem: (sectionId: string, itemId: string, patch: Partial<Item>) => void;
  /** Marcar o desmarcar todas las casillas de una sección. */
  onUpdateSection: (sectionId: string, done: boolean) => void;
  onSignChecklist: (
    kind: 'ENTREGADO' | 'AUTORIZADO',
    payload: { imageDataUrl: string; signerName: string },
  ) => Promise<void>;
  onRestoreVersion: (versionId: string) => Promise<void>;
  /** Recarga el evento cuando se guarda una copia anotada del PDF */
  onFilesChanged: () => void | Promise<void>;
  /**
   * La gente de la entidad del evento que la página ya pidió: con ella el panel no vuelve a pedir
   * `/users/directory` (rendimiento-17). Sin la prop, el panel la pide por su cuenta.
   */
  directory?: ReadonlyArray<{ id: string; fullName: string }>;
};

/**
 * Cajón abierto bajo el encabezado: PDF, adjuntos o historial. Las firmas ya
 * no van aquí: viven al final del documento (junta del 23-10-2026).
 */
type Drawer = 'pdf' | 'archivos' | 'historial' | null;
type Mode = 'sheet' | 'form';
type Notice = { text: ReactNode; variant: 'success' | 'error' | 'info' } | null;

/** `?ver=` de la URL → grupo de la lista de formatos. */
const VER_BUCKET: Record<string, ChecklistBucket> = { pendientes: 'todo', revision: 'review', listos: 'ready' };

const MODE_KEY = 'formato.modo';

/**
 * Cómo abre un formato: lo último que eligió esta persona en este aparato o, si
 * nunca eligió, «Lista» en el teléfono (campos apilados de 16 px) y «Documento» en
 * escritorio (la hoja con la marca).
 */
function preferredMode(): Mode {
  if (typeof window === 'undefined') return 'sheet';
  try {
    const saved = window.localStorage.getItem(MODE_KEY);
    if (saved === 'sheet' || saved === 'form') return saved;
  } catch {
    /* almacenamiento bloqueado: se decide por el ancho */
  }
  return window.matchMedia?.('(max-width: 768px)').matches ? 'form' : 'sheet';
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden focusable="false">
      <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/** Casilla con nota corta opcional (proveedor, quién, cuándo…). */
function CheckRow({
  item,
  readOnly,
  onPatch,
}: {
  item: Item;
  readOnly: boolean;
  onPatch: (patch: Partial<Item>) => void;
}) {
  const [noting, setNoting] = useState(false);
  const note = String(item.note ?? '');
  const showNote = noting || note.trim() !== '';
  return (
    <div className={`hub-check-row ${showNote ? 'has-note' : ''}`}>
      <label className={`hub-check ${item.done ? 'is-done' : ''}`}>
        <input
          type="checkbox"
          disabled={readOnly}
          checked={!!item.done}
          onChange={(e) => onPatch({ done: e.target.checked })}
        />
        <span className="hub-check__text">{item.label}</span>
      </label>
      {showNote ? (
        <input
          className="hub-check__note"
          type="text"
          autoFocus={noting && !note}
          disabled={readOnly}
          placeholder="Nota (proveedor, quién, cuándo…)"
          aria-label={`Nota de ${item.label}`}
          value={note}
          onChange={(e) => onPatch({ note: e.target.value })}
          onBlur={() => {
            if (!note.trim()) setNoting(false);
          }}
        />
      ) : !readOnly ? (
        <button
          type="button"
          className="hub-check__add-note"
          onClick={() => setNoting(true)}
          aria-label={`Agregar nota a ${item.label}`}
        >
          + nota
        </button>
      ) : null}
    </div>
  );
}

/** Tipos cuyo control es un solo campo: llevan `<label for>`; los demás son un grupo con nombre. */
const SINGLE_CONTROL = new Set(['longtext', 'number', 'date', 'time', 'select', 'text', undefined, '']);

/** El control de captura de cada tipo de campo. */
function FieldControl({
  item,
  id,
  readOnly,
  files,
  onPatch,
  onUpload,
}: {
  item: Item;
  /** Id del control, para la etiqueta del campo. */
  id: string;
  readOnly: boolean;
  files: EventFile[];
  onPatch: (patch: Partial<Item>) => void;
  onUpload?: (file: File) => Promise<EventFile | void>;
}) {
  const value = item.value ?? '';
  switch (item.type) {
    case 'longtext':
      return (
        <textarea
          id={id}
          rows={3}
          disabled={readOnly}
          value={value}
          placeholder={item.placeholder || ''}
          onChange={(e) => {
            onPatch({ value: e.target.value });
            const el = e.target;
            el.style.height = 'auto';
            el.style.height = `${Math.min(el.scrollHeight, 320)}px`;
          }}
        />
      );
    case 'number':
    case 'date':
    case 'time':
      return (
        <input
          id={id}
          type={item.type}
          inputMode={item.type === 'number' ? 'decimal' : undefined}
          disabled={readOnly}
          value={value}
          placeholder={item.placeholder || ''}
          onChange={(e) =>
            onPatch({
              value: item.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value,
            })
          }
        />
      );
    case 'yesno':
      return <YesNoField item={item} readOnly={readOnly} onPatch={onPatch} />;
    case 'table':
      return <TableField item={item} readOnly={readOnly} onPatch={onPatch} />;
    case 'attachment':
      return <AttachmentField item={item} readOnly={readOnly} files={files} onPatch={onPatch} onUpload={onUpload} />;
    case 'select': {
      const opts = item.options || [];
      const otra = opts.find((o) => /^otra$/i.test(o));
      const raw = String(value);
      const known = opts.filter((o) => !/^otra$/i.test(o));
      const choice = known.includes(raw) ? raw : otra && (raw === otra || (raw && !known.includes(raw))) ? otra : raw || '';
      const custom = otra && choice === otra && raw !== otra ? raw : '';
      return (
        <>
          <select
            id={id}
            disabled={readOnly}
            value={choice}
            onChange={(e) => {
              const next = e.target.value;
              if (otra && next === otra) onPatch({ value: custom || otra });
              else onPatch({ value: next });
            }}
          >
            <option value="">Selecciona…</option>
            {opts.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
          {otra && choice === otra ? (
            <input
              disabled={readOnly}
              placeholder="Especifica…"
              aria-label={`${item.label}: especifica`}
              value={custom}
              onChange={(e) => onPatch({ value: e.target.value.trim() || otra })}
            />
          ) : null}
        </>
      );
    }
    default:
      // `text` y cualquier tipo desconocido: una línea que crece con lo escrito.
      return (
        <GrowingText
          id={id}
          className="hub-field__grow"
          disabled={readOnly}
          value={String(value)}
          placeholder={item.placeholder || ''}
          onChange={(v) => onPatch({ value: v })}
        />
      );
  }
}

/**
 * Formatos del evento.
 *
 * Dos pantallas y nada más: la lista de formatos (un mosaico de tinta con lo que
 * falta y un renglón por formato), y el formato abierto con un solo botón relleno —
 * el paso que sigue según su estado — y, al final, sus renglones de firma. PDF,
 * adjuntos e historial viven en «Más» y se abren como un cajón.
 */
export function EventChecklistsPanel({
  event,
  activeChecklist,
  closed,
  access,
  saving,
  userFullName,
  revision,
  onOpenChecklist,
  onClearChecklist,
  onSaveChecklist,
  onChangeStatus,
  roleKey = '',
  onAutosaveChecklist,
  onRegeneratePdf,
  onUpload,
  onUpdateItem,
  onUpdateSection,
  onSignChecklist,
  onRestoreVersion,
  onFilesChanged,
  directory,
}: EventChecklistsPanelProps) {
  const searchParams = useSearchParams();
  // Cada aviso y mosaico abre su grupo: `?ver=pendientes` → «Por completar», `?ver=revision` →
  // «Por autorizar» (entregados, falta la autorización), `?ver=listos` → «Listos».
  const verBucket = VER_BUCKET[searchParams?.get('ver') ?? ''] ?? null;
  const [bucket, setBucket] = useState<ChecklistBucket | 'all'>(() => verBucket ?? 'all');
  useEffect(() => {
    if (verBucket) setBucket(verBucket);
  }, [verBucket]);
  const eventDone = isEventDone(event);
  const canManage = !closed && canCreateFormats(access, event.entity);
  // A quién se le puede asignar un formato: la gente activa que trabaja en la entidad del evento.
  const [fetchedPeople, setPeople] = useState<Array<{ id: string; fullName: string }>>([]);
  const people = useMemo(
    () => (directory ? directory.map((r) => ({ id: r.id, fullName: r.fullName })) : fetchedPeople),
    [directory, fetchedPeople],
  );
  const hasDirectory = !!directory;
  useEffect(() => {
    if (!canManage || hasDirectory) return;
    let alive = true;
    api<Array<{ id: string; fullName: string }>>(`/users/directory?entity=${encodeURIComponent(event.entity)}`)
      .then((rows) => alive && setPeople(rows.map((r) => ({ id: r.id, fullName: r.fullName }))))
      // Sin directorio no se ofrece asignar a nadie; el resto de la lista sirve igual.
      .catch(() => alive && setPeople([]));
    return () => {
      alive = false;
    };
  }, [canManage, event.entity, hasDirectory]);
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [annotating, setAnnotating] = useState(false);
  /**
   * «Documento»: la hoja con la marca, editable en sitio (lo acordado: el
   * formato es un Word hasta que sale en PDF). «Lista»: captura compacta.
   */
  const [mode, setModeState] = useState<Mode>('sheet');
  const setMode = (next: Mode) => {
    setModeState(next);
    try {
      window.localStorage.setItem(MODE_KEY, next);
    } catch {
      /* sin almacenamiento: solo dura esta visita */
    }
  };
  const [q, setQ] = useState('');
  const [onlyPending, setOnlyPending] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [previewAttach, setPreviewAttach] = useState<EventFile | null>(null);
  const [adding, setAdding] = useState(() => searchParams?.get('agregar') === '1');
  const [assigning, setAssigning] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [histBusy, setHistBusy] = useState(false);
  const [histMsg, setHistMsg] = useState('');
  const moreRef = useRef<HTMLDetailsElement | null>(null);

  const checklistFiles = useMemo(() => {
    if (!activeChecklist) return [] as EventFile[];
    return (event.files || []).filter((f) => f.checklistId === activeChecklist.id);
  }, [event.files, activeChecklist]);

  // Abrir visor inline desde AttachmentField (botón nombre)
  useEffect(() => {
    function onOpenAttach(e: Event) {
      const id = (e as CustomEvent<{ fileId?: string }>).detail?.fileId;
      if (!id) return;
      const f = checklistFiles.find((x) => x.id === id);
      if (f) {
        setDrawer('archivos');
        setPreviewAttach(f);
      }
    }
    window.addEventListener('arta-open-attach', onOpenAttach);
    return () => window.removeEventListener('arta-open-attach', onOpenAttach);
  }, [checklistFiles]);

  /** Sección e ítem para Campos adicionales (tabla Etiqueta/Valor). */
  const hasExtras = useMemo(() => {
    if (!activeChecklist?.dataJson?.sections) return false;
    return !!activeChecklist.dataJson.sections.find((s) => s.id === 'extras');
  }, [activeChecklist?.dataJson]);

  async function ensureExtrasSection() {
    if (!activeChecklist) return;
    if (hasExtras) return;
    const base = activeChecklist.dataJson || { sections: [] };
    const next = {
      ...base,
      sections: [
        ...(base.sections || []),
        {
          id: 'extras',
          title: 'Campos adicionales',
          items: [
            {
              id: 'extras',
              label: 'Campos adicionales',
              type: 'table',
              columns: [
                { id: 'label', label: 'Etiqueta', width: 2 },
                { id: 'value', label: 'Valor', width: 4 },
              ],
              rows: [],
              minRows: 3,
            },
          ],
        },
      ],
    };
    await onAutosaveChecklist(next);
  }

  /*
   * Un formato autorizado o sellado no se edita. `REVIEW` sí: es una bandera
   * para pedir autorización, no un candado — si bloqueara, nadie cerraría su
   * formato de noche porque quien autoriza está dormido.
   */
  const status = (activeChecklist?.status || 'DRAFT') as DocStatus;
  const lockedByStatus = status === 'APPROVED' || status === 'SEALED';
  const formatKey = activeChecklist?.template?.key ?? '';
  const canEditThis = canEditFormat(access, event.entity, formatKey);
  const canApproveThis = canApproveFormat(access, event.entity, formatRuleKey(activeChecklist?.template));
  /** Evento cerrado o formato que a esta persona no le toca editar. */
  const locked = closed || !canEditThis;
  const canAttach = !closed && canAddFormatImages(access, event.entity, formatKey);
  const readOnly = locked || lockedByStatus;
  // El historial en PDF (`/audit/resource/CHECKLIST/:id/pdf`) es de dirección, como en el API.
  const canHistoryPdf = userHasPermission(access.roleKey, access.permissions ?? [], ['users.manage', 'everything']);
  const checklistSlot =
    (activeChecklist &&
      (event.slots || []).find(
        (s) => s.kind === 'CHECKLIST' && s.checklistTemplateId === (activeChecklist.template?.id || null),
      )) ||
    null;
  const replacedByExternal = !!checklistSlot && checklistSlot.status === 'REPLACED';

  // Al cambiar de formato se vuelve al principio.
  useEffect(() => {
    setAnnotating(false);
    setQ('');
    setOnlyPending(false);
    setCollapsed(new Set());
    setDrawer(null);
    setPreviewAttach(null);
    setModeState(preferredMode());
  }, [activeChecklist?.id]);

  const sections = useMemo(
    () => (activeChecklist?.dataJson?.sections || []).filter((s: Section) => s.id !== 'firmas'),
    [activeChecklist],
  );
  /** Nombre de cada firma (el Compromiso de horarios firma Producción externa / Auditorio). */
  const sigLabels = useMemo(() => signatureLabels(activeChecklist?.dataJson), [activeChecklist?.dataJson]);
  /** Misma regla que el API: «Autorizado» lo firma quien autoriza este formato. */
  const canSign = useMemo<SignPermissions>(
    () => ({
      delivered: canEditFormat(access, event.entity, activeChecklist?.template?.key ?? ''),
      authorized: canApproveFormat(access, event.entity, formatRuleKey(activeChecklist?.template)),
    }),
    [access, event.entity, activeChecklist?.template],
  );

  const stats = useMemo(() => {
    const perSection = sections.map((s) => {
      // Misma cuenta que el servidor: lo opcional vacío no resta.
      const scoring = s.items.filter(isScoringItem);
      const total = scoring.length;
      const done = scoring.filter(isItemDone).length;
      return { id: s.id, title: s.title, total, done };
    });
    return {
      perSection,
      done: perSection.reduce((n, s) => n + s.done, 0),
      total: perSection.reduce((n, s) => n + s.total, 0),
    };
  }, [sections]);

  /** Solo lo que falta / lo que coincide con la búsqueda. */
  const visibleSections = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle && !onlyPending) return sections;
    return sections
      .map((s) => ({
        ...s,
        items: s.items.filter(
          (it) =>
            (!onlyPending || !isItemDone(it)) &&
            (!needle || it.label.toLowerCase().includes(needle) || s.title.toLowerCase().includes(needle)),
        ),
      }))
      .filter((s) => s.items.length);
  }, [sections, q, onlyPending]);

  const autosave = useAutosave<Checklist['dataJson'] | null>({
    value: activeChecklist?.dataJson ?? null,
    enabled: !!activeChecklist && !readOnly,
    save: async (data) => {
      if (data) await onAutosaveChecklist(data);
    },
  });

  // Cada vez que el servidor manda el checklist, esa pasa a ser la línea base.
  useEffect(() => {
    autosave.reset(activeChecklist?.dataJson ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision]);

  const confirmLeave = useDirtyGuard(autosave.dirty, 'El formato tiene cambios sin guardar. ¿Salir de todas formas?');

  useSaveHotkey(!!activeChecklist && !readOnly && !saving, async () => {
    await onSaveChecklist();
    autosave.reset(activeChecklist?.dataJson ?? null);
  });

  function closeMore() {
    moreRef.current?.removeAttribute('open');
  }

  async function saveNow() {
    closeMore();
    await onSaveChecklist();
    autosave.reset(activeChecklist?.dataJson ?? null);
  }

  async function replaceWithExternal(file: File) {
    if (!activeChecklist) return;
    closeMore();
    const note = await askPrompt({
      title: 'Reemplazar por documento externo',
      label: 'Motivo',
      confirmLabel: 'Reemplazar',
    });
    if (note === null) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('eventId', event.id);
      fd.append('checklistId', activeChecklist.id);
      fd.append('module', CHECKLIST_FILE_MODULE);
      const f = await api<EventFile>('/uploads', { method: 'POST', body: fd });
      await api(`/slots/event/${event.id}/replace`, {
        method: 'POST',
        body: JSON.stringify({ kind: 'CHECKLIST', checklistTemplateId: activeChecklist.template?.id || null, fileId: f.id, note }),
      });
      await onFilesChanged();
      setNotice({ text: `Listo: el formato quedó reemplazado por «${file.name}».`, variant: 'success' });
    } catch (e) {
      setNotice({ text: userMessage(e, 'reemplazar el formato'), variant: 'error' });
    }
  }

  async function restoreInternalChecklist() {
    if (!activeChecklist) return;
    closeMore();
    const note = await askPrompt({ title: 'Reactivar el formato interno', label: 'Motivo (dirección)', confirmLabel: 'Reactivar' });
    if (note === null) return;
    try {
      await api(`/slots/event/${event.id}/restore`, {
        method: 'POST',
        body: JSON.stringify({ kind: 'CHECKLIST', checklistTemplateId: activeChecklist.template?.id || null, note }),
      });
      await onFilesChanged();
      setNotice({ text: 'Listo: el formato interno vuelve a ser el que vale.', variant: 'success' });
    } catch (e) {
      setNotice({ text: userMessage(e, 'reactivar el formato interno'), variant: 'error' });
    }
  }

  function toggleSection(sectionId: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  }

  function jumpTo(sectionId: string) {
    if (!sectionId) return;
    setCollapsed((prev) => {
      const next = new Set(prev);
      next.delete(sectionId);
      return next;
    });
    requestAnimationFrame(() => {
      const target = document.getElementById(`chk-sec-${sectionId}`) || document.getElementById(`sec-${sectionId}`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function openDrawer(next: Drawer) {
    closeMore();
    setDrawer((cur) => (cur === next ? null : next));
  }

  /**
   * El API no manda el PDF: genera el archivo y responde `{ url }`. Como las demás
   * descargas, la pestaña se abre dentro del clic (Safari) y recibe la URL al final.
   */
  async function exportHistoryPdf() {
    if (!activeChecklist || histBusy) return;
    setHistBusy(true);
    setHistMsg('');
    try {
      await openGeneratedTab(
        async () => (await api<{ url: string }>(`/audit/resource/CHECKLIST/${activeChecklist.id}/pdf`)).url,
        'Generando el PDF del historial…',
      );
    } catch (e) {
      setHistMsg(userMessage(e, 'generar el PDF del historial'));
    } finally {
      setHistBusy(false);
    }
  }

  /** Las firmas están al final del documento: «Más → Firmas» lleva hasta ellas. */
  function goToSignatures() {
    closeMore();
    requestAnimationFrame(() => {
      document.getElementById('fmt-firmas')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  const flash = notice ? (
    <FlashMessage variant={notice.variant} onDismiss={() => setNotice(null)}>
      {notice.text}
    </FlashMessage>
  ) : null;

  /* ── Lista de formatos ──────────────────────────────────────────────── */

  if (!activeChecklist) {
    const all = event.checklists || [];
    const counts = {
      all: all.length,
      todo: all.filter((c) => checklistBucket(c, eventDone) === 'todo').length,
      review: all.filter((c) => checklistBucket(c, eventDone) === 'review').length,
      ready: all.filter((c) => checklistBucket(c, eventDone) === 'ready').length,
    };
    const toFill = all.filter((c) => checklistBucket(c, eventDone) === 'todo');
    const noOwner = toFill.filter((c) => !c.owner && !c.ownerId).length;
    const list = bucket === 'all' ? all : all.filter((c) => checklistBucket(c, eventDone) === bucket);
    const canApproveOf = (c: Checklist) => !closed && canApproveFormat(access, event.entity, formatRuleKey(c.template));
    const reviewForMe = all.filter((c) => checklistBucket(c, eventDone) === 'review' && canApproveOf(c)).length;

    const addModal = canManage ? (
      <FormatAddModal
        open={adding}
        eventId={event.id}
        entity={event.entity}
        existing={all}
        onClose={() => setAdding(false)}
        onAdded={async (count) => {
          setAdding(false);
          await onFilesChanged();
          setBucket('all');
          setNotice({
            text: `Se ${count === 1 ? 'agregó 1 formato' : `agregaron ${count} formatos`}. Ahora asigna a quién le toca cada uno.`,
            variant: 'success',
          });
        }}
      />
    ) : null;

    if (!all.length) {
      return (
        <div className="sx-stack fmt-screen">
          <section className="surface surface--pad fmt-tile">
            <EmptyLite
              icon="▤"
              title="Este evento aún no tiene formatos"
              text={
                canManage
                  ? 'Elige de las plantillas los que lleva el evento.'
                  : 'Quien dirige el evento los agrega; aquí aparecerán para llenarlos.'
              }
            >
              {canManage ? (
                <button className="btn" type="button" onClick={() => setAdding(true)}>
                  Agregar formatos
                </button>
              ) : null}
            </EmptyLite>
          </section>
          {addModal}
          {flash}
        </div>
      );
    }

    const filters: Array<{ key: ChecklistBucket | 'all'; label: string; count: number }> = [
      { key: 'all', label: 'Todos', count: counts.all },
      { key: 'todo', label: 'Por completar', count: counts.todo },
      { key: 'review', label: 'Por autorizar', count: counts.review },
      { key: 'ready', label: 'Listos', count: counts.ready },
    ];

    const heroSub = counts.review
      ? reviewForMe
        ? `${plural(reviewForMe, 'espera', 'esperan')} tu autorización`
        : `${plural(counts.review, 'espera', 'esperan')} autorización`
      : counts.todo
        ? `${plural(counts.todo, 'falta por llenar', 'faltan por llenar')}`
        : 'Todos entregados y autorizados';

    return (
      <div className="sx-stack fmt-screen">
        <div className="tiles fmt-tiles">
          <Tile
            label="Formatos listos"
            value={
              <>
                {counts.ready}
                <span className="fmt-tiles__of"> de {counts.all}</span>
              </>
            }
            sub={
              <>
                <span className="fmt-tiles__bar" aria-hidden>
                  <span style={{ width: `${Math.round((counts.ready / counts.all) * 100)}%` }} />
                </span>
                {heroSub}
                {/* En el teléfono el segundo mosaico se esconde: su dato va aquí, en una línea. */}
                {counts.todo ? (
                  <span className="fmt-tiles__phone">
                    {plural(counts.todo, 'por llenar', 'por llenar')}
                    {noOwner ? `, ${noOwner} sin responsable` : ''}
                  </span>
                ) : null}
              </>
            }
          />
          <Tile
            label="Por llenar"
            value={counts.todo}
            sub={
              counts.todo
                ? noOwner
                  ? `${plural(noOwner, 'sin responsable', 'sin responsable')}`
                  : 'Todos tienen responsable'
                : 'Nada pendiente'
            }
          />
        </div>

        <div className="fmt-bar">
          <Seg label="Filtrar formatos" value={bucket} onChange={setBucket} options={filters} />
          {/* En el teléfono el mismo filtro es un selector compacto: cuatro pestañas no caben. */}
          <select
            className="fmt-bar__select"
            aria-label="Filtrar formatos"
            value={bucket}
            onChange={(e) => setBucket(e.target.value as ChecklistBucket | 'all')}
          >
            {filters.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label} ({f.count})
              </option>
            ))}
          </select>
          {canManage ? (
            <div className="fmt-bar__acts">
              {toFill.length && people.length ? (
                <button className="btn ghost btn-sm" type="button" onClick={() => setAssigning(true)}>
                  Asignar responsables
                </button>
              ) : null}
              <button className="btn ghost btn-sm" type="button" onClick={() => setAdding(true)}>
                Agregar formatos
              </button>
            </div>
          ) : null}
        </div>

        <section className="surface surface--pad fmt-tile" aria-label="Formatos del evento">
          {list.length ? (
            <ChecklistPicker
              checklists={list}
              eventDone={eventDone}
              onSelect={(c) => {
                onOpenChecklist(c).catch((e) => setNotice({ text: userMessage(e, 'abrir el formato'), variant: 'error' }));
              }}
              assign={
                canManage
                  ? {
                      people,
                      onAssign: async (c, patch) => {
                        await api(`/checklists/${c.id}/assignment`, { method: 'PATCH', body: JSON.stringify(patch) });
                        await onFilesChanged();
                      },
                    }
                  : undefined
              }
              authorize={{
                can: canApproveOf,
                onAuthorize: async (c) => {
                  await api(`/checklists/${c.id}/status`, { method: 'POST', body: JSON.stringify({ status: 'APPROVED' }) });
                  await onFilesChanged();
                  const left = all.filter((x) => x.id !== c.id && checklistBucket(x, eventDone) === 'review').length;
                  setNotice({
                    text: `«${c.title}» quedó autorizado. ${left ? `${plural(left, 'queda', 'quedan')} por autorizar.` : 'Ya no queda nada por autorizar.'}`,
                    variant: 'success',
                  });
                },
              }}
            />
          ) : (
            <EmptyLite
              icon="✓"
              title={
                bucket === 'review'
                  ? 'Nada espera autorización'
                  : bucket === 'todo'
                    ? 'No queda nada por llenar'
                    : 'Aún no hay formatos listos'
              }
              text={bucket === 'ready' ? 'Aparecen aquí cuando se autorizan o se sellan.' : undefined}
            >
              <button className="btn ghost" type="button" onClick={() => setBucket('all')}>
                Ver todos
              </button>
            </EmptyLite>
          )}
        </section>

        {addModal}
        {canManage ? (
          <FormatAssignModal
            open={assigning}
            checklists={toFill}
            people={people}
            eventStartsAt={event.startsAt}
            onClose={() => setAssigning(false)}
            onAssign={(c, patch) => api(`/checklists/${c.id}/assignment`, { method: 'PATCH', body: JSON.stringify(patch) })}
            onDone={async ({ count, person, due }) => {
              setAssigning(false);
              await onFilesChanged();
              setNotice({
                text: `${count === 1 ? '1 formato asignado' : `${count} formatos asignados`} a ${person.split(' ')[0]}${
                  due ? ` para el ${shortDate(`${due}T12:00:00`)}` : ''
                }. Ya le llegó el aviso.`,
                variant: 'success',
              });
            }}
          />
        ) : null}
        {flash}
      </div>
    );
  }

  /* ── Formato abierto ────────────────────────────────────────────────── */

  /*
   * Terminado y mandado (firma de entrega, por autorizar, autorizado…) cuenta
   * 100 % aunque no se haya palomeado todo: cada evento usa solo parte de
   * cada formato. Lo capturado de verdad se enseña al lado.
   */
  const progress = checklistProgress(activeChecklist, sections, eventDone);
  const progressPct = progress.pct;
  const showStatus = !!onChangeStatus && !closed && (canEditThis || canApproveThis);
  const canUnseal = canUnsealDoc(roleKey, canApproveThis);
  const pdfUrl = activeChecklist.pdfUrl;

  /** Una línea que dice en qué está el formato y qué sigue (en vez de un botón muerto). */
  const statusNote: string | null =
    status === 'SEALED'
      ? `Sellado${activeChecklist.sealedBy ? ` por ${activeChecklist.sealedBy.fullName}` : ''}${
          activeChecklist.sealedAt ? ` el ${shortDate(activeChecklist.sealedAt)}` : ''
        }. Es evidencia: ${canUnseal ? 'si hace falta corregirlo, reábrelo con motivo.' : 'solo dirección lo reabre.'}`
      : status === 'APPROVED'
        ? canApproveThis
          ? 'Autorizado. Séllalo para dejarlo como evidencia o regrésalo a borrador para cambiarlo.'
          : 'Autorizado. Para cambiarlo, pide a dirección que lo regrese a borrador.'
        : status === 'REVIEW' && !canApproveThis && canEditThis
          ? 'Entregado. Lo revisa quien autoriza; si te lo regresan, te avisamos.'
          : null;

  const primary =
    status === 'SEALED' && pdfUrl ? (
      <a className="btn btn-sm" href={pdfUrl} target="_blank" rel="noreferrer" download>
        Descargar PDF
      </a>
    ) : null;

  const statusActions =
    showStatus || primary ? (
      <div className="hub-doc__acts">
        {showStatus ? (
          <DocStatusControl
            status={status}
            roleKey={roleKey}
            canApprove={canApproveThis}
            canEdit={canEditThis}
            busy={saving}
            onChange={onChangeStatus!}
          />
        ) : null}
        {primary}
      </div>
    ) : null;

  return (
    <div className={`sx-stack fmt-open ${statusActions ? 'has-acts' : ''}`}>
      <header className="hub-doc">
        <button
          type="button"
          className="btn-quiet hub-back"
          onClick={() => {
            if (confirmLeave()) onClearChecklist();
          }}
        >
          ← Formatos
        </button>

        <div className="hub-doc__row">
          <div className="hub-doc__title">
            <h2 className="sx-head__title hub-doc__name" title={activeChecklist.title}>
              {activeChecklist.title}
            </h2>
          </div>
          <div className="sx-actions">
            {statusActions}
            <details className="ev-more hub-more" ref={moreRef}>
              <summary className="btn ghost btn-sm" aria-label="Más acciones del formato">
                Más
              </summary>
              <div className="ev-more__menu hub-more__menu">
                {canEditThis && !readOnly ? (
                  <button type="button" disabled={saving} onClick={() => void saveNow()} title="Ctrl+S">
                    {saving ? 'Guardando…' : 'Guardar y generar PDF'}
                  </button>
                ) : null}
                <button type="button" onClick={() => openDrawer('pdf')}>
                  {pdfUrl ? 'Ver el PDF' : 'Generar el PDF'}
                </button>
                {pdfUrl ? (
                  <a href={pdfUrl} target="_blank" rel="noreferrer" onClick={closeMore}>
                    Abrir PDF en otra pestaña
                  </a>
                ) : null}
                <button type="button" onClick={goToSignatures}>
                  Ir a las firmas
                </button>
                <button type="button" onClick={() => openDrawer('archivos')}>
                  Adjuntos ({checklistFiles.length})
                </button>
                <button type="button" onClick={() => openDrawer('historial')}>
                  Historial de versiones
                </button>
                {!readOnly && !hasExtras ? (
                  <button
                    type="button"
                    onClick={() => {
                      closeMore();
                      void ensureExtrasSection();
                    }}
                  >
                    Agregar campos adicionales
                  </button>
                ) : null}
                {!locked ? (
                  replacedByExternal ? (
                    <button type="button" onClick={() => void restoreInternalChecklist()}>
                      Revertir a interno
                    </button>
                  ) : (
                    <UploadButton
                      variant="quiet"
                      className="hub-more__upload"
                      accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf,.pdf"
                      onPick={([f]) => {
                        if (f) void replaceWithExternal(f);
                      }}
                    >
                      Reemplazar por externo (.docx o PDF)
                    </UploadButton>
                  )
                ) : null}
              </div>
            </details>
          </div>
        </div>

        <div className="hub-doc__meta">
          <DocStatusBadge status={status} />
          {checklistSlot ? (
            <span className="pill doc-pill" aria-label="Origen del documento">
              {replacedByExternal ? 'Reemplazado por externo' : 'Interno'}
            </span>
          ) : null}
          <span
            className="hub-doc__progress"
            title={progress.sent ? 'Terminado y mandado: cuenta 100 % aunque no se haya palomeado todo' : undefined}
          >
            <span className={`hub-bar ${progressPct >= 100 ? 'is-done' : ''}`} aria-hidden>
              <span style={{ width: `${progressPct}%` }} />
            </span>
            {progressPct}%{progress.sent ? ' · mandado' : ''} · {progress.done}/{progress.total} campos
          </span>
          {!readOnly ? <SaveStatus status={autosave.status} savedAt={autosave.savedAt} error={autosave.error} /> : null}
        </div>

        {statusNote ? (
          <p className={`hub-doc__note hub-doc__note--${status.toLowerCase()}`} role="status">
            {statusNote}
          </p>
        ) : null}
      </header>

      {/* ── Cajones ── */}

      {drawer === 'pdf' ? (
        <section className="surface hub-drawer">
          <div className="surface__head">
            <h3 className="surface__title">{annotating ? 'Escribiendo sobre el PDF' : 'PDF del formato'}</h3>
            <div className="sx-actions">
              {pdfUrl && !locked ? (
                <button className="btn-quiet" type="button" aria-pressed={annotating} onClick={() => setAnnotating((v) => !v)}>
                  {annotating ? 'Solo ver' : 'Escribir encima'}
                </button>
              ) : null}
              <button className="icon-btn" type="button" aria-label="Cerrar el PDF" onClick={() => setDrawer(null)}>
                <CloseIcon />
              </button>
            </div>
          </div>
          <div className="surface__body">
            {!pdfUrl ? (
              <EmptyLite icon="▤" title="Aún no hay PDF" text="Se genera al guardar el formato.">
                <button className="btn ghost" type="button" onClick={() => void onRegeneratePdf()}>
                  Generar PDF
                </button>
              </EmptyLite>
            ) : annotating ? (
              <PdfEditor
                key={activeChecklist.id}
                url={pdfUrl}
                fileName={`${activeChecklist.title} — anotado.pdf`}
                canEdit={!readOnly}
                saveLabel="Guardar copia anotada"
                note="La copia anotada se guarda como adjunto de este formato; el PDF original se regenera aparte."
                onSave={createEventFile({
                  eventId: event.id,
                  checklistId: activeChecklist.id,
                  module: CHECKLIST_FILE_MODULE,
                })}
                onSaved={async () => {
                  await onFilesChanged();
                  setAnnotating(false);
                }}
              />
            ) : (
              <FileViewer
                url={pdfUrl}
                fileName={`${activeChecklist.title}.pdf`}
                kind="pdf"
                cacheKey={activeChecklist.pdfGeneratedAt || undefined}
              />
            )}
          </div>
        </section>
      ) : null}

      {drawer === 'archivos' ? (
        <section className="surface hub-drawer">
          <div className="surface__head">
            <h3 className="surface__title">Adjuntos del formato</h3>
            <div className="sx-actions">
              {canAttach ? (
                <UploadButton
                  variant="quiet"
                  accept={canEditThis ? '.pdf,.xlsx,.xls,.csv,image/*' : 'image/*'}
                  onPick={async ([f]) => {
                    if (!f) return;
                    try {
                      await onUpload(f);
                    } catch (e) {
                      setNotice({ text: userMessage(e, 'subir el archivo'), variant: 'error' });
                    }
                  }}
                >
                  {canEditThis ? 'Subir archivo' : 'Subir imagen'}
                </UploadButton>
              ) : null}
              <button className="icon-btn" type="button" aria-label="Cerrar los adjuntos" onClick={() => setDrawer(null)}>
                <CloseIcon />
              </button>
            </div>
          </div>
          <div className="surface__body">
            {!checklistFiles.length ? (
              <EmptyLite icon="+" title="Sin adjuntos" text={closed ? undefined : 'Sube evidencias o una copia anotada.'} />
            ) : (
              <div className="hub-list">
                {checklistFiles.map((f) => (
                  <div key={f.id} className={`hub-item ${previewAttach?.id === f.id ? 'is-open' : ''}`}>
                    <FileRow
                      kind={/\.pdf$/i.test(f.fileName) ? 'pdf' : /\.xlsx?$/i.test(f.fileName) ? 'xlsx' : 'file'}
                      name={f.fileName}
                      meta={f.createdAt ? shortDate(f.createdAt) : undefined}
                    >
                      <button
                        className="btn-quiet"
                        type="button"
                        aria-expanded={previewAttach?.id === f.id}
                        onClick={() => setPreviewAttach(previewAttach?.id === f.id ? null : f)}
                      >
                        {previewAttach?.id === f.id ? 'Ocultar' : 'Ver'}
                      </button>
                      {/\.(xlsx?)$/i.test(f.fileName) ? null : (
                        <a className="btn-quiet" href={`/api/files/${f.id}/inline`} target="_blank" rel="noreferrer">
                          Abrir
                        </a>
                      )}
                    </FileRow>
                    {previewAttach?.id === f.id ? (
                      <div className="surface hub-pane">
                        <div className="hub-pane__body">
                          <FileViewer
                            url={`/api/files/${f.id}/inline`}
                            fileName={f.fileName}
                            kind={f.kind}
                            cacheKey={f.createdAt}
                            fileId={f.id}
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : null}

      {drawer === 'historial' ? (
        <section className="surface hub-drawer">
          <div className="surface__head">
            <h3 className="surface__title">Historial de versiones</h3>
            <div className="sx-actions">
              {canHistoryPdf ? (
                <button className="btn-quiet" type="button" disabled={histBusy} onClick={() => void exportHistoryPdf()}>
                  {histBusy ? 'Generando…' : 'Exportar historial PDF'}
                </button>
              ) : null}
              <button className="icon-btn" type="button" aria-label="Cerrar el historial" onClick={() => setDrawer(null)}>
                <CloseIcon />
              </button>
            </div>
          </div>
          <div className="surface__body sx-stack">
            {histMsg ? (
              <p className="fx-problem" role="alert">
                {histMsg}
              </p>
            ) : null}
            <RevisionHistory
              path={`/checklists/${activeChecklist.id}/revisions`}
              reloadKey={revision}
              emptyHint="Las revisiones se crean al guardar, no con el autoguardado."
            />
            {(activeChecklist.versions || []).length && !locked ? (
              <details className="disclose">
                <summary>Restaurar una versión anterior</summary>
                <ul className="fmt-versions" role="list">
                  {(activeChecklist.versions || []).map((v) => (
                    <li key={v.id} className="fmt-versions__row">
                      <span className="fmt-versions__main">
                        <span className="fmt-versions__who">{v.editedBy?.fullName || 'Sin nombre'}</span>
                        <span className="fmt-versions__meta">
                          {shortDateTime(v.createdAt)}
                          {v.note ? `, ${v.note}` : ''}
                        </span>
                      </span>
                      <button
                        className="btn-quiet"
                        type="button"
                        disabled={saving}
                        onClick={() => onRestoreVersion(v.id)}
                      >
                        Restaurar
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* ── Captura ── */}

      <div className="toolbar-row hub-tools">
        <div className="hub-toolbar__group">
          {!readOnly ? (
            <>
              <input
                className="hub-search"
                type="search"
                placeholder="Buscar campo…"
                aria-label="Buscar campo dentro del formato"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              <button
                className={`btn-quiet hub-pending ${onlyPending ? 'is-on' : ''}`}
                type="button"
                aria-pressed={onlyPending}
                onClick={() => setOnlyPending((v) => !v)}
              >
                Solo pendientes
              </button>
            </>
          ) : null}
          {stats.perSection.length > 1 ? (
            <select className="hub-jump" aria-label="Ir a una sección" value="" onChange={(e) => jumpTo(e.target.value)}>
              <option value="">Ir a sección…</option>
              {stats.perSection.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.done}/{s.total})
                </option>
              ))}
            </select>
          ) : null}
        </div>
        <Seg
          label="Cómo capturar"
          value={mode}
          onChange={setMode}
          options={[
            { key: 'sheet', label: 'Documento' },
            { key: 'form', label: 'Lista' },
          ]}
        />
      </div>

      {mode === 'sheet' ? (
        <ExpandBox title={activeChecklist.title} dirty={autosave.dirty} quietTitle>
          <FormatSheet
            key={activeChecklist.id}
            event={event}
            checklist={activeChecklist}
            sections={visibleSections}
            readOnly={readOnly}
            files={checklistFiles}
            onUpdateItem={onUpdateItem}
            onUpload={readOnly ? undefined : onUpload}
            progress={progress}
            signatureLabels={sigLabels}
            signerName={userFullName}
            canSign={canSign}
            onSign={onSignChecklist}
          />
        </ExpandBox>
      ) : (
        <div className="hub-sections">
          {!visibleSections.length ? (
            <div className="surface">
              <EmptyLite
                icon="✓"
                title={onlyPending ? 'No queda nada pendiente' : `Ningún campo coincide con «${q}»`}
                text={onlyPending ? 'Entrégalo para que lo autoricen.' : undefined}
              >
                <button
                  className="btn ghost"
                  type="button"
                  onClick={() => {
                    setQ('');
                    setOnlyPending(false);
                  }}
                >
                  Ver todos los campos
                </button>
              </EmptyLite>
            </div>
          ) : (
            visibleSections.map((section) => {
              const stat = stats.perSection.find((s) => s.id === section.id);
              const isCollapsed = collapsed.has(section.id);
              const checkItems = section.items.filter(isCheckItem);
              const allChecked = checkItems.length > 0 && checkItems.every((it) => it.done);
              const complete = !!stat && stat.total > 0 && stat.done === stat.total;
              return (
                <section className="surface hub-sec" key={section.id} id={`chk-sec-${section.id}`}>
                  <div className="hub-sec__head">
                    <button
                      type="button"
                      className="hub-sec__toggle"
                      aria-expanded={!isCollapsed}
                      onClick={() => toggleSection(section.id)}
                    >
                      <span className="hub-sec__chev" aria-hidden>
                        <svg viewBox="0 0 24 24" width="16" height="16" focusable="false">
                          <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        </svg>
                      </span>
                      <h3 className="hub-sec__title">{section.title}</h3>
                      {stat ? (
                        <span className={`hub-sec__count ${complete ? 'is-complete' : ''}`}>
                          {stat.done}/{stat.total}
                        </span>
                      ) : null}
                    </button>
                    {checkItems.length > 1 && !readOnly && !isCollapsed ? (
                      <button className="btn-quiet" type="button" onClick={() => onUpdateSection(section.id, !allChecked)}>
                        {allChecked ? 'Desmarcar todo' : 'Marcar todo'}
                      </button>
                    ) : null}
                  </div>

                  {!isCollapsed ? (
                    <div
                      className={`hub-sec__body ${
                        section.layout === 'header' || section.id === 'encabezado'
                          ? 'hub-sec__body--grid'
                          : section.layout === 'columns' || (checkItems.length === section.items.length && checkItems.length > 6)
                            ? 'hub-sec__body--columns'
                            : ''
                      }`}
                    >
                      {section.items.map((item) => {
                        if (isParagraphItem(item)) {
                          // Texto fijo del documento (condiciones, aceptación): se lee, no se captura.
                          return (
                            <p key={item.id} className="hub-para">
                              {item.label}
                            </p>
                          );
                        }
                        if (isCheckItem(item)) {
                          return (
                            <CheckRow
                              key={item.id}
                              item={item}
                              readOnly={readOnly}
                              onPatch={(patch) => onUpdateItem(section.id, item.id, patch)}
                            />
                          );
                        }
                        const fid = `fld-${section.id}-${item.id}`;
                        const single = SINGLE_CONTROL.has(item.type);
                        const labelText = (
                          <>
                            {item.label}
                            {item.optional ? <span className="hub-field__opt"> · opcional</span> : null}
                          </>
                        );
                        return (
                          <div
                            key={item.id}
                            className={`hub-field hub-field--${item.type || 'text'} ${item.optional ? 'is-optional' : ''}`}
                            style={item.cols ? { gridColumn: `span ${Math.min(12, Math.max(2, item.cols))}` } : undefined}
                            role={single ? undefined : 'group'}
                            aria-labelledby={single ? undefined : `${fid}-lbl`}
                          >
                            {single ? (
                              <label className="hub-field__label" id={`${fid}-lbl`} htmlFor={fid}>
                                {labelText}
                              </label>
                            ) : (
                              <span className="hub-field__label" id={`${fid}-lbl`}>
                                {labelText}
                              </span>
                            )}
                            <div className="hub-field__control">
                              <FieldControl
                                item={item}
                                id={fid}
                                readOnly={readOnly}
                                files={checklistFiles}
                                onPatch={(patch) => onUpdateItem(section.id, item.id, patch)}
                                onUpload={readOnly ? undefined : onUpload}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </section>
              );
            })
          )}
          <section className="surface hub-sec hub-sec--firmas">
            <div className="hub-sec__head">
              <h3 className="hub-sec__title">Firmas</h3>
            </div>
            <div className="hub-sec__body">
              <FormatSignatures
                labels={sigLabels}
                delivered={activeChecklist.deliveredSignature}
                authorized={activeChecklist.authorizedSignature}
                readOnly={readOnly}
                sealed={status === 'SEALED'}
                signerName={userFullName}
                canSign={canSign}
                onSign={onSignChecklist}
              />
            </div>
          </section>
        </div>
      )}
      {flash}
    </div>
  );
}
