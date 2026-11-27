import 'server-only';
import { and, eq } from 'drizzle-orm';
import { CATEGORY_TRADE } from '@/domain/catalog';
import { AUTO_DEFECTS, type SurveyValues } from '@/domain/survey';
import { log } from '@/server/audit';
import type { Ctx } from '@/server/context';
import type { Q } from '@/server/db';
import { defects, type Room } from '@/server/db/schema';
import { nextDefectRef } from '@/server/rooms';

type Who = Pick<Ctx, 'user' | 'ip'> & { project: { id: string } | null };

/**
 * Survey boxes that describe a problem create their defect (e.g. « Carreaux cassés = Oui »),
 * and cancel it when the box becomes good again — so it reaches the right trade without double entry.
 */
export async function syncAutoDefects(q: Q, who: Who, room: Room, values: SurveyValues) {
  for (const rule of AUTO_DEFECTS) {
    const v = values[rule.key];
    const [existing] = await q.select().from(defects).where(and(eq(defects.roomId, room.id), eq(defects.sourceKey, rule.key), eq(defects.status, 'ouvert')));
    const wanted = v !== undefined && rule.when(v);
    const title = wanted ? rule.title(v) : null;
    if (wanted && existing && existing.title === title) continue;
    if (existing) {
      await q.update(defects).set({ status: 'annule', statusReason: 'Corrigé dans le relevé', updatedAt: new Date() }).where(eq(defects.id, existing.id));
      await log(q, who, 'status', 'defect', existing.id, { status: 'ouvert' }, { status: 'annule', reason: 'Corrigé dans le relevé' });
    }
    if (!wanted) continue;
    const category = typeof rule.category === 'function' ? rule.category(values) : rule.category;
    const ref = await nextDefectRef(q, room);
    await q.insert(defects).values({ ref, projectId: room.projectId, roomId: room.id, categoryCode: category, tradeCode: CATEGORY_TRADE[category],
      title: title!, priority: 'moyenne', identifiedBy: who.user!.id, sourceKey: rule.key });
    await log(q, who, 'defect_add', 'room', room.id, null, { ref, title, category, source: 'releve' });
  }
}
