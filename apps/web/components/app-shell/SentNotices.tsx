'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { EmptyLite, Pill } from '@/components/ui/Lite';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { initials } from '@/components/ui/UserChip';
import { api } from '@/lib/api';
import { openNoticeLink } from '@/lib/notice-open';
import { noticeAge } from '@/lib/notification-kinds';
import { useRealtime } from '@/lib/realtime';
import { useUser } from '@/lib/user-context';

type Recipient = { id: string; fullName: string; seenAt?: string | null; readAt?: string | null };

type SentNotice = {
  key: string;
  type: string;
  title: string;
  body?: string | null;
  linkUrl?: string | null;
  /** Unidad del aviso: se cambia a ella antes de abrir la liga. */
  entity?: string | null;
  createdAt: string;
  recipients: Recipient[];
};

/** Lo que manda el resumen de la fila: «Visto por 2 de 3», o que nadie lo ha visto. */
function summary(recipients: Recipient[]) {
  const seen = recipients.filter((r) => r.seenAt || r.readAt).length;
  if (recipients.length === 1) return seen ? 'Visto' : 'Sin ver';
  if (seen === recipients.length) return 'Visto por todos';
  return seen ? `Visto por ${seen} de ${recipients.length}` : 'Nadie lo ha visto';
}

/**
 * «Enviados»: lo que mandaste y quién ya lo vio, para no quedarse con la duda. Visto quiere decir
 * que abrió la campana con ese aviso a la vista, no que ya lo resolvió.
 */
export function SentNotices({ entity }: { entity: string }) {
  const router = useRouter();
  const { user, setEntity } = useUser();
  const [rows, setRows] = useState<SentNotice[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  /**
   * Abre lo que mandaste en su unidad y en su punto exacto (`lib/notice-open.ts`): el `Link` solo
   * no cambiaba de unidad ni servía para otra OC de la misma pantalla. Ctrl/⌘, Shift o el botón
   * central siguen abriendo pestaña nueva con el `href`.
   */
  function openRow(e: React.MouseEvent<HTMLAnchorElement>, row: SentNotice) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openNoticeLink(row, { entity, entities: user?.entities, setEntity, push: router.push });
  }

  const load = useCallback(
    () =>
      api<SentNotice[]>(`/notifications/sent?entity=${entity}`)
        .then((res) => {
          setRows(Array.isArray(res) ? res : []);
          setError(null);
        })
        .catch((e) => setError(e)),
    [entity],
  );

  useEffect(() => {
    void load();
  }, [load]);
  // Alguien acaba de abrir su campana: la fila cambia sin recargar.
  useRealtime('notification:seen', () => void load());

  // La falla nunca se pinta como «todavía no mandas nada».
  if (error && !rows) return <ErrorState title="No pudimos cargar lo que enviaste" error={error} onRetry={load} />;
  if (!rows) return <Skeleton shape="list" count={4} label="Cargando lo enviado" />;
  if (!rows.length) {
    return (
      <div className="surface nt-page__list nt-page__empty">
        <EmptyLite
          icon="⇄"
          title="Todavía no mandas nada"
          text="Cuando asignes una tarea, arrobes a alguien o pidas una autorización, aquí verás si ya lo vio."
        />
      </div>
    );
  }
  return (
    <>
      <p className="sent-help">«Visto» quiere decir que lo abrió, no que ya lo resolvió.</p>
      {error ? <ErrorState compact title="No se pudo actualizar" error={error} onRetry={load} /> : null}
      <div className="surface nt-page__list sent-list">
        {rows.map((row) => {
          const pending = row.recipients.filter((r) => !r.seenAt && !r.readAt).length;
          return (
            <article key={row.key} className={`sent-row ${pending ? 'is-pending' : ''}`}>
              <div className="sent-row__head">
                {row.linkUrl ? (
                  <Link href={row.linkUrl} className="sent-row__title" onClick={(e) => openRow(e, row)}>
                    {row.title}
                  </Link>
                ) : (
                  <span className="sent-row__title">{row.title}</span>
                )}
                <Pill tone={pending ? 'draft' : 'ok'}>{summary(row.recipients)}</Pill>
              </div>
              <ul className="sent-row__people">
                {row.recipients.map((r) => {
                  const at = r.seenAt || r.readAt;
                  return (
                    <li key={r.id} className={at ? 'is-seen' : 'is-unseen'}>
                      <span className="sent-row__face" aria-hidden>
                        {initials(r.fullName)}
                      </span>
                      <span className="sent-row__name">{r.fullName}</span>
                      <span className="sent-row__when">{at ? `Visto ${noticeAge(at)}` : 'Sin ver'}</span>
                    </li>
                  );
                })}
              </ul>
              <time className="sent-row__time" dateTime={row.createdAt}>
                Enviado {noticeAge(row.createdAt)}
              </time>
            </article>
          );
        })}
      </div>
    </>
  );
}
