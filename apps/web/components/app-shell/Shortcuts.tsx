'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { navHref, type NavItem } from '@/lib/access-matrix';

/** `g` + letra: las pantallas que más se usan. Solo las que esta persona tiene en su menú. */
const GO_TO: Array<{ key: string; href: string; label: string }> = [
  { key: 'i', href: '/dashboard', label: 'Inicio' },
  { key: 'e', href: '/events', label: 'Eventos' },
  { key: 'k', href: '/calendar', label: 'Calendario' },
  { key: 't', href: '/tasks', label: 'Tareas' },
  { key: 'c', href: '/chat', label: 'Chat' },
  { key: 'o', href: '/purchase-orders', label: 'Órdenes de compra' },
  { key: 'a', href: '/notifications', label: 'Avisos' },
];

const CHORD_MS = 1200;
/** Quien dicta por voz o teclea con un solo dedo puede apagar los atajos de una letra (WCAG 2.1.4). */
const LETTERS_KEY = 'arta.shortcuts.letters';
/** El menú de la cuenta abre esta lista aunque los atajos estén apagados. */
export const SHORTCUTS_EVENT = 'arta:shortcuts';

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el?.tagName) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

function readLetters(): boolean {
  try {
    return localStorage.getItem(LETTERS_KEY) !== 'off';
  } catch {
    return true;
  }
}

/**
 * Atajos del teclado en todo el panel: `?` los enseña y `g` + letra lleva a una pantalla.
 * Nunca estorban al escribir: dentro de un campo no hacen nada. Se pueden apagar desde la
 * misma lista (Cuenta → Atajos del teclado); Ctrl K sigue funcionando.
 */
export function Shortcuts({ items }: { items: NavItem[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [letters, setLetters] = useState(true);
  const chord = useRef(0);
  const reachable = useMemo(() => {
    const hrefs = new Set(items.map((i) => navHref(i).split('?')[0]));
    return GO_TO.filter((g) => g.href === '/notifications' || hrefs.has(g.href));
  }, [items]);

  const canTask = reachable.some((g) => g.href === '/tasks');

  // En Mac el atajo se escribe como en macOS: ⌘ K.
  const [mod, setMod] = useState('Ctrl');
  useEffect(() => {
    setLetters(readLetters());
    if (/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)) setMod('⌘');
  }, []);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(SHORTCUTS_EVENT, show);
    return () => window.removeEventListener(SHORTCUTS_EVENT, show);
  }, []);

  // Esc cierra aunque el foco todavía no haya entrado a la ventana.
  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open]);

  useEffect(() => {
    if (!letters) return;
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (e.key === '?') {
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }
      const key = e.key.toLowerCase();
      if (Date.now() - chord.current < CHORD_MS) {
        chord.current = 0;
        const target = reachable.find((g) => g.key === key);
        if (target) {
          e.preventDefault();
          setOpen(false);
          router.push(target.href);
        }
        return;
      }
      if (key === 'g') chord.current = Date.now();
      // «n»: tarea nueva desde cualquier pantalla, para quien tiene Tareas.
      else if (key === 'n' && canTask) {
        e.preventDefault();
        setOpen(false);
        router.push('/tasks?nueva=1');
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reachable, router, canTask, letters]);

  function toggleLetters() {
    const next = !letters;
    setLetters(next);
    try {
      localStorage.setItem(LETTERS_KEY, next ? 'on' : 'off');
    } catch {
      /* sin almacenamiento: vale para esta visita */
    }
  }

  return (
    <Modal open={open} title="Atajos del teclado" size="sm" onClose={() => setOpen(false)} className="shortcuts">
      <dl className={`shortcuts__list ${letters ? '' : 'is-off'}`}>
        <div>
          <dt>
            <kbd>{mod}</kbd> <kbd>K</kbd>
          </dt>
          <dd>Buscar en todo el panel</dd>
        </div>
        {reachable.map((g) => (
          <div key={g.key}>
            <dt>
              <kbd>g</kbd> <kbd>{g.key}</kbd>
            </dt>
            <dd>{g.label}</dd>
          </div>
        ))}
        {canTask ? (
          <div>
            <dt>
              <kbd>n</kbd>
            </dt>
            <dd>Nueva tarea</dd>
          </div>
        ) : null}
        <div>
          <dt>
            <kbd>[</kbd>
          </dt>
          <dd>Contraer o expandir el menú lateral</dd>
        </div>
        <div>
          <dt>
            <kbd>?</kbd>
          </dt>
          <dd>Ver esta lista</dd>
        </div>
      </dl>
      <div className="shortcuts__toggle">
        <span>
          <strong>Atajos de una letra</strong>
          <small>{letters ? `Encendidos. ${mod} K funciona siempre.` : `Apagados. ${mod} K funciona siempre.`}</small>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={letters}
          aria-label="Atajos de una letra"
          className={`oc-switch nt-switch ${letters ? 'is-on' : ''}`}
          onClick={toggleLetters}
        >
          <span className="oc-switch__track" aria-hidden>
            <span className="oc-switch__knob" />
          </span>
        </button>
      </div>
    </Modal>
  );
}
