'use client';

import { askConfirm } from '@/components/ui/AskDialog';
import { useState } from 'react';
import { FlashMessage, FormGrid } from '@/components/ui/PageChrome';
import { api, userMessage } from '@/lib/api';

export type SchemaColumn = {
  id: string;
  label: string;
  type?: 'text' | 'number' | 'money' | 'time' | 'date';
  width?: number;
  total?: boolean;
  /** Columna que trae escrita la plantilla (actividades, conceptos). */
  prefilled?: boolean;
};

export type SchemaItem = {
  id: string;
  label: string;
  type?: string;
  done?: boolean;
  value?: string | number | null;
  options?: string[];
  /** Tabla: columnas; los renglones nacen vacíos en cada evento. */
  columns?: SchemaColumn[];
  rows?: unknown[];
  minRows?: number;
  /** No cuenta para el avance si está vacío. */
  optional?: boolean;
  /** Adjunto: galería de varios archivos (fotos y videos). */
  multiple?: boolean;
  accept?: 'media' | 'any';
  files?: unknown[];
};

export type SchemaSection = {
  id: string;
  title: string;
  items: SchemaItem[];
};

type Props = {
  templateId: string;
  initial: { sections?: SchemaSection[] };
  onSaved: () => void;
};

const FIELD_TYPES: Array<{ value: string; label: string; hint: string }> = [
  { value: 'check', label: 'Casilla', hint: 'En el PDF: casilla con nota opcional' },
  { value: 'text', label: 'Texto', hint: 'En el PDF: etiqueta + línea' },
  { value: 'longtext', label: 'Texto largo', hint: 'En el PDF: recuadro de varias líneas (observaciones)' },
  { value: 'number', label: 'Número', hint: 'En el PDF: cantidad' },
  { value: 'date', label: 'Fecha', hint: 'En el PDF: fecha' },
  { value: 'time', label: 'Hora', hint: 'En el PDF: hora (horario de montaje, ingreso…)' },
  { value: 'yesno', label: 'Sí / No', hint: 'En el PDF: SÍ [ ] NO [ ]' },
  { value: 'select', label: 'Opciones', hint: 'Si incluye «Otra», el formato pide escribir cuál' },
  { value: 'table', label: 'Tabla', hint: 'Renglones que se capturan en el evento (habitaciones, minuto a minuto…); termina una columna con * para sumarla' },
  { value: 'attachment', label: 'Adjunto', hint: 'Archivo o enlace que vive en el propio formato (rider, plano, artes…)' },
  { value: 'paragraph', label: 'Texto fijo', hint: 'Condición o cláusula que se imprime tal cual; no se captura ni cuenta para el avance' },
];

export const TYPE_LABELS: Record<string, string> = Object.fromEntries(FIELD_TYPES.map((t) => [t.value, t.label]));

const COL_TYPE: Record<string, string> = { text: 'texto', number: 'número', money: 'dinero', time: 'hora', date: 'fecha' };

function Arrow({ dir }: { dir: 'up' | 'down' }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden focusable="false">
      <path
        d={dir === 'up' ? 'M12 19V5M6 11l6-6 6 6' : 'M12 5v14M6 13l6 6 6-6'}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function slug(label: string, fallback: string): string {
  const s = label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return s || fallback;
}

/** «Nombre, Habitación, Cantidad*» → columnas tipadas; `*` = se suma en el pie. */
export function parseColumns(text: string, previous: SchemaColumn[] = []): SchemaColumn[] {
  const used = new Set<string>();
  return text
    .split(',')
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((raw, i) => {
      const total = raw.endsWith('*');
      const label = total ? raw.slice(0, -1).trim() : raw;
      let id = slug(label, `col_${i + 1}`);
      while (used.has(id)) id = `${id}_${i + 1}`;
      used.add(id);
      const prev = previous.find((c) => c.id === id || c.label === label);
      const type: SchemaColumn['type'] = prev?.type
        ? prev.type
        : /precio|costo|importe|\$/i.test(label)
          ? 'money'
          : total || /cantidad|n[uú]m|no\.|#|parte/i.test(label)
            ? 'number'
            : /^hora/i.test(label)
              ? 'time'
              : /^fecha|check-?in|check-?out/i.test(label)
                ? 'date'
                : 'text';
      return {
        id,
        label,
        type,
        total: total || (prev?.total && type === 'number') || undefined,
        width: prev?.width,
        prefilled: prev?.prefilled || undefined,
      };
    });
}

export function columnsText(columns: SchemaColumn[] = []): string {
  return columns.map((c) => `${c.label}${c.total ? '*' : ''}`).join(', ');
}

function moveItem<T>(arr: T[], from: number, to: number): T[] {
  if (to < 0 || to >= arr.length) return arr;
  const next = [...arr];
  const [row] = next.splice(from, 1);
  next.splice(to, 0, row);
  return next;
}

export function TemplateSchemaEditor({ templateId, initial, onSaved }: Props) {
  const [sections, setSections] = useState<SchemaSection[]>(
    (initial.sections || []).map((s) => ({
      ...s,
      items: (s.items || []).map((it) => ({ ...it })),
    })),
  );
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; variant: 'success' | 'error' } | null>(null);
  const [showPreview, setShowPreview] = useState(true);

  function patchSection(idx: number, patch: Partial<SchemaSection>) {
    setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  }

  function patchItem(sIdx: number, iIdx: number, patch: Partial<SchemaItem>) {
    setSections((prev) =>
      prev.map((s, i) =>
        i !== sIdx
          ? s
          : { ...s, items: s.items.map((it, j) => (j === iIdx ? { ...it, ...patch } : it)) },
      ),
    );
  }

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      await api(`/checklists/templates/${templateId}`, {
        method: 'PATCH',
        body: JSON.stringify({ schemaJson: { sections } }),
      });
      setMsg({ text: 'Plantilla guardada. Los eventos nuevos la usan y su PDF se actualiza cada vez que alguien guarda.', variant: 'success' });
      onSaved();
    } catch (e) {
      setMsg({ text: userMessage(e, 'guardar la plantilla'), variant: 'error' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="tpl-editor">
      <div className="tpl-editor-toolbar panel-head">
        <p className="tpl-editor__lead">
          Arma el formato por bloques y preguntas. Cada evento nuevo recibe una copia y su PDF se actualiza al guardar o
          firmar.
        </p>
        <div className="row">
          <button className="btn ghost" type="button" onClick={() => setShowPreview((v) => !v)}>
            {showPreview ? 'Ocultar PDF' : 'Ver hoja PDF'}
          </button>
          <button className="btn" type="button" disabled={saving} onClick={save}>
            {saving ? 'Guardando…' : 'Guardar plantilla'}
          </button>
        </div>
      </div>

      {msg ? (
        <FlashMessage variant={msg.variant} onDismiss={() => setMsg(null)}>
          {msg.text}
        </FlashMessage>
      ) : null}

      <div className={showPreview ? 'tpl-editor-grid' : 'stack'}>
        <div className="stack">
          {sections.map((section, sIdx) => (
            <div className="tpl-block" key={section.id}>
              <div className="tpl-block-head">
                <FormGrid cols={1}>
                  <label>
                    <span className="tpl-editor__lbl">Bloque {sIdx + 1}</span>
                    <input
                      value={section.title}
                      onChange={(e) => patchSection(sIdx, { title: e.target.value })}
                      placeholder="Nombre del bloque (ej. Hotel, Firmas…)"
                    />
                  </label>
                </FormGrid>
                <div className="row tpl-question__actions">
                  <button
                    className="icon-btn tpl-move"
                    type="button"
                    aria-label={`Subir el bloque ${section.title || sIdx + 1}`}
                    disabled={sIdx === 0}
                    onClick={() => setSections((prev) => moveItem(prev, sIdx, sIdx - 1))}
                  >
                    <Arrow dir="up" />
                  </button>
                  <button
                    className="icon-btn tpl-move"
                    type="button"
                    aria-label={`Bajar el bloque ${section.title || sIdx + 1}`}
                    disabled={sIdx === sections.length - 1}
                    onClick={() => setSections((prev) => moveItem(prev, sIdx, sIdx + 1))}
                  >
                    <Arrow dir="down" />
                  </button>
                  <button
                    className="btn-quiet btn-quiet--danger"
                    type="button"
                    aria-label={`Quitar el bloque ${section.title || sIdx + 1}`}
                    onClick={async () => {
                      if (await askConfirm({ title: '¿Quitar este bloque y sus preguntas?', confirmLabel: 'Quitar', danger: true })) {
                        setSections((prev) => prev.filter((_, i) => i !== sIdx));
                      }
                    }}
                  >
                    Quitar
                  </button>
                </div>
              </div>

              <div className="tpl-questions">
                {section.items.map((item, iIdx) => {
                  const typeMeta = FIELD_TYPES.find((t) => t.value === (item.type || 'check'));
                  return (
                    <div className="tpl-question" key={item.id}>
                      <div className="row">
                        <span className="tpl-q-num muted" aria-hidden>
                          {iIdx + 1}
                        </span>
                        <div className="stack tpl-question__main">
                          <input
                            aria-label={`Pregunta ${iIdx + 1} del bloque ${section.title || sIdx + 1}`}
                            value={item.label}
                            onChange={(e) => patchItem(sIdx, iIdx, { label: e.target.value })}
                            placeholder="Pregunta o campo (ej. Nombre del hotel)"
                          />
                          <div className="tpl-type-row" role="group" aria-label={`Tipo de la pregunta ${iIdx + 1}`}>
                            {FIELD_TYPES.map((t) => (
                              <button
                                key={t.value}
                                type="button"
                                className={`tpl-type ${(item.type || 'check') === t.value ? 'on' : ''}`}
                                aria-pressed={(item.type || 'check') === t.value}
                                onClick={() =>
                                  patchItem(sIdx, iIdx, {
                                    type: t.value,
                                    options:
                                      t.value === 'select'
                                        ? item.options?.length
                                          ? item.options
                                          : ['Opción A', 'Opción B']
                                        : undefined,
                                    columns:
                                      t.value === 'table'
                                        ? item.columns?.length
                                          ? item.columns
                                          : [
                                              { id: 'concepto', label: 'Concepto', type: 'text' },
                                              { id: 'detalle', label: 'Detalle', type: 'text' },
                                            ]
                                        : undefined,
                                    rows: t.value === 'table' ? [] : undefined,
                                    minRows: t.value === 'table' ? item.minRows ?? 6 : undefined,
                                  })
                                }
                              >
                                {t.label}
                              </button>
                            ))}
                          </div>
                          <span className="tpl-editor__hint">{typeMeta?.hint}</span>
                          {(item.type || 'check') === 'select' ? (
                            <FormGrid cols={1}>
                              <label>
                                <span className="tpl-editor__lbl">Opciones (separadas por coma)</span>
                                <input
                                  value={(item.options || []).join(', ')}
                                  onChange={(e) =>
                                    patchItem(sIdx, iIdx, {
                                      options: e.target.value
                                        .split(',')
                                        .map((x) => x.trim())
                                        .filter(Boolean),
                                    })
                                  }
                                  placeholder="Arema, eTicket, Otra (con Otra pide escribir cuál)"
                                />
                              </label>
                            </FormGrid>
                          ) : null}
                          {item.type === 'table' ? (
                            <FormGrid cols={1}>
                              <label>
                                <span className="tpl-editor__lbl">Columnas (separadas por coma; * al final = se suma)</span>
                                <input
                                  defaultValue={columnsText(item.columns)}
                                  onBlur={(e) =>
                                    patchItem(sIdx, iIdx, { columns: parseColumns(e.target.value, item.columns) })
                                  }
                                  placeholder="Avenida, Primera parte*, Segunda parte*, Tercera parte*"
                                />
                              </label>
                              <span className="tpl-editor__hint">
                                {(item.columns || []).map((c) => `${c.label} (${COL_TYPE[c.type || 'text'] || 'texto'}${c.total ? ', se suma' : ''})`).join(', ') || 'Sin columnas'}
                              </span>
                            </FormGrid>
                          ) : null}
                          {item.type !== 'check' ? (
                            <label className="tpl-editor__check">
                              <input
                                type="checkbox"
                                checked={!!item.optional}
                                onChange={(e) => patchItem(sIdx, iIdx, { optional: e.target.checked || undefined })}
                              />
                              <span>Opcional (si queda vacío no resta avance)</span>
                            </label>
                          ) : null}
                          {item.type === 'attachment' ? (
                            <label className="tpl-editor__check">
                              <input
                                type="checkbox"
                                checked={!!item.multiple}
                                onChange={(e) =>
                                  patchItem(
                                    sIdx,
                                    iIdx,
                                    e.target.checked
                                      ? { multiple: true, accept: 'media', files: [] }
                                      : { multiple: undefined, accept: undefined, files: undefined },
                                  )
                                }
                              />
                              <span>Galería: varias fotos y videos (cámara del teléfono)</span>
                            </label>
                          ) : null}
                        </div>
                        <div className="stack tpl-question__actions">
                          <button
                            className="icon-btn tpl-move"
                            type="button"
                            aria-label={`Subir la pregunta ${iIdx + 1}`}
                            disabled={iIdx === 0}
                            onClick={() =>
                              patchSection(sIdx, { items: moveItem(section.items, iIdx, iIdx - 1) })
                            }
                          >
                            <Arrow dir="up" />
                          </button>
                          <button
                            className="icon-btn tpl-move"
                            type="button"
                            aria-label={`Bajar la pregunta ${iIdx + 1}`}
                            disabled={iIdx === section.items.length - 1}
                            onClick={() =>
                              patchSection(sIdx, { items: moveItem(section.items, iIdx, iIdx + 1) })
                            }
                          >
                            <Arrow dir="down" />
                          </button>
                          <button
                            className="icon-btn icon-btn--danger tpl-move"
                            type="button"
                            aria-label={`Quitar la pregunta ${iIdx + 1}${item.label ? `: ${item.label}` : ''}`}
                            onClick={async () => {
                              const ok =
                                !item.label.trim() ||
                                (await askConfirm({
                                  title: '¿Quitar esta pregunta?',
                                  body: `«${item.label}» deja de salir en los eventos nuevos.`,
                                  confirmLabel: 'Quitar',
                                  danger: true,
                                }));
                              if (ok) patchSection(sIdx, { items: section.items.filter((_, j) => j !== iIdx) });
                            }}
                          >
                            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden focusable="false">
                              <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                className="btn ghost"
                type="button"
                onClick={() =>
                  patchSection(sIdx, {
                    items: [
                      ...section.items,
                      { id: uid('item'), label: '', type: 'check', done: false },
                    ],
                  })
                }
              >
                + Agregar pregunta
              </button>
            </div>
          ))}

          <button
            className="btn ghost"
            type="button"
            onClick={() =>
              setSections((prev) => [
                ...prev,
                {
                  id: uid('sec'),
                  title: '',
                  items: [{ id: uid('item'), label: '', type: 'check', done: false }],
                },
              ])
            }
          >
            + Agregar bloque
          </button>
        </div>

        {showPreview ? (
          <div className="panel tpl-preview">
            <div className="panel-head">
              <h2>Hoja PDF</h2>
            </div>
            <div className="panel-body">
              <p className="tpl-editor__hint">Así sale el PDF del formato en cada evento (tamaño carta).</p>
              <div className="pdf-sheet">
                <div className="pdf-sheet-brand">ARTA PRODUCCIONES</div>
                <h3>Vista de plantilla</h3>
                <div className="pdf-meta">
                  Evento: (nombre del evento)
                  <br />
                  Generado automáticamente al guardar · Firmas al pie
                </div>
                {sections.length ? (
                  sections.map((s) => (
                    <div key={s.id}>
                      <div className="pdf-sec">{s.title || 'Sin título'}</div>
                      {(s.items || []).map((it) => {
                        const t = it.type || 'check';
                        if (t === 'check') {
                          return (
                            <div className="pdf-line" key={it.id}>
                              [ ]&nbsp;&nbsp;{it.label || 'Pregunta'}
                            </div>
                          );
                        }
                        if (t === 'paragraph') {
                          return (
                            <div className="pdf-line" key={it.id}>
                              {it.label || 'Texto fijo'}
                            </div>
                          );
                        }
                        if (t === 'table') {
                          return (
                            <div className="pdf-line" key={it.id}>
                              {it.label || 'Tabla'}:
                              <span className="pdf-meta"> [{(it.columns || []).map((c) => c.label).join(' | ') || 'columnas'}]</span>
                            </div>
                          );
                        }
                        if (t === 'yesno') {
                          return (
                            <div className="pdf-line" key={it.id}>
                              {it.label || 'Campo'}: [ ] SÍ&nbsp;&nbsp;[ ] NO
                            </div>
                          );
                        }
                        return (
                          <div className="pdf-line" key={it.id}>
                            {it.label || 'Campo'}: <span className="pdf-blank" />
                            {t === 'select' && it.options?.length ? (
                              <span className="pdf-meta"> ({it.options.join(' / ')})</span>
                            ) : null}
                            {t === 'attachment' ? <span className="pdf-meta"> (archivo o enlace)</span> : null}
                            {t === 'longtext' ? <span className="pdf-meta"> (recuadro)</span> : null}
                          </div>
                        );
                      })}
                    </div>
                  ))
                ) : (
                  <p className="muted">Agrega un bloque para ver el PDF.</p>
                )}
                <div className="pdf-sec">Firmas digitales</div>
                <div className="pdf-line">ENTREGADO · ________________</div>
                <div className="pdf-line">AUTORIZADO · ________________</div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
