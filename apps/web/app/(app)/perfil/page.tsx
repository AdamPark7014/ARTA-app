'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/app-shell/AppShell';
import { Skeleton } from '@/components/ui/LoadState';
import { useUser } from '@/lib/user-context';

/** `/perfil` lleva al perfil propio (`/perfil/<id>`): el pie del menú y «Todo» apuntan aquí. */
export default function MiPerfil() {
  const { user } = useUser();
  const router = useRouter();
  useEffect(() => {
    if (user?.id) router.replace(`/perfil/${user.id}`);
  }, [user?.id, router]);
  return (
    <AppShell title="Perfil">
      <Skeleton shape="text" label="Cargando tu perfil" />
    </AppShell>
  );
}
