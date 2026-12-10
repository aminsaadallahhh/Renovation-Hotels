'use server';
import { and, eq } from 'drizzle-orm';
import { LOTS } from '@/features/client/queries';
import { act } from '@/server/action';
import { log } from '@/server/audit';
import { actionCtx } from '@/server/context';
import { lotSchedule } from '@/server/db/schema';
import { bad } from '@/server/errors';

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s: unknown): s is string => typeof s === 'string' && ISO.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** Sets (or, with no dates, removes) the planned dates of one lot for one phase. */
export async function saveLotDatesAction(input: { phase: number; code: string; start: string | null; end: string | null }) {
  return act(async () => {
    const ctx = await actionCtx('manage_planning');
    const phase = input.phase === 2 ? 2 : input.phase === 1 ? 1 : null;
    if (!phase) throw bad('Phase : 1 ou 2');
    if (!LOTS.some(([c]) => c === input.code)) throw bad('Lot inconnu');
    const where = and(eq(lotSchedule.projectId, ctx.project.id), eq(lotSchedule.phase, phase), eq(lotSchedule.categoryCode, input.code));
    const [old] = await ctx.db.select().from(lotSchedule).where(where);
    if (!input.start && !input.end) {
      if (old) {
        await ctx.db.delete(lotSchedule).where(eq(lotSchedule.id, old.id));
        await log(ctx.db, ctx, 'delete', 'lot_schedule', old.id, { phase, lot: input.code, start: old.startDate, end: old.endDate }, null);
      }
      return true;
    }
    if (!validDate(input.start) || !validDate(input.end)) throw bad('Indiquez une date de début et une date de fin');
    if (input.end < input.start) throw bad('La date de fin est avant la date de début');
    const after = { phase, lot: input.code, start: input.start, end: input.end };
    if (old) {
      await ctx.db.update(lotSchedule).set({ startDate: input.start, endDate: input.end, updatedBy: ctx.user.id, updatedAt: new Date() }).where(eq(lotSchedule.id, old.id));
      await log(ctx.db, ctx, 'update', 'lot_schedule', old.id, { start: old.startDate, end: old.endDate }, after);
    } else {
      const id = crypto.randomUUID();
      await ctx.db.insert(lotSchedule).values({ id, projectId: ctx.project.id, phase, categoryCode: input.code, startDate: input.start, endDate: input.end, updatedBy: ctx.user.id });
      await log(ctx.db, ctx, 'create', 'lot_schedule', id, null, after);
    }
    return true;
  });
}
