'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell/AppShell';
import { ErrorState, Skeleton, useLoad } from '@/components/ui/LoadState';
import { initials } from '@/components/ui/UserChip';
import { api } from '@/lib/api';
import { toneFor } from '@/lib/person-tone';
import { mxn } from '@/lib/price-list';
import { useUser } from '@/lib/user-context';

type Profile = {
  id: string;
  fullName: string;
  title?: string | null;
  email: string;
  phone?: string | null;
  roleKey: string;
  roleLabel: string;
  entities: string[];
  active: boolean;
  createdAt: string;
  stats: {
    openTasks: number;
    overdueTasks: number;
    doneTasks30: number;
    authorizedThisMonth: number;
    authorizedAmountThisMonth: number | null;
  };
  pending:
    | Array<{ id: string; title: string; status: string; dueAt?: string | null; event?: { id: string; name: string } | null }>
    | null;
};

const ENTITY: Record<string, string> = { ARTA: 'Arta', EXPLANADA: 'Auditorio' };

function dueLabel(iso?: string | null): string {
  if (!iso) return 'Sin fecha';
  const d = new Date(iso);
  const today = new Date();
  const days = Math.round((new Date(d.toDateString()).getTime() - new Date(today.toDateString()).getTime()) / 86400000);
  if (days < 0) return days === -1 ? 'Venció ayer' : `Venció hace ${-days} días`;
  if (days === 0) return 'Vence hoy';
  if (days === 1) return 'Vence mañana';
  return `Vence el ${d.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })}`;
}

/**
 * Perfil de una persona (Adam, 04-12-2026: «me meto al perfil del CEO… no te dice nada del perfil»): portada, foto,
 * puesto, a qué entidades entra, cuánto trabajo trae y atajos para escribirle, llamarle o mandarle correo.
 */
export default function PerfilPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useUser();
  const load = useLoad(() => api<Profile>(`/users/${id}/profile`), [id]);
  const p = load.status === 'ok' ? load.data : null;
  const self = user?.id === id;
  const since = p ? new Date(p.createdAt).getFullYear() : null;

  return (
    <AppShell title={p?.fullName ?? 'Perfil'} backTo={self ? null : { href: '/users', label: 'Equipo' }}>
      <div className="page-workspace pf">
        {load.status === 'loading' ? <Skeleton shape="text" label="Cargando el perfil" /> : null}
        {load.status === 'error' ? <ErrorState title="No pudimos cargar el perfil" error={load.error} onRetry={load.reload} /> : null}
        {p ? (
          <>
            <header className="pf-hero">
              <div className="pf-cover" aria-hidden />
              <div className="pf-id">
                <span className="pf-avatar" data-tone={toneFor(p.fullName)} aria-hidden>
                  {initials(p.fullName)}
                </span>
                <div className="pf-id__copy">
                  <h1 className="pf-name">{p.fullName}</h1>
                  <p className="pf-role">
                    {p.title || p.roleLabel}
                    {since ? ` · en ARTA desde ${since}` : ''}
                  </p>
                  <ul className="pf-chips" aria-label="Acceso">
                    {p.entities.map((e) => (
                      <li key={e}>{ENTITY[e] ?? e}</li>
                    ))}
                    {p.title && p.roleLabel !== p.title ? <li>{p.roleLabel}</li> : null}
                    {!p.active ? <li className="is-off">Sin acceso</li> : null}
                  </ul>
                </div>
              </div>
              <nav className="pf-acts" aria-label={`Contactar a ${p.fullName}`}>
                {self ? (
                  <>
                    <Link className="pf-act" href="/security">
                      <Ico d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z M9 12l2 2 4-4" />
                      Seguridad
                    </Link>
                    <Link className="pf-act" href="/settings">
                      <Ico d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
                      Avisos
                    </Link>
                    <Link className="pf-act" href="/tasks">
                      <Ico d="M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7" />
                      Mis tareas
                    </Link>
                  </>
                ) : (
                  <>
                    <Link className="pf-act" href={`/chat?with=${p.id}`}>
                      <Ico d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" />
                      Mensaje
                    </Link>
                    {p.phone ? (
                      <a className="pf-act" href={`tel:${p.phone.replace(/[^\d+]/g, '')}`}>
                        <Ico d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />
                        Llamar
                      </a>
                    ) : null}
                    <a className="pf-act" href={`mailto:${p.email}`}>
                      <Ico d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M22 6l-10 7L2 6" />
                      Correo
                    </a>
                  </>
                )}
              </nav>
            </header>

            <dl className="pf-stats">
              <div>
                <dt>Tareas abiertas</dt>
                <dd>{p.stats.openTasks}</dd>
              </div>
              <div className={p.stats.overdueTasks ? 'is-alert' : ''}>
                <dt>Vencidas</dt>
                <dd>{p.stats.overdueTasks}</dd>
              </div>
              <div>
                <dt>Hechas en 30 días</dt>
                <dd>{p.stats.doneTasks30}</dd>
              </div>
              {p.stats.authorizedThisMonth || p.stats.authorizedAmountThisMonth ? (
                <div>
                  <dt>Autorizó este mes</dt>
                  <dd>
                    {p.stats.authorizedAmountThisMonth != null
                      ? mxn(p.stats.authorizedAmountThisMonth)
                      : `${p.stats.authorizedThisMonth} OC`}
                  </dd>
                </div>
              ) : null}
            </dl>

            {p.pending ? (
              <section className="pf-list" aria-labelledby="pf-pend">
                <div className="pf-list__head">
                  <h2 id="pf-pend">{self ? 'Lo que te toca' : 'Lo que le toca'}</h2>
                  <Link href="/tasks">Ver todas</Link>
                </div>
                {p.pending.length ? (
                  <ul>
                    {p.pending.map((t) => (
                      <li key={t.id}>
                        <Link href={`/tasks?task=${t.id}`} className="pf-row">
                          <span className="pf-row__ico" data-mod="tasks" aria-hidden>
                            <Ico d="M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7" />
                          </span>
                          <span className="pf-row__copy">
                            <strong>{t.title}</strong>
                            <span>
                              {dueLabel(t.dueAt)}
                              {t.event ? ` · ${t.event.name}` : ''}
                            </span>
                          </span>
                          <span className="pf-row__chev" aria-hidden>
                            ›
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="pf-empty">Nada pendiente. Todo al día.</p>
                )}
              </section>
            ) : null}

            <section className="pf-list" aria-labelledby="pf-contact">
              <div className="pf-list__head">
                <h2 id="pf-contact">Contacto</h2>
              </div>
              <dl className="pf-facts">
                <div>
                  <dt>Correo</dt>
                  <dd>
                    <a href={`mailto:${p.email}`}>{p.email}</a>
                  </dd>
                </div>
                {p.phone ? (
                  <div>
                    <dt>Teléfono</dt>
                    <dd>
                      <a href={`tel:${p.phone.replace(/[^\d+]/g, '')}`}>{p.phone}</a>
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt>Puesto</dt>
                  <dd>{p.roleLabel}</dd>
                </div>
              </dl>
            </section>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}

function Ico({ d }: { d: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d={d} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
