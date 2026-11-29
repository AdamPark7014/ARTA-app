'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { NoticeRow, reportSeen, type Notice } from '@/components/app-shell/NoticeRow';
import { SentNotices } from '@/components/app-shell/SentNotices';
import { EmptyLite, Seg, type SegOption } from '@/components/ui/Lite';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { FieldSelect, FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { api, userMessage } from '@/lib/api';
import { CHANNEL_LABELS, channelOf, groupNotices, needsAction, type NoticeChannel } from '@/lib/notification-kinds';
import { useRealtime } from '@/lib/realtime';
import { useUser } from '@/lib/user-context';
import { openNoticeLink } from '@/lib/notice-open';

const PAGE = 50;
/** Cuántos de «esperan tu decisión» caben en el mosaico de tinta antes de «Ver los N». */
const INK_MAX = 3;

type View = 'all' | 'unread' | 'action' | 'sent';
type Topic = 'all' | NoticeChannel;

/**
 * Todos los avisos de la entidad activa: la campana enseña los últimos, aquí está
 * el historial. También es a donde lleva un aviso del navegador que no trae liga.
 *
 * Arriba, en tinta, lo que espera tu decisión con su botón; abajo el historial por día. Cuatro
 * vistas en el segmentado de siempre (el mismo de la campana) y los temas en un selector aparte.
 *
 * `useSearchParams` (la pestaña que pide la liga) pide Suspense en el build.
 */
export default function NotificationsPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Avisos">
          <div className="stack page-workspace nt-page" />
        </AppShell>
      }
    >
      <NotificationsPageInner />
    </Suspense>
  );
}

function NotificationsPageInner() {
  const router = useRouter();
  const { entity, setEntity, user } = useUser();
  const [items, setItems] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  /** La primera carga falló: se dice en el lugar de la lista, sin vacío ni contadores. */
  const [loadError, setLoadError] = useState<unknown>(null);
  const [moreError, setMoreError] = useState<unknown>(null);
  const [toast, setToast] = useState<string | null>(null);
  // `?tab=enviados`: el acuse de varios avisos y el pie de la campana llevan aquí. Se sigue la
  // navegación, no solo la carga: desde la propia pantalla de Avisos también cambia la pestaña.
  // El estado arranca ya en la pestaña de la liga: si arrancara en «Todos», el primer render
  // (antes del efecto) reportaría como vistos los avisos recibidos al abrir «Enviados».
  const tab = useSearchParams()?.get('tab') ?? null;
  const [view, setView] = useState<View>(() => (tab === 'enviados' ? 'sent' : 'all'));
  const [topic, setTopic] = useState<Topic>('all');
  const seenSent = useRef(new Set<string>());
  useEffect(() => {
    setView(tab === 'enviados' ? 'sent' : 'all');
  }, [tab]);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const rows = await api<Notice[]>(`/notifications?take=${PAGE}&entity=${entity}`);
      setItems(rows);
      setMore(rows.length === PAGE);
    } catch (e) {
      setLoadError(e);
    } finally {
      setLoading(false);
    }
  }, [entity]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtime<{ notification?: Notice }>('notification:new', (p) => {
    const n = p?.notification;
    if (n && (!n.entity || n.entity === entity)) setItems((prev) => [n, ...prev.filter((i) => i.id !== n.id)]);
  });

  useRealtime<{ notificationId?: string }>('notification:read', (p) => {
    const at = new Date().toISOString();
    setItems((prev) =>
      prev.map((i) => (!p?.notificationId || i.id === p.notificationId ? { ...i, readAt: i.readAt || at } : i)),
    );
  });

  async function loadMore() {
    const last = items[items.length - 1];
    if (!last) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const rows = await api<Notice[]>(
        `/notifications?take=${PAGE}&entity=${entity}&before=${encodeURIComponent(last.createdAt)}`,
      );
      setItems((prev) => [...prev, ...rows.filter((r) => !prev.some((i) => i.id === r.id))]);
      setMore(rows.length === PAGE);
    } catch (e) {
      setMoreError(e);
    } finally {
      setLoadingMore(false);
    }
  }

  /** Se marca en pantalla al momento; si el servidor no lo guarda, vuelve a «sin leer» y se dice. */
  function markRead(n: Notice) {
    if (n.readAt) return;
    setItems((prev) => prev.map((i) => (i.id === n.id ? { ...i, readAt: new Date().toISOString() } : i)));
    void api(`/notifications/${n.id}/read`, { method: 'PATCH' }).catch(() => {
      setItems((prev) => prev.map((i) => (i.id === n.id ? { ...i, readAt: null } : i)));
      setToast('No pudimos marcar el aviso como leído. Intenta de nuevo.');
    });
  }

  function open(n: Notice) {
    markRead(n);
    openNoticeLink(n, { entity, entities: user?.entities, setEntity, push: router.push });
  }

  async function markAll() {
    const before = items;
    const at = new Date().toISOString();
    setItems((prev) => prev.map((i) => ({ ...i, readAt: i.readAt || at })));
    try {
      await api(`/notifications/read-all?entity=${entity}`, { method: 'POST' });
    } catch (e) {
      setItems(before);
      setToast(userMessage(e, 'marcar los avisos como leídos'));
    }
  }

  const channels = useMemo(() => {
    const seen = new Set(items.map((i) => channelOf(i.type)));
    return (Object.keys(CHANNEL_LABELS) as NoticeChannel[]).filter((c) => seen.has(c));
  }, [items]);

  // Si el tema elegido ya no tiene avisos (otra entidad), vuelve a todos.
  useEffect(() => {
    if (topic !== 'all' && !channels.includes(topic)) setTopic('all');
  }, [channels, topic]);

  const ready = !loading && !loadError;
  const unread = items.filter((i) => !i.readAt).length;
  const waiting = items.filter((i) => !i.readAt && needsAction(i.type));
  const inTopic = (i: Notice) => topic === 'all' || channelOf(i.type) === topic;
  const shown = items.filter((i) => {
    if (view === 'sent' || !inTopic(i)) return false;
    if (view === 'unread') return !i.readAt;
    if (view === 'action') return !i.readAt && needsAction(i.type);
    return true;
  });
  /** En «Todos» lo que espera decisión va arriba, en tinta; el historial no lo repite. */
  const inkRows = view === 'all' ? waiting.filter(inTopic).slice(0, INK_MAX) : [];
  const history = inkRows.length ? shown.filter((i) => !inkRows.includes(i)) : shown;
  const inkTotal = view === 'all' ? waiting.filter(inTopic).length : 0;

  // Lo que está en pantalla ya se vio: a quien lo mandó le llega el acuse.
  useEffect(() => {
    if (!loading && view !== 'sent') reportSeen(shown, seenSent.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, view, items, topic]);

  const viewOptions: Array<SegOption<View>> = [
    { key: 'all', label: 'Todos' },
    { key: 'unread', label: 'Sin leer', count: ready ? unread || null : null },
    { key: 'action', label: 'Por atender', count: ready ? waiting.length || null : null },
    { key: 'sent', label: 'Enviados' },
  ];

  const filtered = view !== 'all' || topic !== 'all';

  return (
    <AppShell title="Avisos">
      <div className="stack page-workspace nt-page">
        <PageHeader
          title="Avisos"
          description={view === 'sent' ? 'Lo que mandaste y quién ya lo vio.' : 'Lo que pasó en tus eventos y lo que espera tu decisión.'}
          below={
            <div className="nt-page__bar">
              <Seg label="Vista de avisos" value={view} options={viewOptions} onChange={setView} />
              {view !== 'sent' && channels.length > 1 ? (
                <span className="nt-page__topic">
                  <FieldSelect
                    label="Tema de los avisos"
                    value={topic}
                    onChange={(v) => setTopic(v as Topic)}
                    options={[{ value: 'all', label: 'Todos los temas' }, ...channels.map((c) => ({ value: c, label: CHANNEL_LABELS[c] }))]}
                  />
                </span>
              ) : null}
            </div>
          }
        >
          {unread && ready && view !== 'sent' ? (
            <button type="button" className="btn ghost" onClick={() => void markAll()}>
              Marcar todo leído
            </button>
          ) : null}
          <Link href="/settings#avisos" className="btn-quiet nt-page__prefs">
            Preferencias de avisos
          </Link>
        </PageHeader>

        {view === 'sent' ? (
          <SentNotices entity={entity} />
        ) : loading ? (
          <Skeleton shape="list" count={6} label="Cargando avisos" />
        ) : loadError ? (
          <ErrorState title="No pudimos cargar tus avisos" error={loadError} onRetry={load} />
        ) : !shown.length ? (
          <div className="surface nt-page__list nt-page__empty">
            {filtered ? (
              <EmptyLite icon="✓" title="Nada con este filtro" text="Los demás avisos siguen en «Todos».">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => {
                    setView('all');
                    setTopic('all');
                  }}
                >
                  Ver todos
                </button>
              </EmptyLite>
            ) : (
              <EmptyLite icon="✓" title="Estás al día" text="Aquí llegan las aprobaciones, entregas y cambios de tus eventos.">
                <Link href="/settings#avisos" className="btn ghost">
                  Elegir qué avisos recibo
                </Link>
              </EmptyLite>
            )}
          </div>
        ) : (
          <>
            {view === 'all' ? (
              <section className="nt-ink" aria-labelledby="nt-ink-title">
                <div className="nt-ink__fig">
                  <p className="nt-ink__value">{inkTotal}</p>
                  <h3 id="nt-ink-title" className="nt-ink__label">
                    {inkTotal === 1 ? 'espera tu decisión' : 'esperan tu decisión'}
                  </h3>
                </div>
                {inkRows.length ? (
                  <div className="nt-ink__rows">
                    {inkRows.map((n) => (
                      <NoticeRow key={n.id} notice={n} onOpen={open} onMarkRead={markRead} />
                    ))}
                    {inkTotal > inkRows.length ? (
                      <button type="button" className="nt-ink__more" onClick={() => setView('action')}>
                        Ver los {inkTotal}
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <p className="nt-ink__calm">Nada espera tu visto bueno ahora.</p>
                )}
              </section>
            ) : null}
            {history.length ? (
              <div className="surface nt-page__list">
                {groupNotices(history).map((group) => (
                  <section key={group.label} aria-label={group.label}>
                    <h3 className="nt-group">{group.label}</h3>
                    {group.items.map((n) => (
                      <NoticeRow key={n.id} notice={n} onOpen={open} onMarkRead={markRead} />
                    ))}
                  </section>
                ))}
              </div>
            ) : null}
          </>
        )}

        {view !== 'sent' && ready && moreError ? (
          <ErrorState compact title="No pudimos traer los avisos anteriores" error={moreError} onRetry={loadMore} />
        ) : null}
        {more && view !== 'sent' && ready ? (
          <div className="nt-page__more">
            <button type="button" className="btn ghost" disabled={loadingMore} onClick={() => void loadMore()}>
              {loadingMore ? 'Cargando…' : 'Ver avisos anteriores'}
            </button>
          </div>
        ) : null}
      </div>

      {toast ? (
        <FlashMessage variant="error" onDismiss={() => setToast(null)}>
          {toast}
        </FlashMessage>
      ) : null}
    </AppShell>
  );
}
