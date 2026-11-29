'use client';

import { ModuleChecklistIndex } from '@/components/ops/ModuleChecklistIndex';

export default function ArtsPage() {
  return (
    <ModuleChecklistIndex
      title="Artes"
      description="Entregables de artes, fechas de entrega y autorizaciones."
      hint="Las artes suelen frenar lo demás: prioriza las fechas de entrega y lo que falta por autorizar."
      templateKeys={['ARTES_SHOWS']}
      titleMatch={new RegExp('artes|shows', 'i')}
      fields={[
        { id: 'promotores', label: 'Promotores' },
        { id: 'boletera', label: 'Boletera' },
        { id: 'sponsors', label: 'Sponsors' },
      ]}
    />
  );
}
