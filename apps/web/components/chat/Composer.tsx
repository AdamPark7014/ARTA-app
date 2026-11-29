'use client';

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { Icon, ICONS } from './ChatAttachment';
import { attachmentLabel, fold, MAX_LEN, plainText, type ChatMessage } from './chat-model';
import { isTaskCommand, parseTaskCommand, REF_GROUPS, REF_ICON, type ChatRef } from './chat-refs';
import { Avatar } from './chat-ui';
import { EmojiPicker } from './EmojiPicker';

export type MentionPerson = { id: string; fullName: string; title?: string | null };

type Candidate =
  | { kind: 'person'; p: MentionPerson }
  | { kind: 'channel' }
  | { kind: 'ref'; r: ChatRef }
  | { kind: 'command'; name: string; hint: string };

/** Títulos de cada grupo del selector, en orden. */
const REF_TITLE = Object.fromEntries(REF_GROUPS.map((g) => [g.kind, g.title]));
const COMMANDS = [{ name: '/tarea', hint: 'Crea una tarea: /tarea Título @persona mañana' }];
/** Personas junto a los resultados: sin escribir nada cabe lo demás; escribiendo, lo que coincida. */
const PEOPLE_IDLE = 3;
const PEOPLE_WITH_REFS = 5;

function candidateKey(c: Candidate) {
  if (c.kind === 'person') return `p-${c.p.id}`;
  if (c.kind === 'ref') return `r-${c.r.kind}-${c.r.id}`;
  if (c.kind === 'command') return c.name;
  return '@canal';
}

function candidateGroup(c: Candidate) {
  if (c.kind === 'ref') return REF_TITLE[c.r.kind] ?? 'Ligar';
  if (c.kind === 'command') return 'Comandos';
  return 'Personas';
}

const MENTION_QUERY = /(^|[\s([{])@([\p{L}\p{N}._-]{0,30}(?: [\p{L}\p{N}._-]{0,30})?)$/u;

/**
 * Redactor del chat: Enter envía, Shift+Enter salto de línea, @ menciona
 * (↑ ↓ Enter/Tab, Esc cierra), Ctrl/Cmd+B/I negrita y cursiva, ↑ con el campo
 * vacío edita tu último mensaje. En pantalla se ve `@Nombre`; quien envía
 * lo convierte al token `[@Nombre](user:id)`.
 *
 * La misma @ liga tareas, eventos, OC, formatos, documentos y anticipos; `/tarea`
 * crea una tarea sin salir de la conversación.
 */
export function Composer({
  value,
  onChange,
  onSend,
  onFiles,
  onMic,
  onPaste,
  disabled,
  disabledText,
  placeholder,
  inputRef,
  compact,
  replyTo,
  onCancelReply,
  people,
  searchPeople,
  canMentionChannel,
  isOnline,
  onPicked,
  onEditLast,
  searchRefs,
  onPickedRef,
  taskPeople,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onFiles: () => void;
  onMic?: () => void;
  onPaste: (e: ClipboardEvent<HTMLTextAreaElement>) => void;
  disabled?: boolean;
  disabledText?: string;
  placeholder: string;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  compact?: boolean;
  replyTo?: ChatMessage | null;
  onCancelReply?: () => void;
  people: MentionPerson[];
  searchPeople?: (q: string) => Promise<MentionPerson[]>;
  canMentionChannel?: boolean;
  isOnline?: (id: string) => boolean;
  onPicked?: (p: MentionPerson) => void;
  onEditLast?: () => void;
  /** Lo que se puede ligar con @ desde esta conversación. */
  searchRefs?: (q: string) => Promise<ChatRef[]>;
  onPickedRef?: (r: ChatRef) => void;
  /** Con quién se puede repartir un `/tarea`; sin esto el comando no aparece. */
  taskPeople?: MentionPerson[];
}) {
  const localRef = useRef<HTMLTextAreaElement>(null);
  const ref = inputRef ?? localRef;
  const emojiBtn = useRef<HTMLButtonElement>(null);
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = useState(0);
  const [remote, setRemote] = useState<MentionPerson[]>([]);
  const [refs, setRefs] = useState<ChatRef[]>([]);
  const [emojiAt, setEmojiAt] = useState<DOMRect | null>(null);
  /** B, I, S y código salen con «Aa»: casi nadie formatea en un chat de trabajo (critica-3-20). */
  const [formatting, setFormatting] = useState(false);
  /** Al tocar un botón de la barra el campo pierde el foco; su cierre diferido no debe borrar la @ recién abierta. */
  const blurTimer = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value, ref]);

  // Sin lista de miembros (canal grande o API viejo): se busca en el directorio.
  const query = mention?.query ?? null;
  useEffect(() => {
    if (query === null || people.length || !searchPeople) return;
    const id = window.setTimeout(() => {
      searchPeople(query)
        .then(setRemote)
        .catch(() => setRemote([]));
    }, 180);
    return () => window.clearTimeout(id);
  }, [query, people.length, searchPeople]);

  // Tareas, eventos, OC…: se buscan en el servidor, con los permisos de quien escribe.
  useEffect(() => {
    if (query === null || !searchRefs) return;
    const id = window.setTimeout(() => {
      searchRefs(query.trim())
        .then(setRefs)
        .catch(() => setRefs([]));
    }, 180);
    return () => window.clearTimeout(id);
  }, [query, searchRefs]);

  // `/` al inicio del mensaje: los comandos.
  const commandQuery = taskPeople && /^\/[\p{L}]*$/u.test(value) ? value.slice(1).toLowerCase() : null;

  const candidates = useMemo<Candidate[]>(() => {
    if (commandQuery !== null) {
      return COMMANDS.filter((c) => c.name.slice(1).startsWith(commandQuery)).map<Candidate>((c) => ({
        kind: 'command',
        name: c.name,
        hint: c.hint,
      }));
    }
    if (query === null) return [];
    const q = fold(query.trim());
    const pool = people.length ? people : remote;
    const scored = pool
      .map((p) => {
        const name = fold(p.fullName);
        const rank = !q ? 1 : name.startsWith(q) ? 0 : name.split(/\s+/).some((w) => w.startsWith(q)) ? 1 : name.includes(q) ? 2 : -1;
        return { p, rank };
      })
      .filter((x) => x.rank >= 0)
      .sort((a, b) => a.rank - b.rank || a.p.fullName.localeCompare(b.p.fullName, 'es'))
      .slice(0, searchRefs ? (q ? PEOPLE_WITH_REFS : PEOPLE_IDLE) : 8)
      .map<Candidate>((x) => ({ kind: 'person', p: x.p }));
    if (canMentionChannel && 'canal'.startsWith(q)) scored.push({ kind: 'channel' });
    return [...scored, ...(searchRefs ? refs.map<Candidate>((r) => ({ kind: 'ref', r })) : [])];
  }, [query, people, remote, canMentionChannel, refs, searchRefs, commandQuery]);

  // Con el teclado la fila activa siempre queda a la vista.
  useEffect(() => {
    listRef.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const taskPreview = useMemo(
    () => (taskPeople && isTaskCommand(value) ? parseTaskCommand(value, taskPeople) : null),
    [value, taskPeople],
  );

  if (disabled) {
    return (
      <div className={`chat-composer${compact ? ' chat-composer--compact' : ''}`}>
        <p className="chat-composer__locked">{disabledText}</p>
      </div>
    );
  }

  const detect = (el: HTMLTextAreaElement) => {
    const caret = el.selectionStart;
    if (caret !== el.selectionEnd) {
      setMention(null);
      return;
    }
    const m = MENTION_QUERY.exec(el.value.slice(0, caret));
    if (!m) {
      setMention(null);
      return;
    }
    const q = m[2];
    setMention((cur) => {
      if (cur?.query !== q) setActive(0);
      return { start: caret - q.length - 1, query: q };
    });
  };

  const placeCaret = (pos: number) => {
    window.requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };

  const insertMention = (c: Candidate) => {
    const el = ref.current;
    if (!el) return;
    if (c.kind === 'command') {
      const text = `${c.name} `;
      onChange(text);
      setMention(null);
      placeCaret(text.length);
      return;
    }
    if (!mention) return;
    const text =
      c.kind === 'channel' ? '@canal ' : c.kind === 'ref' ? `@${c.r.label} ` : `@${c.p.fullName.trim()} `;
    const end = el.selectionStart;
    onChange((value.slice(0, mention.start) + text + value.slice(end)).slice(0, MAX_LEN));
    if (c.kind === 'person') onPicked?.(c.p);
    if (c.kind === 'ref') onPickedRef?.(c.r);
    setMention(null);
    placeCaret(mention.start + text.length);
  };

  /** Botones @ y /: escriben el carácter y abren el selector, como en Slack. */
  const typeTrigger = (mark: '@' | '/') => {
    if (blurTimer.current !== null) {
      window.clearTimeout(blurTimer.current);
      blurTimer.current = null;
    }
    const el = ref.current;
    const s = el?.selectionStart ?? value.length;
    const e = el?.selectionEnd ?? value.length;
    if (mark === '/') {
      onChange(`/${value}`.slice(0, MAX_LEN));
      placeCaret(1);
      return;
    }
    const before = value.slice(0, s);
    const glue = before && !/\s$/.test(before) ? ' ' : '';
    const next = `${before}${glue}@${value.slice(e)}`.slice(0, MAX_LEN);
    const pos = s + glue.length + 1;
    onChange(next);
    setActive(0);
    setMention({ start: pos - 1, query: '' });
    placeCaret(pos);
  };

  const insertText = (t: string) => {
    const el = ref.current;
    const s = el?.selectionStart ?? value.length;
    const e = el?.selectionEnd ?? value.length;
    onChange((value.slice(0, s) + t + value.slice(e)).slice(0, MAX_LEN));
    placeCaret(s + t.length);
  };

  const wrap = (mark: string) => {
    const el = ref.current;
    if (!el) return;
    const s = el.selectionStart;
    const e = el.selectionEnd;
    onChange((value.slice(0, s) + mark + value.slice(s, e) + mark + value.slice(e)).slice(0, MAX_LEN));
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + mark.length, e + mark.length);
    });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if ((mention || commandQuery !== null) && candidates.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const d = e.key === 'ArrowDown' ? 1 : -1;
        setActive((a) => (a + d + candidates.length) % candidates.length);
        return;
      }
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault();
        insertMention(candidates[Math.min(active, candidates.length - 1)]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMention(null);
        return;
      }
    }
    if (e.key === 'Escape' && replyTo && onCancelReply) {
      e.preventDefault();
      onCancelReply();
      return;
    }
    if (e.key === 'ArrowUp' && !value && onEditLast) {
      e.preventDefault();
      onEditLast();
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'b' && !e.shiftKey) {
        e.preventDefault();
        wrap('*');
        return;
      }
      if (k === 'i' && !e.shiftKey) {
        e.preventDefault();
        wrap('_');
        return;
      }
      if (k === 'x' && e.shiftKey) {
        e.preventDefault();
        wrap('~');
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSend();
    }
  };

  const canSend = value.trim().length > 0;
  const near = value.length > MAX_LEN - 500;
  const replyText = replyTo
    ? replyTo.body
      ? plainText(replyTo.body).replace(/\s+/g, ' ').slice(0, 140)
      : replyTo.attachment
        ? attachmentLabel(replyTo.attachment)
        : 'Mensaje eliminado'
    : '';

  return (
    <form
      className={`chat-composer${compact ? ' chat-composer--compact' : ''}`}
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
    >
      <div className="chat-composer__box">
        {replyTo ? (
          <div className="chat-replybar">
            <Icon d={ICONS.reply} size={15} />
            <span className="chat-replybar__copy">
              Respondiendo a <strong>{replyTo.author.fullName}</strong>
              <span className="chat-replybar__text">{replyText}</span>
            </span>
            <button type="button" className="chat-tool chat-tool--sm" aria-label="Cancelar respuesta" title="Cancelar (Esc)" onClick={onCancelReply}>
              <Icon d={ICONS.close} size={15} />
            </button>
          </div>
        ) : null}

        {(mention || commandQuery !== null) && candidates.length ? (
          <div ref={listRef} className="chat-mentions" role="listbox" aria-label="Mencionar o ligar">
            {candidates.map((c, i) => {
              const group = candidateGroup(c);
              const heading = i === 0 || candidateGroup(candidates[i - 1]) !== group;
              return (
                <div key={candidateKey(c)} role="presentation">
                  {heading ? <div className="chat-mentions__title">{group}</div> : null}
                  <button
                    type="button"
                    role="option"
                    aria-selected={i === active}
                    className={`chat-mentions__row${i === active ? ' is-active' : ''}`}
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertMention(c)}
                  >
                    {c.kind === 'person' ? (
                      <>
                        <Avatar id={c.p.id} name={c.p.fullName} size="sm" online={isOnline ? isOnline(c.p.id) : undefined} />
                        <span className="chat-mentions__name">{c.p.fullName}</span>
                        {c.p.title ? <span className="chat-mentions__meta">{c.p.title}</span> : null}
                      </>
                    ) : c.kind === 'ref' ? (
                      <>
                        <span className="chat-mentions__ico" aria-hidden>
                          <Icon d={REF_ICON[c.r.kind]} size={15} />
                        </span>
                        <span className="chat-mentions__name">{c.r.title || c.r.label}</span>
                        <span className="chat-mentions__meta">
                          {[c.r.statusLabel, c.r.amount, c.r.subtitle].filter(Boolean).join(' · ')}
                        </span>
                      </>
                    ) : c.kind === 'command' ? (
                      <>
                        <span className="chat-mentions__ico" aria-hidden>
                          /
                        </span>
                        <span className="chat-mentions__name">{c.name}</span>
                        <span className="chat-mentions__meta">{c.hint}</span>
                      </>
                    ) : (
                      <>
                        <span className="chat-avatar chat-avatar--general chat-avatar--sm">@</span>
                        <span className="chat-mentions__name">@canal</span>
                        <span className="chat-mentions__meta">Avisa a todo el canal</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        ) : null}

        <div className="chat-composer__inner chat-composer__inner--bar">
          <div className="chat-composer__field">
            <textarea
              ref={ref}
              className="chat-composer__input"
              rows={1}
              value={value}
              maxLength={MAX_LEN}
              placeholder={placeholder}
              aria-label="Mensaje"
              aria-autocomplete="list"
              onChange={(e) => {
                onChange(e.target.value);
                detect(e.target);
              }}
              onSelect={(e) => detect(e.currentTarget)}
              onBlur={() => {
                blurTimer.current = window.setTimeout(() => {
                  blurTimer.current = null;
                  setMention(null);
                }, 120);
              }}
              onFocus={() => {
                if (blurTimer.current !== null) {
                  window.clearTimeout(blurTimer.current);
                  blurTimer.current = null;
                }
              }}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
            />
          </div>
          {isTaskCommand(value) ? (
            <div className="chat-composer__task" role="status">
              <Icon d={REF_ICON.task} size={14} />
              {taskPreview ? (
                <span>
                  Se crea la tarea <strong>{taskPreview.title}</strong>
                  {taskPreview.assignees.length ? ` para ${taskPreview.assignees.map((a) => a.fullName).join(', ')}` : ''}
                  {taskPreview.dueAt ? ` · vence ${taskPreview.dueAt.split('-').reverse().join('/')}` : ''}
                </span>
              ) : (
                <span>Escribe el título. Con @ la asignas y al final dile cuándo: hoy, mañana, viernes o 7/11.</span>
              )}
            </div>
          ) : null}
          {/* Los botones no se llevan el foco del campo: así la @ abre su lista y el formato envuelve lo
              seleccionado (flujos-21). */}
          <div
            className="chat-composer__bar"
            onMouseDown={(e) => {
              if ((e.target as HTMLElement).closest('button')) e.preventDefault();
            }}
          >
            <div className="chat-composer__tools">
              <button type="button" className="chat-tool chat-tool--sm chat-tool--clip" aria-label="Adjuntar foto, video o documento" title="Adjuntar" onClick={onFiles}>
                <Icon d={ICONS.clip} size={18} />
              </button>
              {formatting ? (
                <span className="chat-composer__fmt" role="group" aria-label="Formato">
                  <button type="button" className="chat-tool chat-tool--sm chat-tool--fmt chat-tool--text" aria-label="Negrita" title="Negrita (Ctrl+B)" onClick={() => wrap('*')}>
                    <strong>B</strong>
                  </button>
                  <button type="button" className="chat-tool chat-tool--sm chat-tool--fmt chat-tool--text" aria-label="Cursiva" title="Cursiva (Ctrl+I)" onClick={() => wrap('_')}>
                    <em>I</em>
                  </button>
                  <button type="button" className="chat-tool chat-tool--sm chat-tool--fmt chat-tool--text" aria-label="Tachado" title="Tachado (Ctrl+Shift+X)" onClick={() => wrap('~')}>
                    <s>S</s>
                  </button>
                  <button type="button" className="chat-tool chat-tool--sm chat-tool--fmt chat-tool--text" aria-label="Código" title="Código" onClick={() => wrap('`')}>
                    <code>{'</>'}</code>
                  </button>
                </span>
              ) : null}
              <button
                type="button"
                className={`chat-tool chat-tool--sm chat-tool--text chat-tool--aa${formatting ? ' is-on' : ''}`}
                aria-label="Formato"
                aria-pressed={formatting}
                title="Negrita, cursiva, tachado y código"
                onClick={() => setFormatting((f) => !f)}
              >
                Aa
              </button>
              <button type="button" className="chat-tool chat-tool--sm chat-tool--text chat-tool--at" aria-label="Mencionar o ligar" title="Mencionar a alguien o ligar una tarea, evento u OC" onClick={() => typeTrigger('@')}>
                @
              </button>
              {taskPeople ? (
                <button type="button" className="chat-tool chat-tool--sm chat-tool--text chat-tool--slash" aria-label="Comandos" title="Comandos: /tarea" onClick={() => typeTrigger('/')}>
                  /
                </button>
              ) : null}
              <button
                ref={emojiBtn}
                type="button"
                className={`chat-tool chat-tool--sm chat-tool--emoji${emojiAt ? ' is-on' : ''}`}
                aria-label="Emoji"
                title="Emoji"
                onClick={() => setEmojiAt(emojiAt ? null : (emojiBtn.current?.getBoundingClientRect() ?? null))}
              >
                <Icon d={ICONS.smile} size={18} />
              </button>
            </div>
            {!canSend && onMic ? (
              <button type="button" className="chat-send chat-send--mic" aria-label="Grabar nota de voz" title="Nota de voz" onClick={onMic}>
                <Icon d={ICONS.mic} size={18} />
              </button>
            ) : (
              <button type="submit" className="chat-send" disabled={!canSend} aria-label="Enviar" title="Enviar (Enter)">
                <Icon d={ICONS.send} size={18} />
              </button>
            )}
          </div>
        </div>
        {near ? (
          <div className={`chat-composer__count${value.length >= MAX_LEN ? ' is-over' : ''}`} aria-live="polite">
            {value.length.toLocaleString('es-MX')} / {MAX_LEN.toLocaleString('es-MX')}
          </div>
        ) : null}
      </div>
      {emojiAt ? (
        <EmojiPicker
          anchor={emojiAt}
          onClose={() => setEmojiAt(null)}
          onPick={(e) => {
            setEmojiAt(null);
            insertText(e);
          }}
        />
      ) : null}
    </form>
  );
}
