import 'server-only';
import { and, count, desc, eq, gte, isNotNull, isNull, notInArray, sql } from 'drizzle-orm';
import { ROOM_STATUSES } from '@/domain/labels';
import { localDay } from '@/lib/utils';
import { hasPerm, type Ctx } from '@/server/context';
import { activityLogs, defects, floors, roomInspections, rooms, trades, users, type Project } from '@/server/db/schema';

/** Filter on work phases: actif = not finished, livree, none = no phase, all, or a phase number. */
export function lotFilter(q: string | undefined) {
  const v = String(q ?? '');
  if (!v || v === 'all') return () => true;
  if (v === 'actif') return (r: { livreeAt: Date | null }) => !r.livreeAt;
  if (v === 'livree') return (r: { livreeAt: Date | null }) => !!r.livreeAt;
  if (v === 'none') return (r: { lot: number | null }) => r.lot == null;
  const n = parseInt(v, 10);
  return (r: { lot: number | null }) => r.lot === n;
}

export async function dashboardData(ctx: Ctx & { project: Project }, lotQ: string) {
  const { db, user, project: p } = ctx;
  const scope = user.role === 'client' ? null : ctx.scope;
  const inScope = (floorId: string) => scope === null || scope.includes(floorId);
  const inLot = lotFilter(lotQ) as (r: { livreeAt: Date | null; lot: number | null }) => boolean;

  const all = await db.select({ id: rooms.id, status: rooms.status, priority: rooms.priority, floorId: rooms.floorId, floorName: floors.name, level: floors.level, lot: rooms.lot, livreeAt: rooms.livreeAt, pasOuverte: rooms.pasOuverte })
    .from(rooms).innerJoin(floors, eq(floors.id, rooms.floorId)).where(and(eq(rooms.projectId, p.id), isNull(rooms.archivedAt)));
  const list = all.filter((r) => inScope(r.floorId) && inLot(r));
  const byStatus: Record<string, number> = Object.fromEntries(ROOM_STATUSES.map((s) => [s, 0]));
  const byFloor = new Map<string, { id: string; name: string; level: number; total: number; inspected: number }>();
  // Rooms we could not get into (« Pas pu ouvrir ») were never inspected: counted apart, never as « Inspectée ».
  let closed = 0;
  for (const r of list) {
    const f = byFloor.get(r.floorId) || { id: r.floorId, name: r.floorName, level: r.level, total: 0, inspected: 0 };
    f.total++;
    if (r.pasOuverte) closed++;
    else {
      byStatus[r.status] = (byStatus[r.status] || 0) + 1;
      if (r.status !== 'non_inspectee') f.inspected++;
    }
    byFloor.set(r.floorId, f);
  }

  // Inspections of the last 7 days, per calendar day in Tunisia time (not UTC).
  const days: string[] = [];
  for (let i = 6; i >= 0; i--) days.push(localDay(Date.now() - i * 864e5));
  // Midnight Tunisia time (UTC+1 all year, no daylight saving) of the first day of the chart.
  const since = new Date(`${days[0]}T00:00:00+01:00`);
  const weekly: Record<string, number> = Object.fromEntries(days.map((d) => [d, 0]));
  if (user.role !== 'client') {
    const visible = new Set(all.filter((r) => inScope(r.floorId)).map((r) => r.id));
    const insp = await db.select({ roomId: roomInspections.roomId, createdAt: roomInspections.createdAt }).from(roomInspections)
      .innerJoin(rooms, eq(rooms.id, roomInspections.roomId)).where(and(eq(rooms.projectId, p.id), gte(roomInspections.createdAt, since)));
    for (const i of insp) {
      const d = localDay(i.createdAt);
      if (visible.has(i.roomId) && weekly[d] !== undefined) weekly[d]++;
    }
  }

  // Recent activity: administrator only.
  let recent: { action: string; objectType: string; objectId: string | null; actor: string | null; createdAt: Date; roomNumber: string | null; detail: Record<string, unknown> | null }[] = [];
  let activityWeek = 0;
  if (user.role === 'admin') {
    const rows = await db.select({
      action: activityLogs.action, objectType: activityLogs.objectType, objectId: activityLogs.objectId, after: activityLogs.after,
      before: activityLogs.before, createdAt: activityLogs.createdAt, actor: users.name, roomNumber: rooms.number,
    }).from(activityLogs).leftJoin(users, eq(users.id, activityLogs.actorId))
      .leftJoin(rooms, and(eq(activityLogs.objectType, 'room'), eq(rooms.id, activityLogs.objectId)))
      .where(and(eq(activityLogs.projectId, p.id), notInArray(activityLogs.action, ['login']), gte(activityLogs.createdAt, since)))
      .orderBy(desc(activityLogs.createdAt)).limit(2000);
    const mine = rows
      .filter((a) => !(a.objectType === 'defect' && a.action === 'create'))
      .filter((a, _i, arr) => !(a.action === 'status' && arr.some((b) => b.action === 'inspect' && b.objectId === a.objectId && +b.createdAt === +a.createdAt)));
    activityWeek = mine.length;
    recent = mine.slice(0, 8).map((a) => ({ action: a.action, objectType: a.objectType, objectId: a.objectId, actor: a.actor, createdAt: a.createdAt,
      roomNumber: a.roomNumber, detail: (a.after ?? a.before ?? null) as Record<string, unknown> | null }));
  }

  // Time elapsed on the site, to compare with progress.
  let schedule: { elapsedPct: number; daysLeft: number } | null = null;
  if (p.startDate && p.endDate && p.endDate > p.startDate) {
    const start = Date.parse(p.startDate), end = Date.parse(p.endDate);
    schedule = { elapsedPct: Math.max(0, Math.min(100, Math.round(((Date.now() - start) / (end - start)) * 100))), daysLeft: Math.ceil((end - Date.now()) / 864e5) };
  }

  let defectStats: { total: number; open: number; resolved: number; critical: number; byTrade: { code: string; label: string; open: number }[] } | null = null;
  if (hasPerm(ctx, 'view_reports')) {
    const ds = (await db.select({ status: defects.status, priority: defects.priority, tradeCode: defects.tradeCode, tradeLabel: trades.labelFr, floorId: rooms.floorId, lot: rooms.lot, livreeAt: rooms.livreeAt })
      .from(defects).innerJoin(rooms, eq(rooms.id, defects.roomId)).innerJoin(trades, eq(trades.code, defects.tradeCode))
      .where(and(eq(defects.projectId, p.id), isNull(rooms.archivedAt)))).filter((d) => inScope(d.floorId) && inLot(d));
    const open = ds.filter((d) => d.status === 'ouvert');
    const byTrade: Record<string, { code: string; label: string; open: number }> = {};
    for (const d of open) { byTrade[d.tradeCode] ??= { code: d.tradeCode, label: d.tradeLabel, open: 0 }; byTrade[d.tradeCode].open++; }
    defectStats = { total: ds.length, open: open.length, resolved: ds.filter((d) => d.status === 'resolu').length,
      critical: open.filter((d) => d.priority === 'critique').length, byTrade: Object.values(byTrade).sort((a, b) => b.open - a.open) };
  }

  const [{ delivered }] = await db.select({ delivered: count() }).from(rooms).where(and(eq(rooms.projectId, p.id), isNull(rooms.archivedAt), isNotNull(rooms.livreeAt)));
  const phases = await db.select({ lot: rooms.lot, total: count(), finished: sql<number>`count(${rooms.livreeAt})::int` }).from(rooms)
    .where(and(eq(rooms.projectId, p.id), isNull(rooms.archivedAt), isNotNull(rooms.lot))).groupBy(rooms.lot).orderBy(rooms.lot);
  const [{ empty }] = await db.select({ empty: count() }).from(floors).where(and(eq(floors.projectId, p.id), isNull(floors.archivedAt),
    sql`NOT EXISTS (SELECT 1 FROM rooms r WHERE r.floor_id = ${floors.id} AND r.archived_at IS NULL)`));

  return {
    defects: defectStats,
    lots: { current: p.currentLot, delivered, phases },
    weekly: days.map((d) => ({ date: d, inspections: weekly[d] })),
    recent, activityWeek, schedule,
    rooms: {
      total: list.length, inspected: list.length - byStatus.non_inspectee - closed, notInspected: byStatus.non_inspectee, closed,
      underRenovation: byStatus.en_renovation, completed: byStatus.prete_remise, byStatus,
      critical: list.filter((r) => r.priority === 'critique').length,
    },
    floors: [...byFloor.values()].sort((a, b) => a.level - b.level),
    floorsWithoutRooms: user.role === 'client' ? 0 : empty,
  };
}
