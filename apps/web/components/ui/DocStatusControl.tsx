'use client';

import { askPrompt } from '@/components/ui/AskDialog';
import type { DocStatus } from '@/components/events/event-detail.types';

/**
 * Un solo nombre por estado, el mismo en la píldora, el filtro, la hoja y los avisos
 * (glosario: el formato se entrega, se autoriza y se sella). Lo leen la lista de
 * formatos, la hoja y la cabecera del formato abierto.
 */
export const DOC_STATUS_LABEL: Record<DocStatus, string> = {
  DRAFT: 'Borrador',
  REVIEW: 'Por autorizar',
  APPROVED: 'Autorizado',
  SEALED: 'Sellado',
};

/** Píldora de estado: punto de color + texto (ámbar por autorizar, verde autorizado o sellado). */
export function DocStatusBadge({ status }: { status?: DocStatus | null }) {
  if (!status) return null;
  return <span className={`pill doc-pill doc-pill--${status.toLowerCase()}`}>{DOC_STATUS_LABEL[status]}</span>;
}

/** Roles que pueden autorizar y sellar — misma regla que el API. */
const APPROVERS = new Set(['dir_general', 'dir_adjunta', 'super_admin', 'gerente_arta', 'dir_auditorio']);
const UNSEALERS = new Set(['dir_general', 'dir_adjunta', 'super_admin']);

/** ¿Quien mira puede reabrir un formato sellado? (dirección, con motivo). */
export function canUnsealDoc(roleKey: string, canApproveHere?: boolean) {
  return (canApproveHere ?? true) && UNSEALERS.has(roleKey);
}

type Props = {
  status: DocStatus;
  roleKey: string;
  /** Regla por formato (`canApproveFormat`); sin ella, la del rol. */
  canApprove?: boolean;
  /** Quien mira llena este formato: puede entregarlo y retirarlo. */
  canEdit?: boolean;
  disabled?: boolean;
  busy?: boolean;
  onChange: (next: DocStatus, reason?: string) => Promise<void> | void;
};

/** Pide el motivo en la ventana del sistema; con menos de 5 letras vuelve a pedirlo. */
async function askReason(title: string, confirmLabel: string, body: string): Promise<string | null> {
  let hint = body;
  for (;;) {
    const value = await askPrompt({ title, body: hint, label: 'Motivo', confirmLabel, required: true });
    if (value === null) return null;
    if (value.trim().length >= 5) return value.trim();
    hint = 'Escribe el motivo con al menos 5 letras: queda en el historial del formato.';
  }
}

/**
 * Botones de estado del formato: **un solo relleno**, el paso que sigue según el
 * estado y quién mira.
 *
 * - Borrador → «Entregar para autorizar» (quien llena). Entregar es autoservicio y
 *   no bloquea la edición: es una bandera.
 * - Por autorizar → «Autorizar» (quien autoriza) y «Regresar con comentarios», que
 *   pide el motivo para que quien llena sepa qué corregir.
 * - Autorizado → «Sellar»; regresar a borrador también pide motivo.
 * - Sellado → reabrir solo dirección, con motivo (queda en el historial).
 *
 * Autorizar y sellar solo los ve quien puede hacerlo: nada de botones que dan 403.
 */
export function DocStatusControl({
  status,
  roleKey,
  canApprove: canApproveHere,
  canEdit = true,
  disabled,
  busy,
  onChange,
}: Props) {
  const canApprove = canApproveHere ?? APPROVERS.has(roleKey);
  const canUnseal = canUnsealDoc(roleKey, canApproveHere);
  const off = disabled || busy;

  async function back(title: string, confirmLabel: string, body: string, next: DocStatus = 'DRAFT') {
    const reason = await askReason(title, confirmLabel, body);
    if (reason) await onChange(next, reason);
  }

  if (status === 'SEALED') {
    return canUnseal ? (
      <button
        className="btn ghost btn-sm"
        type="button"
        disabled={busy}
        onClick={() =>
          void back(
            '¿Reabrir el formato sellado?',
            'Reabrir',
            'Vuelve a borrador y se puede editar. El motivo queda en el historial.',
          )
        }
      >
        Reabrir con motivo
      </button>
    ) : null;
  }

  if (status === 'DRAFT') {
    return (
      <>
        {canApprove && canEdit ? (
          <button className="btn ghost btn-sm" type="button" disabled={off} onClick={() => void onChange('APPROVED')}>
            Autorizar sin entregar
          </button>
        ) : null}
        {canEdit ? (
          <button className="btn btn-sm" type="button" disabled={off} onClick={() => void onChange('REVIEW')}>
            Entregar para autorizar
          </button>
        ) : canApprove ? (
          <button className="btn btn-sm" type="button" disabled={off} onClick={() => void onChange('APPROVED')}>
            Autorizar
          </button>
        ) : null}
      </>
    );
  }

  if (status === 'REVIEW') {
    if (canApprove) {
      return (
        <>
          <button
            className="btn ghost btn-sm"
            type="button"
            disabled={off}
            onClick={() =>
              void back(
                'Regresar con comentarios',
                'Regresar',
                'Dile a quien lo llenó qué falta o qué corregir. Vuelve a borrador.',
              )
            }
          >
            Regresar con comentarios
          </button>
          <button className="btn btn-sm" type="button" disabled={off} onClick={() => void onChange('APPROVED')}>
            Autorizar
          </button>
        </>
      );
    }
    return canEdit ? (
      <button className="btn-quiet" type="button" disabled={off} onClick={() => void onChange('DRAFT')}>
        Regresar a borrador
      </button>
    ) : null;
  }

  // APPROVED
  return canApprove ? (
    <>
      <button
        className="btn ghost btn-sm"
        type="button"
        disabled={busy}
        onClick={() =>
          void back('¿Regresar a borrador?', 'Regresar', 'Se podrá editar otra vez y habrá que autorizarlo de nuevo.')
        }
      >
        Regresar a borrador
      </button>
      <button className="btn btn-sm" type="button" disabled={busy} onClick={() => void onChange('SEALED')}>
        Sellar
      </button>
    </>
  ) : null;
}
