import { checklistBucket, dueLabel } from './ChecklistPicker';
import type { Checklist, Tab } from './event-detail.types';

/**
 * «Lo siguiente» (maqueta aprobada 11-11-2026; megapasada 10, 22-11-2026): el mosaico de tinta del
 * Resumen. Dice una sola cosa —lo que este usuario puede mover ahora— con la cifra grande, una línea de
 * apoyo y un botón. Debajo, atajos a lo que falta armar, en renglones planos.
 *
 * Orden (flujos-29): lo atrasado del equipo manda (con quién lo debe); lo que espera la firma de quien
 * mira va como el primer atajo, con su botón, y pasa a mandar cuando ya no falta nada por llenar. Lo que
 * espera firma de otros es un atajo más. Mismos grupos que la pestaña Formatos (`checklistBucket`).
 */
export type NextAction = { label: string; tab: Tab; ver?: string; checklist?: Checklist; agregar?: boolean };
export type NextSteps = {
  tone: 'warn' | 'ok' | 'info';
  /** Frase completa, para el lector de pantalla y para cuando no hay cifra. */
  headline: string;
  /** La cifra que manda («3») y lo que cuenta («formatos por terminar»). */
  figure?: number;
  figureLabel?: string;
  detail?: string;
  action?: NextAction;
  extras: Array<NextAction & { cta: string }>;
};

type EventLike = {
  startsAt?: string | null;
  checklists?: Checklist[];
  purchaseOrders?: Array<{ status: string }>;
  campaign?: { dataJson?: { concepts?: unknown[] } | null } | null;
  ticketingSetups?: unknown[];
  tasks?: Array<{ status: string; dueAt?: string | null; title: string; assignee?: { fullName: string } | null }>;
};

function daysTo(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const a = new Date(iso);
  if (Number.isNaN(a.getTime())) return null;
  a.setHours(0, 0, 0, 0);
  const b = new Date(now);
  b.setHours(0, 0, 0, 0);
  return Math.round((a.getTime() - b.getTime()) / 86400000);
}

export function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Nombre corto de un formato para una línea: corta en « — », «(» o «:» y, si sigue largo, a 48
 * caracteres en un espacio. «Transporte terrestre del aeropuerto… (traslados…)» → «Transporte terrestre…».
 */
export function shortTitle(title: string, max = 48) {
  let t = title.split(/\s[—–-]\s|\s\(|:\s/)[0].trim() || title.trim();
  if (t.length > max) {
    const cut = t.slice(0, max);
    const sp = cut.lastIndexOf(' ');
    t = `${(sp > 24 ? cut.slice(0, sp) : cut).replace(/[\s,.;]+$/, '')}…`;
  }
  return t;
}

export function eventNextSteps(
  event: EventLike,
  opts: {
    done: boolean;
    visible: (tab: Tab) => boolean;
    now?: Date;
    /** ¿Este usuario autoriza este formato? Sin la función, nadie lo pide como propio. */
    canApprove?: (c: Checklist) => boolean;
    /** Autoriza órdenes de compra: solo a él se le recuerdan las que esperan. */
    canAuthorizePo?: boolean;
    /** Puede agregar formatos (sin esto el vacío no ofrece un botón que no podrá usar). */
    canAddFormats?: boolean;
  },
): NextSteps | null {
  if (opts.done) return null;
  const now = opts.now ?? new Date();
  const checklists = event.checklists || [];
  const todo = checklists.filter((c) => checklistBucket(c) === 'todo');
  const review = checklists.filter((c) => checklistBucket(c) === 'review');
  const mine = opts.canApprove ? review.filter(opts.canApprove) : [];
  const days = daysTo(event.startsAt, now);
  const when =
    days == null
      ? undefined
      : days === 0
        ? 'El evento es hoy'
        : days === 1
          ? 'El evento es mañana'
          : days > 1
            ? `Faltan ${days} días para el evento`
            : undefined;

  let steps: NextSteps;
  if (!checklists.length) {
    steps = {
      tone: 'warn',
      headline: 'Este evento aún no tiene formatos',
      // El vacío se explica una sola vez, aquí (critica-1-24): los demás mosaicos no lo repiten.
      detail: 'Los formatos son las hojas que llena cada área: producción, seguridad, hospitalidad. Elige de las plantillas los que lleva el evento.',
      action: opts.canAddFormats === false ? undefined : { label: 'Agregar formatos', tab: 'checklists', agregar: true },
      extras: [],
    };
  } else if (mine.length && !todo.length) {
    steps = {
      tone: 'warn',
      headline: `${plural(mine.length, 'formato espera', 'formatos esperan')} tu autorización`,
      figure: mine.length,
      figureLabel: mine.length === 1 ? 'formato espera tu autorización' : 'formatos esperan tu autorización',
      detail: [mine.length === 1 ? shortTitle(mine[0].title) : '', when].filter(Boolean).join('. '),
      action:
        mine.length === 1
          ? { label: 'Revisar formato', tab: 'checklists', checklist: mine[0] }
          : { label: 'Revisar formatos', tab: 'checklists', ver: 'revision' },
      extras: [],
    };
  } else if (todo.length) {
    const worst = [...todo].sort((a, b) => (a.progressPct || 0) - (b.progressPct || 0))[0];
    const pct = Math.round(worst.progressPct || 0);
    const due = dueLabel(worst);
    steps = {
      tone: (days != null && days <= 14) || due?.late ? 'warn' : 'info',
      headline:
        todo.length === 1
          ? `Falta un formato: ${shortTitle(worst.title)}`
          : `Faltan ${todo.length} formatos`,
      figure: todo.length,
      figureLabel: todo.length === 1 ? 'formato por terminar' : 'formatos por terminar',
      // Quién lo debe y para cuándo: es lo que la franja no podía decir antes.
      detail: [
        `${todo.length === 1 ? 'Es' : 'El más atrasado:'} ${shortTitle(worst.title)} (${pct} %)`,
        worst.owner ? `Lo debe ${worst.owner.fullName}` : 'Sin responsable',
        due?.text,
        when,
      ]
        .filter(Boolean)
        .join('. '),
      action: { label: 'Abrir formato', tab: 'checklists', checklist: worst },
      extras: [],
    };
  } else if (review.length) {
    steps = {
      tone: 'info',
      headline: `${plural(review.length, 'formato espera', 'formatos esperan')} autorización`,
      figure: review.length,
      figureLabel: review.length === 1 ? 'formato espera autorización' : 'formatos esperan autorización',
      detail: when,
      action: { label: 'Ver cuáles', tab: 'checklists', ver: 'revision' },
      extras: [],
    };
  } else {
    steps = {
      tone: 'ok',
      headline: 'Formatos al día',
      detail: [`${plural(checklists.length, 'formato terminado', 'formatos terminados')}`, when].filter(Boolean).join('. '),
      extras: [],
    };
  }

  if (!steps.action || !opts.visible(steps.action.tab)) steps.action = undefined;

  const extras: NextSteps['extras'] = [];
  // Lo que espera la firma de quien mira, como primer atajo (antes era texto gris sin botón).
  if (todo.length && mine.length) {
    extras.push(
      mine.length === 1
        ? { label: `${shortTitle(mine[0].title)} espera tu autorización`, cta: 'Revisar', tab: 'checklists', checklist: mine[0] }
        : { label: `${mine.length} formatos esperan tu autorización`, cta: 'Revisar', tab: 'checklists', ver: 'revision' },
    );
  }
  // Lo que espera la firma de otros: ya no compite con la acción principal.
  if (todo.length && review.length > mine.length) {
    const others = review.length - mine.length;
    extras.push({
      label: plural(others, 'formato espera autorización', 'formatos esperan autorización'),
      cta: 'Ver',
      tab: 'checklists',
      ver: 'revision',
    });
  }
  const poPending = (event.purchaseOrders || []).filter((p) => p.status === 'PENDING_AUTH').length;
  if (poPending && opts.canAuthorizePo) {
    extras.push({ label: plural(poPending, 'orden espera tu autorización', 'órdenes esperan tu autorización'), cta: 'Revisar', tab: 'ocs' });
  }
  const overdue = (event.tasks || []).filter((t) => t.status !== 'DONE' && t.dueAt && daysTo(t.dueAt, now)! < 0).length;
  if (overdue) extras.push({ label: plural(overdue, 'tarea vencida', 'tareas vencidas'), cta: 'Ver', tab: 'tasks' });
  if (!event.campaign?.dataJson?.concepts?.length) extras.push({ label: 'La campaña aún no se arma', cta: 'Armar', tab: 'campaign' });
  if (!event.ticketingSetups?.length) extras.push({ label: 'La boletera aún no se crea', cta: 'Crear', tab: 'ticketing' });
  // Tres atajos como mucho: más que eso ya es una lista, y la lista vive en su pestaña.
  steps.extras = extras.filter((x) => opts.visible(x.tab)).slice(0, 3);
  return steps;
}
