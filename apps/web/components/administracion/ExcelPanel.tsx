'use client';

import { useState } from 'react';
import { TaskMenu } from '@/components/tasks/TaskMenu';
import { askConfirm, askPrompt } from '@/components/ui/AskDialog';
import { EmptyLite } from '@/components/ui/Lite';
import { ErrorState, Skeleton, useLoad } from '@/components/ui/LoadState';
import { fileSize, UploadButton } from '@/components/ui/UploadButton';
import { api, userMessage } from '@/lib/api';
import { shortDateTime } from '@/lib/format';
import type { AdminFile, Notify } from './types';

const EXCEL = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const hrefOf = (f: AdminFile) => `/api/administracion/archivos/${f.id}/descargar`;

/**
 * Los Excel de contabilidad (minuta del 14-12-2026): se crean, se bajan, se trabajan en Excel y se vuelven a
 * subir. El que se sube reemplaza al anterior; no se guardan versiones.
 */
export function ExcelPanel({ notify }: { notify: Notify }) {
  const load = useLoad(() => api<AdminFile[]>('/administracion/archivos'), []);
  const [busy, setBusy] = useState<string | null>(null);
  const files = load.data ?? [];

  async function run(key: string, action: string, work: () => Promise<string>) {
    setBusy(key);
    try {
      const text = await work();
      await load.reload();
      notify('success', text);
    } catch (e) {
      notify('error', userMessage(e, action));
    } finally {
      setBusy(null);
    }
  }

  async function create() {
    const name = await askPrompt({
      title: 'Nuevo Excel',
      label: 'Nombre',
      placeholder: 'Ej. Contabilidad enero 2027',
      confirmLabel: 'Crear y descargar',
      required: true,
    });
    if (!name) return;
    await run('nuevo', 'crear el Excel', async () => {
      const f = await api<AdminFile>('/administracion/archivos', { method: 'POST', body: JSON.stringify({ name }) });
      window.location.assign(hrefOf(f));
      return `«${f.name}» creado. Ábrelo en Excel y, al terminar, súbelo con «Subir cambios».`;
    });
  }

  function send(file: File, target?: AdminFile) {
    const body = new FormData();
    body.append('file', file);
    if (!target) body.append('name', file.name);
    return run(target?.id ?? 'subir', 'subir el Excel', async () => {
      const f = await api<AdminFile>(target ? `/administracion/archivos/${target.id}/contenido` : '/administracion/archivos/subir', {
        method: target ? 'PUT' : 'POST',
        body,
      });
      return target ? `«${f.name}» actualizado.` : `«${f.name}» subido.`;
    });
  }

  async function rename(f: AdminFile) {
    const name = await askPrompt({
      title: 'Cambiar nombre',
      label: 'Nombre',
      defaultValue: f.name.replace(/\.xlsx$/i, ''),
      confirmLabel: 'Guardar',
      required: true,
    });
    if (!name) return;
    await run(f.id, 'cambiar el nombre', async () => {
      await api(`/administracion/archivos/${f.id}`, { method: 'PATCH', body: JSON.stringify({ name }) });
      return 'Nombre cambiado.';
    });
  }

  async function remove(f: AdminFile) {
    if (!(await askConfirm({ title: `¿Eliminar «${f.name}»?`, danger: true }))) return;
    await run(f.id, 'eliminar el Excel', async () => {
      await api(`/administracion/archivos/${f.id}`, { method: 'DELETE' });
      return `«${f.name}» eliminado.`;
    });
  }

  if (load.status === 'error') return <ErrorState title="No pudimos cargar los Excel" error={load.error} onRetry={load.reload} />;
  if (load.status === 'loading') return <Skeleton shape="table" label="Cargando los Excel" />;

  const actions = (
    <>
      <UploadButton accept={EXCEL} size="sm" busy={busy === 'subir'} onPick={([f]) => void send(f)}>
        Subir Excel
      </UploadButton>
      <button type="button" className="btn btn-sm" disabled={busy === 'nuevo'} onClick={() => void create()}>
        {busy === 'nuevo' ? 'Creando…' : 'Nuevo Excel'}
      </button>
    </>
  );

  if (!files.length) {
    return (
      <div className="surface">
        <EmptyLite icon="—" title="Sin archivos de Excel" text="Crea uno o sube el que ya usas. Se baja, se trabaja en Excel y se vuelve a subir.">
          <div className="adm-xl__new">{actions}</div>
        </EmptyLite>
      </div>
    );
  }
  return (
    <div className="surface adm-xl">
      <div className="adm-xl__new">{actions}</div>
      <ul className="adm-xl__list">
        {files.map((f) => (
          <li key={f.id} className="adm-xl__row">
            <span className="adm-xl__ico" aria-hidden>
              X
            </span>
            <div className="fin-who">
              <a className="fin-who__name" href={hrefOf(f)} download={f.name} title={f.name}>
                {f.name}
              </a>
              <span className="fin-who__sub">
                {shortDateTime(f.updatedAt)}
                {f.updatedBy ? `, ${f.updatedBy.fullName}` : ''}, {fileSize(f.sizeBytes)}
              </span>
            </div>
            <div className="adm-xl__act">
              <a className="btn ghost btn-sm" href={hrefOf(f)} download={f.name} aria-label={`Descargar ${f.name}`}>
                Descargar
              </a>
              <UploadButton
                accept={EXCEL}
                size="sm"
                busy={busy === f.id}
                aria-label={`Subir cambios de ${f.name}`}
                onPick={([file]) => void send(file, f)}
              >
                Subir cambios
              </UploadButton>
              <TaskMenu
                label={`Más acciones de ${f.name}`}
                items={[
                  { label: 'Cambiar nombre', onSelect: () => void rename(f) },
                  { label: 'Eliminar', danger: true, onSelect: () => void remove(f) },
                ]}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
