'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { CartelArt, CartelDate, isPastEvent, startOfToday } from '@/components/events/Cartel';
import { FieldSearch } from '@/components/ui/PageChrome';
import { moneyKpi } from '@/lib/format';
import { Empty } from './PaymentTables';
import { isSettled, sumOf, type AdminEvent, type PaymentRow } from './types';

const time = (e: AdminEvent) => (e.startsAt ? new Date(e.startsAt).getTime() : Number.MAX_SAFE_INTEGER);

/**
 * La entrada de Administración (Adam, 01-01-2027): el arte de todos los eventos, tengan o no movimientos, con lo
 * que debe cada uno. Tocar uno abre su información.
 */
export function EventsWall({ events, rows }: { events: AdminEvent[]; rows: PaymentRow[] }) {
  const [q, setQ] = useState('');
  const money = useMemo(() => {
    const by = new Map<string, PaymentRow[]>();
    for (const r of rows) if (r.event) by.set(r.event.id, [...(by.get(r.event.id) ?? []), r]);
    return new Map([...by].map(([id, of]) => [id, sumOf(of.filter((r) => !isSettled(r)))]));
  }, [rows]);

  const today = startOfToday();
  const needle = q.trim().toLowerCase();
  const found = events.filter((e) => !needle || e.name.toLowerCase().includes(needle));
  const groups = [
    { key: 'now', title: 'Actuales', list: found.filter((e) => !isPastEvent(e, today)).sort((a, b) => time(a) - time(b)) },
    { key: 'past', title: 'Pasados', list: found.filter((e) => isPastEvent(e, today)).sort((a, b) => time(b) - time(a)) },
  ].filter((g) => g.list.length);

  if (!events.length) return <Empty title="Aún no hay eventos" text="Cuando haya, aparecen aquí con su arte y lo que deben." />;
  return (
    <div className="stack adm-wall">
      {events.length > 6 ? (
        <FieldSearch value={q} onChange={setQ} placeholder="Buscar evento…" label="Buscar evento" maxWidth={320} />
      ) : null}
      {!groups.length ? <Empty title="Nada con esa búsqueda" text="Prueba con otra parte del nombre." /> : null}
      {groups.map((g) => (
        <section key={g.key} aria-labelledby={`adm-wall-${g.key}`}>
          <h2 className="adm-wall__title" id={`adm-wall-${g.key}`}>
            {g.title}
          </h2>
          <ul className="cartel">
            {g.list.map((e) => {
              const owed = money.get(e.id);
              return (
                <li key={e.id}>
                  <Link className="cartel__item" href={`/administracion?evento=${encodeURIComponent(e.id)}`}>
                    <CartelArt event={e} />
                    <span className="cartel__body">
                      <span className="cartel__name">{e.name}</span>
                      <CartelDate event={e} />
                      <span className={`adm-wall__owed${owed ? ' is-owed' : ''}`}>
                        {owed ? `Debe ${moneyKpi(owed)}` : owed === 0 ? 'Todo entregado' : 'Sin pagos'}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
