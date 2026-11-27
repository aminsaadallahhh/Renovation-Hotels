import { actionCtx } from '@/server/context';
import { toMessage } from '@/server/errors';

export async function GET() {
  try {
    await actionCtx('manage_structure', { write: false });
  } catch (e) {
    const m = toMessage(e);
    return Response.json({ error: m.error }, { status: m.status });
  }
  const csv = '﻿Étage;Numéro;Type;Priorité;Notes\r\n1;101;double;moyenne;\r\n1;102;suite;haute;Salle de bain à refaire\r\nRDC;001;pmr;basse;\r\n';
  return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="modele-import-chambres.csv"' } });
}
