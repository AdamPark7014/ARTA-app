'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell/AppShell';
import { askConfirm } from '@/components/ui/AskDialog';
import { AssigneesPicker } from '@/components/ui/AssigneesPicker';
import { BulkBar, SelectCheck } from '@/components/ui/BulkBar';
import { Seg } from '@/components/ui/Lite';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { FieldSearch, FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { api, userMessage } from '@/lib/api';
import { useStickyState } from '@/lib/use-sticky-state';
import { useUser } from '@/lib/user-context';
import { DueChip } from '@/components/tasks/DueChip';
import { TaskBoard } from '@/components/tasks/TaskBoard';
import { TaskDeliveryModal } from '@/components/tasks/TaskDeliveryModal';
import { TaskDetail } from '@/components/tasks/TaskDetail';
import { TaskRow } from '@/components/tasks/TaskRow';
import {
  daysBetween,
  isTaskAssignee,
  taskAssigneeIds,
  taskAssigneeNames,
  taskNeedsApproval,
  todayKey,
  type TaskRecord,
} from '@/components/tasks/task-types';

type DirUser = { id: string; fullName: string; title?: string | null; roleKey?: string };
type EventRow = { id: string; name: string; status: string };

type View = 'mine' | 'requested' | 'team';
type Bucket = 'overdue' | 'today' | 'week' | 'later' | 'someday' | 'done';
type GroupMode = 'due' | 'assignee' | 'none';
type QuickFilter = 'open' | 'today' | 'overdue' | 'approval' | 'blocked' | 'done' | 'all';
type LoadStatus = 'loading' | 'ok' | 'error';
type Toast = { text: string; showView?: View };

const VIEW_LABEL: Record<View, string> = {
  mine: 'Mías',
  requested: 'Las que pedí',
  team: 'Todas',
};

/** Para el título de los grupos y los mensajes de error: la vista en una frase. */
const VIEW_NOUN: Record<View, string> = {
  mine: 'tus tareas',
  requested: 'las tareas que pediste',
  team: 'las tareas del equipo',
};

const VIEW_ENDPOINT: Record<View, string> = {
  mine: '/tasks/mine',
  requested: '/tasks/requested',
  team: '/tasks/workload',
};

const BUCKET_ORDER: Bucket[] = ['overdue', 'today', 'week', 'later', 'someday', 'done'];

const BUCKET_LABEL: Record<Bucket, string> = {
  overdue: 'Vencidas',
  today: 'Para hoy',
  week: 'Esta semana',
  later: 'Más adelante',
  someday: 'Sin fecha',
  done: 'Hechas',
};

const QUICK_LABEL: Record<QuickFilter, string> = {
  open: 'Pendientes',
  today: 'Para hoy',
  overdue: 'Vencidas',
  approval: 'Por aprobar',
  blocked: 'Bloqueadas',
  done: 'Hechas',
  all: 'Todas',
};

const emptyForm = { title: '', detail: '', module: '', assigneeIds: [] as string[], eventId: '', dueAt: '' };

/** Arturo, José Luis, Marisol, Leida + gerencias. */
const TEAM_ROLES = new Set(['super_admin', 'dir_general', 'dir_adjunta', 'gerente_arta', 'dir_auditorio', 'convenios']);

/** Además de quien la pidió, dirección puede aprobar o pedir cambios a una entrega. */
const REVIEW_ROLES = new Set(['dir_general', 'dir_adjunta']);

/**
 * Ligas del inicio y de los avisos (`/tasks?filtro=vencidas&vista=equipo`): la URL manda sobre
 * lo que la persona dejó elegido la última vez, y los filtros quedan como dice la liga.
 */
const FILTRO_PARAM: Record<string, QuickFilter> = {
  vencidas: 'overdue',
  abiertas: 'open',
  pendientes: 'open',
  hoy: 'today',
  'por-aprobar': 'approval',
  todas: 'all',
  bloqueadas: 'blocked',
  hechas: 'done',
};

const VISTA_PARAM: Record<string, View> = {
  mias: 'mine',
  pedidas: 'requested',
  equipo: 'team',
};

/**
 * Las fechas de vencimiento se guardan como medianoche UTC. Comparar con
 * `new Date()` local corría un día en México, así que todo el cálculo se hace
 * sobre la parte `YYYY-MM-DD` de la cadena.
 */
function bucketOf(t: TaskRecord, today: string): Bucket {
  if (t.status === 'DONE') return 'done';
  if (!t.dueAt) return 'someday';
  const diff = daysBetween(today, t.dueAt.slice(0, 10));
  if (diff < 0) return 'overdue';
  if (diff === 0) return 'today';
  if (diff <= 7) return 'week';
  return 'later';
}

function isOverdue(t: TaskRecord, today: string) {
  return t.status !== 'DONE' && !!t.dueAt && bucketOf(t, today) === 'overdue';
}

function isDueToday(t: TaskRecord, today: string) {
  return t.status !== 'DONE' && (t.dueAt || '').slice(0, 10) === today;
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg className={`tk-group__chev ${open ? 'is-open' : ''}`} viewBox="0 0 24 24" width="16" height="16" aria-hidden focusable="false">
      <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function TasksPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Tareas">
          <div className="stack page-workspace tk-page">
            <Skeleton shape="list" count={6} label="Cargando tareas" />
          </div>
        </AppShell>
      }
    >
      <TasksPageInner />
    </Suspense>
  );
}

function TasksPageInner() {
  const { entity, user } = useUser();
  const router = useRouter();
  const searchParams = useSearchParams();
  const focusId = searchParams.get('task');
  const focusDo = searchParams.get('do');
  const filtroParam = searchParams.get('filtro');
  const vistaParam = searchParams.get('vista');
  const nuevaParam = searchParams.get('nueva');
  const canSeeTeam = TEAM_ROLES.has(user?.roleKey || '');
  const [view, setView] = useStickyState<View>('tasks.view', canSeeTeam ? 'requested' : 'mine');
  const [quick, setQuick] = useStickyState<QuickFilter>('tasks.quick', 'open');
  const [group, setGroup] = useStickyState<GroupMode>('tasks.group', 'due');
  const [layout, setLayout] = useStickyState<'list' | 'board'>('tasks.layout', 'list');
  const [rows, setRows] = useState<TaskRecord[]>([]);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [loadError, setLoadError] = useState('');
  const [directory, setDirectory] = useState<DirUser[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [fetchedFocus, setFetchedFocus] = useState<TaskRecord | null>(null);
  const [q, setQ] = useState('');
  const [who, setWho] = useState('all');
  const [form, setForm] = useState(emptyForm);
  const [advanced, setAdvanced] = useState(false);
  const [composing, setComposing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [toast, setToast] = useState<Toast | null>(null);
  const [error, setError] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set(['done']));
  const [deliveryTask, setDeliveryTask] = useState<TaskRecord | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const today = todayKey();
  const meId = user?.id;
  const isReviewer = REVIEW_ROLES.has(user?.roleKey || '');

  useEffect(() => {
    if (view === 'team' && !canSeeTeam) setView('mine');
  }, [view, canSeeTeam, setView]);

  // `?filtro=` y `?vista=` pisan el estado recordado cada vez que cambian en la URL.
  useEffect(() => {
    const quickFromUrl = filtroParam ? FILTRO_PARAM[filtroParam] : undefined;
    if (quickFromUrl) setQuick(quickFromUrl);
    const viewFromUrl = vistaParam ? VISTA_PARAM[vistaParam] : undefined;
    if (viewFromUrl) setView(viewFromUrl === 'team' && !canSeeTeam ? 'mine' : viewFromUrl);
  }, [filtroParam, vistaParam, canSeeTeam, setQuick, setView]);

  // `?nueva=1`, el botón «Nueva tarea» del inicio: el alta abierta y el cursor en el título. El campo
  // aparece cuando ya hay sesión, así que se insiste hasta encontrarlo (una vez por liga).
  const nuevaHandled = useRef(false);
  useEffect(() => {
    if (nuevaParam !== '1') {
      nuevaHandled.current = false;
      return;
    }
    if (nuevaHandled.current) return;
    setComposing(true);
    let tries = 0;
    let frame = 0;
    const tick = () => {
      const input = titleRef.current;
      if (input) {
        input.focus();
        nuevaHandled.current = true;
        return;
      }
      // ~2 s a 60 fps: las máquinas de CI tardan en pintar el campo.
      if (tries++ < 120) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [nuevaParam, user?.id]);

  // ARTA y Auditorio van separados (docs/entidades-arta-auditorio.md): todo se pide de la entidad
  // activa, y solo cuando ya se sabe cuál es (antes de /auth/me sería ARTA por defecto → 403).
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    if (!meId) return;
    const mine = ++loadSeq.current;
    setStatus('loading');
    setLoadError('');
    try {
      const list = await api<TaskRecord[]>(`${VIEW_ENDPOINT[view]}?entity=${entity}`);
      if (mine !== loadSeq.current) return;
      setRows(Array.isArray(list) ? list : []);
      setSelected(new Set());
      setStatus('ok');
    } catch (e) {
      if (mine !== loadSeq.current) return;
      // Nunca se queda la lista de otra vista con la pestaña nueva puesta, ni se pinta como vacío.
      setRows([]);
      setLoadError(userMessage(e));
      setStatus('error');
    }
  }, [view, entity, meId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Solo se le asigna a quien trabaja en la entidad de la tarea (aquí siempre la activa: los
  // eventos del selector también son de ella).
  useEffect(() => {
    if (!meId) return;
    setForm((f) => (f.eventId || f.assigneeIds.length ? { ...f, eventId: '', assigneeIds: [] } : f));
    setWho('all');
    let alive = true;
    api<DirUser[]>(`/users/directory?entity=${entity}`)
      .then((list) => alive && setDirectory(Array.isArray(list) ? list : []))
      .catch(() => alive && setDirectory([]));
    return () => {
      alive = false;
    };
  }, [entity, meId]);

  // Los eventos solo sirven para «Más campos»: se piden cuando se abre, no al cargar la pantalla.
  useEffect(() => {
    if (!meId || !advanced) return;
    let alive = true;
    api<EventRow[]>(`/events?entity=${entity}`)
      .then((list) => alive && setEvents((Array.isArray(list) ? list : []).filter((e) => e.status !== 'CANCELLED')))
      .catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, [entity, meId, advanced]);

  // `?task=<id>`, la liga de los avisos y del chat: esa tarea en su panel, aunque el filtro de la lista
  // la deje fuera. `&do=deliver`: el botón «Entregar» del aviso.
  useEffect(() => {
    if (!meId || !focusId) {
      setFetchedFocus(null);
      return;
    }
    let alive = true;
    api<TaskRecord>(`/tasks/${focusId}`)
      .then((task) => {
        if (!alive) return;
        // Una respuesta que no es esa tarea (lista, vacío) no se pinta: queda la de la lista, si está.
        if (!task || Array.isArray(task) || task.id !== focusId) return;
        setFetchedFocus(task);
      })
      .catch(() => {
        if (!alive) return;
        setError('Esa tarea ya no existe o no tienes acceso. Pídele a quien te la mandó que la revise.');
        router.replace('/tasks');
      });
    return () => {
      alive = false;
    };
  }, [focusId, focusDo, meId, router]);

  const focusTask = useMemo(() => {
    if (!focusId) return null;
    if (fetchedFocus?.id === focusId) return fetchedFocus;
    return rows.find((r) => r.id === focusId) ?? null;
  }, [focusId, fetchedFocus, rows]);

  // `&do=deliver`: abre la entrega una sola vez por liga, en cuanto se conoce la tarea (de la lista o del servidor).
  const deliverHandled = useRef<string | null>(null);
  useEffect(() => {
    if (focusDo !== 'deliver' || !focusTask) {
      if (focusDo !== 'deliver') deliverHandled.current = null;
      return;
    }
    if (deliverHandled.current === focusTask.id) return;
    deliverHandled.current = focusTask.id;
    if (isTaskAssignee(focusTask, meId) && focusTask.status !== 'DONE' && focusTask.status !== 'PENDING_APPROVAL') {
      setDeliveryTask(focusTask);
    }
  }, [focusDo, focusTask, meId]);

  /** Sustituye la fila en memoria — nada de recargar 300 tareas por un clic. */
  const patchRow = useCallback((task: TaskRecord) => {
    setFetchedFocus((cur) => (cur?.id === task.id ? task : cur));
    setRows((prev) => prev.map((r) => (r.id === task.id ? task : r)));
  }, []);

  const canDelete = useCallback(
    (t: TaskRecord) => canSeeTeam || (!!t.createdById && t.createdById === meId),
    [canSeeTeam, meId],
  );

  const canReviewTask = useCallback(
    (t: TaskRecord) => t.status === 'PENDING_APPROVAL' && (t.createdById === meId || isReviewer),
    [meId, isReviewer],
  );

  /** Persona y búsqueda: aplican a la lista y al tablero. El estado solo a la lista (el tablero ya va por estado). */
  const searched = useMemo(() => {
    let list = rows;
    if (who !== 'all') {
      list = list.filter((t) => (who === 'none' ? !taskAssigneeIds(t).length : taskAssigneeIds(t).includes(who)));
    }
    if (q.trim()) {
      const n = q.toLowerCase();
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(n) ||
          (t.module || '').toLowerCase().includes(n) ||
          (t.detail || '').toLowerCase().includes(n) ||
          taskAssigneeNames(t).some((name) => name.toLowerCase().includes(n)) ||
          (t.event?.name || '').toLowerCase().includes(n),
      );
    }
    return list;
  }, [rows, who, q]);

  const filtered = useMemo(() => {
    if (quick === 'open') return searched.filter((t) => t.status !== 'DONE');
    if (quick === 'today') return searched.filter((t) => isOverdue(t, today) || isDueToday(t, today));
    if (quick === 'overdue') return searched.filter((t) => isOverdue(t, today));
    if (quick === 'approval') return searched.filter((t) => t.status === 'PENDING_APPROVAL');
    if (quick === 'blocked') return searched.filter((t) => t.status === 'BLOCKED');
    if (quick === 'done') return searched.filter((t) => t.status === 'DONE');
    return searched;
  }, [searched, quick, today]);

  /** Secciones ordenadas por urgencia — lo vencido siempre arriba. */
  const groups = useMemo(() => {
    if (group === 'none') {
      return [{ key: 'all', label: QUICK_LABEL[quick], tasks: filtered }];
    }
    if (group === 'assignee') {
      // Una tarea de varias personas aparece con cada una de ellas.
      const map = new Map<string, { key: string; label: string; tasks: TaskRecord[] }>();
      for (const t of filtered) {
        const ids = taskAssigneeIds(t);
        const names = taskAssigneeNames(t);
        const owners = ids.length
          ? ids.map((id, i) => ({ key: id, label: names[i] || 'Sin nombre' }))
          : [{ key: 'none', label: 'Sin responsable' }];
        for (const { key, label } of owners) {
          const bucket = map.get(key) || { key, label, tasks: [] };
          bucket.tasks.push(t);
          map.set(key, bucket);
        }
      }
      return [...map.values()].sort((a, b) => b.tasks.length - a.tasks.length || a.label.localeCompare(b.label, 'es'));
    }
    const byBucket = new Map<Bucket, TaskRecord[]>();
    for (const t of filtered) {
      const b = bucketOf(t, today);
      byBucket.set(b, [...(byBucket.get(b) || []), t]);
    }
    return BUCKET_ORDER.filter((b) => byBucket.get(b)?.length).map((b) => ({
      key: b,
      label: BUCKET_LABEL[b],
      tasks: (byBucket.get(b) || []).sort((a, c) => (a.dueAt || '').localeCompare(c.dueAt || '')),
    }));
  }, [filtered, group, today, quick]);

  const counts = useMemo(
    () => ({
      open: rows.filter((t) => t.status !== 'DONE').length,
      overdue: rows.filter((t) => isOverdue(t, today)).length,
      today: rows.filter((t) => isDueToday(t, today)).length,
      approval: rows.filter((t) => t.status === 'PENDING_APPROVAL').length,
      toReview: rows.filter((t) => canReviewTask(t)).length,
      blocked: rows.filter((t) => t.status === 'BLOCKED').length,
      unassigned: rows.filter((t) => !taskAssigneeIds(t).length && t.status !== 'DONE').length,
      done: rows.filter((t) => t.status === 'DONE').length,
      all: rows.length,
    }),
    [rows, today, canReviewTask],
  );

  // ── Acciones ───────────────────────────────────────────────────────────────

  async function setTaskStatus(id: string, next: string) {
    setError('');
    let prev: TaskRecord | undefined;
    setRows((rs) =>
      rs.map((r) => {
        if (r.id !== id) return r;
        prev = r;
        return { ...r, status: next };
      }),
    );
    try {
      patchRow(await api<TaskRecord>(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ status: next }) }));
      if (next === 'DONE') setToast({ text: 'Tarea hecha.' });
      else if (next === 'BLOCKED') setToast({ text: 'Tarea marcada como bloqueada. Quien la pidió lo ve en su lista.' });
    } catch (e) {
      if (prev) {
        const back = prev;
        setRows((rs) => rs.map((r) => (r.id === id ? back : r)));
      }
      setError(userMessage(e, 'cambiar el estado'));
    }
  }

  function handleComplete(t: TaskRecord) {
    if (t.status === 'DONE' || t.status === 'PENDING_APPROVAL') {
      void setTaskStatus(t.id, 'OPEN');
      return;
    }
    if (taskNeedsApproval(t) && isTaskAssignee(t, meId)) {
      setDeliveryTask(t);
      return;
    }
    void setTaskStatus(t.id, 'DONE');
  }

  /** Soltar en el tablero: terminar o mandar a aprobar lo de alguien más pide su entrega con evidencia. */
  function moveOnBoard(t: TaskRecord, next: string) {
    if (next === t.status) return;
    const mine = isTaskAssignee(t, meId);
    if (next === 'PENDING_APPROVAL' && !mine) {
      setError('Solo quien tiene la tarea la puede entregar.');
      return;
    }
    if (mine && taskNeedsApproval(t) && (next === 'DONE' || next === 'PENDING_APPROVAL')) {
      setDeliveryTask(t);
      return;
    }
    void setTaskStatus(t.id, next === 'PENDING_APPROVAL' ? 'DONE' : next);
  }

  async function deleteTask(t: TaskRecord) {
    const ok = await askConfirm({
      title: `¿Eliminar la tarea «${t.title}»?`,
      body: 'Se borra con su historial y sus entregas. No se puede deshacer.',
      danger: true,
    });
    if (!ok) return;
    setError('');
    try {
      await api(`/tasks/${t.id}`, { method: 'DELETE' });
      setRows((rs) => rs.filter((r) => r.id !== t.id));
      setToast({ text: `Tarea «${t.title}» eliminada.` });
      if (focusId === t.id) router.replace('/tasks');
    } catch (e) {
      setError(userMessage(e, 'eliminar la tarea'));
    }
  }

  /** Responsables de una tarea: 1 o más personas; la primera es la principal. */
  async function reassign(id: string, assigneeIds: string[]) {
    setError('');
    let prev: TaskRecord | undefined;
    const people = assigneeIds
      .map((pid) => directory.find((d) => d.id === pid))
      .filter(Boolean)
      .map((p) => ({ id: p!.id, fullName: p!.fullName }));
    const apply = (r: TaskRecord): TaskRecord => ({
      ...r,
      assigneeId: people[0]?.id ?? null,
      assignee: people[0] ?? null,
      assigneeIds: people.map((p) => p.id),
      assignees: people,
    });
    setRows((rs) =>
      rs.map((r) => {
        if (r.id !== id) return r;
        prev = r;
        return apply(r);
      }),
    );
    setFetchedFocus((cur) => (cur?.id === id ? apply(cur) : cur));
    try {
      patchRow(await api<TaskRecord>(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ assigneeIds }) }));
      setToast({
        text: people.length
          ? `Tarea asignada a ${people.map((p) => p.fullName).join(', ')}. Ya le llegó el aviso.`
          : 'La tarea quedó sin responsable.',
      });
    } catch (e) {
      if (prev) {
        const back = prev;
        setRows((rs) => rs.map((r) => (r.id === id ? back : r)));
        setFetchedFocus((cur) => (cur?.id === id ? back : cur));
      }
      setError(userMessage(e, 'cambiar a quién le toca'));
    }
  }

  async function setDue(id: string, dueAt: string) {
    setError('');
    let prev: TaskRecord | undefined;
    setRows((rs) =>
      rs.map((r) => {
        if (r.id !== id) return r;
        prev = r;
        return { ...r, dueAt: dueAt || null };
      }),
    );
    setFetchedFocus((cur) => (cur?.id === id ? { ...cur, dueAt: dueAt || null } : cur));
    try {
      patchRow(await api<TaskRecord>(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ dueAt: dueAt || null }) }));
    } catch (e) {
      if (prev) {
        const back = prev;
        setRows((rs) => rs.map((r) => (r.id === id ? back : r)));
        setFetchedFocus((cur) => (cur?.id === id ? back : cur));
      }
      setError(userMessage(e, 'cambiar la fecha'));
    }
  }

  /** ¿La tarea recién creada pertenece a la vista abierta? */
  function belongsToView(t: TaskRecord) {
    if (view === 'team') return true;
    if (view === 'mine') return isTaskAssignee(t, meId);
    return t.createdById === meId && !isTaskAssignee(t, meId);
  }

  async function createTask() {
    if (!form.title.trim()) {
      setCreateError('Escribe qué hay que hacer.');
      titleRef.current?.focus();
      return;
    }
    setCreating(true);
    setCreateError('');
    try {
      const created = await api<TaskRecord>('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title.trim(),
          detail: form.detail || undefined,
          module: form.module || undefined,
          assigneeIds: form.assigneeIds,
          eventId: form.eventId || undefined,
          dueAt: form.dueAt || undefined,
          // Con evento manda la entidad del evento; sin él, la activa.
          entity: form.eventId ? undefined : entity,
        }),
      });
      const names = form.assigneeIds.map((id) => directory.find((d) => d.id === id)?.fullName).filter(Boolean) as string[];
      // Se conservan responsables/evento/fecha: normalmente se asignan varias seguidas.
      setForm({ ...form, title: '', detail: '' });
      const fits = belongsToView(created);
      setToast({
        text: names.length
          ? `Tarea asignada a ${names.join(', ')}. ${names.length > 1 ? 'A cada quien le llegó el aviso.' : 'Ya le llegó el aviso.'}`
          : 'Tarea creada.',
        showView: fits ? undefined : created.createdById === meId && !isTaskAssignee(created, meId) ? 'requested' : undefined,
      });
      if (fits) setRows((rs) => [created, ...rs]);
      titleRef.current?.focus();
    } catch (e) {
      setCreateError(userMessage(e));
      titleRef.current?.focus();
    } finally {
      setCreating(false);
    }
  }

  function toggleGroupSelection(tasks: TaskRecord[], checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const t of tasks) {
        if (checked) next.add(t.id);
        else next.delete(t.id);
      }
      return next;
    });
  }

  async function bulkPatch(body: Record<string, unknown>, done: string) {
    setBulkBusy(true);
    setError('');
    const ids = [...selected];
    const results = await Promise.allSettled(
      ids.map((id) => api<TaskRecord>(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(body) })),
    );
    const ok: TaskRecord[] = [];
    let failed = 0;
    for (const r of results) {
      if (r.status === 'fulfilled') ok.push(r.value);
      else failed += 1;
    }
    if (ok.length) {
      const byId = new Map(ok.map((t) => [t.id, t]));
      setRows((rs) => rs.map((r) => byId.get(r.id) || r));
    }
    setSelected(new Set());
    setBulkBusy(false);
    if (ok.length) setToast({ text: `${plural(ok.length, 'tarea', 'tareas')} ${done}.` });
    if (failed) setError(`${plural(failed, 'tarea no se pudo', 'tareas no se pudieron')} actualizar. Intenta de nuevo.`);
  }

  async function bulkMarkDone() {
    const ids = [...selected];
    const needEvidence = rows.filter((r) => ids.includes(r.id) && taskNeedsApproval(r) && isTaskAssignee(r, meId));
    if (needEvidence.length) {
      setError('Algunas piden entrega con evidencia: entrégalas una por una.');
      return;
    }
    await bulkPatch({ status: 'DONE' }, 'marcadas como hechas');
  }

  // Callbacks estables para los renglones (memo): leen la versión más reciente de cada acción.
  const latest = useRef({ handleComplete, setTaskStatus, deleteTask });
  latest.current = { handleComplete, setTaskStatus, deleteTask };
  const onComplete = useCallback((t: TaskRecord) => latest.current.handleComplete(t), []);
  const onStatus = useCallback((id: string, s: string) => void latest.current.setTaskStatus(id, s), []);
  const onDelete = useCallback((t: TaskRecord) => void latest.current.deleteTask(t), []);
  const onOpen = useCallback((t: TaskRecord) => router.push(`/tasks?task=${t.id}`), [router]);
  const onDeliver = useCallback((t: TaskRecord) => setDeliveryTask(t), []);
  const onToggleSelect = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  function clearFilters() {
    setQuick('open');
    setQ('');
    setWho('all');
  }

  // ── Pantalla ───────────────────────────────────────────────────────────────

  const ready = status === 'ok';
  const filterActive = quick !== 'open' || !!q.trim() || who !== 'all';
  const nothingAtAll = ready && rows.length === 0;
  const views = (canSeeTeam ? ['mine', 'requested', 'team'] : ['mine', 'requested']) as View[];
  const composerOpen = composing || advanced || !!form.title;
  const modules = useMemo(() => [...new Set(rows.map((r) => r.module).filter(Boolean) as string[])].sort(), [rows]);

  // El dato que manda: lo que vence hoy (o ya venció); en «Las que pedí», las entregas que esperan tu visto bueno.
  const ink =
    view === 'requested'
      ? {
          key: 'approval' as QuickFilter,
          label: 'Por aprobar',
          value: counts.toReview,
          sub: counts.toReview
            ? `${counts.toReview === 1 ? 'Una entrega espera' : `${counts.toReview} entregas esperan`} tu visto bueno`
            : 'Ninguna entrega espera tu visto bueno',
          late: 0,
        }
      : {
          key: 'today' as QuickFilter,
          label: 'Para hoy',
          value: counts.overdue + counts.today,
          sub:
            counts.overdue || counts.today
              ? counts.today
                ? `${counts.overdue ? ' y ' : ''}${counts.today} de hoy`
                : ''
              : counts.open
                ? `Nada vence hoy. ${plural(counts.open, 'pendiente', 'pendientes')} en total`
                : 'Nada vence hoy',
          late: counts.overdue,
        };

  const pills: Array<{ key: QuickFilter; n: number }> = [
    { key: 'open', n: counts.open },
    { key: 'overdue', n: counts.overdue },
    { key: 'approval', n: counts.approval },
    { key: 'blocked', n: counts.blocked },
    { key: 'done', n: counts.done },
    { key: 'all', n: counts.all },
  ];

  // Agrupar, filtrar por persona y seleccionar: en escritorio junto al buscador; en el teléfono, al final de la fila deslizable.
  const renderTools = (where: 'wide' | 'narrow') =>
    ready && !nothingAtAll ? (
      <div className={`tk-bar__tools tk-bar__tools--${where}`}>
        {view === 'team' ? (
          <select className="field field--select" aria-label="Filtrar por responsable" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="all">Todo el equipo</option>
            <option value="none">Sin responsable</option>
            {directory.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
              </option>
            ))}
          </select>
        ) : null}
        {layout === 'list' ? (
          <>
            <select className="field field--select" aria-label="Agrupar tareas" value={group} onChange={(e) => setGroup(e.target.value as GroupMode)}>
              <option value="due">Por fecha</option>
              <option value="assignee">Por persona</option>
              <option value="none">Sin agrupar</option>
            </select>
            <button
              type="button"
              className="btn-quiet tk-bar__select"
              aria-pressed={selecting}
              onClick={() => {
                setSelecting((v) => !v);
                setSelected(new Set());
              }}
            >
              {selecting ? 'Terminar selección' : 'Seleccionar'}
            </button>
          </>
        ) : null}
      </div>
    ) : null;

  return (
    <AppShell title="Tareas">
      <div className="stack page-workspace tk-page">
        <PageHeader className="ph--tasks tk-head" title="Tareas" />

        {toast ? (
          <FlashMessage variant="success" onDismiss={() => setToast(null)}>
            {toast.text}
            {toast.showView ? (
              <>
                {' '}
                <button
                  type="button"
                  className="btn-quiet tk-toast-link"
                  onClick={() => {
                    setView(toast.showView!);
                    setToast(null);
                  }}
                >
                  Ver en «{VIEW_LABEL[toast.showView]}»
                </button>
              </>
            ) : null}
          </FlashMessage>
        ) : null}
        {error ? (
          <FlashMessage variant="error" onDismiss={() => setError('')}>
            {error}
          </FlashMessage>
        ) : null}

        {/* Alta en una línea: se abre al escribir. */}
        <section className={`tk-compose ${composerOpen ? 'is-open' : ''}`} aria-label="Nueva tarea">
          <div className="tk-compose__line">
            <svg className="tk-compose__plus" viewBox="0 0 24 24" width="20" height="20" aria-hidden focusable="false">
              <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <input
              ref={titleRef}
              className="tk-compose__title"
              value={form.title}
              placeholder="Nueva tarea: escribe qué hay que hacer"
              aria-label="Tarea"
              aria-invalid={createError ? true : undefined}
              enterKeyHint="send"
              onFocus={() => setComposing(true)}
              onChange={(e) => {
                setForm({ ...form, title: e.target.value });
                if (createError) setCreateError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !creating) {
                  e.preventDefault();
                  void createTask();
                }
                if (e.key === 'Escape' && !form.title) {
                  setComposing(false);
                  setAdvanced(false);
                  e.currentTarget.blur();
                }
              }}
            />
          </div>
          {composerOpen && advanced ? (
            <div className="tk-compose__more">
              <label className="tk-field">
                <span>Detalle · opcional</span>
                <textarea
                  className="field"
                  rows={2}
                  value={form.detail}
                  onChange={(e) => setForm({ ...form, detail: e.target.value })}
                  placeholder="Qué se necesita exactamente, con qué contacto o referencia."
                />
              </label>
              <div className="tk-compose__pair">
                <label className="tk-field">
                  <span>Evento · opcional</span>
                  <select className="field" value={form.eventId} onChange={(e) => setForm({ ...form, eventId: e.target.value })}>
                    <option value="">Sin evento</option>
                    {events.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="tk-field">
                  <span>Área · opcional</span>
                  <input
                    className="field"
                    list="tk-modules"
                    value={form.module}
                    onChange={(e) => setForm({ ...form, module: e.target.value })}
                    placeholder="Ej.: producción"
                  />
                  <datalist id="tk-modules">
                    {modules.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </label>
              </div>
              <p className="tk-compose__note">Persona, evento y fecha se quedan puestos para la siguiente tarea.</p>
            </div>
          ) : null}
          {composerOpen ? (
            <div className="tk-compose__bar">
              <AssigneesPicker
                value={form.assigneeIds}
                directory={directory}
                onChange={(ids) => setForm({ ...form, assigneeIds: ids })}
                label="Asignar a"
                className="tk-compose__who"
              />
              <DueChip value={form.dueAt} onChange={(v) => setForm({ ...form, dueAt: v })} />
              <button className="btn-quiet tk-compose__toggle" type="button" aria-expanded={advanced} onClick={() => setAdvanced((v) => !v)}>
                {advanced ? 'Menos campos' : 'Más campos'}
              </button>
              <span className="tk-compose__hint" aria-hidden>
                <kbd>Enter</kbd> para asignar
              </span>
              <button className="btn tk-compose__send" type="button" disabled={creating} aria-busy={creating || undefined} onClick={createTask}>
                {creating ? 'Asignando…' : 'Asignar tarea'}
              </button>
            </div>
          ) : null}
          {createError ? (
            // En su lugar, bajo el campo (no flotando lejos): qué pasó y que el texto sigue ahí.
            <div className="tk-compose__error">
              <FlashMessage variant="error">
                <span>No se creó la tarea. {createError}</span>
                <button type="button" className="tk-compose__dismiss" aria-label="Cerrar aviso" onClick={() => setCreateError('')}>
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden focusable="false">
                    <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </button>
              </FlashMessage>
            </div>
          ) : null}
        </section>

        {/* Lo que manda + los controles, en una sola franja. */}
        <div className={`tk-top ${nothingAtAll || status === 'error' ? 'tk-top--bare' : ''}`}>
          {nothingAtAll || status === 'error' ? null : status === 'loading' ? (
            <div className="tk-ink tk-ink--skel" aria-hidden>
              <span className="skel skel--label" />
              <span className="skel skel--figure" />
              <span className="skel skel--note" />
            </div>
          ) : (
            <button
              type="button"
              className={`tk-ink ${quick === ink.key ? 'is-on' : ''}`}
              aria-pressed={quick === ink.key}
              onClick={() => setQuick(quick === ink.key ? 'open' : ink.key)}
            >
              <span className="tk-ink__label">{ink.label}</span>
              <span className="tk-ink__value">{ink.value}</span>
              <span className="tk-ink__sub">
                {ink.late ? <span className="tk-ink__late">{plural(ink.late, 'vencida', 'vencidas')}</span> : null}
                {ink.sub}
              </span>
            </button>
          )}

          <div className="tk-bar">
            <div className="tk-bar__row">
              <Seg<View>
                value={view}
                onChange={setView}
                label="De quién son las tareas"
                options={views.map((v) => ({ key: v, label: VIEW_LABEL[v] }))}
              />
              {nothingAtAll || status === 'error' ? null : (
                <>
                  <div className="tk-bar__search">
                    <FieldSearch value={q} onChange={setQ} placeholder="Buscar tarea o persona" label="Buscar tarea" maxWidth={9999} />
                  </div>
                  <div className="seg tk-bar__layout" role="group" aria-label="Forma de ver las tareas">
                    <button type="button" className={`seg__btn ${layout === 'list' ? 'is-on' : ''}`} aria-pressed={layout === 'list'} onClick={() => setLayout('list')}>
                      Lista
                    </button>
                    <button type="button" className={`seg__btn ${layout === 'board' ? 'is-on' : ''}`} aria-pressed={layout === 'board'} onClick={() => setLayout('board')}>
                      Tablero
                    </button>
                  </div>
                  {renderTools('wide')}
                </>
              )}
            </div>
            {ready && !nothingAtAll ? (
              <div className="tk-bar__row tk-bar__row--filters">
                {layout === 'list' ? (
                  <div className="tk-pills" role="group" aria-label="Filtrar por estado">
                    {pills.map((p) => (
                      <button
                        key={p.key}
                        type="button"
                        className={`tk-pill ${quick === p.key ? 'is-on' : ''} ${p.key === 'overdue' && p.n ? 'is-late' : ''}`}
                        aria-pressed={quick === p.key}
                        onClick={() => setQuick(p.key)}
                      >
                        {QUICK_LABEL[p.key]} <span className="tk-pill__n">{p.n}</span>
                      </button>
                    ))}
                    {view !== 'mine' ? (
                      <button
                        type="button"
                        className={`tk-pill ${who === 'none' ? 'is-on' : ''}`}
                        aria-pressed={who === 'none'}
                        onClick={() => setWho(who === 'none' ? 'all' : 'none')}
                      >
                        Sin responsable <span className="tk-pill__n">{counts.unassigned}</span>
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <p className="tk-bar__meta">El tablero enseña todas las tareas por estado. Arrastra una tarjeta o usa «Mover a».</p>
                )}
                {renderTools('narrow')}
              </div>
            ) : null}
          </div>
        </div>

        <BulkBar count={selected.size} noun="tarea" busy={bulkBusy} onClear={() => setSelected(new Set())}>
          <button className="btn btn-sm" type="button" disabled={bulkBusy} onClick={() => void bulkMarkDone()}>
            Marcar hechas
          </button>
          <button className="btn ghost btn-sm" type="button" disabled={bulkBusy} onClick={() => bulkPatch({ status: 'OPEN' }, 'reabiertas')}>
            Reabrir
          </button>
          <select
            className="field field--select"
            aria-label="Reasignar seleccionadas"
            value=""
            disabled={bulkBusy}
            onChange={(e) => {
              const id = e.target.value;
              if (!id) return;
              const name = directory.find((d) => d.id === id)?.fullName || 'otra persona';
              void bulkPatch({ assigneeId: id }, `reasignadas a ${name}`);
            }}
          >
            <option value="">Reasignar a…</option>
            {directory.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
              </option>
            ))}
          </select>
        </BulkBar>

        {status === 'loading' ? (
          <Skeleton shape="list" count={6} label="Cargando tareas" />
        ) : status === 'error' ? (
          <ErrorState
            title={`No pudimos cargar ${VIEW_NOUN[view]}`}
            detail={/^No pudimos cargar/.test(loadError) ? 'Intenta de nuevo en un momento.' : loadError || undefined}
            onRetry={load}
          />
        ) : layout === 'board' && !nothingAtAll ? (
          <TaskBoard tasks={searched} today={today} onMove={moveOnBoard} onOpen={onOpen} />
        ) : !filtered.length ? (
          <div className="tk-empty">
            {nothingAtAll ? (
              <>
                <p className="tk-empty__title">
                  {view === 'mine'
                    ? 'No tienes tareas pendientes'
                    : view === 'requested'
                      ? 'No has pedido nada todavía'
                      : 'El equipo no tiene tareas'}
                </p>
                <p className="tk-empty__text">
                  {view === 'mine'
                    ? 'Cuando alguien te pida algo aparecerá aquí. Para pedirle algo a alguien, escríbelo arriba.'
                    : 'Escribe arriba qué hay que hacer y elige a quién se lo pides; le llega el aviso en su panel.'}
                </p>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => {
                    setComposing(true);
                    titleRef.current?.focus();
                  }}
                >
                  Escribir una tarea
                </button>
              </>
            ) : (
              <>
                <p className="tk-empty__title">
                  {quick === 'today' && !q.trim() && who === 'all'
                    ? 'Nada vence hoy'
                    : quick === 'approval' && !q.trim() && who === 'all'
                      ? 'Ninguna entrega espera visto bueno'
                      : 'Ninguna tarea con este filtro'}
                </p>
                <p className="tk-empty__text">
                  {q.trim() ? `No hay tareas que digan «${q.trim()}».` : `Hay ${plural(rows.length, 'tarea', 'tareas')} en «${VIEW_LABEL[view]}» con otro estado.`}
                </p>
                {filterActive ? (
                  <button type="button" className="btn ghost" onClick={clearFilters}>
                    Ver todas las pendientes
                  </button>
                ) : null}
              </>
            )}
          </div>
        ) : (
          groups.map((g) => {
            const allSelected = g.tasks.every((t) => selected.has(t.id));
            const someSelected = g.tasks.some((t) => selected.has(t.id));
            const isCollapsed = collapsed.has(g.key) && !(quick === 'done' && g.key === 'done');
            return (
              <section className={`tk-group ${g.key === 'overdue' ? 'tk-group--late' : ''}`} key={g.key} aria-label={`${g.label}: ${g.tasks.length}`}>
                <header className="tk-group__head">
                  {selecting ? (
                    <span className="tk-row__select">
                      <SelectCheck
                        checked={allSelected}
                        indeterminate={someSelected}
                        onChange={(c) => toggleGroupSelection(g.tasks, c)}
                        label={`Seleccionar ${g.label}`}
                      />
                    </span>
                  ) : null}
                  <button
                    type="button"
                    className="tk-group__toggle"
                    aria-expanded={!isCollapsed}
                    onClick={() =>
                      setCollapsed((prev) => {
                        const next = new Set(prev);
                        if (next.has(g.key)) next.delete(g.key);
                        else next.add(g.key);
                        return next;
                      })
                    }
                  >
                    <h2 className="tk-group__title">{g.label}</h2>
                    <span className="tk-group__count">{g.tasks.length}</span>
                    <Chevron open={!isCollapsed} />
                  </button>
                </header>
                {!isCollapsed ? (
                  <ul className="tk-list">
                    {g.tasks.map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        today={today}
                        needsDelivery={taskNeedsApproval(t) && isTaskAssignee(t, meId)}
                        canReview={canReviewTask(t) && view !== 'mine'}
                        canDelete={canDelete(t)}
                        showRequester={view !== 'requested' && !!t.createdById && t.createdById !== meId}
                        selecting={selecting}
                        selected={selected.has(t.id)}
                        onToggleSelect={onToggleSelect}
                        onComplete={onComplete}
                        onOpen={onOpen}
                        onDeliver={onDeliver}
                        onStatus={onStatus}
                        onDelete={onDelete}
                      />
                    ))}
                  </ul>
                ) : null}
              </section>
            );
          })
        )}
      </div>

      {focusTask ? (
        <TaskDetail
          task={focusTask}
          today={today}
          directory={directory}
          isMine={isTaskAssignee(focusTask, meId)}
          needsDelivery={taskNeedsApproval(focusTask) && isTaskAssignee(focusTask, meId)}
          canReview={canReviewTask(focusTask)}
          canDelete={canDelete(focusTask)}
          onClose={() => router.replace('/tasks')}
          onUpdated={patchRow}
          onComplete={handleComplete}
          onStatus={onStatus}
          onReassign={(id, ids) => void reassign(id, ids)}
          onDue={(id, v) => void setDue(id, v)}
          onDelete={onDelete}
          onReviewed={(kind, t) =>
            setToast({
              text:
                kind === 'approved'
                  ? `Entrega aprobada. ${taskAssigneeNames(t)[0] ? `Se avisó a ${taskAssigneeNames(t)[0]}.` : 'La tarea queda hecha.'}`
                  : `Cambios pedidos. ${taskAssigneeNames(t)[0] ? `${taskAssigneeNames(t)[0]} ya lo ve en su lista.` : 'Vuelve a quien la tiene.'}`,
            })
          }
        />
      ) : null}

      {deliveryTask ? (
        <TaskDeliveryModal
          task={deliveryTask}
          onClose={() => setDeliveryTask(null)}
          onDone={(task) => {
            patchRow(task);
            setToast({
              text:
                task.status === 'PENDING_APPROVAL'
                  ? `Entregada. ${task.createdBy?.fullName ? `${task.createdBy.fullName} la revisa` : 'Quien la pidió la revisa'}; te avisamos cuando la apruebe.`
                  : 'Tarea hecha.',
            });
          }}
        />
      ) : null}
    </AppShell>
  );
}
