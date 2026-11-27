import 'server-only';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Q } from '@/server/db';
import { settings } from '@/server/db/schema';

const where = (projectId: string | null, key: string) =>
  and(projectId ? eq(settings.projectId, projectId) : isNull(settings.projectId), eq(settings.key, key));

/** Setting of a hotel (projectId) or global (null). */
export async function getSetting(q: Q, projectId: string | null, key: string): Promise<string | null> {
  const [r] = await q.select({ value: settings.value }).from(settings).where(where(projectId, key));
  return r ? r.value : null;
}

export async function setSetting(q: Q, projectId: string | null, key: string, value: string | null) {
  await q.insert(settings).values({ projectId, key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: [settings.projectId, settings.key], set: { value: sql`excluded.value`, updatedAt: sql`excluded.updated_at` } });
}

export async function getJson<T>(q: Q, projectId: string | null, key: string): Promise<T | null> {
  const v = await getSetting(q, projectId, key);
  if (!v) return null;
  try { return JSON.parse(v) as T; } catch { return null; }
}
