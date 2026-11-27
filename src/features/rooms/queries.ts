import 'server-only';
import { and, asc, count, eq, isNull, max, sql } from 'drizzle-orm';
import type { Ctx } from '@/server/context';
import { blocks, defects, floors, lotClosures, roomInspections, roomTypes, rooms, users, type Project } from '@/server/db/schema';
import { blocksOf, ROOM_ORDER, roomTypesOf, scopeWhere } from '@/server/rooms';

type PCtx = Ctx & { project: Project };

/** Floors of the hotel with room counts, limited to the user's zone. */
export async function listFloors(ctx: PCtx) {
  const rows = await ctx.db.select({
    id: floors.id, name: floors.name, level: floors.level,
    rooms: sql<number>`count(${rooms.id})::int`,
    inspected: sql<number>`count(${rooms.id}) FILTER (WHERE ${rooms.status} <> 'non_inspectee')::int`,
  }).from(floors).leftJoin(rooms, and(eq(rooms.floorId, floors.id), isNull(rooms.archivedAt)))
    .where(and(eq(floors.projectId, ctx.project.id), isNull(floors.archivedAt)))
    .groupBy(floors.id).orderBy(asc(floors.level));
  return rows.filter((f) => ctx.scope === null || ctx.scope.includes(f.id));
}
export type FloorRow = Awaited<ReturnType<typeof listFloors>>[number];

/** All visible rooms of the hotel, for the grid / list. */
export async function listRooms(ctx: PCtx) {
  const lastInspection = ctx.db.select({ roomId: roomInspections.roomId, last: max(roomInspections.createdAt).as('last') })
    .from(roomInspections).groupBy(roomInspections.roomId).as('li');
  const openDefects = ctx.db.select({ roomId: defects.roomId, n: count().as('n') }).from(defects)
    .where(eq(defects.status, 'ouvert')).groupBy(defects.roomId).as('od');
  return ctx.db.select({
    id: rooms.id, number: rooms.number, type: rooms.type, priority: rooms.priority, status: rooms.status, clientVisible: rooms.clientVisible,
    floorId: rooms.floorId, floorName: floors.name, level: floors.level, lot: rooms.lot, livreeAt: rooms.livreeAt,
    blockCode: rooms.blockCode, blockLabel: blocks.label, phase: blocks.phase, typeLabel: roomTypes.label, surface: roomTypes.surface,
    surveyed: sql<boolean>`${rooms.survey} IS NOT NULL`, lastInspection: lastInspection.last, openDefects: sql<number>`coalesce(${openDefects.n}, 0)::int`,
  }).from(rooms)
    .innerJoin(floors, eq(floors.id, rooms.floorId))
    .leftJoin(blocks, eq(blocks.code, rooms.blockCode))
    .leftJoin(roomTypes, and(eq(roomTypes.code, rooms.type), eq(roomTypes.projectId, rooms.projectId)))
    .leftJoin(lastInspection, eq(lastInspection.roomId, rooms.id))
    .leftJoin(openDefects, eq(openDefects.roomId, rooms.id))
    .where(and(eq(rooms.projectId, ctx.project.id), isNull(rooms.archivedAt), scopeWhere(ctx)))
    .orderBy(...ROOM_ORDER);
}
export type RoomRow = Awaited<ReturnType<typeof listRooms>>[number];

/** Lists of the current hotel (types with surface, blocks with phase). */
export async function hotelLists(ctx: PCtx) {
  const [types, blockList] = await Promise.all([roomTypesOf(ctx.db, ctx.project.id), blocksOf(ctx.db, ctx.project.id)]);
  return { types, blocks: blockList };
}
export type HotelLists = Awaited<ReturnType<typeof hotelLists>>;

export async function lotsSummary(ctx: PCtx) {
  const rows = await ctx.db.select({ lot: rooms.lot, total: count(), delivered: sql<number>`count(${rooms.livreeAt})::int` }).from(rooms)
    .where(and(eq(rooms.projectId, ctx.project.id), isNull(rooms.archivedAt))).groupBy(rooms.lot).orderBy(sql`${rooms.lot} IS NULL`, rooms.lot);
  const closures = await ctx.db.select({ lot: lotClosures.lot, closedAt: lotClosures.closedAt, delivered: lotClosures.delivered, reserves: lotClosures.reserves, moved: lotClosures.moved, closedBy: users.name })
    .from(lotClosures).leftJoin(users, eq(users.id, lotClosures.closedBy)).where(eq(lotClosures.projectId, ctx.project.id)).orderBy(lotClosures.closedAt);
  return {
    current: ctx.project.currentLot,
    lots: rows.filter((r) => r.lot != null).map((r) => ({ lot: r.lot as number, total: r.total, delivered: r.delivered, closed: closures.some((c) => c.lot === r.lot) })),
    unassigned: rows.find((r) => r.lot == null)?.total ?? 0,
    closures,
  };
}
export type LotsSummary = Awaited<ReturnType<typeof lotsSummary>>;
