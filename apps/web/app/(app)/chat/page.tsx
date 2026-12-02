'use client';

import { useKeyboardFit } from '@/lib/use-keyboard-fit';
import { askConfirm } from '@/components/ui/AskDialog';
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell/AppShell';
import { EmptyLite } from '@/components/ui/Lite';
import { ErrorState } from '@/components/ui/LoadState';
import { api } from '@/lib/api';
import { joinChannel, leaveChannel, sendTyping, useRealtime, useRealtimeStatus } from '@/lib/realtime';
import { useUser } from '@/lib/user-context';
import { isDirectionRole } from '@arta/rbac';
import { Icon, ICONS, MediaViewer } from '@/components/chat/ChatAttachment';
import {
  isTaskCommand,
  parseTaskCommand,
  refKey,
  refsInText,
  type ChatRef,
  type RefAction,
} from '@/components/chat/chat-refs';
import type { TaskRecord } from '@/components/tasks/task-types';
import {
  ACCEPT,
  EDIT_WINDOW_MS,
  encodeMentions,
  fold,
  fullStamp,
  isAnnouncementsSlug,
  isDeleted,
  isGeneralSlug,
  kindOf,
  listTime,
  loadDrafts,
  MAX_LEN,
  mmss,
  plainText,
  prepareFile,
  replyExcerpt,
  saveDrafts,
  uploadFile,
  upsertMessages,
  VOICE_MAX_MS,
  VoiceRecorder,
  type ChannelDetail,
  type ChannelSummary,
  type ChatAttachment,
  type ChatBlock,
  type ChatMessage,
  type ChatReport,
  type Colleague,
  type MessagePage,
  type PreparedUpload,
  type ReportStatus,
  type SavedItem,
} from '@/components/chat/chat-model';
import {
  ChannelGlyph,
  channelDisplayName,
  channelLabel,
  channelWhere,
  errorText,
  ICON_EVENT,
  isDirectLike,
  isEvent,
  Menu,
  PanelHead,
  prefersReducedMotion,
  untilLabel,
  useNarrow,
  type MenuItem,
} from '@/components/chat/chat-ui';
import { Composer, type MentionPerson } from '@/components/chat/Composer';
import { MessageStream, type MessageActions } from '@/components/chat/MessageList';
import { ChannelInfo, LinkedList, MessageResult, PinsList, ReportsList, SavedList } from '@/components/chat/ChatPanels';
// Ventanas que no se ven al abrir el chat: se cargan al pedirlas (rendimiento-35).
const NewConversation = dynamic(() => import('@/components/chat/ChatDialogs').then((m) => m.NewConversation), { ssr: false });
const QuickSwitcher = dynamic(() => import('@/components/chat/ChatDialogs').then((m) => m.QuickSwitcher), { ssr: false });
const TaskFromMessage = dynamic(() => import('@/components/chat/ChatDialogs').then((m) => m.TaskFromMessage), { ssr: false });
const TaskDeliveryModal = dynamic(() => import('@/components/tasks/TaskDeliveryModal').then((m) => m.TaskDeliveryModal), { ssr: false });

/*
 * Chat en canales, el mismo que las apps de Android e iPhone: #general, #anuncios,
 * canales de evento, privados, directos y directos de grupo; hilos, citas,
 * reacciones, fijados, guardados, fotos, video, notas de voz y documentos;
 * todo en vivo por socket. Contrato: docs/CHAT-V2-CONTRATO.md.
 */

type Thread = { root: ChatMessage; replies: ChatMessage[] };
type Panel =
  | { kind: 'thread'; rootId: string }
  | { kind: 'pins' }
  | { kind: 'saved' }
  | { kind: 'info' }
  | { kind: 'refs' }
  | { kind: 'reports' }
  | null;
type Store = Record<string, { list: ChatMessage[]; hasMore: boolean }>;
type TypingMap = Record<string, Record<string, { name: string; at: number }>>;
type UploadItem = {
  make: () => Promise<PreparedUpload>;
  label: string;
  caption: string;
  channelId: string;
  parentId: string | null;
};
type UploadState = { label: string; index: number; total: number; fraction: number | null };
type FailedUpload = { id: string; item: UploadItem; error: string };
type Prefs = { dndUntil: string | null };
type MenuState = { kind: 'dnd' | 'mute' | 'more'; anchor: DOMRect } | null;

const PAGE = 50;
const TYPING_TTL = 5_000;
const TYPING_EVERY = 2_500;
const HOUR = 3_600_000;

/* ── piezas ─────────────────────────────────────────────────────────────── */

function ChannelRow({
  c,
  active,
  now,
  online,
  onSelect,
}: {
  c: ChannelSummary;
  active: boolean;
  now: Date;
  online?: boolean;
  onSelect: (id: string) => void;
}) {
  const unread = active ? 0 : c.unreadCount;
  const label = channelLabel(c);
  const preview = plainText(c.lastMessagePreview) || label.context || c.topic || '';
  return (
    <button
      type="button"
      className={`chat-row${active ? ' is-active' : ''}${unread > 0 ? ' has-unread' : ''}${c.muted ? ' is-muted' : ''}`}
      aria-current={active ? 'true' : undefined}
      onClick={() => onSelect(c.id)}
    >
      <ChannelGlyph c={c} online={online} />
      <span className="chat-row__main">
        <span className="chat-row__top">
          <span className="chat-row__name">{label.title}</span>
          {c.lastMessageAt ? <span className="chat-row__time">{listTime(c.lastMessageAt, now)}</span> : null}
        </span>
        <span className="chat-row__bottom">
          <span className="chat-row__preview">
            <span>{preview}</span>
          </span>
          {c.muted ? (
            <span className="chat-row__muted" aria-label="Silenciado">
              <Icon d={ICONS.bellOff} size={13} />
            </span>
          ) : null}
          {unread > 0 ? (
            <span className="chat-row__badge" aria-label={`${unread} sin leer`}>
              {unread > 99 ? '99+' : unread}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}

/** «Mensaje para Bernardo», «Mensaje en #general»; si el nombre es largo, «Escribe un mensaje…». */
function composerPlaceholder(title: string, o: { isDirect: boolean; isGroup: boolean; eventChannel: boolean }) {
  const SHORT = 26;
  if (o.isDirect) {
    const first = title.split(/\s+/)[0] || '';
    return first ? `Mensaje para ${first}` : 'Escribe un mensaje…';
  }
  if (o.eventChannel) return 'Escribe un mensaje…';
  if (o.isGroup) return title && title.length <= SHORT ? `Mensaje para ${title}` : 'Escribe un mensaje…';
  return title && title.length <= SHORT ? `Mensaje en #${title}` : 'Escribe un mensaje…';
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="chat-section">
      <div className="chat-section__title">
        <span>{title}</span>
        {action}
      </div>
      {children}
    </div>
  );
}

/** Reloj de la nota de voz: se repinta solo él cada segundo, no la página. */
function RecordingClock({ since }: { since: number }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 1_000);
    return () => window.clearInterval(id);
  }, []);
  return <span className="chat-recording__time">{mmss((Date.now() - since) / 1000)}</span>;
}

function StreamGhost() {
  return (
    <div className="chat-stream chat-stream--ghost" aria-busy="true" aria-label="Cargando mensajes">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="chat-ghost-row">
          <span className="skeleton chat-ghost-row__avatar" />
          <span className="chat-ghost-row__lines">
            <span className="skeleton skeleton--row" style={{ width: `${18 + ((i * 7) % 16)}%` }} />
            <span className="skeleton skeleton--row" style={{ width: `${44 + ((i * 17) % 40)}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}

/* ── página ─────────────────────────────────────────────────────────────── */

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Chat">
          <div className="chat" aria-busy="true" />
        </AppShell>
      }
    >
      <ChatInner />
    </Suspense>
  );
}

function ChatInner() {
  const { user, entity } = useUser();
  const meId = user?.id ?? null;
  const router = useRouter();
  const searchParams = useSearchParams();
  useKeyboardFit('.chat');
  const channelParam = searchParams.get('channel');
  const msgParam = searchParams.get('msg');
  /** Raíz del hilo cuando el aviso es de una respuesta: se abre ese hilo, no solo la conversación. */
  const threadParam = searchParams.get('thread');
  const withParam = searchParams.get('with');
  const eventParam = searchParams.get('event');
  /** `?reportes=1`: el aviso «Reportaron un mensaje» abre la cola de reportes (solo dirección). */
  const reportesParam = searchParams.get('reportes');
  const isDirection = isDirectionRole(user?.roleKey);
  const narrow = useNarrow();

  const [channels, setChannels] = useState<ChannelSummary[] | null>(null);
  const [channelsError, setChannelsError] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(channelParam);
  const [view, setView] = useState<'list' | 'convo'>(channelParam || withParam || eventParam ? 'convo' : 'list');
  const [detail, setDetail] = useState<ChannelDetail | null>(null);
  const [store, setStore] = useState<Store>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ChatMessage[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [replyTo, setReplyTo] = useState<Record<string, ChatMessage>>({});
  const [panel, setPanel] = useState<Panel>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [threadDraft, setThreadDraft] = useState('');
  const [threadReply, setThreadReply] = useState<ChatMessage | null>(null);
  const [pins, setPins] = useState<ChatMessage[] | null>(null);
  const [saved, setSaved] = useState<SavedItem[] | null>(null);
  const [savedError, setSavedError] = useState(false);
  const [typing, setTyping] = useState<TypingMap>({});
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [viewer, setViewer] = useState<{ items: ChatAttachment[]; index: number } | null>(null);
  const [upload, setUpload] = useState<UploadState | null>(null);
  const [failedUploads, setFailedUploads] = useState<FailedUpload[]>([]);
  const [recordingSince, setRecordingSince] = useState<number | null>(null);
  const [typingTick, setTypingTick] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [picker, setPicker] = useState<null | 'dm' | 'channel'>(null);
  const [switcher, setSwitcher] = useState(false);
  const [menu, setMenu] = useState<MenuState>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [touched, setTouched] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [newCount, setNewCount] = useState(0);
  const [dividerAbove, setDividerAbove] = useState(false);
  const [unreadMark, setUnreadMark] = useState<{ channelId: string; messageId: string } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [online, setOnline] = useState<Set<string>>(() => new Set());
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  /* Reportar y bloquear (docs/chat-reportar-bloquear.md) */
  const [reports, setReports] = useState<ChatReport[] | null>(null);
  const [reportsStatus, setReportsStatus] = useState<ReportStatus>('OPEN');
  const [reportsError, setReportsError] = useState(false);
  const [openReports, setOpenReports] = useState(0);
  const [reportBusy, setReportBusy] = useState<string | null>(null);
  /** Personas que bloqueé (id → nombre); `null` hasta que responde `GET /chat/blocks`. */
  const [blocks, setBlocks] = useState<Map<string, string> | null>(null);

  const storeRef = useRef(store);
  storeRef.current = store;
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const threadInputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileTarget = useRef<'main' | 'thread'>('main');
  const stickRef = useRef(true);
  const shownKeyRef = useRef<string | null>(null);
  const shownLastIdRef = useRef<string | null>(null);
  const prependRef = useRef<{ height: number; top: number } | null>(null);
  const jumpRef = useRef<string | null>(null);
  const markTaken = useRef<string | null>(null);
  const seq = useRef(0);
  const readTimer = useRef<number | undefined>(undefined);
  const channelsTimer = useRef<number | undefined>(undefined);
  const typingSent = useRef(0);
  const queue = useRef<UploadItem[]>([]);
  const draining = useRef(false);
  const recorder = useRef<VoiceRecorder | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const highlightTimer = useRef<number | undefined>(undefined);
  const draftsReady = useRef(false);
  const presenceReady = useRef(false);
  const picked = useRef(new Map<string, MentionPerson>());
  const pickedRefs = useRef(new Map<string, ChatRef>());
  const [refCards, setRefCards] = useState<Record<string, ChatRef>>({});
  const [refBusy, setRefBusy] = useState<string | null>(null);
  const [deliveryTask, setDeliveryTask] = useState<TaskRecord | null>(null);
  const [taskFrom, setTaskFrom] = useState<ChatMessage | null>(null);
  const refQueue = useRef(new Map<string, { kind: string; id: string }>());
  const refTimer = useRef<number | null>(null);

  /** En móvil la conversación solo cuenta como «abierta» si está en pantalla. */
  const open = !narrow || view === 'convo';

  /** Pide tarjetas con mis permisos: lo que llegó por socket o lo que acaba de cambiar. */
  const requestCards = useCallback((refs: Array<{ kind: string; id: string }>) => {
    for (const r of refs) refQueue.current.set(refKey(r), { kind: r.kind, id: r.id });
    if (refTimer.current !== null) return;
    refTimer.current = window.setTimeout(() => {
      refTimer.current = null;
      const batch = [...refQueue.current.values()];
      refQueue.current.clear();
      if (!batch.length) return;
      api<{ refs: ChatRef[] }>('/chat/refs/cards', { method: 'POST', body: JSON.stringify({ refs: batch }) })
        .then((res) =>
          setRefCards((prev) => {
            const next = { ...prev };
            for (const card of res.refs ?? []) next[refKey(card)] = card;
            return next;
          }),
        )
        .catch(() => undefined);
    }, 120);
  }, []);

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4_500);
  }, []);

  const flash = useCallback((id: string) => {
    setHighlight(id);
    window.clearTimeout(highlightTimer.current);
    highlightTimer.current = window.setTimeout(() => setHighlight((h) => (h === id ? null : h)), 2_600);
  }, []);

  /* borradores por canal: sobreviven a recargar la página */

  useEffect(() => {
    setDrafts((cur) => ({ ...loadDrafts(), ...cur }));
    draftsReady.current = true;
  }, []);

  useEffect(() => {
    if (!draftsReady.current) return;
    const id = window.setTimeout(() => saveDrafts(drafts), 400);
    return () => window.clearTimeout(id);
  }, [drafts]);

  /* canales */

  // Canales de la entidad activa (Arta o Auditorio) + los directos, que son personales.
  const loadChannels = useCallback(async (): Promise<ChannelSummary[] | null> => {
    try {
      const list = await api<ChannelSummary[]>(`/chat/channels?entity=${entity}`);
      setChannels(list);
      setChannelsError(false);
      return list;
    } catch {
      setChannelsError(true);
      return null;
    }
  }, [entity]);

  const scheduleChannels = useCallback(() => {
    window.clearTimeout(channelsTimer.current);
    channelsTimer.current = window.setTimeout(() => void loadChannels(), 400);
  }, [loadChannels]);

  useEffect(() => {
    if (meId) void loadChannels();
  }, [meId, loadChannels]);

  // Cambio Arta ⇄ Auditorio con el chat abierto: se cierra la conversación de la otra entidad
  // (los directos no tienen entidad y siguen abiertos). Al cargar la sesión no cuenta como cambio.
  const channelsRef = useRef(channels);
  channelsRef.current = channels;
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const entitySeen = useRef<{ entity: string; meId: string | null }>({ entity, meId });
  useEffect(() => {
    const prev = entitySeen.current;
    entitySeen.current = { entity, meId };
    if (!prev.meId || !meId || prev.entity === entity) return;
    setQuery('');
    setResults(null);
    const id = activeIdRef.current;
    const current = id ? channelsRef.current?.find((c) => c.id === id) : null;
    if (current && !current.entity) return;
    setActiveId(null);
    setView('list');
    setPanel(null);
    setThread(null);
    router.replace('/chat', { scroll: false });
  }, [entity, meId, router]);

  /* presencia y «No molestar» (chat v2; con el API viejo simplemente no aparecen) */

  const loadPresence = useCallback(() => {
    api<{ online?: string[] }>('/chat/presence')
      .then((r) => {
        presenceReady.current = true;
        setOnline(new Set(r?.online ?? []));
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!meId) return;
    loadPresence();
    api<Prefs>('/chat/prefs')
      .then((p) => setPrefs({ dndUntil: p?.dndUntil ?? null }))
      .catch(() => setPrefs({ dndUntil: null }));
  }, [meId, loadPresence]);

  useRealtime<{ userId?: string; online?: boolean }>('chat:presence', (p) => {
    if (!p?.userId || !presenceReady.current) return;
    const on = p.online !== false;
    setOnline((s) => {
      if (s.has(p.userId!) === on) return s;
      const next = new Set(s);
      if (on) next.add(p.userId!);
      else next.delete(p.userId!);
      return next;
    });
  });

  const isOnline = useCallback((id: string) => online.has(id), [online]);

  /* bloqueos: una carga al entrar; el estado se actualiza al bloquear o desbloquear */

  useEffect(() => {
    if (!meId) return;
    api<ChatBlock[]>('/chat/blocks')
      .then((rows) => setBlocks(new Map((rows ?? []).map((b) => [b.id, b.name]))))
      .catch(() => setBlocks(new Map()));
  }, [meId]);

  /* reportes (solo dirección): la cuenta de abiertos va en la barra lateral */

  const loadReports = useCallback(async (status: ReportStatus) => {
    setReportsError(false);
    try {
      const rows = await api<ChatReport[]>(`/chat/reports?status=${status}`);
      setReports(rows ?? []);
      if (status === 'OPEN') setOpenReports((rows ?? []).length);
    } catch {
      setReportsError(true);
      setReports([]);
    }
  }, []);

  useEffect(() => {
    if (!meId || !isDirection) return;
    api<ChatReport[]>('/chat/reports?status=OPEN')
      .then((rows) => setOpenReports((rows ?? []).length))
      .catch(() => undefined);
  }, [meId, isDirection]);

  const openReportsPanel = useCallback(
    (status: ReportStatus = 'OPEN') => {
      setPanel({ kind: 'reports' });
      setReportsStatus(status);
      setReports(null);
      void loadReports(status);
    },
    [loadReports],
  );

  const reportesHandled = useRef<string | null>(null);
  useEffect(() => {
    if (!meId || !isDirection || reportesParam !== '1' || reportesHandled.current === reportesParam) return;
    reportesHandled.current = reportesParam;
    openReportsPanel('OPEN');
  }, [meId, isDirection, reportesParam, openReportsPanel]);

  const selectChannel = useCallback(
    (id: string, opts: { msg?: string } = {}) => {
      setActiveId(id);
      setView('convo');
      // En escritorio, Guardados y Reportes siguen abiertos al cambiar de conversación: desde ahí se salta.
      setPanel((p) => ((p?.kind === 'saved' || p?.kind === 'reports') && !narrow ? p : null));
      setTouched(null);
      router.replace(`/chat?channel=${encodeURIComponent(id)}${opts.msg ? `&msg=${encodeURIComponent(opts.msg)}` : ''}`, {
        scroll: false,
      });
    },
    [router, narrow],
  );

  const openDm = useCallback(
    (userId: string) => {
      if (userId === meId) return;
      api<ChannelDetail>('/chat/dm', { method: 'POST', body: JSON.stringify({ userId }) })
        .then((c) => {
          selectChannel(c.id);
          scheduleChannels();
        })
        .catch((e) => showToast(errorText(e, 'No se pudo abrir la conversación')));
    },
    [meId, selectChannel, scheduleChannels, showToast],
  );

  // Enlaces externos: aviso (?channel=&msg=), persona (?with=dm:<id>) o evento (?event=<id>).
  useEffect(() => {
    if (!meId) return;
    if (channelParam) {
      setActiveId(channelParam);
      setView('convo');
      return;
    }
    const dmUser = withParam?.startsWith('dm:') ? withParam.slice(3) : null;
    const target = dmUser
      ? api<ChannelDetail>('/chat/dm', { method: 'POST', body: JSON.stringify({ userId: dmUser }) })
      : eventParam
        ? api<ChannelDetail>(`/chat/event/${encodeURIComponent(eventParam)}`, { method: 'POST' })
        : null;
    if (!target) return;
    target
      .then((c) => {
        // Sin conversación de vuelta no se escribe `?channel=undefined` en la URL.
        if (!c?.id) throw new Error('No se pudo abrir la conversación');
        selectChannel(c.id);
        scheduleChannels();
      })
      .catch((e) => showToast(errorText(e, 'No se pudo abrir la conversación')));
  }, [meId, channelParam, withParam, eventParam, selectChannel, scheduleChannels, showToast]);

  // Sin selección en escritorio → #general.
  useEffect(() => {
    if (activeId || narrow || !channels?.length || withParam || eventParam) return;
    const general = channels.find((c) => isGeneralSlug(c.slug)) ?? channels[0];
    setActiveId(general.id);
  }, [activeId, narrow, channels, withParam, eventParam]);

  const markRead = useCallback((channelId: string) => {
    window.clearTimeout(readTimer.current);
    readTimer.current = window.setTimeout(() => {
      setChannels((cs) => (cs && cs.some((c) => c.id === channelId && c.unreadCount > 0) ? cs.map((c) => (c.id === channelId ? { ...c, unreadCount: 0 } : c)) : cs));
      api(`/chat/channels/${channelId}/read`, { method: 'POST' })
        .then(() => window.dispatchEvent(new Event('arta:chat-read')))
        .catch(() => undefined);
    }, 500);
  }, []);

  /* conversación abierta */

  const loadLatest = useCallback(async (channelId: string, around?: string | null) => {
    const qs = around ? `around=${encodeURIComponent(around)}&limit=${PAGE}` : `limit=${PAGE}`;
    const page = await api<MessagePage>(`/chat/channels/${channelId}/messages?${qs}`);
    setStore((s) => {
      const cur = s[channelId];
      const list = around || !cur ? page.messages : upsertMessages(cur.list, page.messages);
      return { ...s, [channelId]: { list, hasMore: around || !cur ? page.hasMore : cur.hasMore } };
    });
  }, []);

  useEffect(() => {
    markTaken.current = null;
    setUnreadMark(null);
    setNewCount(0);
    setDividerAbove(false);
    setEditing(null);
  }, [activeId]);

  useEffect(() => {
    if (!meId || !activeId) return;
    const channelId = activeId;
    let cancelled = false;
    joinChannel(channelId);
    setDetail((d) => (d?.id === channelId ? d : null));
    api<ChannelDetail>(`/chat/channels/${channelId}`)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch((e) => {
        if (!cancelled) setLoadError(channelId);
        showToast(errorText(e, 'No se pudo abrir la conversación'));
      });
    // Una respuesta no vive en la lista principal: se salta a la raíz de su hilo.
    const around = threadParam || msgParam;
    if (around) {
      jumpRef.current = around;
      flash(around);
    }
    loadLatest(channelId, around)
      .then(() => {
        if (!cancelled) setLoadError(null);
      })
      .catch(() => {
        if (!cancelled) setLoadError(channelId);
      });
    return () => {
      cancelled = true;
      leaveChannel(channelId);
    };
  }, [meId, activeId, msgParam, threadParam, loadLatest, showToast, flash, reloadKey]);

  const head = detail?.id === activeId ? detail : null;
  const entry = activeId ? store[activeId] : undefined;
  const messages = entry?.list;

  // Lo que llegó por socket trae solo la etiqueta: cada quien pide su tarjeta.
  useEffect(() => {
    const unresolved: ChatRef[] = [];
    for (const m of [...(messages ?? []), ...(thread ? [thread.root, ...thread.replies] : [])]) {
      for (const r of m.refs ?? []) if (r.resolved === false && !refCards[refKey(r)]) unresolved.push(r);
    }
    if (unresolved.length) requestCards(unresolved);
  }, [messages, thread, refCards, requestCards]);

  // «Mensajes nuevos»: se fija una vez al abrir, con el lastReadAt de antes de marcar leído.
  useEffect(() => {
    if (!activeId || markTaken.current === activeId || !head || !messages) return;
    markTaken.current = activeId;
    const since = head.lastReadAt;
    const first = since
      ? messages.find((m) => !m.pending && m.kind !== 'SYSTEM' && m.author.id !== meId && m.createdAt > since)
      : undefined;
    setUnreadMark(first ? { channelId: activeId, messageId: first.id } : null);
  }, [activeId, head, messages, meId]);

  const unreadFrom = unreadMark && unreadMark.channelId === activeId ? unreadMark.messageId : null;

  useEffect(() => {
    if (activeId && open && store[activeId] && head) markRead(activeId);
    // Solo al abrir o al cargar la conversación (después de fijar «Mensajes nuevos»).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, open, Boolean(activeId && store[activeId]), Boolean(head)]);

  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden && activeId && open) markRead(activeId);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [activeId, open, markRead]);

  const loadOlder = useCallback(async () => {
    if (!activeId || loadingOlder) return;
    const cur = storeRef.current[activeId];
    const oldest = cur?.list.find((m) => !m.pending && !m.failed);
    if (!cur?.hasMore || !oldest) return;
    setLoadingOlder(true);
    try {
      const page = await api<MessagePage>(`/chat/channels/${activeId}/messages?before=${encodeURIComponent(oldest.id)}&limit=${PAGE}`);
      const el = scrollRef.current;
      if (el) prependRef.current = { height: el.scrollHeight, top: el.scrollTop };
      setStore((s) => ({
        ...s,
        [activeId]: { list: upsertMessages(s[activeId]?.list ?? [], page.messages), hasMore: page.hasMore },
      }));
    } catch {
      /* siguiente scroll */
    } finally {
      setLoadingOlder(false);
    }
  }, [activeId, loadingOlder]);

  /* hilo, fijados, guardados */

  const openThread = useCallback(
    (m: ChatMessage) => {
      const rootId = m.parentId || m.id;
      setPanel({ kind: 'thread', rootId });
      setThread((t) => (t?.root.id === rootId ? t : null));
      setThreadDraft('');
      setThreadReply(null);
      api<Thread>(`/chat/messages/${rootId}/thread`)
        .then((t) => setThread(t))
        .catch((e) => {
          showToast(errorText(e, 'No se pudo abrir el hilo'));
          setPanel(null);
        });
    },
    [showToast],
  );

  // El aviso de una respuesta en hilo (`?thread=`) abre ese hilo al llegar a su conversación.
  useEffect(() => {
    if (!threadParam || !activeId || activeId !== channelParam) return;
    openThread({ id: threadParam, parentId: null } as ChatMessage);
  }, [threadParam, activeId, channelParam, openThread]);

  const openPins = useCallback(() => {
    if (!activeId) return;
    setPanel({ kind: 'pins' });
    setPins(null);
    api<{ messages: ChatMessage[] }>(`/chat/channels/${activeId}/pins`)
      .then((r) => setPins(r.messages))
      .catch(() => setPins([]));
  }, [activeId]);

  const loadSaved = useCallback(() => {
    setSavedError(false);
    api<{ items: SavedItem[] }>('/chat/saved?limit=50')
      .then((r) => setSaved(r?.items ?? []))
      .catch(() => setSavedError(true));
  }, []);

  const openSaved = useCallback(() => {
    setPanel({ kind: 'saved' });
    setSaved(null);
    loadSaved();
  }, [loadSaved]);

  /* aplicar cambios de mensajes en lista, hilo, fijados y guardados */

  const applyMessage = useCallback((m: ChatMessage) => {
    if (m.parentId) {
      setThread((t) => (t && t.root.id === m.parentId ? { ...t, replies: upsertMessages(t.replies, [m]) } : t));
      return;
    }
    setStore((s) => {
      const cur = s[m.channelId];
      if (!cur) return s;
      return { ...s, [m.channelId]: { ...cur, list: upsertMessages(cur.list, [m]) } };
    });
  }, []);

  /** `saved` es por persona: un evento del socket no lo pisa. */
  const applyUpdate = useCallback((m: ChatMessage, fromSocket = false) => {
    const merge = (prev: ChatMessage): ChatMessage => ({
      ...m,
      saved: fromSocket || m.saved === undefined ? prev.saved : m.saved,
      clientId: prev.clientId ?? m.clientId,
    });
    const patch = (list: ChatMessage[]) => (list.some((x) => x.id === m.id) ? list.map((x) => (x.id === m.id ? merge(x) : x)) : list);
    setStore((s) => {
      const cur = s[m.channelId];
      if (!cur) return s;
      return { ...s, [m.channelId]: { ...cur, list: patch(cur.list) } };
    });
    setThread((t) => {
      if (!t) return t;
      if (t.root.id === m.id) return { ...t, root: merge(t.root) };
      return { ...t, replies: patch(t.replies) };
    });
    setPins((p) => {
      if (!p) return p;
      if (!m.pinnedAt) return p.filter((x) => x.id !== m.id);
      return p.some((x) => x.id === m.id) ? patch(p) : [m, ...p];
    });
  }, []);

  const patchLocal = useCallback((channelId: string, id: string, fields: Partial<ChatMessage>) => {
    const patch = (list: ChatMessage[]) => (list.some((x) => x.id === id) ? list.map((x) => (x.id === id ? { ...x, ...fields } : x)) : list);
    setStore((s) => {
      const cur = s[channelId];
      if (!cur) return s;
      return { ...s, [channelId]: { ...cur, list: patch(cur.list) } };
    });
    setThread((t) => (t ? { root: t.root.id === id ? { ...t.root, ...fields } : t.root, replies: patch(t.replies) } : t));
    setPins((p) => (p ? patch(p) : p));
  }, []);

  /** Con hilo queda «Mensaje eliminado»; sin hilo desaparece. Las citas a él también se apagan. */
  const applyDelete = useCallback((channelId: string, messageId: string) => {
    const tomb = (m: ChatMessage): ChatMessage => ({ ...m, body: '', attachment: null, deleted: true, reactions: [], pinnedAt: null, saved: false });
    const quotes = (list: ChatMessage[]) =>
      list.map((m) => (m.replyTo?.id === messageId ? { ...m, replyTo: { ...m.replyTo, deleted: true, excerpt: '' } } : m));
    setStore((s) => {
      const cur = s[channelId];
      if (!cur) return s;
      const list = cur.list.flatMap((m) => (m.id !== messageId ? [m] : m.replyCount > 0 ? [tomb(m)] : []));
      return { ...s, [channelId]: { ...cur, list: quotes(list) } };
    });
    setThread((t) => (t ? { root: t.root.id === messageId ? tomb(t.root) : t.root, replies: quotes(t.replies.filter((m) => m.id !== messageId)) } : t));
    setPins((p) => (p ? p.filter((m) => m.id !== messageId) : p));
    setSaved((s) => (s ? s.filter((x) => x.message.id !== messageId) : s));
  }, []);

  /* socket */

  useRealtime<ChatMessage>('chat:message', (m) => {
    applyMessage(m);
    if (m.channelId === activeId && open && !document.hidden && m.author.id !== meId) markRead(m.channelId);
    if (typing[m.channelId]?.[m.author.id]) {
      setTyping((t) => {
        const next = { ...(t[m.channelId] ?? {}) };
        delete next[m.author.id];
        return { ...t, [m.channelId]: next };
      });
    }
  });
  useRealtime<ChatMessage>('chat:thread-reply', applyMessage);
  useRealtime<{ kind: string; id: string }>('chat:refs-changed', (r) => requestCards([r]));
  useRealtime<ChatMessage>('chat:message-updated', (m) => (m.deleted ? applyDelete(m.channelId, m.id) : applyUpdate(m, true)));
  useRealtime<{ channelId: string; messageId: string }>('chat:message-deleted', (p) => applyDelete(p.channelId, p.messageId));
  useRealtime<{ channelId: string; userId: string; fullName: string; at: number }>('chat:typing', (p) => {
    if (!p?.channelId || p.userId === meId) return;
    setTyping((t) => ({ ...t, [p.channelId]: { ...(t[p.channelId] ?? {}), [p.userId]: { name: p.fullName, at: Date.now() } } }));
  });
  useRealtime<{ channelId: string; userId: string; at: string }>('chat:read', (p) => {
    setDetail((d) =>
      d && d.id === p.channelId ? { ...d, members: d.members.map((mm) => (mm.id === p.userId ? { ...mm, lastReadAt: p.at } : mm)) } : d,
    );
  });
  useRealtime('chat:channel-activity', scheduleChannels);
  useRealtime<{ channelId?: string; removed?: boolean; archived?: boolean }>('chat:channel-updated', (p) => {
    scheduleChannels();
    if (p?.channelId && p.channelId === activeId) {
      if (p.archived) setActiveId(null);
      else api<ChannelDetail>(`/chat/channels/${p.channelId}`).then(setDetail).catch(() => undefined);
    }
  });
  useRealtime<{ channelId?: string; removed?: boolean }>('chat:members-changed', (p) => {
    scheduleChannels();
    if (p?.channelId && p.channelId === activeId) {
      if (p.removed) setActiveId(null);
      else api<ChannelDetail>(`/chat/channels/${p.channelId}`).then(setDetail).catch(() => undefined);
    }
  });

  const connected = useRealtimeStatus(() => {
    void loadChannels();
    loadPresence();
    if (activeId) void loadLatest(activeId).catch(() => undefined);
  });

  // Red de seguridad si el socket no conecta (proxy corporativo, etc.). Cada 15 s y, mientras no cambie
  // nada, 30 y luego 60 s; el detalle del canal solo se pide cuando su actividad cambió (rendimiento-38).
  useEffect(() => {
    if (connected || !meId) return;
    const signature = (list: ChannelSummary[] | null | undefined) =>
      (list ?? []).map((c) => `${c.id}:${c.lastMessageAt ?? ''}:${c.unreadCount}`).join('|');
    let delay = 15_000;
    let timer = 0;
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      if (!document.hidden) {
        const before = channelsRef.current;
        const activeBefore = before?.find((c) => c.id === activeId)?.lastMessageAt ?? null;
        const after = await loadChannels();
        if (stopped) return;
        const changed = after !== null && signature(after) !== signature(before);
        delay = changed ? 15_000 : Math.min(delay * 2, 60_000);
        if (activeId && after) {
          void loadLatest(activeId).catch(() => undefined);
          const activeAfter = after.find((c) => c.id === activeId)?.lastMessageAt ?? null;
          if (activeAfter !== activeBefore) api<ChannelDetail>(`/chat/channels/${activeId}`).then(setDetail).catch(() => undefined);
        }
      }
      timer = window.setTimeout(() => void tick(), delay);
    };
    timer = window.setTimeout(() => void tick(), delay);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [connected, meId, activeId, loadChannels, loadLatest]);

  // «Escribiendo…» caduca solo: un único temporizador al vencer el aviso más próximo vuelve a evaluar la
  // lista (antes un intervalo de 1 s repintaba toda la página y la lista no caducaba; rendimiento-21).
  const typingNames = useMemo(() => {
    const now = Date.now();
    return Object.values(typing[activeId ?? ''] ?? {})
      .filter((t) => now - t.at < TYPING_TTL)
      .map((t) => t.name.split(/\s+/)[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typing, activeId, typingTick]);
  useEffect(() => {
    const live = Object.values(typing[activeId ?? ''] ?? {}).map((t) => t.at + TYPING_TTL - Date.now()).filter((ms) => ms > 0);
    if (!live.length) return;
    const id = window.setTimeout(() => setTypingTick((n) => n + 1), Math.min(...live) + 50);
    return () => window.clearTimeout(id);
  }, [typing, activeId, typingTick]);
  const recording = recordingSince !== null;

  /* menciones: miembros del canal + quien se eligió del directorio */

  const people = useMemo<MentionPerson[]>(
    () => (head?.members ?? []).filter((m) => m.id !== meId).map((m) => ({ id: m.id, fullName: m.fullName, title: m.title })),
    [head, meId],
  );
  const searchPeople = useCallback(
    (q: string) => api<Colleague[]>(`/chat/colleagues${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`),
    [],
  );
  const onPicked = useCallback((p: MentionPerson) => picked.current.set(p.id, p), []);
  const onPickedRef = useCallback((r: ChatRef) => pickedRefs.current.set(refKey(r), r), []);
  const searchRefs = useCallback(
    (q: string) => {
      const params = new URLSearchParams({ entity });
      if (q) params.set('q', q);
      if (activeId) params.set('channelId', activeId);
      return api<{ results: ChatRef[] }>(`/chat/refs/search?${params}`).then((res) => res.results ?? []);
    },
    [activeId, entity],
  );
  const canTask = user?.roleKey !== 'solo_carpetas' && user?.roleKey !== 'practicante';
  const taskPeople = useMemo<MentionPerson[]>(() => people, [people]);
  const encode = (text: string) => encodeMentions(text, [...(head?.members ?? []), ...picked.current.values()]);

  /* enviar */

  const localMessage = useCallback(
    (channelId: string, body: string, parentId: string | null, quoted: ChatMessage | null, refs?: ChatRef[]): ChatMessage => {
      seq.current += 1;
      const clientId = `c-${Date.now()}-${seq.current}`;
      return {
        id: clientId,
        clientId,
        channelId,
        parentId,
        kind: 'TEXT',
        body,
        attachment: null,
        createdAt: new Date().toISOString(),
        author: { id: user?.id ?? '', fullName: user?.fullName ?? '' },
        replyCount: 0,
        reactions: [],
        replyToId: quoted?.id ?? null,
        replyTo: quoted ? replyExcerpt(quoted) : null,
        refs,
        pending: true,
      };
    },
    [user],
  );

  const deliver = useCallback(
    async (tmp: ChatMessage) => {
      applyMessage(tmp);
      try {
        const res = await api<ChatMessage>(`/chat/channels/${tmp.channelId}/messages`, {
          method: 'POST',
          body: JSON.stringify({
            body: tmp.body,
            parentId: tmp.parentId ?? undefined,
            clientId: tmp.clientId,
            replyToId: tmp.replyToId ?? undefined,
            refs: tmp.refs?.map((r) => ({ kind: r.kind, id: r.id })),
          }),
        });
        applyMessage({ ...res, clientId: tmp.clientId });
      } catch (e) {
        applyMessage({ ...tmp, pending: false, failed: true });
        showToast(errorText(e, 'No se envió el mensaje'));
      }
    },
    [applyMessage, showToast],
  );

  const tooLong = (body: string) => {
    if (body.length <= MAX_LEN) return false;
    showToast(`El mensaje pasa de ${MAX_LEN.toLocaleString('es-MX')} caracteres`);
    return true;
  };

  /** Tarea recién creada: queda dicha en la conversación, ya con su tarjeta. */
  const announceTask = useCallback(
    async (taskId: string, channelId: string, parentId: string | null) => {
      const { refs } = await api<{ refs: ChatRef[] }>('/chat/refs/cards', {
        method: 'POST',
        body: JSON.stringify({ refs: [{ kind: 'task', id: taskId }] }),
      });
      const card = refs?.[0];
      if (card?.label) void deliver(localMessage(channelId, `Nueva tarea: @${card.label}`, parentId, null, [card]));
    },
    [deliver, localMessage],
  );

  /** `/tarea Título @persona mañana`. Si falla, el texto vuelve al redactor. */
  const runTaskCommand = (channelId: string, text: string) => {
    const cmd = parseTaskCommand(text, [...people, ...picked.current.values()]);
    if (!cmd) {
      showToast('Escribe el título de la tarea');
      return;
    }
    setDrafts((d) => ({ ...d, [channelId]: '' }));
    api<{ id: string }>('/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: cmd.title,
        assigneeIds: cmd.assignees.map((a) => a.id),
        dueAt: cmd.dueAt ?? undefined,
        eventId: head?.eventId ?? undefined,
        entity,
      }),
    })
      .then((task) => announceTask(task.id, channelId, null))
      .catch((e) => {
        setDrafts((d) => ({ ...d, [channelId]: text }));
        showToast(errorText(e, 'No se pudo crear la tarea'));
      });
  };

  const refAct = useCallback(
    async (r: ChatRef, action: RefAction) => {
      setRefBusy(refKey(r));
      try {
        if (action === 'deliver') {
          setDeliveryTask(await api<TaskRecord>(`/tasks/${r.id}`));
          return;
        }
        if (action === 'complete') {
          await api(`/tasks/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'DONE' }) });
          showToast('Tarea terminada');
        } else {
          await api(`/tasks/${r.id}/approve`, { method: 'POST' });
          showToast('Tarea aprobada');
        }
        requestCards([r]);
      } catch (e) {
        showToast(errorText(e, 'No se pudo completar'));
      } finally {
        setRefBusy(null);
      }
    },
    [requestCards, showToast],
  );

  const sendMain = () => {
    if (!activeId || !user) return;
    const text = (drafts[activeId] ?? '').trim();
    if (!text) return;
    if (canTask && isTaskCommand(text)) {
      runTaskCommand(activeId, text);
      return;
    }
    const body = encode(text);
    if (tooLong(body)) return;
    const quoted = replyTo[activeId] ?? null;
    stickRef.current = true;
    setDrafts((d) => ({ ...d, [activeId]: '' }));
    setReplyTo((r) => {
      const next = { ...r };
      delete next[activeId];
      return next;
    });
    void deliver(localMessage(activeId, body, null, quoted, refsInText(text, pickedRefs.current.values())));
  };

  const sendThread = () => {
    if (!thread || !user) return;
    const text = threadDraft.trim();
    if (!text) return;
    const body = encode(text);
    if (tooLong(body)) return;
    setThreadDraft('');
    const quoted = threadReply;
    setThreadReply(null);
    void deliver(localMessage(thread.root.channelId, body, thread.root.id, quoted, refsInText(text, pickedRefs.current.values())));
  };

  const onDraft = (value: string) => {
    if (!activeId) return;
    setDrafts((d) => ({ ...d, [activeId]: value }));
    const now = Date.now();
    if (value && now - typingSent.current > TYPING_EVERY) {
      typingSent.current = now;
      sendTyping(activeId);
    }
  };

  /* adjuntos: cola con avance, un mensaje por archivo; los fallidos se reintentan */

  const drain = useCallback(async () => {
    if (draining.current) return;
    draining.current = true;
    let index = 0;
    while (queue.current.length) {
      const item = queue.current.shift()!;
      index += 1;
      const total = index + queue.current.length;
      setUpload({ label: item.label, index, total, fraction: null });
      try {
        const prepared = await item.make();
        let shown = -1;
        setUpload({ label: prepared.name, index, total, fraction: 0 });
        const res = await uploadFile(prepared, (f) => {
          const pct = Math.floor(f * 100);
          if (pct === shown) return;
          shown = pct;
          setUpload({ label: prepared.name, index, total, fraction: f });
        });
        const msg = await api<ChatMessage>(`/chat/channels/${item.channelId}/messages`, {
          method: 'POST',
          body: JSON.stringify({
            body: item.caption || undefined,
            parentId: item.parentId ?? undefined,
            attachmentUrl: res.url,
            attachmentName: res.name ?? prepared.name,
            attachmentMime: res.mime ?? prepared.mime,
            attachmentSize: res.size ?? prepared.blob.size,
          }),
        });
        stickRef.current = true;
        applyMessage(msg);
      } catch (e) {
        const error = errorText(e, 'No se pudo enviar el archivo');
        seq.current += 1;
        setFailedUploads((f) => [...f, { id: `u-${Date.now()}-${seq.current}`, item, error }]);
        showToast(error);
      }
    }
    draining.current = false;
    setUpload(null);
  }, [applyMessage, showToast]);

  const retryUpload = (f: FailedUpload) => {
    setFailedUploads((all) => all.filter((x) => x.id !== f.id));
    queue.current.push(f.item);
    void drain();
  };

  const enqueueFiles = useCallback(
    (files: File[], target: 'main' | 'thread') => {
      if (!files.length) return;
      const channelId = target === 'thread' ? thread?.root.channelId : activeId;
      if (!channelId) return;
      const parentId = target === 'thread' ? (thread?.root.id ?? null) : null;
      const raw = (target === 'thread' ? threadDraft : (drafts[channelId] ?? '')).trim();
      const caption = raw ? encodeMentions(raw, [...(head?.members ?? []), ...picked.current.values()]).slice(0, MAX_LEN) : '';
      if (caption) {
        if (target === 'thread') setThreadDraft('');
        else setDrafts((d) => ({ ...d, [channelId]: '' }));
      }
      const items: UploadItem[] = files.slice(0, 20).map((f, i) => ({
        make: () => prepareFile(f),
        label: f.name || 'Archivo',
        caption: i === 0 ? caption : '',
        channelId,
        parentId,
      }));
      if (files.length > 20) showToast('Se envían los primeros 20 archivos');
      queue.current.push(...items);
      void drain();
    },
    [activeId, thread, threadDraft, drafts, drain, showToast, head],
  );

  const pickFiles = (target: 'main' | 'thread') => {
    fileTarget.current = target;
    fileRef.current?.click();
  };

  const onPaste = (target: 'main' | 'thread') => (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData?.files ?? []);
    if (!files.length) return;
    e.preventDefault();
    enqueueFiles(files, target);
  };

  const onDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDragOver(false);
    enqueueFiles(Array.from(e.dataTransfer?.files ?? []), panel?.kind === 'thread' && narrow ? 'thread' : 'main');
  };

  /* nota de voz */

  const startRecording = async () => {
    if (!VoiceRecorder.supported()) {
      showToast('Este navegador no permite grabar audio');
      return;
    }
    const rec = new VoiceRecorder();
    try {
      await rec.start();
      recorder.current = rec;
      setRecordingSince(Date.now());
    } catch {
      showToast('Permite el micrófono para grabar notas de voz');
    }
  };

  const cancelRecording = useCallback(() => {
    recorder.current?.cancel();
    recorder.current = null;
    setRecordingSince(null);
  }, []);

  const finishRecording = useCallback(async () => {
    const rec = recorder.current;
    recorder.current = null;
    setRecordingSince(null);
    if (!rec || !activeId) return;
    const channelId = activeId;
    const prepared = await rec.stop().catch(() => null);
    if (!prepared) {
      showToast('La nota de voz fue muy corta');
      return;
    }
    queue.current.push({ make: async () => prepared, label: 'Nota de voz', caption: '', channelId, parentId: null });
    void drain();
  }, [activeId, drain, showToast]);

  useEffect(() => {
    if (recordingSince === null) return;
    const id = window.setTimeout(() => void finishRecording(), VOICE_MAX_MS);
    return () => window.clearTimeout(id);
  }, [recordingSince, finishRecording]);

  useEffect(() => cancelRecording, [activeId, cancelRecording]);

  /* acciones sobre mensajes */

  const saveEdit = async () => {
    if (!editing) return;
    const body = encode(editing.body.trim());
    const { id } = editing;
    if (!body || tooLong(body)) return;
    setEditing(null);
    try {
      applyUpdate(await api<ChatMessage>(`/chat/messages/${id}`, { method: 'PATCH', body: JSON.stringify({ body }) }));
    } catch (e) {
      showToast(errorText(e, 'No se pudo editar'));
    }
  };

  /** ↑ con el redactor vacío: editar tu último mensaje si sigue en la ventana de edición. */
  const editLast = () => {
    const list = messages ?? [];
    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i];
      if (m.author.id !== meId) continue;
      if (m.pending || m.failed || isDeleted(m) || m.kind !== 'TEXT' || !m.body) return;
      if (Date.now() - new Date(m.createdAt).getTime() >= EDIT_WINDOW_MS) return;
      setEditing({ id: m.id, body: plainText(m.body) });
      document.getElementById(`m-${m.id}`)?.scrollIntoView({ block: 'nearest' });
      return;
    }
  };

  const openImage = (a: ChatAttachment) => {
    const collect = (list: ChatMessage[]) => {
      const seen = new Set<string>();
      const out: ChatAttachment[] = [];
      for (const m of list) {
        if (!m.attachment || isDeleted(m) || kindOf(m.attachment) !== 'image' || seen.has(m.attachment.url)) continue;
        seen.add(m.attachment.url);
        out.push(m.attachment);
      }
      return out;
    };
    for (const pool of [messages ?? [], thread ? [thread.root, ...thread.replies] : []]) {
      const items = collect(pool);
      const index = items.findIndex((x) => x.url === a.url);
      if (index >= 0) {
        setViewer({ items, index });
        return;
      }
    }
    setViewer({ items: [a], index: 0 });
  };

  const jumpTo = (id: string) => {
    const el = document.getElementById(`m-${id}`);
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      flash(id);
      return;
    }
    if (activeId) selectChannel(activeId, { msg: id });
  };

  const actions: MessageActions = {
    meId,
    canManage: Boolean(head?.canManage),
    canPost: head?.canPost ?? true,
    inThread: false,
    editing,
    setEditing,
    saveEdit: () => void saveEdit(),
    react: (m, emoji) => {
      api<ChatMessage>(`/chat/messages/${m.id}/reactions`, { method: 'POST', body: JSON.stringify({ emoji }) })
        .then((r) => applyUpdate(r))
        .catch((e) => showToast(errorText(e)));
    },
    openThread,
    reply: (m) => {
      setReplyTo((r) => ({ ...r, [m.channelId]: m }));
      window.requestAnimationFrame(() => inputRef.current?.focus());
    },
    save: (m) => {
      const was = Boolean(m.saved);
      patchLocal(m.channelId, m.id, { saved: !was });
      api<{ saved: boolean }>(`/chat/messages/${m.id}/save`, { method: 'POST' })
        .then((r) => {
          const now = Boolean(r?.saved);
          patchLocal(m.channelId, m.id, { saved: now });
          if (!now) setSaved((s) => (s ? s.filter((x) => x.message.id !== m.id) : s));
          else if (panel?.kind === 'saved') loadSaved();
          if (now) showToast('Guardado · encuéntralo en «Guardados»');
        })
        .catch((e) => {
          patchLocal(m.channelId, m.id, { saved: was });
          showToast(errorText(e, 'No se pudo guardar'));
        });
    },
    pin: (m) => {
      api<ChatMessage>(`/chat/messages/${m.id}/pin`, { method: 'POST' })
        .then((r) => applyUpdate(r))
        .catch((e) => showToast(errorText(e)));
    },
    remove: async (m) => {
      if (!(await askConfirm({ title: '¿Eliminar este mensaje?', body: 'Desaparece para todos en la conversación.', danger: true }))) return;
      api(`/chat/messages/${m.id}`, { method: 'DELETE' })
        .then(() => applyDelete(m.channelId, m.id))
        .catch((e) => showToast(errorText(e)));
    },
    retry: (m) => {
      applyDelete(m.channelId, m.id);
      void deliver({ ...m, failed: false, pending: true });
    },
    discard: (m) => applyDelete(m.channelId, m.id),
    copyLink: (m) => {
      const url = `${window.location.origin}/chat?channel=${encodeURIComponent(m.channelId)}&msg=${encodeURIComponent(m.parentId ?? m.id)}`;
      void navigator.clipboard
        ?.writeText(url)
        .then(() => showToast('Enlace copiado'))
        .catch(() => showToast('No se pudo copiar'));
    },
    copied: showToast,
    onImage: openImage,
    jumpTo,
    onMention: openDm,
    isOnline,
    refCards,
    refAct: (r, action) => void refAct(r, action),
    refBusy,
    createTask: canTask ? setTaskFrom : undefined,
    report: async (m, input) => {
      try {
        await api(`/chat/messages/${m.id}/report`, {
          method: 'POST',
          body: JSON.stringify({ reason: input.reason, details: input.details || undefined }),
        });
        showToast('Reporte enviado. Dirección lo revisará.');
      } catch (e) {
        showToast(errorText(e, 'No se pudo enviar el reporte'));
        throw e;
      }
    },
    highlight,
    touched,
    setTouched,
  };
  const threadActions: MessageActions = {
    ...actions,
    inThread: true,
    reply: (m) => {
      setThreadReply(m);
      window.requestAnimationFrame(() => threadInputRef.current?.focus());
    },
  };

  /* canal: avisos, edición, miembros */

  const refreshDetail = useCallback(
    (id: string) =>
      api<ChannelDetail>(`/chat/channels/${id}`)
        .then(setDetail)
        .catch(() => undefined),
    [],
  );

  const setMute = async (hours: number | null | false) => {
    if (!head) return;
    const muted = hours !== false;
    try {
      await api(`/chat/channels/${head.id}/mute`, { method: 'PATCH', body: JSON.stringify(muted && hours ? { muted, hours } : { muted }) });
      const mutedUntil = muted && hours ? new Date(Date.now() + hours * HOUR).toISOString() : null;
      setDetail((d) => (d ? { ...d, muted, mutedUntil } : d));
      setChannels((cs) => cs?.map((c) => (c.id === head.id ? { ...c, muted, mutedUntil } : c)) ?? cs);
      showToast(muted ? (mutedUntil ? `Conversación silenciada ${untilLabel(mutedUntil)}` : 'Conversación silenciada') : 'Ya no está silenciada');
    } catch (e) {
      showToast(errorText(e));
    }
  };

  const closeChannel = () => {
    setActiveId(null);
    setPanel(null);
    setView('list');
    router.replace('/chat', { scroll: false });
    scheduleChannels();
  };

  const channelInfo = head ? (
    <ChannelInfo
      detail={head}
      meId={meId}
      isOnline={isOnline}
      onSave={async (patch) => {
        await api(`/chat/channels/${head.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
        await refreshDetail(head.id);
        scheduleChannels();
      }}
      onMute={(h) => void setMute(h)}
      onLeave={async () => {
        if (!(await askConfirm({ title: `¿Salir de ${channelDisplayName(head)}?`, confirmLabel: 'Salir' }))) return;
        api(`/chat/channels/${head.id}/leave`, { method: 'POST' })
          .then(closeChannel)
          .catch((e) => showToast(errorText(e)));
      }}
      onArchive={async () => {
        if (!(await askConfirm({ title: `¿Archivar ${channelDisplayName(head)}?`, body: 'Nadie podrá escribir en él.', confirmLabel: 'Archivar' }))) return;
        api(`/chat/channels/${head.id}/archive`, { method: 'POST' })
          .then(closeChannel)
          .catch((e) => showToast(errorText(e)));
      }}
      onAdd={async (ids) => {
        await api(`/chat/channels/${head.id}/members`, { method: 'POST', body: JSON.stringify({ userIds: ids }) });
        await refreshDetail(head.id);
      }}
      onRemove={async (userId) => {
        const who = head.members.find((m) => m.id === userId)?.fullName ?? 'esta persona';
        if (!(await askConfirm({ title: `¿Quitar a ${who} del canal?`, confirmLabel: 'Quitar', danger: true }))) return;
        api(`/chat/channels/${head.id}/members/${encodeURIComponent(userId)}`, { method: 'DELETE' })
          .then(() => refreshDetail(head.id))
          .catch((e) => showToast(errorText(e)));
      }}
      onOpenPins={openPins}
      onOpenDm={openDm}
      onError={showToast}
    />
  ) : null;

  /* reportes: cerrar o reabrir */

  const resolveReport = async (r: ChatReport, next: ReportStatus) => {
    setReportBusy(r.id);
    try {
      await api(`/chat/reports/${encodeURIComponent(r.id)}`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
      setReports((list) => (list ? list.filter((x) => x.id !== r.id) : list));
      setOpenReports((n) => Math.max(0, next === 'RESOLVED' ? n - 1 : n + 1));
      showToast(next === 'RESOLVED' ? 'Reporte marcado como resuelto' : 'Reporte reabierto');
    } catch (e) {
      showToast(errorText(e, 'No se pudo actualizar el reporte'));
    } finally {
      setReportBusy(null);
    }
  };

  /* bloquear en un directo: el API esconde sus mensajes y cierra el directo en ambos sentidos */

  const activeSummary = channels?.find((c) => c.id === activeId) ?? null;
  const dmPeer = (head ?? activeSummary)?.kind === 'DIRECT' ? ((head ?? activeSummary)?.peer ?? null) : null;
  const peerBlocked = Boolean(dmPeer && blocks?.has(dmPeer.id));
  const peerFirst = dmPeer?.fullName.split(/\s+/)[0] || dmPeer?.fullName || '';

  /** Vuelve a pedir la conversación: lo de la persona bloqueada ya no llega (o vuelve a llegar). */
  const reloadConversation = () => {
    if (!activeId) return;
    setStore((s) => {
      if (!s[activeId]) return s;
      const next = { ...s };
      delete next[activeId];
      return next;
    });
    setReloadKey((k) => k + 1);
  };

  const toggleBlock = async () => {
    if (!dmPeer) return;
    const name = dmPeer.fullName;
    const path = `/chat/users/${encodeURIComponent(dmPeer.id)}/block`;
    if (peerBlocked) {
      if (!(await askConfirm({ title: `¿Desbloquear a ${name}?`, body: 'Vuelves a ver sus mensajes y pueden escribirse otra vez.', confirmLabel: 'Desbloquear' }))) return;
      try {
        await api(path, { method: 'DELETE' });
        setBlocks((b) => {
          const next = new Map(b ?? []);
          next.delete(dmPeer.id);
          return next;
        });
        showToast(`Desbloqueaste a ${peerFirst}`);
        reloadConversation();
      } catch (e) {
        showToast(errorText(e, 'No se pudo desbloquear'));
      }
      return;
    }
    if (
      !(await askConfirm({
        title: `¿Bloquear a ${name}?`,
        body: 'Dejas de ver sus mensajes y ninguno de los dos puede escribir en este directo. Lo puedes desbloquear cuando quieras.',
        confirmLabel: 'Bloquear',
        danger: true,
      }))
    )
      return;
    try {
      await api(path, { method: 'POST' });
      setBlocks((b) => new Map(b ?? []).set(dmPeer.id, name));
      showToast(`Bloqueaste a ${peerFirst}`);
      reloadConversation();
    } catch (e) {
      showToast(errorText(e, 'No se pudo bloquear'));
    }
  };

  /* No molestar */

  const dndActive = Boolean(prefs?.dndUntil && new Date(prefs.dndUntil).getTime() > Date.now());
  const setDnd = async (until: Date | null) => {
    const dndUntil = until ? until.toISOString() : null;
    const prev = prefs;
    setPrefs({ dndUntil });
    try {
      const r = await api<Prefs>('/chat/prefs', { method: 'PATCH', body: JSON.stringify({ dndUntil }) });
      const value = r && 'dndUntil' in r ? r.dndUntil : dndUntil;
      setPrefs({ dndUntil: value });
      showToast(value ? `No molestar ${untilLabel(value)}` : 'No molestar desactivado');
    } catch (e) {
      setPrefs(prev);
      showToast(errorText(e, 'No se pudo cambiar «No molestar»'));
    }
  };
  const dndItems: (MenuItem | null)[] = [
    { label: 'Por 1 hora', onSelect: () => void setDnd(new Date(Date.now() + HOUR)) },
    { label: 'Por 8 horas', onSelect: () => void setDnd(new Date(Date.now() + 8 * HOUR)) },
    {
      label: 'Hasta mañana',
      hint: '08:00',
      onSelect: () => {
        const d = new Date();
        d.setDate(d.getDate() + 1);
        d.setHours(8, 0, 0, 0);
        void setDnd(d);
      },
    },
    dndActive ? { label: 'Desactivar', icon: ICONS.bell, onSelect: () => void setDnd(null) } : null,
  ];
  // En escritorio «Ver evento», «Ligados» y «Detalles» ya están a la vista en la cabecera.
  const moreItems: (MenuItem | null)[] = [
    narrow && head?.eventId ? { label: 'Ver evento', icon: ICON_EVENT, onSelect: () => router.push(`/events/${head.eventId}`) } : null,
    narrow ? { label: 'Ligados', icon: ICONS.link, onSelect: () => setPanel({ kind: 'refs' }) } : null,
    { label: 'Mensajes fijados', icon: ICONS.pin, onSelect: () => openPins() },
    {
      label: head?.muted ? 'Silenciada' : 'Silenciar esta conversación',
      icon: head?.muted ? ICONS.bellOff : ICONS.bell,
      onSelect: () => {
        const anchor = menu?.anchor;
        if (anchor) window.setTimeout(() => setMenu({ kind: 'mute', anchor }), 0);
      },
    },
    narrow ? { label: 'Detalles', icon: ICONS.info, onSelect: () => setPanel({ kind: 'info' }) } : null,
    dmPeer
      ? { label: peerBlocked ? `Desbloquear a ${peerFirst}` : `Bloquear a ${peerFirst}`, icon: ICONS.ban, danger: !peerBlocked, onSelect: () => void toggleBlock() }
      : null,
  ];
  const muteItems: (MenuItem | null)[] = [
    { label: 'Silenciar 8 horas', icon: ICONS.bellOff, onSelect: () => void setMute(8) },
    { label: 'Silenciar 1 semana', icon: ICONS.bellOff, onSelect: () => void setMute(168) },
    { label: 'Silenciar siempre', icon: ICONS.bellOff, onSelect: () => void setMute(null) },
    head?.muted ? { label: 'Quitar silencio', icon: ICONS.bell, onSelect: () => void setMute(false) } : null,
  ];

  const runSearch = async () => {
    const q = query.trim();
    if (q.length < 2) return;
    setSearching(true);
    try {
      setResults(
        (await api<{ messages: ChatMessage[] }>(`/chat/search?q=${encodeURIComponent(q)}&entity=${entity}`)).messages,
      );
    } catch (e) {
      showToast(errorText(e, 'No se pudo buscar'));
    } finally {
      setSearching(false);
    }
  };

  /* atajos: Ctrl/Cmd+K cambia de conversación, Esc cierra el panel */

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSwitcher(true);
        return;
      }
      if (e.key !== 'Escape' || e.defaultPrevented || viewer || editing) return;
      if (panel) {
        e.preventDefault();
        setPanel(null);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [viewer, editing, panel]);

  /* lista derivada */

  const now = new Date();
  const q = fold(query.trim());
  const visible = channels?.filter((c) => !q || fold(`${c.name} ${channelDisplayName(c)}`).includes(q)) ?? null;
  const sections = useMemo(() => {
    if (!visible) return null;
    const order = (c: ChannelSummary) => (isGeneralSlug(c.slug) ? 0 : isAnnouncementsSlug(c.slug) ? 1 : 2);
    const teams = visible.filter((c) => !isDirectLike(c) && !isEvent(c)).sort((a, b) => order(a) - order(b));
    const events = visible.filter((c) => !isDirectLike(c) && isEvent(c));
    const directs = visible.filter((c) => isDirectLike(c));
    return { teams, events, directs };
  }, [visible]);

  const summary = channels?.find((c) => c.id === activeId) ?? null;
  const named = head ?? summary;
  const label = named ? channelLabel(named) : { title: '', context: null, hash: false };
  const title = label.title;
  const eventChannel = Boolean(named?.eventId);
  const kind = head?.kind ?? summary?.kind;
  const isDirect = kind === 'DIRECT';
  const isGroup = Boolean(head?.isGroupDm ?? summary?.isGroupDm);
  const directLike = isDirect || isGroup;
  const canPost = head?.canPost ?? summary?.canPost ?? true;
  const draft = activeId ? (drafts[activeId] ?? '') : '';
  const peerId = head?.peer?.id ?? summary?.peer?.id ?? null;
  const peerOnline = isDirect && peerId ? online.has(peerId) : false;
  const muted = head?.muted ?? summary?.muted ?? false;

  const subtitle = typingNames.length
    ? `${typingNames.slice(0, 2).join(' y ')}${typingNames.length > 2 ? ' y más' : ''} ${typingNames.length > 1 ? 'están' : 'está'} escribiendo…`
    : isDirect
      ? peerOnline
        ? 'En línea'
        : (head?.peer?.title ?? summary?.peer?.title ?? 'Mensaje directo')
      : eventChannel
        ? label.context ||
          [head?.topic || summary?.topic].find((t) => t && t !== title && t !== 'Producción del evento') ||
          (head ? `Canal del evento · ${head.memberCount} ${head.memberCount === 1 ? 'miembro' : 'miembros'}` : 'Canal del evento')
        : head?.topic || summary?.topic || (head ? `${head.memberCount} ${head.memberCount === 1 ? 'miembro' : 'miembros'}` : '');

  const receipt = useCallback(
    (last: ChatMessage) => {
      if (!head) return null;
      const readers = head.members.filter((mm) => mm.id !== meId && mm.lastReadAt && mm.lastReadAt >= last.createdAt);
      if (head.kind === 'DIRECT') return readers.length ? { text: 'Visto', title: fullStamp(readers[0].lastReadAt!) } : { text: 'Enviado', title: '' };
      if (!readers.length) return null;
      return { text: `Visto por ${readers.length}`, title: readers.map((r) => r.fullName).join(', ') };
    },
    [head, meId],
  );

  /* scroll: pegado abajo salvo que la persona haya subido */

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 96;
    stickRef.current = near;
    setAtBottom(near);
    if (near) setNewCount(0);
    const divider = el.querySelector<HTMLElement>('[data-unread]');
    setDividerAbove(Boolean(divider && divider.offsetTop < el.scrollTop));
    if (el.scrollTop < 120) void loadOlder();
  };

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !messages) return;
    const last = messages[messages.length - 1];
    const lastId = last?.id ?? null;
    if (prependRef.current) {
      const { height, top } = prependRef.current;
      prependRef.current = null;
      el.scrollTop = top + (el.scrollHeight - height);
      return;
    }
    if (jumpRef.current) {
      const target = document.getElementById(`m-${jumpRef.current}`);
      if (target) {
        jumpRef.current = null;
        shownKeyRef.current = activeId;
        shownLastIdRef.current = lastId;
        stickRef.current = false;
        target.scrollIntoView({ block: 'center' });
        return;
      }
    }
    if (shownKeyRef.current !== activeId) {
      shownKeyRef.current = activeId;
      shownLastIdRef.current = lastId;
      stickRef.current = true;
      setAtBottom(true);
      setNewCount(0);
      el.scrollTop = el.scrollHeight;
      return;
    }
    if (lastId === shownLastIdRef.current) return;
    shownLastIdRef.current = lastId;
    if (stickRef.current || last?.pending) {
      stickRef.current = true;
      el.scrollTo({ top: el.scrollHeight, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    } else if (last && last.author.id !== meId) {
      setNewCount((n) => n + 1);
    }
  }, [messages, activeId, meId]);

  // Al fijar «Mensajes nuevos», si quedó arriba de la vista, se abre ahí (como Slack).
  useLayoutEffect(() => {
    if (!unreadFrom || msgParam) return;
    const el = scrollRef.current;
    const divider = el?.querySelector<HTMLElement>('[data-unread]');
    if (!el || !divider) return;
    if (divider.offsetTop < el.scrollTop) {
      stickRef.current = false;
      setAtBottom(false);
      el.scrollTop = Math.max(0, divider.offsetTop - 48);
    }
  }, [unreadFrom, msgParam]);

  // Fotos y videos cargan después del primer pintado: si estaba abajo, sigue abajo.
  const hasStream = Boolean(messages?.length);
  useLayoutEffect(() => {
    const stream = scrollRef.current?.firstElementChild;
    if (!stream || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const el = scrollRef.current;
      if (el && stickRef.current && !prependRef.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(stream);
    return () => ro.disconnect();
    // El contenedor aparece cuando AppShell termina de cargar, no al montar la página.
  }, [activeId, hasStream]);

  const jumpToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    setNewCount(0);
  };

  const jumpToUnread = () => {
    const el = scrollRef.current;
    const divider = el?.querySelector<HTMLElement>('[data-unread]');
    if (!el || !divider) return;
    el.scrollTo({ top: Math.max(0, divider.offsetTop - 48), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  useEffect(() => {
    if (!narrow && meId && activeId) inputRef.current?.focus({ preventScroll: true });
  }, [activeId, narrow, meId]);

  /* render */

  const renderRows = (list: ChannelSummary[]) =>
    list.map((c) => (
      <ChannelRow
        key={c.id}
        c={c}
        // En teléfono, con la lista en pantalla, nada está «abierto» (critica-3-43).
        active={open && c.id === activeId}
        now={now}
        online={c.kind === 'DIRECT' && c.peer ? online.has(c.peer.id) : undefined}
        onSelect={(id) => selectChannel(id)}
      />
    ));

  const panelTitle =
    panel?.kind === 'thread'
      ? 'Hilo'
      : panel?.kind === 'refs'
        ? 'Ligados'
        : panel?.kind === 'pins'
          ? 'Mensajes fijados'
          : panel?.kind === 'saved'
            ? 'Guardados'
            : panel?.kind === 'reports'
              ? 'Reportes'
              : 'Detalles';

  /** Directo con alguien bloqueado: el API ya no manda sus mensajes; aquí se dice en voz baja. */
  const blockedNotice = peerBlocked ? (
    <div className="chat-system chat-blocked" role="status">
      Bloqueaste a {peerFirst}. Ya no verás sus mensajes.
    </div>
  ) : null;

  /** Inicio de la conversación. Vacía, invita a escribir (y en un evento, a abrirlo); sin caja de icono (critica-3-24). */
  const introBody =
    head?.description ||
    (eventChannel
      ? `Aquí van avisos, archivos y decisiones del evento.${head ? ` Lo ven ${head.memberCount === 1 ? 'tú y nadie más' : `las ${head.memberCount} personas del equipo`}.` : ''}`
      : null) ||
    head?.topic ||
    (isDirect
      ? 'Lo que escriban aquí solo lo ven ustedes dos.'
      : isGroup
        ? 'Solo las personas de este grupo ven estos mensajes.'
        : 'Comparte avisos, archivos y decisiones con el equipo.');
  const intro = (empty: boolean) => (
    <div className={`chat-intro${empty ? ' is-empty' : ''}`}>
      <h2 className="chat-intro__title">
        {isDirect
          ? `Tu conversación con ${title}`
          : isGroup
            ? title
            : eventChannel
              ? 'Canal del evento'
              : `Este es el inicio de #${title}`}
      </h2>
      {eventChannel && title ? <p className="chat-intro__name">{label.context ? `${label.context} · ${title}` : title}</p> : null}
      <p className="chat-intro__text">{introBody}</p>
      {empty && canPost && !peerBlocked ? (
        <div className="chat-intro__actions">
          {head?.eventId ? (
            <Link className="btn ghost" href={`/events/${head.eventId}`}>
              Ver evento
            </Link>
          ) : null}
          <button type="button" className="btn" onClick={() => inputRef.current?.focus()}>
            {eventChannel ? 'Escribir el primer aviso' : 'Escribir el primer mensaje'}
          </button>
        </div>
      ) : null}
    </div>
  );

  const failedHere = failedUploads.filter((f) => f.item.channelId === activeId);

  return (
    <AppShell title="Chat">
      <div className={`chat ${view === 'convo' ? 'chat--thread' : 'chat--list'}${panel ? ' has-panel' : ''}`}>
        <aside className="chat__side" aria-label="Conversaciones">
          {/* Una sola fila: la barra de arriba ya dice «Chat» (critica-3-21, telefono-50). El buscador hace lo
              que hacía «Ir a…»; Guardados y Reportes van como píldoras abajo. */}
          <h1 className="chat-side-title">Chat</h1>
          <h2 className="sr-only">Conversaciones</h2>
          <div className="chat-side-head">
            <div className="chat-search">
              <span className="chat-search__icon">
                <Icon d={ICONS.search} size={16} />
              </span>
              <input
                className="chat-search__input"
                type="search"
                enterKeyHint="search"
                value={query}
                placeholder="Buscar"
                aria-label="Buscar"
                autoComplete="off"
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (!e.target.value) setResults(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setQuery('');
                    setResults(null);
                  }
                  if (e.key === 'Enter') void runSearch();
                }}
              />
            </div>
            <button
              type="button"
              className={`chat-tool${dndActive ? ' is-on' : ''}`}
              title={dndActive && prefs?.dndUntil ? `No molestar ${untilLabel(prefs.dndUntil)}` : 'No molestar (todo el chat)'}
              aria-label="No molestar (todo el chat)"
              aria-pressed={dndActive}
              onClick={(e) => setMenu({ kind: 'dnd', anchor: e.currentTarget.getBoundingClientRect() })}
            >
              <Icon d={ICONS.moon} size={18} />
            </button>
            <button type="button" className="chat-tool" title="Nuevo mensaje directo" aria-label="Nuevo mensaje directo" onClick={() => setPicker('dm')}>
              <Icon d={ICONS.compose} size={18} />
            </button>
          </div>
          {dndActive && prefs?.dndUntil ? (
            <button type="button" className="chat-dnd" onClick={(e) => setMenu({ kind: 'dnd', anchor: e.currentTarget.getBoundingClientRect() })}>
              <Icon d={ICONS.moon} size={14} /> No molestar {untilLabel(prefs.dndUntil)}
            </button>
          ) : null}
          <div className="chat-list">
            <div className="chat-nav" role="group" aria-label="Atajos">
              <button
                type="button"
                className={`chat-nav__item${panel?.kind === 'saved' ? ' is-active' : ''}`}
                aria-pressed={panel?.kind === 'saved'}
                onClick={() => (panel?.kind === 'saved' ? setPanel(null) : openSaved())}
              >
                <Icon d={ICONS.bookmark} size={15} /> Guardados
              </button>
              {isDirection ? (
                <button
                  type="button"
                  className={`chat-nav__item${panel?.kind === 'reports' ? ' is-active' : ''}`}
                  aria-pressed={panel?.kind === 'reports'}
                  onClick={() => (panel?.kind === 'reports' ? setPanel(null) : openReportsPanel('OPEN'))}
                >
                  <Icon d={ICONS.flag} size={15} /> Reportes
                  {openReports ? (
                    <span className="chat-nav__badge" aria-label={`${openReports} abiertos`}>
                      {openReports > 99 ? '99+' : openReports}
                    </span>
                  ) : null}
                </button>
              ) : null}
            </div>
            {results ? (
              <div className="chat-results">
                <div className="chat-section__title">
                  <span>{results.length ? `${results.length} mensajes` : 'Sin mensajes'}</span>
                  <button type="button" className="chat-link" onClick={() => setResults(null)}>
                    Cerrar
                  </button>
                </div>
                {results.map((m) => (
                  <MessageResult
                    key={m.id}
                    m={m}
                    now={now}
                    where={m.channel?.kind === 'DIRECT' ? m.author.fullName : channelWhere(m.channel, channels)}
                    onClick={() => selectChannel(m.channelId, { msg: m.parentId ?? m.id })}
                  />
                ))}
              </div>
            ) : sections === null ? (
              channelsError ? (
                <ErrorState title="No pudimos cargar tus conversaciones" onRetry={() => loadChannels()} />
              ) : (
                <div className="chat-list__skeleton" aria-busy="true">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="chat-list__ghost">
                      <span className="skeleton chat-list__ghost-avatar" />
                      <span className="chat-list__ghost-lines">
                        <span className="skeleton skeleton--row" style={{ width: `${62 - (i % 3) * 12}%` }} />
                        <span className="skeleton skeleton--row" style={{ width: `${84 - (i % 2) * 20}%`, height: 10 }} />
                      </span>
                    </div>
                  ))}
                </div>
              )
            ) : !q && !channels?.length ? (
              <div className="chat-list__empty">
                <EmptyLite icon={<Icon d={ICONS.bubble} size={20} />} title="Aún no tienes conversaciones" text="Cada evento tiene su canal; también puedes escribirle a alguien del equipo.">
                  <button type="button" className="btn ghost" onClick={() => setPicker('dm')}>
                    Nuevo mensaje directo
                  </button>
                </EmptyLite>
              </div>
            ) : (
              <>
                {sections.teams.length || !q ? (
                  <Section
                    title="Canales"
                    action={
                      <button type="button" className="chat-section__add" aria-label="Nuevo canal" title="Nuevo canal" onClick={() => setPicker('channel')}>
                        <Icon d={ICONS.plus} size={14} />
                      </button>
                    }
                  >
                    {renderRows(sections.teams)}
                  </Section>
                ) : null}
                {sections.events.length ? <Section title="Eventos">{renderRows(sections.events)}</Section> : null}
                {sections.directs.length || !q ? (
                  <Section
                    title="Mensajes directos"
                    action={
                      <button type="button" className="chat-section__add" aria-label="Nuevo mensaje directo" title="Nuevo mensaje directo" onClick={() => setPicker('dm')}>
                        <Icon d={ICONS.plus} size={14} />
                      </button>
                    }
                  >
                    {sections.directs.length ? renderRows(sections.directs) : <p className="chat-list__hint">Aún no hay mensajes directos.</p>}
                  </Section>
                ) : null}
                {q.length >= 2 ? (
                  <button type="button" className="chat-search-more" onClick={() => void runSearch()} disabled={searching}>
                    {searching ? 'Buscando…' : `Buscar «${query.trim()}» en mensajes`}
                  </button>
                ) : null}
                {!sections.teams.length && !sections.events.length && !sections.directs.length && q.length < 2 && q ? (
                  <p className="chat-list__none">Sin resultados</p>
                ) : null}
              </>
            )}
          </div>
        </aside>

        <section
          className={`chat__main${dragOver ? ' is-drop' : ''}`}
          aria-label={title || 'Conversación'}
          onDragOver={(e) => {
            if (!activeId || !canPost || !e.dataTransfer?.types?.includes('Files')) return;
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setDragOver(false);
          }}
          onDrop={onDrop}
        >
          {!activeId ? (
            // Con la lista en falla no hay nada que elegir: el panel queda en blanco (estados-32).
            channelsError && !channels ? null : (
              <div className="chat-empty">
                <EmptyLite
                  icon={<Icon d={ICONS.bubble} size={20} />}
                  title="Elige una conversación"
                  text="O busca a alguien del equipo para escribirle."
                >
                  <button type="button" className="btn ghost" onClick={() => setSwitcher(true)}>
                    Ir a una conversación
                    <kbd className="chat-kbd">Ctrl K</kbd>
                  </button>
                </EmptyLite>
              </div>
            )
          ) : (
            <>
              <header className="chat-head">
                <button type="button" className="chat-back" aria-label="Conversaciones" onClick={() => setView('list')}>
                  <Icon d={ICONS.back} size={20} />
                </button>
                <button
                  type="button"
                  className="chat-head__id"
                  title="Ver detalles"
                  onClick={() => setPanel((p) => (p?.kind === 'info' ? null : { kind: 'info' }))}
                  disabled={!head}
                >
                  {head || summary ? (
                    <ChannelGlyph c={(head ?? summary)!} size="lg" online={isDirect ? peerOnline : undefined} />
                  ) : (
                    <span className="chat-avatar chat-avatar--lg skeleton" aria-hidden />
                  )}
                  <span className="chat-head__copy">
                    <span className="chat-head__title">
                      <span className="chat-head__name"><span>{title}</span></span>
                      {muted ? (
                        <span className="chat-head__muted" aria-label="Silenciado">
                          <Icon d={ICONS.bellOff} size={13} />
                        </span>
                      ) : null}
                    </span>
                    {subtitle ? <span className={`chat-head__sub${typingNames.length ? ' is-typing' : ''}${peerOnline && !typingNames.length ? ' is-online' : ''}`}><span>{subtitle}</span></span> : null}
                  </span>
                </button>
                <div className="chat-head__tools">
                  {/* A la vista solo lo que se usa a diario; fijados, avisos y bloquear viven en «Más» (critica-3-26). */}
                  {!narrow && head?.eventId ? (
                    <Link className="chat-tool" href={`/events/${head.eventId}`} title="Ver evento" aria-label="Ver evento">
                      <Icon d={ICON_EVENT} size={18} />
                    </Link>
                  ) : null}
                  {!narrow && head && !directLike ? (
                    <button
                      type="button"
                      className="chat-head__members"
                      title="Miembros"
                      aria-label={`${head.memberCount} ${head.memberCount === 1 ? 'miembro' : 'miembros'}`}
                      onClick={() => setPanel({ kind: 'info' })}
                    >
                      <Icon d={ICONS.users} size={16} /> {head.memberCount}
                    </button>
                  ) : null}
                  {!narrow ? (
                    <>
                      <button
                        type="button"
                        className={`chat-tool${panel?.kind === 'refs' ? ' is-on' : ''}`}
                        title="Ligados"
                        aria-label="Tareas, eventos y OC ligados a esta conversación"
                        aria-pressed={panel?.kind === 'refs'}
                        onClick={() => setPanel((p) => (p?.kind === 'refs' ? null : { kind: 'refs' }))}
                      >
                        <Icon d={ICONS.link} size={18} />
                      </button>
                      <button
                        type="button"
                        className={`chat-tool${panel?.kind === 'info' ? ' is-on' : ''}`}
                        title="Detalles"
                        aria-label="Detalles de la conversación"
                        aria-pressed={panel?.kind === 'info'}
                        onClick={() => setPanel((p) => (p?.kind === 'info' ? null : { kind: 'info' }))}
                      >
                        <Icon d={ICONS.info} size={18} />
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    className="chat-tool chat-head__more"
                    aria-label="Más opciones de la conversación"
                    aria-haspopup="menu"
                    title="Más"
                    onClick={(e) => setMenu({ kind: 'more', anchor: e.currentTarget.getBoundingClientRect() })}
                  >
                    <Icon d={ICONS.more} size={18} />
                  </button>
                </div>
              </header>

              {narrow ? <h2 className="sr-only">{title || 'Conversación'}</h2> : null}
              {canPost ? (
                <button type="button" className="chat-skip" onClick={() => inputRef.current?.focus()}>
                  Ir a escribir
                </button>
              ) : null}
              <div className="chat-viewport">
                {dividerAbove && unreadFrom ? (
                  <div className="chat-pill chat-pill--top" role="status">
                    <button type="button" onClick={jumpToUnread}>
                      <Icon d={ICONS.send} size={13} /> Mensajes nuevos
                    </button>
                    <button type="button" aria-label="Marcar como leído" title="Marcar como leído" onClick={() => setUnreadMark(null)}>
                      <Icon d={ICONS.close} size={13} />
                    </button>
                  </div>
                ) : null}
                <div className="chat-scroll" ref={scrollRef} onScroll={onScroll}>
                  {messages === undefined ? (
                    loadError === activeId ? (
                      <div className="chat-empty">
                        <ErrorState title="No pudimos cargar la conversación" onRetry={() => setReloadKey((k) => k + 1)} />
                      </div>
                    ) : (
                      <StreamGhost />
                    )
                  ) : messages.length === 0 ? (
                    <div className="chat-stream">
                      {intro(true)}
                      {blockedNotice}
                    </div>
                  ) : (
                    <div className="chat-stream">
                      {entry?.hasMore ? (
                        <button type="button" className="chat-older" onClick={() => void loadOlder()} disabled={loadingOlder}>
                          {loadingOlder ? 'Cargando…' : 'Mensajes anteriores'}
                        </button>
                      ) : (
                        intro(false)
                      )}
                      <MessageStream list={messages} x={actions} unreadFrom={unreadFrom} receipt={receipt} />
                      {blockedNotice}
                    </div>
                  )}
                </div>

                {!atBottom && messages && messages.length > 0 ? (
                  <button
                    type="button"
                    className={`chat-pill chat-pill--bottom${newCount ? ' has-new' : ''}`}
                    aria-label={newCount ? `${newCount} mensajes nuevos, ir al último` : 'Ir al último mensaje'}
                    onClick={jumpToBottom}
                  >
                    <Icon d={ICONS.down} size={16} />
                    {newCount ? <span>{newCount === 1 ? '1 nuevo' : `${newCount} nuevos`}</span> : null}
                  </button>
                ) : null}
                {dragOver ? <div className="chat-dropzone">Suelta para enviar</div> : null}
              </div>

              {upload ? (
                <div className="chat-upload" role="status">
                  <span className="chat-upload__label">
                    {upload.total > 1 ? `${upload.index}/${upload.total} · ` : ''}
                    {upload.fraction === null ? 'Preparando' : 'Enviando'} {upload.label}
                  </span>
                  <span className="chat-upload__bar">
                    <span style={{ width: `${Math.round((upload.fraction ?? 0) * 100)}%` }} />
                  </span>
                </div>
              ) : null}

              {failedHere.length ? (
                <div className="chat-upfail" role="alert">
                  {failedHere.map((f) => (
                    <div key={f.id} className="chat-upfail__row">
                      <span className="chat-upfail__text">
                        No se envió «{f.item.label}» · {f.error}
                      </span>
                      <button type="button" className="chat-retry" onClick={() => retryUpload(f)}>
                        Reintentar
                      </button>
                      <button type="button" className="chat-retry" onClick={() => setFailedUploads((all) => all.filter((x) => x.id !== f.id))}>
                        Descartar
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}

              {recording ? (
                <div className="chat-recording" role="status">
                  <button type="button" className="chat-tool" aria-label="Cancelar grabación" onClick={cancelRecording}>
                    <Icon d={ICONS.close} size={18} />
                  </button>
                  <span className="chat-recording__dot" aria-hidden />
                  <RecordingClock since={recordingSince ?? Date.now()} />
                  <span className="chat-recording__hint">Grabando nota de voz…</span>
                  <button type="button" className="chat-send" aria-label="Enviar nota de voz" onClick={() => void finishRecording()}>
                    <Icon d={ICONS.check} size={18} />
                  </button>
                </div>
              ) : (
                <Composer
                  value={draft}
                  onChange={onDraft}
                  onSend={sendMain}
                  onFiles={() => pickFiles('main')}
                  onMic={() => void startRecording()}
                  onPaste={onPaste('main')}
                  disabled={!canPost || peerBlocked}
                  disabledText={peerBlocked ? `Bloqueaste a ${peerFirst}: desbloquea para escribir` : 'Solo dirección publica en este canal'}
                  placeholder={composerPlaceholder(title, { isDirect, isGroup, eventChannel })}
                  inputRef={inputRef}
                  replyTo={activeId ? (replyTo[activeId] ?? null) : null}
                  onCancelReply={() =>
                    setReplyTo((r) => {
                      const next = { ...r };
                      if (activeId) delete next[activeId];
                      return next;
                    })
                  }
                  people={people}
                  searchPeople={searchPeople}
                  canMentionChannel={Boolean(head?.canManage) && !directLike}
                  isOnline={isOnline}
                  onPicked={onPicked}
                  onEditLast={editLast}
                  searchRefs={searchRefs}
                  onPickedRef={onPickedRef}
                  taskPeople={canTask ? taskPeople : undefined}
                />
              )}
            </>
          )}
        </section>

        {panel ? (
          <aside className="chat-panel" aria-label={panelTitle}>
            <PanelHead title={panelTitle} onClose={() => setPanel(null)}>
              {panel.kind === 'thread' && title ? <span className="chat-panel__sub">{label.hash ? `#${title}` : title}</span> : null}
            </PanelHead>
            {panel.kind === 'thread' ? (
              <>
                <div className="chat-panel__body">
                  {thread ? (
                    <>
                      <MessageStream list={[thread.root]} x={threadActions} />
                      <div className="chat-panel__divider">
                        {thread.replies.length === 1 ? '1 respuesta' : `${thread.replies.length} respuestas`}
                      </div>
                      <MessageStream list={thread.replies} x={threadActions} />
                    </>
                  ) : (
                    <StreamGhost />
                  )}
                </div>
                {thread ? (
                  <Composer
                    compact
                    value={threadDraft}
                    onChange={setThreadDraft}
                    onSend={sendThread}
                    onFiles={() => pickFiles('thread')}
                    onPaste={onPaste('thread')}
                    disabled={!canPost}
                    disabledText="Solo dirección publica en este canal"
                    placeholder="Responder en el hilo…"
                    inputRef={threadInputRef}
                    replyTo={threadReply}
                    onCancelReply={() => setThreadReply(null)}
                    people={people}
                    searchPeople={searchPeople}
                    canMentionChannel={false}
                    isOnline={isOnline}
                    onPicked={onPicked}
                    searchRefs={searchRefs}
                    onPickedRef={onPickedRef}
                  />
                ) : null}
              </>
            ) : panel.kind === 'pins' ? (
              <div className="chat-panel__body">
                <PinsList
                  pins={pins}
                  now={now}
                  onJump={(m) => {
                    if (narrow) setPanel(null);
                    jumpTo(m.id);
                  }}
                />
              </div>
            ) : panel.kind === 'refs' ? (
              <div className="chat-panel__body">
                {activeId ? (
                  <LinkedList
                    channelId={activeId}
                    live={refCards}
                    onAction={(r, action) => void refAct(r, action)}
                    busyKey={refBusy}
                    onJump={(id) => {
                      if (narrow) setPanel(null);
                      jumpTo(id);
                    }}
                  />
                ) : null}
              </div>
            ) : panel.kind === 'saved' ? (
              <div className="chat-panel__body">
                <SavedList
                  items={saved}
                  channels={channels}
                  error={savedError}
                  now={now}
                  onRetry={loadSaved}
                  onJump={(it) => {
                    if (narrow) setPanel(null);
                    if (it.channel.id === activeId && document.getElementById(`m-${it.message.parentId ?? it.message.id}`)) jumpTo(it.message.parentId ?? it.message.id);
                    else selectChannel(it.channel.id, { msg: it.message.parentId ?? it.message.id });
                  }}
                  onUnsave={(it) => actions.save({ ...it.message, saved: true })}
                />
              </div>
            ) : panel.kind === 'reports' ? (
              <div className="chat-panel__body">
                <ReportsList
                  items={reports}
                  status={reportsStatus}
                  error={reportsError}
                  busyId={reportBusy}
                  now={now}
                  channels={channels}
                  onStatus={(s) => openReportsPanel(s)}
                  onRetry={() => openReportsPanel(reportsStatus)}
                  onJump={(r) => {
                    if (!r.message) return;
                    if (narrow) setPanel(null);
                    if (r.message.channelId === activeId && document.getElementById(`m-${r.message.id}`)) jumpTo(r.message.id);
                    else selectChannel(r.message.channelId, { msg: r.message.id });
                  }}
                  onResolve={(r, next) => void resolveReport(r, next)}
                />
              </div>
            ) : (
              <div className="chat-panel__body chat-panel__body--flush">{channelInfo ?? <StreamGhost />}</div>
            )}
          </aside>
        ) : null}
      </div>

      <input
        ref={fileRef}
        type="file"
        multiple
        hidden
        accept={`image/*,video/*,audio/*,${ACCEPT}`}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          enqueueFiles(files, fileTarget.current);
        }}
      />

      {viewer ? <MediaViewer items={viewer.items} start={viewer.index} onClose={() => setViewer(null)} /> : null}
      {picker ? (
        <NewConversation
          initialMode={picker}
          meId={meId}
          entity={entity}
          onClose={() => setPicker(null)}
          onOpen={(id) => {
            setPicker(null);
            selectChannel(id);
            scheduleChannels();
          }}
          onError={showToast}
        />
      ) : null}
      {switcher && channels ? (
        <QuickSwitcher
          channels={channels}
          meId={meId}
          isOnline={isOnline}
          onSelect={(id) => selectChannel(id)}
          onOpenDm={openDm}
          onClose={() => setSwitcher(false)}
        />
      ) : null}
      {taskFrom ? (
        <TaskFromMessage
          message={taskFrom}
          eventId={head?.eventId ?? null}
          entity={entity}
          onClose={() => setTaskFrom(null)}
          onCreated={(taskId) => {
            const m = taskFrom;
            setTaskFrom(null);
            showToast('Tarea creada');
            void announceTask(taskId, m.channelId, m.parentId ?? m.id).catch(() => undefined);
          }}
          onError={showToast}
        />
      ) : null}
      {deliveryTask ? (
        <TaskDeliveryModal
          task={deliveryTask}
          onClose={() => setDeliveryTask(null)}
          onDone={(task) => {
            setDeliveryTask(null);
            showToast(task.status === 'PENDING_APPROVAL' ? 'Entregada: espera aprobación' : 'Tarea terminada');
            requestCards([{ kind: 'task', id: task.id }]);
          }}
        />
      ) : null}
      {menu ? (
        <Menu
          anchor={menu.anchor}
          title={
            menu.kind === 'dnd'
              ? dndActive && prefs?.dndUntil
                ? `No molestar ${untilLabel(prefs.dndUntil)}`
                : 'No molestar (todo el chat)'
              : menu.kind === 'more'
                ? undefined
                : 'Silenciar esta conversación'
          }
          items={menu.kind === 'dnd' ? dndItems : menu.kind === 'more' ? moreItems : muteItems}
          onClose={() => setMenu(null)}
        />
      ) : null}
      {toast ? (
        <div className="chat-toast" role="alert" onClick={() => setToast(null)}>
          {toast}
        </div>
      ) : null}
    </AppShell>
  );
}
