'use client';

import { ModuleChecklistIndex } from '@/components/ops/ModuleChecklistIndex';

export default function HospitalityPage() {
  return (
    <ModuleChecklistIndex
      title="Hospedaje"
      description="Hotel, habitaciones y partidas A/B por evento."
      hint="Hotel y habitaciones deben quedar confirmados antes del rider. Prioriza los eventos con hospedaje incompleto y fecha cercana."
      templateKeys={['HOSPEDAJE']}
      titleMatch={new RegExp('hospedaje|hospitality', 'i')}
      fields={[
        { id: 'nombre', label: 'Hotel' },
        { id: 'contacto', label: 'Enlace' },
        { id: 'desayuno', label: 'Desayuno' },
      ]}
    />
  );
}
