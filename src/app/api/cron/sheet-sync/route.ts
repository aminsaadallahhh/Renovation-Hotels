import { getDb } from '@/server/db';
import { syncAll } from '@/server/sheet-sync';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Google Sheet sync for every active hotel: push changed rooms, read the Sheet back.
 * Called every minute by Vercel Cron (vercel.json) or any scheduler, with « Authorization: Bearer <CRON_SECRET> ».
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return Response.json({ error: 'Refusé' }, { status: 401 });
  const db = await getDb();
  return Response.json(await syncAll(db));
}
