'use client';

import { ModuleChecklistIndex } from '@/components/ops/ModuleChecklistIndex';

export default function PressPage() {
  return (
    <ModuleChecklistIndex
      title="Rueda de prensa"
      description="Confirmaciones, recinto y logística de la rueda de prensa por evento."
      hint="Confirma recinto, hora y ciudad con prensa con al menos una semana de anticipación."
      templateKeys={['RUEDA_PRENSA']}
      titleMatch={new RegExp('rueda|prensa|rp', 'i')}
      fields={[
        { id: 'venue', label: 'Recinto' },
        { id: 'hora', label: 'Hora' },
        { id: 'ciudad', label: 'Ciudad' },
      ]}
    />
  );
}
