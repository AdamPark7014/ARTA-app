/** Color estable por persona (0–7): el mismo nombre siempre cae en el mismo tono (perfil, chat, «Todo»). */
export function toneFor(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 8;
}
