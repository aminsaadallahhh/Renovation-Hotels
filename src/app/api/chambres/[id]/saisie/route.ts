import { actionCtx } from '@/server/context';
import { toMessage } from '@/server/errors';
import { saveRoomEntry } from '@/server/room-entry';

/**
 * Autosave of the room sheet. A plain route rather than a Server Action: it can time out, be retried, finish while the
 * page is closing, keeps working after a new version is put online, and never waits behind a page refresh.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const site = request.headers.get('sec-fetch-site');
  if ((site && site !== 'same-origin') || !request.headers.get('content-type')?.startsWith('application/json')) {
    return Response.json({ error: 'Requête refusée' }, { status: 403 });
  }
  try {
    const ctx = await actionCtx();
    const { id } = await params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return Response.json({ error: 'Requête illisible' }, { status: 400 });
    return Response.json(await saveRoomEntry(ctx, id, {
      survey: body.survey && typeof body.survey === 'object' ? body.survey : {},
      ident: body.ident && typeof body.ident === 'object' ? body.ident : {},
      adds: Array.isArray(body.adds) ? body.adds : [],
    }));
  } catch (e) {
    const { error, status } = toMessage(e);
    return Response.json({ error }, { status });
  }
}
