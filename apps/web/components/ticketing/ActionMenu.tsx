'use client';

import { useRef, useState, type ReactNode } from 'react';
import { useAnchoredMenu } from '@/components/app-shell/useAnchoredMenu';

/**
 * Menú de acciones de un módulo (megapasada 15): «Descargar PDF ▾» y «⋯». Lo secundario vive aquí para que la
 * pantalla tenga un solo botón principal. Se porta como los menús de la barra (`useAnchoredMenu`): el foco entra
 * al primer renglón, flechas/Inicio/Fin se mueven, Esc cierra y devuelve el foco, tocar fuera o salir con Tab
 * lo cierra. En el teléfono es hoja desde abajo con renglones de 52 px. Estilos en `_mp-campana.scss`.
 *
 *   <ActionMenu label="Descargar PDF" items={[{ label: 'Interna', hint: 'Con costos', onSelect: … }]} />
 *   <ActionMenu items={[{ label: 'Reemplazar por externo', file: { accept: '.xlsx', onPick: subir } }]} />
 */

export type ActionMenuItem = {
  label: string;
  /** Una línea gris bajo la etiqueta: qué hace o qué incluye. */
  hint?: string;
  onSelect?: () => void;
  /** Renglón que abre el selector de archivos (botón real que dispara un input oculto). */
  file?: { accept?: string; onPick: (file: File) => void };
  danger?: boolean;
  disabled?: boolean;
  /** Raya antes del renglón (lo peligroso va separado y al final). */
  separatorBefore?: boolean;
  /** Solo en el teléfono (en escritorio la acción ya tiene su propio botón). */
  phoneOnly?: boolean;
};

function MoreIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden focusable="false">
      <circle cx="5" cy="12" r="1.6" fill="currentColor" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
      <circle cx="19" cy="12" r="1.6" fill="currentColor" />
    </svg>
  );
}

function Chevron() {
  return (
    <svg className="amenu__chev" width="16" height="16" viewBox="0 0 24 24" aria-hidden focusable="false">
      <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ActionMenu({
  items,
  label,
  title,
  icon,
  align = 'end',
  className = '',
}: {
  items: ActionMenuItem[];
  /** Texto del botón; sin texto es el botón «⋯» de 44 px. */
  label?: ReactNode;
  /** Nombre del menú (lector de pantalla y cabecera de la hoja en el teléfono). */
  title?: string;
  icon?: ReactNode;
  align?: 'start' | 'end';
  className?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const files = useRef<Array<HTMLInputElement | null>>([]);
  const [open, setOpen] = useState(false);
  const onMenuKeyDown = useAnchoredMenu({ open, setOpen, wrap, button, menu });
  const name = title || (typeof label === 'string' ? label : 'Más acciones');
  const visible = items.filter(Boolean);
  if (!visible.length) return null;

  return (
    <div
      ref={wrap}
      className={`amenu amenu--${align} ${open ? 'is-open' : ''} ${visible.every((it) => it.phoneOnly) ? 'amenu--phone' : ''} ${className}`.trim()}
    >
      <button
        ref={button}
        type="button"
        className={label ? 'btn ghost btn-sm amenu__btn' : 'amenu__btn amenu__btn--icon'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label ? undefined : name}
        onClick={() => setOpen((v) => !v)}
      >
        {label ? (
          <>
            {icon}
            {label}
            <Chevron />
          </>
        ) : (
          <MoreIcon />
        )}
      </button>
      {open ? <span className="amenu__veil" aria-hidden onClick={() => setOpen(false)} /> : null}
      <div ref={menu} className="amenu__menu" role="menu" aria-label={name} hidden={!open} onKeyDown={onMenuKeyDown}>
        <p className="amenu__title" aria-hidden>
          {name}
        </p>
        {visible.map((it, i) => (
          <div key={it.label} className={`amenu__group ${it.phoneOnly ? 'amenu__phone' : ''}`.trim()} role="none">
            {it.separatorBefore && i > 0 ? (
              <div
                className={`amenu__sep ${visible.slice(0, i).every((p) => p.phoneOnly) ? 'amenu__sep--phone' : ''}`.trim()}
                role="separator"
              />
            ) : null}
            <button
              type="button"
              role="menuitem"
              disabled={it.disabled}
              className={it.danger ? 'is-danger' : undefined}
              onClick={() => {
                setOpen(false);
                if (it.file) files.current[i]?.click();
                else it.onSelect?.();
              }}
            >
              <span className="amenu__label">{it.label}</span>
              {it.hint ? <span className="amenu__hint">{it.hint}</span> : null}
            </button>
            {it.file ? (
              <input
                ref={(el) => {
                  files.current[i] = el;
                }}
                type="file"
                hidden
                tabIndex={-1}
                accept={it.file.accept}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) it.file?.onPick(f);
                }}
              />
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
