'use client';

import { api } from '@/lib/api';
import { CHANNEL_ICONS, CHANNEL_LABELS, channelOf, needsAction, noticeAction, noticeAge } from '@/lib/notification-kinds';

export type Notice = {
  id: string;
  type: string;
  title: string;
  body?: string | null;
  linkUrl?: string | null;
  readAt?: string | null;
  createdAt: string;
  actor?: { id: string; fullName: string } | null;
  /** ARTA o EXPLANADA; null = de la cuenta o de un directo, se ve en las dos. Falta en API viejo. */
  entity?: 'ARTA' | 'EXPLANADA' | null;
  /** De qué trata: sobre eso actúa su botón. Falta en API viejo. */
  targetKind?: string | null;
  targetId?: string | null;
  /** Ya abrió la campana con este aviso a la vista. Falta en API viejo. */
  seenAt?: string | null;
};

/** El aviso está a la vista: lo marca visto una vez. A quien lo mandó le llega el acuse. */
export function reportSeen(notices: Notice[], sent: Set<string>) {
  const ids = notices.filter((n) => !n.seenAt && !n.readAt && !sent.has(n.id)).map((n) => n.id).slice(0, 200);
  if (!ids.length) return;
  for (const id of ids) sent.add(id);
  void api('/notifications/seen', { method: 'POST', body: JSON.stringify({ ids }) }).catch(() => {
    // Sin red: se reintenta la próxima vez que estén a la vista.
    for (const id of ids) sent.delete(id);
  });
}

const SEEN_ICON = 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z';

/** Ícono de la categoría: lleno si el aviso espera algo de quien lo lee, contorno si es para enterarse. */
export function NoticeIcon({ type }: { type: string }) {
  const channel = channelOf(type);
  return (
    <span className={`nt-ico ${needsAction(type) ? 'is-action' : ''}`} aria-hidden>
      <svg viewBox="0 0 24 24" width="15" height="15" focusable="false">
        <path d={type === 'notice.seen' ? SEEN_ICON : CHANNEL_ICONS[channel]} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

const CHECK_ICON = 'M5 12.5l4.5 4.5L19 7.5';

/**
 * Un aviso en la campana y en la pantalla de Avisos.
 *
 * - El punto de «sin leer» va pegado al título, donde se lee; «Marcar como leído» es un botón
 *   aparte al final del renglón (44 px en el teléfono), no un punto suelto a 1300 px del texto.
 * - El siguiente paso («Entregar», «Revisar») se queda mientras el aviso pida algo, aunque ya se
 *   haya abierto: abrirlo no resuelve la OC ni entrega la tarea.
 */
export function NoticeRow({
  notice,
  onOpen,
  onMarkRead,
}: {
  notice: Notice;
  onOpen: (notice: Notice) => void;
  onMarkRead?: (notice: Notice) => void;
}) {
  const unread = !notice.readAt;
  const action = noticeAction(notice);
  return (
    <div className={`nt-row ${unread ? 'is-unread' : ''} ${action ? 'has-act' : ''}`.trim()}>
      <button type="button" className="nt-row__open" onClick={() => onOpen(notice)}>
        <NoticeIcon type={notice.type} />
        <span className="nt-row__copy">
          <span className="nt-row__title" title={notice.title}>
            {unread ? <span className="nt-row__unread" aria-hidden /> : null}
            <span>{notice.title}</span>
          </span>
          {/* El texto en un span interno: lo que el corte de renglones esconde no cuenta como encimado. */}
          {notice.body ? <span className="nt-row__body" title={notice.body}>
              <span>{notice.body}</span>
            </span> : null}
          <span className="nt-row__meta">
            <span className="nt-row__topic">{CHANNEL_LABELS[channelOf(notice.type)]}</span>
            <span aria-hidden> · </span>
            <span className="nt-row__age">{noticeAge(notice.createdAt)}</span>
            {unread ? <span className="sr-only">, sin leer</span> : null}
          </span>
        </span>
      </button>
      {action || (unread && onMarkRead) ? (
        <span className="nt-row__side">
          {action ? (
            <button type="button" className="nt-row__act" onClick={() => onOpen({ ...notice, linkUrl: action.href })}>
              {action.label}
            </button>
          ) : null}
          {unread && onMarkRead ? (
            <button
              type="button"
              className="nt-row__dot"
              aria-label={`Marcar como leído: ${notice.title}`}
              title="Marcar como leído"
              onClick={() => onMarkRead(notice)}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden focusable="false">
                <path d={CHECK_ICON} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}
