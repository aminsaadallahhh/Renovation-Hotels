import 'server-only';
import { eq } from 'drizzle-orm';
import { LOTS, clientPortal, lotSummary } from '@/features/client/queries';
import type { Ctx } from '@/server/context';
import { lotSchedule, type Project } from '@/server/db/schema';
import type { GanttRow } from './gantt';

/**
 * One row per lot and phase: planned dates (if any) and the real progress of that lot in that phase
 * (same figures as the client portal: counts only, nothing internal).
 */
export async function planning(ctx: Ctx & { project: Project }): Promise<{ rows: GanttRow[]; deadline: string | null }> {
  const [rows, portal] = await Promise.all([
    ctx.db.select().from(lotSchedule).where(eq(lotSchedule.projectId, ctx.project.id)),
    clientPortal(ctx),
  ]);
  const dates = new Map(rows.map((r) => [`${r.phase}:${r.categoryCode}`, r]));
  const out: GanttRow[] = [];
  for (const phase of [1, 2] as const) {
    const pct = new Map(lotSummary(portal.rooms.filter((r) => r.phase === phase)).map((l) => [l.code, l.pct]));
    for (const [code, label] of LOTS) {
      const d = dates.get(`${phase}:${code}`);
      out.push({ phase, code, label, start: d?.startDate ?? null, end: d?.endDate ?? null, pct: pct.get(code) ?? null });
    }
  }
  // Final deadline of the works = the project's planned end date (Paramètres → Date de fin prévue).
  return { rows: out, deadline: ctx.project.endDate ?? null };
}
