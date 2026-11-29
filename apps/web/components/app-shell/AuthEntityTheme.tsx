'use client';

import { useEffect, useState } from 'react';
import type { EntityKey } from '@/lib/api';
import { entityFromHost } from '@/lib/domains';
import { useEntityTheme } from './useEntityTheme';

/**
 * Login e invitación: el tema sale del subdominio (auditorio.* oscuro); si no hay, ARTA claro.
 * Con `panel` (página que no existe, error) y sin subdominio, usa la última entidad del panel en
 * este navegador, igual que el script del panel: quien venía del Auditorio sigue en oscuro.
 */
export function AuthEntityTheme({ panel = false }: { panel?: boolean }) {
  const [entity, setEntity] = useState<EntityKey | null>(null);

  useEffect(() => {
    const fromHost = entityFromHost(window.location.hostname);
    if (fromHost) {
      setEntity(fromHost);
      return;
    }
    let last: string | null = null;
    if (panel) {
      try {
        last = window.localStorage.getItem('arta_entity');
      } catch {
        last = null;
      }
    }
    setEntity(last === 'EXPLANADA' ? 'EXPLANADA' : 'ARTA');
  }, [panel]);

  useEntityTheme(entity);
  return null;
}
