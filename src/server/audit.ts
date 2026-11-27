import 'server-only';
import type { Q } from '@/server/db';
import { activityLogs } from '@/server/db/schema';

type Who = { user?: { id: string } | null; project?: { id: string } | null; ip?: string | null };

/** Every action is written to the append-only activity log. */
export async function log(q: Q, who: Who, action: string, objectType: string, objectId: string | null, before?: unknown, after?: unknown) {
  await q.insert(activityLogs).values({
    projectId: who.project?.id ?? null,
    actorId: who.user?.id ?? null,
    action, objectType, objectId,
    before: before ?? null,
    after: after ?? null,
    ip: who.ip ?? null,
  });
}
