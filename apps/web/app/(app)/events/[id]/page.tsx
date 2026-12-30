'use client';

import { askConfirm } from '@/components/ui/AskDialog';
import Link from 'next/link';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell/AppShell';
import { EventDetailSkeleton } from '@/components/events/EventDetailSkeleton';
import { EventTabBar } from '@/components/events/EventTabBar';
import { useEventTab } from '@/components/events/useEventTab';
import { EventPosterCard } from '@/components/events/EventPosterCard';
import { EventCierreCard } from '@/components/events/EventCierreCard';
import { canViewClosing } from '@/lib/cierre';
import { EventHero, type HeroMenuItem } from '@/components/ui/EventHero';
import { ErrorState } from '@/components/ui/LoadState';
import { FlashMessage } from '@/components/ui/PageChrome';
import { ApiError, api, isRevisionConflict, userMessage, type RevisionConflict } from '@/lib/api';
import { ConflictNotice } from '@/components/ui/ConflictNotice';
import { useUser } from '@/lib/user-context';
import { userHasPermission } from '@/lib/access-matrix';
import {
  canApproveFormat,
  canEditCampaign,
  canEditEventInfo,
  canEditTestigos,
  canEditTicketing,
  canSeeModule,
  formatRuleKey,
  hasPermission,
  isDirectionRole,
  type EventModule,
  type RoleKey as RbacRoleKey,
} from '@arta/rbac';
import { REVIEW_APPROVER_ROLES } from '@/lib/review-flow';
import { isEventDone } from '@/components/events/checklist-progress';
import { EventOverviewPanel } from '@/components/events/EventOverviewPanel';
import { EventEditModal } from '@/components/events/EventEditModal';
import {
  EventAdendumPanel,
  EventCampaignPanel,
  EventChecklistsPanel,
  EventFilesPanel,
  EventFinancePanel,
  EventPurchaseOrdersPanel,
  EventSponsorsPanel,
  EventTasksPanel,
  EventTicketingPanel,
  EventWitnessPanel,
  preloadTab,
} from '@/components/events/lazy-panels';
import {
  CHECKLIST_FILE_MODULE,
  FINANCE_FILE_MODULE,
  GENERAL_FILE_MODULE,
  type Checklist,
  type ChecklistItem,
  type DirUser,
  type DocStatus,
  type EventDetail,
  type EventFile,
  type FlashAction,
  type Tab,
  type Task,
} from '@/components/events/event-detail.types';

export default function EventDetailPage() {
  // El marco va por fuera del Suspense: cargando, con error o listo, es el mismo `AppShell` y no se
  // vuelve a montar (campana, buscador, chat) al llegar el evento (rendimiento-03).
  return (
    <Suspense
      fallback={
        <AppShell title="Evento">
          <EventDetailSkeleton />
        </AppShell>
      }
    >
      <EventDetailInner />
    </Suspense>
  );
}

type FlashVariant = 'success' | 'error' | 'info' | 'warn';

/**
 * Hub del evento.
 *
 * Junta 11-09-2026: cada pestaña es un panel autónomo que guarda por su cuenta
 * y avisa con `onChanged`. Aquí quedan solo lo que cruza pestañas —el evento,
 * los permisos, los mensajes— y los formatos y tareas, que ya funcionaban así.
 */
function EventDetailInner() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const id = params.id as string;
  const { user } = useUser();
  const { tab, selectTab } = useEventTab();
  /** Último `?checklist=` que se abrió: así un segundo enlace al mismo evento con otro formato sí abre. */
  const checklistBootRef = useRef<string | null>(null);
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [loading, setLoading] = useState(true);
  /** La carga del evento falló: `missing` si el servidor dice que ya no existe. */
  const [loadError, setLoadError] = useState<{ missing: boolean; error: unknown } | null>(null);
  const [activeChecklist, setActiveChecklist] = useState<Checklist | null>(null);
  /** Sube cada vez que el checklist viene del servidor: el autoguardado del
   * panel usa esto para volver a tomar la línea base y no reenviar lo mismo. */
  const [checklistRevision, setChecklistRevision] = useState(0);
  /** Choque de edición concurrente pendiente de resolver por la persona. */
  const [conflict, setConflict] = useState<RevisionConflict | null>(null);
  const [resolvingConflict, setResolvingConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [msgVariant, setMsgVariant] = useState<FlashVariant>('success');
  /** Un enlace o una acción dentro del aviso («Abrir el siguiente» tras autorizar un formato, «Escribirle»). */
  const [msgAction, setMsgAction] = useState<FlashAction | null>(null);
  const [directory, setDirectory] = useState<DirUser[]>([]);
  const [taskForm, setTaskForm] = useState({
    title: '',
    module: '',
    assigneeIds: [] as string[],
    dueAt: '',
    detail: '',
  });
  const [previewFile, setPreviewFile] = useState<EventDetail['files'][0] | null>(null);
  const [editingMeta, setEditingMeta] = useState(false);
  /** Pestañas ya abiertas: se quedan montadas y ocultas, para no volver a pedir todo al regresar (rendimiento-16). */
  const [visited, setVisited] = useState<Set<Tab>>(() => new Set([tab]));
  useEffect(() => {
    setVisited((prev) => (prev.has(tab) ? prev : new Set(prev).add(tab)));
  }, [tab]);

  const closed = event?.status === 'CLOSED' || event?.status === 'CANCELLED';
  /**
   * Cerrado, cancelado o con su última fecha antes de hoy (hora de Puebla): la miga
   * de la barra regresa a los eventos pasados, no a los actuales.
   */
  const pastEvent = closed || isEventDone(event);
  const role = user?.roleKey || '';
  const has = (perms: string[]) => userHasPermission(role, user?.permissions || [], [...perms, 'everything']);
  // Qué ve y qué edita cada quien, por negocio (01-11-2026, docs/ROLES-Y-PERMISOS.md).
  const entity = event?.entity ?? '';
  const see = (module: EventModule) => !!user && canSeeModule(user, entity, module);
  const canEditEvent = !!user && canEditEventInfo(user, entity);
  const canClose = has(['event.close']) && canEditEvent;
  const canFinance = has(['corrida.edit']);
  const canUploadFinance = has(['corrida.upload', 'corrida.edit']);
  const canSeeFinance = see('corrida');
  const canCampaign = !!user && canEditCampaign(user, entity);
  const canSeeCampaign = see('campaign');
  const canTicketing = !!user && canEditTicketing(user, entity);
  const canSeeTicketing = see('ticketing');
  const canSeeSponsors = see('convenios');
  // Adam (12-12-2026): compras y dirección levantan OC y adendums.
  const canMakePo = hasPermission(role as RbacRoleKey, user?.permissions || [], 'po.edit');
  const canVendorPin = has(['vendor.pin']);
  const canAuthorize = has(['po.authorize']);
  const canMarkPaid = has(['po.mark_paid']);
  const canSponsorEdit = has(['convenios.edit']);
  const canPo = see('po');
  const canApproveCampaign = REVIEW_APPROVER_ROLES.has(role);
  const canReopen = isDirectionRole(role);
  const canDeleteEvent = canReopen;
  const canCreateEvent = canEditEvent && has(['event.create']);
  // Los mismos permisos que abren Anticipos en el menú.
  /** Dirección borra cualquier tarea del evento; los demás solo la que pidieron. */
  const canDeleteAnyTask = isDirectionRole(role);

  const load = useCallback(async () => {
    const data = await api<EventDetail>(`/events/${id}`);
    setEvent(data);
    setLoadError(null);
    if (activeChecklist) {
      try {
        const full = await api<Checklist>(`/checklists/${activeChecklist.id}`);
        setActiveChecklist(full);
        setChecklistRevision((r) => r + 1);
      } catch {
        const refreshed = data.checklists.find((c) => c.id === activeChecklist.id);
        if (refreshed) {
          setActiveChecklist(refreshed);
          setChecklistRevision((r) => r + 1);
        }
      }
    }
  }, [id, activeChecklist?.id]);

  const firstLoad = useCallback(() => {
    setLoading(true);
    return load()
      .catch((e) => setLoadError({ missing: e instanceof ApiError && e.status === 404, error: e }))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    void firstLoad();
  }, [firstLoad]);

  // Con el Resumen ya pintado, el código de Producción se pide en un rato libre: el primer toque no espera.
  const loaded = !!event;
  useEffect(() => {
    if (!loaded) return;
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    const run = () => preloadTab('checklists', 'tasks');
    if (idle) idle(run);
    else {
      const t = window.setTimeout(run, 1500);
      return () => window.clearTimeout(t);
    }
  }, [loaded]);

  // Las tareas del evento solo van a quien trabaja en la entidad del evento (Arta o Auditorio).
  const eventEntity = event?.entity;
  useEffect(() => {
    if (!eventEntity) return;
    api<DirUser[]>(`/users/directory?entity=${encodeURIComponent(eventEntity)}`)
      .then(setDirectory)
      .catch(() => setDirectory([]));
  }, [eventEntity]);

  const flash = useCallback((text: string, variant: FlashVariant = 'success', action?: FlashAction) => {
    setMsg(text);
    setMsgAction(action ?? null);
    setMsgVariant(variant);
  }, []);

  // El alta llega con `?nuevo=1`: se confirma con el siguiente paso y se quita el parámetro (mismo path y
  // pestaña), para que recargar no vuelva a decir «creado» (critica-1-38, flujos-08). `?desde=` trae su
  // propio aviso con los formatos copiados.
  useEffect(() => {
    if (searchParams.get('nuevo') !== '1') return;
    const copied = searchParams.get('copiados');
    const origin = searchParams.get('de');
    const formats = copied === '1' ? '1 formato' : `${copied} formatos`;
    flash(
      copied && copied !== '0'
        ? `Evento creado con ${formats}${origin ? ` de «${origin}»` : ''}. Falta asignar responsables.`
        : 'Evento creado. Siguiente: elige sus formatos.',
    );
    if (searchParams.get('arte') === 'pendiente') {
      flash('El evento se creó, pero el arte no se subió. Súbelo en «Arte del evento».', 'error');
    }
    const params = new URLSearchParams(searchParams.toString());
    for (const key of ['nuevo', 'copiados', 'de', 'arte']) params.delete(key);
    const qs = params.toString();
    router.replace(qs ? `/events/${id}?${qs}` : `/events/${id}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  async function openChecklist(c: Checklist) {
    selectTab('checklists', { checklist: c.id });
    setActiveChecklist(c);
    setChecklistRevision((r) => r + 1);
    try {
      const full = await api<Checklist>(`/checklists/${c.id}`);
      setActiveChecklist(full);
      setChecklistRevision((r) => r + 1);
    } catch {
      /* keep list payload */
    }
  }

  /**
   * Cambia de pestaña. `extra.ver` es el grupo de Formatos que se abre (`pendientes`,
   * `revision`); al cambiar de pestaña sin él se quita de la URL, para no arrastrar
   * un filtro viejo. Una sola navegación: `selectTab` pone o quita todo junto.
   */
  function selectModule(next: Tab, extra?: { ver?: string; agregar?: boolean }) {
    if (next !== 'checklists') setActiveChecklist(null);
    setMsg('');
    selectTab(next, { ver: extra?.ver ?? null, agregar: extra?.agregar });
  }

  // Deep-link: ?checklist= — reacciona cada vez que cambia el formato pedido, no solo la primera vez.
  useEffect(() => {
    if (!event) return;
    const qChecklist = searchParams.get('checklist');
    if (!qChecklist || checklistBootRef.current === qChecklist) return;
    const found = event.checklists.find((c) => c.id === qChecklist);
    if (!found) return;
    checklistBootRef.current = qChecklist;
    openChecklist(found).catch(console.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event?.id, searchParams]);

  const modules = useMemo(() => {
    if (!event) return [];
    const concepts = event.campaign?.dataJson?.concepts?.length || 0;
    const convenios = event.campaign?.dataJson?.convenios?.length || 0;
    // Orden del cliente (01-11-2026): Resumen, Corrida, Campaña, Formatos, OC; lo demás como estaba.
    // El número de cada módulo sigue la regla escrita en TAB_GROUPS (EventTabBar): el total, como «Todas».
    // Minuta del 09-12-2026: en la barra solo Checklist, Campaña publicitaria, Órdenes de compra y Adendums (más
    // Resumen). Corrida, Convenios, Boletera, Tareas, Documentos y Testigos salen de la barra (`bar: false`), pero una
    // liga vieja o un aviso que los nombre todavía abre su panel: nada se borra.
    const all: Array<{ key: Tab; label: string; count: number; show: boolean; bar?: boolean }> = [
      { key: 'checklists', label: 'Checklist', count: event.checklists.length, show: see('formats') },
      { key: 'campaign', label: 'Campaña publicitaria', count: concepts, show: canSeeCampaign },
      { key: 'ocs', label: 'Órdenes de compra', count: event.purchaseOrders.filter((p) => p.paymentMethod !== 'ADENDUM').length, show: canPo },
      {
        key: 'adendum',
        label: 'Addendums',
        count: event.purchaseOrders.filter((p) => p.paymentMethod === 'ADENDUM').length,
        show: see('adendum'),
      },
      { key: 'finance', label: 'Corrida', count: 0, show: canSeeFinance, bar: false },
      { key: 'sponsors', label: 'Convenios', count: convenios, show: canSeeSponsors, bar: false },
      { key: 'ticketing', label: 'Boletera', count: 0, show: canSeeTicketing, bar: false },
      { key: 'tasks', label: 'Tareas', count: 0, show: see('tasks'), bar: false },
      { key: 'files', label: 'Documentos', count: 0, show: see('documents'), bar: false },
      { key: 'testigos', label: 'Testigos', count: 0, show: see('testigos'), bar: false },
    ];
    return all.filter((m) => m.show).map(({ key, label, count, bar }) => ({ key, label, count, bar: bar !== false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event, user, canPo, canSeeFinance, canSeeCampaign, canSeeSponsors, canSeeTicketing]);

  const visibleTabs = useMemo(() => new Set<Tab>(modules.map((m) => m.key)), [modules]);

  // Una liga vieja a una pestaña que aquí no existe (corrida en Auditorio) cae en Resumen.
  useEffect(() => {
    // Sin `user` todavía no hay pestañas que comparar: el evento puede llegar antes que la sesión.
    if (event && user && tab !== 'overview' && !visibleTabs.has(tab)) selectTab('overview');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event?.id, user, tab, visibleTabs]);

  /**
   * Refleja en la lista lateral lo que cambió del formato abierto, sin volver
   * a pedir el evento completo (checklists + OC + finanzas + boletera).
   */
  function mergeChecklistIntoEvent(c: Checklist) {
    setEvent((prev) =>
      prev
        ? {
            ...prev,
            checklists: prev.checklists.map((x) =>
              x.id === c.id
                ? {
                    ...x,
                    // Mandar a revisión o firmar deja el formato en 100 %: la
                    // píldora de la lista tiene que cambiar a la vez que la barra.
                    progressPct: c.progressPct,
                    status: c.status ?? x.status,
                    pdfUrl: c.pdfUrl ?? x.pdfUrl,
                    pdfGeneratedAt: c.pdfGeneratedAt ?? x.pdfGeneratedAt,
                    deliveredAt: c.deliveredAt ?? x.deliveredAt,
                    authorizedAt: c.authorizedAt ?? x.authorizedAt,
                    lastEditedBy: c.lastEditedBy ?? x.lastEditedBy,
                  }
                : x,
            ),
          }
        : prev,
    );
  }

  /** Checklist recién traído del servidor: re-sincroniza el autoguardado. */
  function applyChecklist(c: Checklist) {
    setActiveChecklist(c);
    setChecklistRevision((r) => r + 1);
    mergeChecklistIntoEvent(c);
  }

  /**
   * Autoguardado: guarda el JSON sin regenerar el PDF ni crear versión. Solo
   * se refleja el avance, nunca se pisa lo que la persona sigue escribiendo.
   */
  async function saveChecklistDraft(dataJson: Checklist['dataJson']) {
    if (!activeChecklist || closed) return;
    /*
     * `baseRevision` es lo que convierte el autoguardado en seguro: si alguien
     * guardó mientras tanto, el servidor responde 409 con el diff en vez de
     * dejar que se pisen. Y hay que quedarse con la revisión que devuelve, o
     * el siguiente autoguardado chocaría contra uno mismo.
     */
    const updated = await api<Checklist>(`/checklists/${activeChecklist.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        dataJson,
        draft: true,
        baseRevision: activeChecklist.revision,
      }),
    }).catch((e) => {
      // Se relanza a propósito: así la píldora de estado no dice «guardado».
      if (isRevisionConflict(e)) setConflict(e.body);
      throw e;
    });
    setActiveChecklist((prev) =>
      prev && prev.id === updated.id
        ? {
            ...prev,
            revision: updated.revision,
            progressPct: updated.progressPct,
            lastEditedAt: updated.lastEditedAt,
            lastEditedBy: updated.lastEditedBy,
          }
        : prev,
    );
    mergeChecklistIntoEvent(updated);
  }

  async function saveChecklist(options?: { overwrite?: boolean }) {
    // El contenido llega en una segunda petición: guardar antes de que aterrice
    // mandaría el formato sin datos.
    if (!activeChecklist?.dataJson || closed) return;
    setSaving(true);
    setMsg('');
    try {
      const updated = await api<Checklist>(`/checklists/${activeChecklist.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          dataJson: activeChecklist.dataJson,
          // Al pisar a propósito se manda la revisión del servidor, no la mía.
          baseRevision: options?.overwrite ? conflict?.currentRevision : activeChecklist.revision,
        }),
      });
      applyChecklist({ ...updated, versions: activeChecklist.versions });
      setConflict(null);
      flash('Formato guardado · PDF regenerado');
    } catch (e) {
      if (isRevisionConflict(e)) {
        // Nada de pisar ni de perder lo tecleado: decide la persona.
        setConflict(e.body);
        return;
      }
      flash(userMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  /** Borrador → Revisión → Aprobado → Sellado, y reabrir con motivo. */
  async function changeChecklistStatus(next: DocStatus, reason?: string) {
    if (!activeChecklist) return;
    setSaving(true);
    try {
      const updated = await api<Checklist>(`/checklists/${activeChecklist.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: next, reason }),
      });
      applyChecklist({ ...updated, versions: activeChecklist.versions });
      flash(
        next === 'SEALED'
          ? 'Formato sellado. Queda en solo lectura.'
          : next === 'APPROVED'
            ? 'Formato autorizado. Ya puedes sellarlo.'
            : next === 'REVIEW'
              ? 'Formato entregado. Le avisamos a quien autoriza.'
              : 'Regresado a borrador con tu comentario',
      );
      // Quien autoriza suele revisar varios seguidos: el aviso ofrece el siguiente entregado (flujos-39).
      if (next === 'APPROVED' && event) {
        const following = event.checklists.find((c) => c.id !== updated.id && c.status === 'REVIEW');
        if (following) setMsgAction({ label: 'Abrir el siguiente', run: () => void openChecklist(following) });
      }
    } catch (e) {
      flash(userMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  /** Descartar lo mío y quedarme con lo que hay guardado. */
  async function takeTheirs() {
    if (!activeChecklist) return;
    setResolvingConflict(true);
    try {
      const full = await api<Checklist>(`/checklists/${activeChecklist.id}`);
      applyChecklist(full);
      setConflict(null);
      flash('Se cargó la versión guardada');
    } catch (e) {
      flash(userMessage(e), 'error');
    } finally {
      setResolvingConflict(false);
    }
  }

  /** Guardar lo mío encima, con constancia en el historial. */
  async function keepMine() {
    setResolvingConflict(true);
    try {
      await saveChecklist({ overwrite: true });
    } finally {
      setResolvingConflict(false);
    }
  }

  async function signChecklist(kind: 'ENTREGADO' | 'AUTORIZADO', payload: { imageDataUrl: string; signerName: string }) {
    if (!activeChecklist || closed) return;
    try {
      const updated = await api<Checklist>(`/checklists/${activeChecklist.id}/sign`, {
        method: 'POST',
        body: JSON.stringify({ kind, ...payload }),
      });
      applyChecklist(updated);
      flash(`Firma ${kind.toLowerCase()} guardada`);
    } catch (e) {
      flash(userMessage(e), 'error');
    }
  }

  async function regeneratePdf() {
    if (!activeChecklist) return;
    try {
      const updated = await api<Checklist>(`/checklists/${activeChecklist.id}/pdf`, { method: 'POST' });
      applyChecklist({ ...updated, versions: activeChecklist.versions });
      flash('PDF regenerado');
    } catch (e) {
      flash(userMessage(e), 'error');
    }
  }

  async function restoreChecklistVersion(versionId: string) {
    if (!activeChecklist || closed) return;
    if (!(await askConfirm({ title: '¿Restaurar esta versión?', body: 'Se crea una nueva entrada en el historial y se regenera el PDF.', confirmLabel: 'Restaurar' }))) return;
    setSaving(true);
    setMsg('');
    try {
      const updated = await api<Checklist>(`/checklists/${activeChecklist.id}/restore/${versionId}`, {
        method: 'POST',
      });
      const full = await api<Checklist>(`/checklists/${activeChecklist.id}`);
      applyChecklist({ ...updated, versions: full.versions });
      flash('Versión restaurada · PDF regenerado');
    } catch (e) {
      flash(userMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  function updateItem(sectionId: string, itemId: string, patch: Partial<ChecklistItem>) {
    // Actualización funcional: «marcar toda la sección» dispara N cambios en
    // el mismo tick y con la forma anterior solo sobrevivía el último.
    setActiveChecklist((prev) =>
      prev?.dataJson
        ? {
            ...prev,
            dataJson: {
              sections: prev.dataJson.sections.map((s) =>
                s.id !== sectionId
                  ? s
                  : { ...s, items: s.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)) },
              ),
            },
          }
        : prev,
    );
  }

  /** Marcar / desmarcar de un golpe todas las casillas de una sección. */
  function updateSection(sectionId: string, done: boolean) {
    setActiveChecklist((prev) =>
      prev?.dataJson
        ? {
            ...prev,
            dataJson: {
              sections: prev.dataJson.sections.map((s) =>
                s.id !== sectionId
                  ? s
                  : {
                      ...s,
                      items: s.items.map((it) =>
                        it.type === 'check' || !it.type ? { ...it, done } : it,
                      ),
                    },
              ),
            },
          }
        : prev,
    );
  }

  /** Sube un adjunto; devuelve el archivo creado para que un campo del formato lo enlace. */
  async function onUpload(file: File): Promise<EventFile | void> {
    if (closed) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('eventId', id);
      if (activeChecklist) {
        fd.append('checklistId', activeChecklist.id);
        fd.append('module', CHECKLIST_FILE_MODULE);
      } else {
        fd.append('module', GENERAL_FILE_MODULE);
      }
      const created = await api<EventFile>('/uploads', { method: 'POST', body: fd });
      await load();
      flash(
        activeChecklist
          ? `${file.name} quedó en el formato «${activeChecklist.title}»`
          : `${file.name} quedó en Documentos generales`,
      );
      return created;
    } catch (e) {
      flash(userMessage(e), 'error');
    }
  }

  async function deleteFile(fileId: string) {
    if (!(await askConfirm({ title: '¿Eliminar este archivo?', danger: true }))) return;
    try {
      await api(`/uploads/${fileId}`, { method: 'DELETE' });
      if (previewFile?.id === fileId) setPreviewFile(null);
      flash('Archivo eliminado');
      await load();
    } catch (e) {
      flash(userMessage(e), 'error');
    }
  }

  async function eventAction(path: string, ok: string, question?: string, body?: string, confirmLabel?: string) {
    if (question && !(await askConfirm({ title: question, body, confirmLabel }))) return;
    try {
      await api(`/events/${id}/${path}`, { method: 'POST' });
      flash(ok);
      await load();
    } catch (e) {
      flash(userMessage(e), 'error');
    }
  }

  async function deleteEvent() {
    if (!(await askConfirm({ title: '¿Eliminar el evento?', body: 'Se borra con todo su contenido. No se puede deshacer.', confirmLabel: 'Eliminar evento', danger: true }))) return;
    try {
      await api(`/events/${id}`, { method: 'DELETE' });
      router.push('/events');
    } catch (e) {
      flash(userMessage(e), 'error');
    }
  }

  /**
   * Las acciones de tareas tocan una fila: recargar el evento completo
   * (checklists, OC, finanzas, boletera…) por un clic era el mayor
   * desperdicio de la pantalla.
   */
  function patchTaskInPlace(task: Task) {
    setEvent((prev) =>
      prev ? { ...prev, tasks: (prev.tasks || []).map((t) => (t.id === task.id ? task : t)) } : prev,
    );
  }

  async function createTask() {
    if (!taskForm.title || closed) return;
    try {
      const created = await api<Task>('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          eventId: id,
          title: taskForm.title,
          module: taskForm.module || undefined,
          detail: taskForm.detail || undefined,
          assigneeIds: taskForm.assigneeIds,
          dueAt: taskForm.dueAt || undefined,
        }),
      });
      const who = taskForm.assigneeIds
        .map((pid) => directory.find((d) => d.id === pid)?.fullName)
        .filter(Boolean)
        .join(', ');
      // Se conservan responsables y fecha: casi siempre se cargan varias seguidas.
      setTaskForm({ ...taskForm, title: '', detail: '' });
      flash(who ? `Tarea asignada a ${who} — le llega el aviso en su panel` : 'Tarea creada');
      setEvent((prev) => (prev ? { ...prev, tasks: [created, ...(prev.tasks || [])] } : prev));
    } catch (e) {
      flash(userMessage(e), 'error');
    }
  }

  /** Borra la tarea en el servidor y la quita de la lista; el aviso a los responsables lo manda el API. */
  async function deleteTask(taskId: string) {
    try {
      await api(`/tasks/${taskId}`, { method: 'DELETE' });
      setEvent((prev) => (prev ? { ...prev, tasks: (prev.tasks || []).filter((t) => t.id !== taskId) } : prev));
      flash('Tarea eliminada');
    } catch (e) {
      flash(userMessage(e), 'error');
    }
  }

  /** Cambio optimista de una tarea con vuelta atrás si el servidor lo rechaza. */
  async function patchTask(taskId: string, local: Partial<Task>, body: Record<string, unknown>, ok?: string) {
    const snapshot = event?.tasks || [];
    setEvent((prev) =>
      prev ? { ...prev, tasks: (prev.tasks || []).map((t) => (t.id === taskId ? { ...t, ...local } : t)) } : prev,
    );
    try {
      patchTaskInPlace(await api<Task>(`/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify(body) }));
      if (ok) flash(ok);
    } catch (e) {
      setEvent((prev) => (prev ? { ...prev, tasks: snapshot } : prev));
      flash(userMessage(e), 'error');
    }
  }

  if (!event) {
    return (
      <AppShell title="Evento">
        {loadError && !loading ? (
          <div className="stack page-workspace ev-detail">
            {loadError.missing ? (
              <ErrorState title="Este evento ya no existe o lo movieron" detail="Búscalo en la lista de eventos.">
                <a className="btn ghost" href="/events">
                  Ver eventos
                </a>
              </ErrorState>
            ) : (
              <ErrorState title="No pudimos abrir este evento" error={loadError.error} onRetry={firstLoad}>
                <a className="btn-quiet" href="/events">
                  Ver todos los eventos
                </a>
              </ErrorState>
            )}
          </div>
        ) : (
          <EventDetailSkeleton />
        )}
      </AppShell>
    );
  }

  // Se edita en una ventana sobre la pestaña donde está la persona: ya no hay que ir a buscar el formulario.
  const editMeta = () => setEditingMeta(true);
  const reopen = () => void eventAction('reopen', 'Evento reabierto');

  const menu: HeroMenuItem[] = [
    // En el teléfono, fuera de Resumen, el encabezado esconde sus botones: aquí siguen a la mano.
    ...(tab !== 'overview' && !closed && canEditEvent ? [{ label: 'Editar datos', phoneOnly: true, onClick: editMeta }] : []),
    ...(tab !== 'overview' && closed && canReopen ? [{ label: 'Reabrir', phoneOnly: true, onClick: reopen }] : []),
    // El canal del evento en el chat (`/chat?event=` lo crea o lo abre).
    { label: 'Chat del evento', onClick: () => router.push(`/chat?event=${encodeURIComponent(id)}`) },
    // Mismo recinto, promotor y formatos para la siguiente fecha (flujos-36): la fecha se pone en el alta.
    ...(canCreateEvent
      ? [{ label: 'Duplicar evento', onClick: () => router.push(`/events/new?desde=${encodeURIComponent(id)}`) }]
      : []),
    ...(!closed && canClose
      ? [
          {
            label: 'Cerrar evento',
            separatorBefore: true,
            onClick: () => void eventAction('close', 'Evento cerrado. Queda en solo lectura.', '¿Cerrar el evento?', 'Todo queda en solo lectura. Dirección lo puede reabrir.', 'Cerrar evento'),
          },
          {
            label: 'Cancelar evento',
            onClick: () => void eventAction('cancel', 'Evento cancelado', '¿Cancelar el evento?', 'Sale de los eventos activos y todo queda en solo lectura. Dirección lo puede reabrir.', 'Cancelar evento'),
          },
        ]
      : []),
    // Solo lo irreversible va en rojo, y en su propio grupo al final.
    ...(canDeleteEvent
      ? [{ label: 'Eliminar evento', danger: true, separatorBefore: true, onClick: () => void deleteEvent() }]
      : []),
  ];

  const panel = { event, closed, onChanged: load, flash };
  /** Panel visible o ya visitado (y permitido): se queda montado, oculto si no es la pestaña activa. */
  const keep = (key: Tab, allowed = true) => allowed && (tab === key || visited.has(key));

  return (
    <AppShell title={event.name} backTo={pastEvent ? { href: '/events?scope=past', label: 'Eventos' } : undefined}>
      <div className="stack page-workspace ev-detail">
        <EventHero
          event={event}
          dense={tab !== 'overview'}
          actions={
            <>
              {!closed && canEditEvent ? (
                <button className="btn ghost btn-sm" type="button" onClick={editMeta}>
                  Editar datos
                </button>
              ) : null}
              {closed && canReopen ? (
                <button className="btn btn-sm" type="button" onClick={reopen}>
                  Reabrir
                </button>
              ) : null}
            </>
          }
          menu={menu}
        />

        <EventTabBar tab={tab} modules={modules.filter((m) => m.bar)} onSelect={selectModule} />

        {msg ? (
          <FlashMessage variant={msgVariant} onDismiss={() => setMsg('')}>
            {msg}
            {msgAction?.href ? (
              <>
                {' '}
                <Link className="flash__action" href={msgAction.href} onClick={() => setMsg('')}>
                  {msgAction.label}
                </Link>
              </>
            ) : msgAction?.run ? (
              <>
                {' '}
                <button
                  type="button"
                  className="flash__action"
                  onClick={() => {
                    setMsg('');
                    msgAction.run?.();
                  }}
                >
                  {msgAction.label}
                </button>
              </>
            ) : null}
          </FlashMessage>
        ) : null}
        {closed ? <FlashMessage variant="warn">Evento cerrado: todo queda en solo lectura.</FlashMessage> : null}

        {tab === 'overview' && (
          <EventOverviewPanel
            {...panel}
            onEdit={editMeta}
            canVendorPin={canVendorPin}
            canEdit={canEditEvent}
            canApproveFormat={user ? (c) => canApproveFormat(user, event.entity, formatRuleKey(c.template)) : undefined}
            canAuthorizePo={canAuthorize}
            onOpenChecklist={openChecklist}
            onGoModule={selectModule}
            visibleTabs={visibleTabs}
          />
        )}
        {/* Cierre (minuta 09-12-2026, borrador): en el Resumen, cuando el evento ya empezó o se cerró. */}
        {tab === 'overview' &&
        canViewClosing(user) &&
        (closed || (event.startsAt && new Date(event.startsAt).getTime() < Date.now())) ? (
          <EventCierreCard eventId={event.id} flash={flash} />
        ) : null}

        {conflict && tab === 'checklists' ? (
          <ConflictNotice
            conflict={conflict}
            busy={resolvingConflict || saving}
            onTakeTheirs={takeTheirs}
            onKeepMine={keepMine}
            onDismiss={() => setConflict(null)}
          />
        ) : null}

        {keep('checklists') && (
          <div className="ev-panel" hidden={tab !== 'checklists'}>
            {!activeChecklist ? <EventPosterCard {...panel} canEdit={canEditEvent} /> : null}
            <EventChecklistsPanel
              event={event}
              activeChecklist={activeChecklist}
              closed={closed}
              access={user ?? { roleKey: role }}
              saving={saving}
              userFullName={user?.fullName || ''}
              revision={checklistRevision}
              onOpenChecklist={openChecklist}
              onClearChecklist={() => {
                setActiveChecklist(null);
                // Sin `?checklist=` en la URL, el mismo enlace vuelve a abrir el formato la próxima vez.
                checklistBootRef.current = null;
                selectTab('checklists');
              }}
              onSaveChecklist={saveChecklist}
              onChangeStatus={changeChecklistStatus}
              roleKey={role}
              onAutosaveChecklist={saveChecklistDraft}
              onRegeneratePdf={regeneratePdf}
              onUpload={onUpload}
              onUpdateItem={updateItem}
              onUpdateSection={updateSection}
              onSignChecklist={signChecklist}
              onRestoreVersion={restoreChecklistVersion}
              onFilesChanged={load}
              directory={directory}
            />
          </div>
        )}

        {keep('ocs', canPo) && (
          <div className="ev-panel" hidden={tab !== 'ocs'}>
            <EventPurchaseOrdersPanel
              {...panel}
              canCreate={canMakePo}
              canAuthorize={canAuthorize}
              canMarkPaid={canMarkPaid}
              currentUserName={user?.fullName || ''}
            />
          </div>
        )}

        {keep('finance', canSeeFinance) && (
          <div className="ev-panel" hidden={tab !== 'finance'}>
            <EventFinancePanel {...panel} canEdit={canFinance} canUpload={canUploadFinance} />
          </div>
        )}

        {keep('campaign', canSeeCampaign) && (
          <div className="ev-panel" hidden={tab !== 'campaign'}>
            <EventCampaignPanel
              {...panel}
              canEdit={canCampaign}
              canApprove={canApproveCampaign}
              canMarkPaid={canMarkPaid}
              onCreatePo={canMakePo ? () => selectModule('ocs') : undefined}
            />
          </div>
        )}

        {keep('sponsors', canSeeSponsors) && (
          <div className="ev-panel" hidden={tab !== 'sponsors'}>
            <EventSponsorsPanel
              {...panel}
              canEdit={canSponsorEdit}
              canCampaignEdit={canCampaign}
              canApprove={canApproveCampaign}
              canMarkPaid={canMarkPaid}
            />
          </div>
        )}

        {keep('ticketing', canSeeTicketing) && (
          <div className="ev-panel" hidden={tab !== 'ticketing'}>
            <EventTicketingPanel {...panel} canEdit={canTicketing} />
          </div>
        )}

        {keep('tasks', see('tasks')) && (
          <div className="ev-panel" hidden={tab !== 'tasks'}>
            <EventTasksPanel
              focusTaskId={searchParams.get('task')}
              focusDo={searchParams.get('do')}
              closed={closed}
              tasks={event.tasks || []}
              directory={directory}
              currentUserId={user?.id}
              taskForm={taskForm}
              setTaskForm={setTaskForm}
              onCreateTask={createTask}
              onSetTaskStatus={(taskId, status) => patchTask(taskId, { status }, { status })}
              onReassignTask={(taskId, assigneeIds) => {
                const people = assigneeIds
                  .map((pid) => directory.find((d) => d.id === pid))
                  .filter(Boolean)
                  .map((p) => ({ id: p!.id, fullName: p!.fullName }));
                return patchTask(
                  taskId,
                  {
                    assigneeId: people[0]?.id ?? null,
                    assignee: people[0] ?? null,
                    assigneeIds: people.map((p) => p.id),
                    assignees: people,
                  },
                  { assigneeIds },
                  people.length ? 'Responsables actualizados — se avisó a quien se sumó' : 'Tarea sin asignar',
                );
              }}
              onSetTaskDue={(taskId, dueAt) => patchTask(taskId, { dueAt: dueAt || null }, { dueAt: dueAt || null })}
              onEditTask={(taskId, next) =>
                patchTask(taskId, next, { title: next.title, detail: next.detail }, 'Tarea actualizada')
              }
              onDeleteTask={deleteTask}
              canDeleteAnyTask={canDeleteAnyTask}
              onTaskUpdated={patchTaskInPlace}
            />
          </div>
        )}

        {keep('adendum', see('adendum')) && (
          <div className="ev-panel" hidden={tab !== 'adendum'}>
            <EventAdendumPanel {...panel} canCreate={canMakePo} onCreate={() => selectModule('ocs')} />
          </div>
        )}

        {keep('testigos', see('testigos')) && (
          <div className="ev-panel" hidden={tab !== 'testigos'}>
            <EventWitnessPanel
              eventId={event.id}
              closed={closed}
              canEdit={!!user && canEditTestigos(user, event.entity)}
              flash={flash}
            />
          </div>
        )}

        {keep('files', see('documents')) && (
          <div className="ev-panel" hidden={tab !== 'files'}>
            <EventFilesPanel
              eventId={id}
              closed={closed || !canEditEvent}
              files={event.files}
              checklists={event.checklists.map((c) => ({ id: c.id, title: c.title }))}
              previewFile={previewFile}
              setPreviewFile={setPreviewFile}
              onUpload={async (f) => {
                await onUpload(f);
              }}
              onDeleteFile={deleteFile}
              onFilesChanged={load}
            />
          </div>
        )}
      </div>
      <EventEditModal event={event} open={editingMeta} onClose={() => setEditingMeta(false)} onSaved={load} flash={flash} />
    </AppShell>
  );
}
