'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

export type CalendarItem = {
  key: string;
  label: string;
  /** YYYY-MM-DD o ISO */
  from: string;
  to?: string | null;
  tone?: 'show' | 'run';
  href?: string;
  /** Arte del show (Adam, 12-12-2026): en su día sale la imagen con el nombre encima. */
  image?: string | null;
  /** Hora u otro dato corto bajo el nombre, por ejemplo «20:30». */
  sub?: string;
};

const DOW = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const DOW_LONG = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const MONTHS_LONG = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
/** Carriles de barras por semana; lo que no cabe queda en «+N más» del día. */
const MAX_LANES = 3;
/** Un show larguísimo (o mal capturado) no recorre años de días para pintar puntos. */
const MAX_SPAN_DAYS = 62;

type Normalized = CalendarItem & { fromDay: string; toDay: string };
type Bar = { item: Normalized; week: number; col: number; span: number; lane: number; continues: boolean; continued: boolean };

/**
 * Un show de varios días es UNA barra por semana con el nombre completo, no un chip cortado
 * repetido en cada casilla (recorrido 11-11-2026, maqueta aprobada). Reparte las barras en carriles
 * para que la misma barra no cambie de altura de un día a otro.
 */
function layoutBars(items: Normalized[], weeks: string[][]) {
  const bars: Bar[] = [];
  const overflow = new Map<string, Normalized[]>();
  const lanesUsed: number[] = [];
  weeks.forEach((days, w) => {
    const first = days[0];
    const last = days[6];
    const inWeek = items
      .filter((it) => it.fromDay <= last && it.toDay >= first)
      .sort(
        (a, b) =>
          (a.tone === 'show' ? 0 : 1) - (b.tone === 'show' ? 0 : 1) ||
          (a.fromDay < first ? first : a.fromDay).localeCompare(b.fromDay < first ? first : b.fromDay) ||
          b.toDay.localeCompare(a.toDay) ||
          a.key.localeCompare(b.key),
      );
    const lanes: boolean[][] = [];
    let used = 0;
    for (const it of inWeek) {
      const col = Math.max(0, days.findIndex((d) => d >= it.fromDay));
      let end = 6;
      for (let i = 6; i >= 0; i -= 1) if (days[i] <= it.toDay) { end = i; break; }
      let lane = -1;
      for (let l = 0; l < MAX_LANES; l += 1) {
        lanes[l] = lanes[l] || Array(7).fill(false);
        if (lanes[l].slice(col, end + 1).every((x) => !x)) { lane = l; break; }
      }
      if (lane < 0) {
        for (let i = col; i <= end; i += 1) overflow.set(days[i], [...(overflow.get(days[i]) || []), it]);
        continue;
      }
      for (let i = col; i <= end; i += 1) lanes[lane][i] = true;
      used = Math.max(used, lane + 1);
      bars.push({ item: it, week: w, col, span: end - col + 1, lane, continued: it.fromDay < first, continues: it.toDay > last });
    }
    lanesUsed[w] = used;
  });
  return { bars, overflow, lanesUsed };
}

export function dayKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function toDay(value?: string | null): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : dayKey(d);
}

/** «2026-11-25» → fecha local a mediodía (sin saltos por horario de verano). */
export function fromDayKey(key: string) {
  return new Date(`${key}T12:00:00`);
}

function shiftDay(key: string, days: number) {
  const d = fromDayKey(key);
  d.setDate(d.getDate() + days);
  return dayKey(d);
}

/** «miércoles 25 de noviembre»: el nombre completo de una casilla para el lector de pantalla. */
export function longDayLabel(key: string) {
  const d = fromDayKey(key);
  return `${DOW_LONG[(d.getDay() + 6) % 7]} ${d.getDate()} de ${MONTHS_LONG[d.getMonth()]}`;
}

function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d={dir === 'left' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Mes con los días de cada concepto y del show. Sin librerías.
 *
 * Con `onDayClick` el mes es para elegir un día (Calendario): rejilla de verdad (role=grid), una
 * sola parada de Tab y flechas para moverse; el día elegido se marca y la pantalla enseña su agenda
 * aparte, nunca un formulario dentro de la casilla. En el teléfono cada show es un punto.
 */
export function MonthCalendar({
  items,
  onDayClick,
  renderDay,
  focusDay,
  selectedDay,
  onMonthChange,
  noteCount,
  loading = false,
}: {
  items: CalendarItem[];
  /** «YYYY-MM-DD» que un aviso pidió ver: abre en su mes y lo marca. */
  focusDay?: string | null;
  /** Elegir un día (la casilla completa, con clic, Enter o flechas). */
  onDayClick?: (dayKey: string) => void;
  /** Contenido extra bajo los chips del show, por ejemplo notas del equipo. */
  renderDay?: (dayKey: string) => ReactNode;
  /** Día elegido: se marca, recibe el foco de la rejilla y, si es de otro mes, lo abre. */
  selectedDay?: string | null;
  /** El mes cambió con las flechas o «Hoy» (primer día del mes, «YYYY-MM-01»). */
  onMonthChange?: (firstDay: string) => void;
  /** Notas de un día: un punto gris en el teléfono y en el nombre de la casilla. */
  noteCount?: (dayKey: string) => number;
  /** Mientras llegan los shows la rejilla ya está; solo las casillas esperan. */
  loading?: boolean;
}) {
  const [month, setMonth] = useState(() => {
    const start = focusDay || selectedDay;
    const d = start && /^\d{4}-\d{2}-\d{2}$/.test(start) ? fromDayKey(start) : new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  /** Días con «+N más» abierto: enseñan todos sus chips hasta que se vuelven a cerrar. */
  const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});
  const toggleExpanded = (key: string) => setExpandedDays((prev) => ({ ...prev, [key]: !prev[key] }));
  const gridRef = useRef<HTMLDivElement | null>(null);
  /** Tras moverse con flechas, el foco sigue al día elegido cuando ya se pintó. */
  const wantFocus = useRef(false);
  const picking = !!onDayClick;

  function goMonth(d: Date) {
    const first = new Date(d.getFullYear(), d.getMonth(), 1);
    setMonth(first);
    onMonthChange?.(dayKey(first));
  }

  useEffect(() => {
    if (!focusDay || !/^\d{4}-\d{2}-\d{2}$/.test(focusDay)) return;
    const d = fromDayKey(focusDay);
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    const t = window.setTimeout(
      () => document.querySelector(`[data-day="${focusDay}"]`)?.scrollIntoView({ block: 'center' }),
      80,
    );
    return () => window.clearTimeout(t);
  }, [focusDay]);

  // El día elegido es de otro mes (flechas, Inicio → Calendario): se abre su mes.
  useEffect(() => {
    if (!selectedDay || !/^\d{4}-\d{2}-\d{2}$/.test(selectedDay)) return;
    const d = fromDayKey(selectedDay);
    setMonth((m) => (m.getFullYear() === d.getFullYear() && m.getMonth() === d.getMonth() ? m : new Date(d.getFullYear(), d.getMonth(), 1)));
  }, [selectedDay]);

  useEffect(() => {
    if (!wantFocus.current || !selectedDay) return;
    wantFocus.current = false;
    gridRef.current?.querySelector<HTMLElement>(`[data-day="${selectedDay}"]`)?.focus();
  });

  const normalized = useMemo(
    () =>
      items
        .map((it) => {
          const from = toDay(it.from);
          const to = toDay(it.to) || from;
          return from ? { ...it, fromDay: from, toDay: to && to < from ? from : to! } : null;
        })
        .filter((x): x is NonNullable<typeof x> => !!x) as Normalized[],
    [items],
  );

  const cells = useMemo(() => {
    const first = new Date(month);
    const offset = (first.getDay() + 6) % 7; // lunes primero
    const start = new Date(first);
    start.setDate(first.getDate() - offset);
    const lastOfMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    const weeks = Math.ceil((offset + lastOfMonth.getDate()) / 7);
    return Array.from({ length: weeks * 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [month]);

  const todayKey = dayKey(new Date());
  const weekKeys = useMemo(() => {
    const out: string[][] = [];
    for (let i = 0; i < cells.length; i += 7) out.push(cells.slice(i, i + 7).map(dayKey));
    return out;
  }, [cells]);
  /** Shows de un día con arte: van como cartel dentro de la casilla, no como barra. */
  const isArt = (it: Normalized) => !!it.image && it.fromDay === it.toDay;
  const artByDay = useMemo(() => {
    const map = new Map<string, Normalized[]>();
    for (const it of normalized) if (isArt(it)) map.set(it.fromDay, [...(map.get(it.fromDay) || []), it]);
    return map;
  }, [normalized]);
  const { bars, overflow, lanesUsed } = useMemo(
    () => layoutBars(normalized.filter((it) => !isArt(it)), weekKeys),
    [normalized, weekKeys],
  );

  /** Shows por día (los de varios días cuentan en cada uno): puntos del teléfono y nombre de la casilla. */
  const showsPerDay = useMemo(() => {
    const map = new Map<string, number>();
    if (!picking) return map;
    for (const it of normalized) {
      let key = it.fromDay;
      for (let i = 0; i < MAX_SPAN_DAYS && key <= it.toDay; i += 1) {
        map.set(key, (map.get(key) || 0) + 1);
        key = shiftDay(key, 1);
      }
    }
    return map;
  }, [normalized, picking]);

  const monthKey = dayKey(month).slice(0, 7);
  /** La única casilla en el orden de Tab: la elegida si está en este mes; si no, hoy; si no, el día 1. */
  const tabDay =
    selectedDay && selectedDay.slice(0, 7) === monthKey
      ? selectedDay
      : todayKey.slice(0, 7) === monthKey
        ? todayKey
        : dayKey(month);

  function onGridKey(e: KeyboardEvent<HTMLDivElement>, key: string) {
    if (!onDayClick) return;
    const d = fromDayKey(key);
    const dow = (d.getDay() + 6) % 7;
    let next: string | null = null;
    if (e.key === 'ArrowRight') next = shiftDay(key, 1);
    else if (e.key === 'ArrowLeft') next = shiftDay(key, -1);
    else if (e.key === 'ArrowDown') next = shiftDay(key, 7);
    else if (e.key === 'ArrowUp') next = shiftDay(key, -7);
    else if (e.key === 'Home') next = shiftDay(key, -dow);
    else if (e.key === 'End') next = shiftDay(key, 6 - dow);
    else if (e.key === 'PageDown' || e.key === 'PageUp') {
      const m = new Date(d.getFullYear(), d.getMonth() + (e.key === 'PageDown' ? 1 : -1), 1);
      const last = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
      next = dayKey(new Date(m.getFullYear(), m.getMonth(), Math.min(d.getDate(), last)));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onDayClick(key);
      return;
    }
    if (!next) return;
    e.preventDefault();
    wantFocus.current = true;
    onDayClick(next);
  }

  function cellLabel(key: string) {
    const shows = showsPerDay.get(key) || 0;
    const notes = noteCount?.(key) || 0;
    const parts = [longDayLabel(key)];
    if (key === todayKey) parts.push('hoy');
    if (loading) parts.push('cargando');
    else parts.push(shows ? `${shows} ${shows === 1 ? 'show' : 'shows'}` : 'sin shows');
    if (notes) parts.push(`${notes} ${notes === 1 ? 'nota' : 'notas'}`);
    return parts.join(', ');
  }

  const monthTitle = month.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });

  return (
    <div className={`mcal ${picking ? 'mcal--pick' : ''} ${loading ? 'is-loading' : ''}`}>
      <div className="mcal__head">
        <h2 className="mcal__title" aria-live={picking ? 'polite' : undefined}>
          {monthTitle}
        </h2>
        <div className="sx-actions">
          <button
            className="icon-btn"
            type="button"
            aria-label="Mes anterior"
            onClick={() => goMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          >
            <Chevron dir="left" />
          </button>
          <button className="btn-quiet" type="button" onClick={() => goMonth(new Date())}>
            Hoy
          </button>
          <button
            className="icon-btn"
            type="button"
            aria-label="Mes siguiente"
            onClick={() => goMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          >
            <Chevron dir="right" />
          </button>
        </div>
      </div>
      <div
        className="mcal__grid"
        ref={gridRef}
        role={picking ? 'grid' : undefined}
        aria-label={picking ? `Días de ${monthTitle}` : undefined}
        aria-busy={picking && loading ? true : undefined}
        style={{ gridTemplateRows: `auto repeat(${weekKeys.length}, var(--mcal-row, minmax(0, auto)))` }}
      >
        <div role={picking ? 'row' : undefined} className="mcal__row">
          {DOW.map((d, i) => (
            <div
              key={d}
              className="mcal__dow"
              style={{ gridRow: 1, gridColumn: i + 1 }}
              role={picking ? 'columnheader' : undefined}
              aria-label={picking ? DOW_LONG[i] : undefined}
            >
              {d}
            </div>
          ))}
        </div>
        {weekKeys.map((days, week) => (
          <div key={days[0]} role={picking ? 'row' : undefined} className="mcal__row">
            {days.map((key, col) => {
              const d = cells[week * 7 + col];
              const extra = overflow.get(key) || [];
              const out = d.getMonth() !== month.getMonth();
              const expanded = !!expandedDays[key];
              const selected = picking && key === selectedDay;
              const shows = showsPerDay.get(key) || 0;
              const notes = noteCount?.(key) || 0;
              return (
                <div
                  key={key}
                  data-day={key}
                  style={{ gridRow: week + 2, gridColumn: col + 1 }}
                  className={[
                    'mcal__day',
                    out ? 'is-out' : '',
                    key === todayKey ? 'is-today' : '',
                    key === focusDay ? 'is-focus' : '',
                    selected ? 'is-selected' : '',
                    picking ? 'is-clickable' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-current={key === todayKey ? 'date' : undefined}
                  role={picking ? 'gridcell' : undefined}
                  aria-selected={picking ? selected : undefined}
                  tabIndex={picking ? (key === tabDay ? 0 : -1) : undefined}
                  onClick={onDayClick ? () => onDayClick(key) : undefined}
                  onKeyDown={picking ? (e) => onGridKey(e, key) : undefined}
                >
                  <span className="mcal__num">{d.getDate()}</span>
                  {/* El texto en un span interno: la etiqueta oculta no cuenta como columna de texto en la página. */}
                  {picking ? (
                    <span className="sr-only">
                      <span>, {cellLabel(key)}</span>
                    </span>
                  ) : null}
                  {picking && (shows || notes) && !loading ? (
                    <span className="mcal__dots" aria-hidden>
                      {Array.from({ length: Math.min(shows, 3) }, (_, i) => (
                        <i key={`s${i}`} className="mcal__dot" />
                      ))}
                      {notes && shows < 3 ? <i className="mcal__dot mcal__dot--note" /> : null}
                    </span>
                  ) : null}
                  {loading && !out ? <span className="mcal__skel" aria-hidden /> : null}
                  {/* Lugar para las barras de la semana, que se pintan encima de las casillas. */}
                  {lanesUsed[week] ? (
                    <span className="mcal__lanes" style={{ height: `calc(${lanesUsed[week]} * var(--mcal-lane))` }} aria-hidden />
                  ) : null}
                  {(artByDay.get(key) || []).map((it) => (
                    <CalendarArt key={it.key} it={it} hidden={picking} />
                  ))}
                  {expanded ? extra.map((it) => <CalendarChip key={it.key} it={it} />) : null}
                  {extra.length ? (
                    <button
                      type="button"
                      className="mcal__more"
                      aria-expanded={expanded}
                      tabIndex={picking ? -1 : undefined}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleExpanded(key);
                      }}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      {expanded ? 'Ver menos' : `+${extra.length} más`}
                    </button>
                  ) : null}
                  {renderDay ? renderDay(key) : null}
                </div>
              );
            })}
            {bars
              .filter((b) => b.week === week)
              .map((b) => (
                <CalendarChip key={`${b.item.key}-${b.week}`} it={b.item} bar={b} hidden={picking} />
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Cartel del show en su casilla: el nombre (y la hora) arriba, el arte abajo. */
function CalendarArt({ it, hidden = false }: { it: Normalized; hidden?: boolean }) {
  const a11y = hidden ? ({ 'aria-hidden': true, tabIndex: -1 } as const) : {};
  const body = (
    <>
      {/* La hora nunca se corta: es lo que distingue dos funciones del mismo show el mismo día. */}
      <span className="mcal__art-top">
        <span className="mcal__art-name">{it.label}</span>
        {it.sub ? <span className="mcal__art-sub">{it.sub}</span> : null}
      </span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="mcal__art-img" src={it.image as string} alt="" loading="lazy" decoding="async" />
    </>
  );
  const title = it.sub ? `${it.label} · ${it.sub}` : it.label;
  return it.href ? (
    <Link
      className="mcal__art"
      href={it.href}
      title={title}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      {...a11y}
    >
      {body}
    </Link>
  ) : (
    <span className="mcal__art" title={title} {...a11y}>
      {body}
    </span>
  );
}

/**
 * `hidden`: en la rejilla para elegir día, la barra es un atajo del ratón; el teclado y el lector
 * llegan al show por la agenda del día, que lo nombra con su hora (una sola parada por día).
 */
function CalendarChip({ it, bar, hidden = false }: { it: Normalized; bar?: Bar; hidden?: boolean }) {
  const cls = [
    'mcal__chip',
    it.tone === 'show' ? 'mcal__chip--show' : '',
    bar ? 'mcal__bar' : '',
    bar?.continued ? 'is-continued' : '',
    bar?.continues ? 'is-continues' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const style = bar
    ? ({
        gridRow: bar.week + 2,
        gridColumn: `${bar.col + 1} / span ${bar.span}`,
        marginTop: `calc(var(--mcal-bar-top) + ${bar.lane} * var(--mcal-lane))`,
      } as const)
    : undefined;
  const label = bar?.continued ? `› ${it.label}` : it.label;
  const a11y = hidden ? ({ 'aria-hidden': true, tabIndex: -1 } as const) : {};
  return it.href ? (
    // La barra vive sobre el día, que también se toca (elegirlo): abrir el show no debe elegir además el día.
    <Link
      className={cls}
      style={style}
      href={it.href}
      title={it.label}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      {...a11y}
    >
      {label}
    </Link>
  ) : (
    <span className={cls} style={style} title={it.label} {...a11y}>
      {label}
    </span>
  );
}
