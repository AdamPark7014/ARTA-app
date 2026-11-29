'use client';

import dynamic from 'next/dynamic';
import { LoadingBlock } from '@/components/ui/LoadingBlock';

/**
 * Los editores, cargados cuando de verdad se abren.
 *
 * `FileViewer` y `SheetEditor` importan `xlsx` de forma estática, y los cuatro
 * paneles del evento los importaban a su vez: resultado, **todo el que abría un
 * evento se bajaba la librería de Excel completa aunque no tocara una hoja en
 * toda la sesión**. Se veía en el build: `/events/[id]` pesaba 317 kB de First
 * Load contra ~117 kB de cualquier otra pantalla, y `/campaigns` y `/folders`
 * arrastraban lo mismo por el mismo motivo.
 *
 * Aquí se cargan bajo demanda. Quien abre una hoja paga la espera una vez;
 * quien solo entra a ver el avance del show, no paga nada.
 *
 * `ssr: false` porque los tres leen el archivo en el navegador (ArrayBuffer,
 * canvas, `pdfjs`): en el servidor no hay nada que pintar. Mientras llega el
 * módulo, la carga compartida del sistema (`LoadingBlock`), no un texto suelto.
 */
export const FileViewer = dynamic(() => import('./FileViewer').then((m) => m.FileViewer), {
  ssr: false,
  loading: () => <LoadingBlock shape="text" rows={3} label="Abriendo el archivo…" />,
});

export const SheetEditor = dynamic(() => import('./SheetEditor').then((m) => m.SheetEditor), {
  ssr: false,
  loading: () => <LoadingBlock shape="table" rows={6} label="Abriendo la hoja…" />,
});

export const PdfEditor = dynamic(() => import('./PdfEditor').then((m) => m.PdfEditor), {
  ssr: false,
  loading: () => <LoadingBlock shape="text" rows={3} label="Abriendo el PDF…" />,
});

export const DocEditor = dynamic(() => import('./DocEditor').then((m) => m.DocEditor), {
  ssr: false,
  loading: () => <LoadingBlock shape="text" rows={3} label="Abriendo el documento…" />,
});
