import 'server-only';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import { canSeeRoom, hasPerm, type Ctx } from '@/server/context';
import { floorPlans, floors, rooms, type Project } from '@/server/db/schema';
import type { ViewPlan } from './plan-svg';

/** Plans of the current hotel; zones carry the linked room's number and status (if visible). */
export async function listPlans(ctx: Ctx & { project: Project }, id?: string): Promise<ViewPlan[]> {
  const edit = hasPerm(ctx, 'manage_structure') || hasPerm(ctx, 'number_plans');
  const plans = await ctx.db.select({ plan: floorPlans, floorName: floors.name, floorArchived: floors.archivedAt }).from(floorPlans)
    .leftJoin(floors, eq(floors.id, floorPlans.floorId))
    .where(id ? eq(floorPlans.id, id) : eq(floorPlans.projectId, ctx.project.id))
    .orderBy(sql`coalesce(${floors.level}, 999)`, asc(floorPlans.planKey));
  const roomIds = [...new Set(plans.flatMap((p) => p.plan.zones.map((z) => z.room_id).filter(Boolean) as string[]))];
  const linked = roomIds.length ? await ctx.db.select().from(rooms).where(inArray(rooms.id, roomIds)) : [];
  const byId = new Map(linked.map((r) => [r.id, r]));
  return plans.filter((p) => p.plan.projectId === ctx.project.id).map(({ plan, floorName, floorArchived }) => ({
    id: plan.id, label: plan.label, floorId: floorArchived ? null : plan.floorId, floorName: floorArchived ? null : floorName,
    width: plan.width, height: plan.height, bgFileId: plan.bgFileId,
    zones: plan.zones.map((z) => {
      const room = z.room_id ? byId.get(z.room_id) : undefined;
      const visible = !!room && !room.archivedAt && (edit || canSeeRoom(ctx, room));
      return { id: z.id, polys: z.polys, c: z.c, lp: z.lp ?? null, typo: z.typo ?? null, number: visible ? room!.number : edit ? z.number : null,
        room_id: visible ? room!.id : null, status: visible ? room!.status : null, closed: visible && room!.pasOuverte };
    }),
  }));
}
