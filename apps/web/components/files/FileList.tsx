'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { Menu as TaskMenu, type MenuItem as TaskMenuItem } from '@/components/ui/Menu';
import { fixMojibake } from '@/lib/text';

/**
 * Lista de archivos en Mosaico (megapasadas 16 y 17): un solo mosaico blanco con renglones
 * separados por una línea, agrupados por sección. Cada renglón lleva la insignia del tipo, el
 * nombre en un renglón, «Corrida · 12 nov» en 12 px, a lo más dos acciones a la vista (ver y
 * editar; una en el teléfono) y lo demás en «⋯» (convertir, descargar, quitar). El visor o el editor se abren
 * debajo del renglón, dentro del mismo mosaico. Estilos en `styles/_mp-archivos.scss`.
 *
 *   <FileTile label="Documentos del evento">
 *     <FileGroup title="Corrida" count={2}>
 *       <FileItem kind="xlsx" name="Corrida.xlsx" meta="Corrida · 12 nov" acts={[ver, editar]} menu={[…]}>
 *         {abierto ? <FileViewer … /> : null}
 *       </FileItem>
 *     </FileGroup>
 *   </FileTile>
 */

/** Una acción a la vista del renglón. `null` deja su lugar vacío para que las columnas se alineen. */
export type FileAct = {
  label: string;
  onClick: () => void;
  /** El visor o editor que abre está abierto (aria-expanded). */
  expanded?: boolean;
  /** En el teléfono queda a la vista (solo una); las demás pasan a «⋯». Sin marca, la primera. */
  phone?: boolean;
} | null;

const PHONE_QUERY = '(max-width: 640px)';

function subscribePhone(cb: () => void) {
  const mq = window.matchMedia(PHONE_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

/** true en el teléfono (≤ 640 px). En el servidor, false. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}

export type FileKind = 'xlsx' | 'pdf' | 'doc' | 'img' | 'file';

const KIND_LABEL: Record<FileKind, string> = { xlsx: 'XLS', pdf: 'PDF', doc: 'DOC', img: 'IMG', file: 'ARCH' };

export function fileKindOf(name: string, kind?: string | null): FileKind {
  if (kind === 'excel' || /\.(xlsx?|csv)$/i.test(name)) return 'xlsx';
  if (kind === 'pdf' || /\.pdf$/i.test(name)) return 'pdf';
  if (/\.(docx?|odt|txt|md)$/i.test(name)) return 'doc';
  if (/\.(png|jpe?g|gif|webp|heic|svg)$/i.test(name)) return 'img';
  return 'file';
}

/** «12 nov» este año, «12 nov 2025» si es de otro. */
export function fileDay(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d
    .toLocaleDateString('es-MX', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })
    .replace('.', '');
}

export function FileKindBadge({ kind }: { kind: FileKind }) {
  return (
    <span className={`fl-kind fl-kind--${kind}`} aria-hidden>
      {KIND_LABEL[kind]}
    </span>
  );
}

/** El mosaico que contiene la lista (y sus grupos). */
export function FileTile({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <section className={`fl-tile ${className}`.trim()} aria-label={label}>
      {children}
    </section>
  );
}

/** Un grupo con su encabezado de 12/500 («Corrida 2»). Sin título, la lista va sola. */
export function FileGroup({
  title,
  count,
  children,
  aside,
}: {
  title?: string;
  count?: number;
  children: ReactNode;
  /** Algo a la derecha del encabezado (una línea de error parcial, un enlace). */
  aside?: ReactNode;
}) {
  return (
    <div className="fl-group">
      {title ? (
        <h3 className="fl-group__head">
          <span>{title}</span>
          {typeof count === 'number' ? <span className="fl-group__count">{count}</span> : null}
          {aside ? <span className="fl-group__aside">{aside}</span> : null}
        </h3>
      ) : null}
      <ul className="fl-list">{children}</ul>
    </div>
  );
}

export function FileItem({
  id,
  kind,
  name,
  meta,
  open = false,
  acts,
  actions,
  menu,
  menuLabel,
  onOpen,
  children,
}: {
  id?: string;
  kind: FileKind;
  name: string;
  meta?: ReactNode;
  /** El visor o el editor está abierto debajo. */
  open?: boolean;
  /**
   * A lo más dos acciones a la vista (ver y editar). En el teléfono queda una y la otra pasa al
   * «⋯», para que el renglón mida 64 px y quepan 7 sin bajar.
   */
  acts?: FileAct[];
  /** Acciones libres (la papelera: «Restaurar»). */
  actions?: ReactNode;
  /** Lo demás: convertir, descargar, quitar (la destructiva al final, con `danger`). */
  menu?: TaskMenuItem[];
  menuLabel?: string;
  /** Tocar el nombre hace lo mismo que la acción principal (el botón sigue para el teclado). */
  onOpen?: () => void;
  /** El visor o editor abierto. */
  children?: ReactNode;
}) {
  const display = fixMojibake(name);
  const phone = usePhone();
  const real = (acts ?? []).filter((a): a is NonNullable<FileAct> => Boolean(a));
  const keep = phone ? real.find((a) => a.phone) ?? real[0] : null;
  const shown: FileAct[] = phone ? (keep ? [keep] : []) : acts ?? [];
  const moved: TaskMenuItem[] = phone
    ? real.filter((a) => a !== keep).map((a) => ({ label: a.label, onSelect: a.onClick }))
    : [];
  const items = [...moved, ...(menu ?? [])];
  return (
    <li id={id} className={`fl-item hub-item ${open ? 'is-open' : ''}`}>
      <div className="fl-row">
        <FileKindBadge kind={kind} />
        <div className={`fl-row__main${onOpen ? ' is-link' : ''}`} onClick={onOpen}>
          <span className="fl-row__name" title={display}>
            {display}
          </span>
          {meta ? <span className="fl-row__meta" title={typeof meta === 'string' ? meta : undefined}>
              {meta}
            </span> : null}
        </div>
        {shown.length || actions ? (
          <div className="fl-row__acts">
            {shown.map((a, i) =>
              a ? (
                <button
                  key={a.label + i}
                  className="btn-quiet"
                  type="button"
                  aria-expanded={a.expanded}
                  onClick={a.onClick}
                >
                  {a.label}
                </button>
              ) : (
                <span key={`gap-${i}`} aria-hidden />
              ),
            )}
            {actions}
          </div>
        ) : null}
        {items.length ? (
          <div className="fl-row__more">
            <TaskMenu items={items} label={menuLabel || `Más acciones de ${display}`} />
          </div>
        ) : null}
      </div>
      {children ? <div className="fl-pane">{children}</div> : null}
    </li>
  );
}
