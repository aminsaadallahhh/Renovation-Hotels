import 'server-only';
import { and, desc, eq, isNull, max } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import type { SurveyValues } from '@/domain/survey';
import { canSeeRoom, hasPerm, type Ctx } from '@/server/context';
import { activityLogs, blocks, floors, roomInspections, roomTypes, rooms, users, type Project } from '@/server/db/schema';
import { listDefects, reservesOf, ROOM_ORDER, scopeWhere } from '@/server/rooms';
import { defects } from '@/server/db/schema';

export async function roomSheetData(ctx: Ctx & { project: Project }, id: string) {
  const { db, user } = ctx;
  const at = Date.now(); // before any reading: see EntryState
  const [room] = await db.select().from(rooms).where(eq(rooms.id, id));
  if (!room || room.archivedAt || !canSeeRoom(ctx, room)) notFound();
  const [floor] = await db.select({ id: floors.id, name: floors.name, level: floors.level }).from(floors).where(eq(floors.id, room.floorId));
  const [block] = room.blockCode ? await db.select({ label: blocks.label, phase: blocks.phase }).from(blocks).where(eq(blocks.code, room.blockCode)) : [];
  const [type] = await db.select({ label: roomTypes.label, surface: roomTypes.surface }).from(roomTypes).where(and(eq(roomTypes.code, room.type), eq(roomTypes.projectId, room.projectId)));
  const inspections = user.role === 'client' ? [] : await db.select({ id: roomInspections.id, kind: roomInspections.kind, result: roomInspections.result, notes: roomInspections.notes,
    createdAt: roomInspections.createdAt, inspector: users.name }).from(roomInspections).innerJoin(users, eq(users.id, roomInspections.inspectorId))
    .where(eq(roomInspections.roomId, room.id)).orderBy(desc(roomInspections.createdAt));
  const history = user.role !== 'admin' ? [] : await db.select({ action: activityLogs.action, createdAt: activityLogs.createdAt, before: activityLogs.before, after: activityLogs.after, actor: users.name })
    .from(activityLogs).leftJoin(users, eq(users.id, activityLogs.actorId))
    .where(and(eq(activityLogs.objectType, 'room'), eq(activityLogs.objectId, room.id))).orderBy(desc(activityLogs.createdAt)).limit(50);
  const defectList = await listDefects(db, eq(defects.roomId, room.id), 'room');
  // Neighbouring rooms (same order as the grid) for « previous / next room ».
  const order = await db.select({ id: rooms.id, number: rooms.number }).from(rooms).innerJoin(floors, eq(floors.id, rooms.floorId))
    .where(and(eq(rooms.projectId, room.projectId), isNull(rooms.archivedAt), scopeWhere(ctx))).orderBy(...ROOM_ORDER);
  const i = order.findIndex((r) => r.id === room.id);
  const [{ maxLot }] = await db.select({ maxLot: max(rooms.lot) }).from(rooms).where(and(eq(rooms.projectId, room.projectId), isNull(rooms.archivedAt)));
  const [livreeBy] = room.livreeBy ? await db.select({ name: users.name }).from(users).where(eq(users.id, room.livreeBy)) : [];
  const types = await db.select({ code: roomTypes.code, label: roomTypes.label, active: roomTypes.active }).from(roomTypes)
    .where(eq(roomTypes.projectId, room.projectId)).orderBy(roomTypes.sort);
  return {
    at,
    room: { ...room, notes: user.role === 'client' ? null : room.notes, blockLabel: block?.label ?? null, phase: block?.phase ?? null,
      typeLabel: type?.label ?? room.type, surface: type?.surface ?? null },
    survey: (room.survey || {}) as SurveyValues,
    floor, inspections, history, defects: defectList,
    prev: order[i - 1] || null, next: order[i + 1] || null,
    reasons: room.livreeAt ? [] : await reservesOf(db, room),
    maxLot: maxLot || 0,
    livreeByName: livreeBy?.name ?? null,
    types: types.filter((x) => x.active || x.code === room.type),
    can: {
      manage: hasPerm(ctx, 'manage_structure') && !room.livreeAt, edit: hasPerm(ctx, 'edit_rooms') && !room.livreeAt,
      inspect: hasPerm(ctx, 'inspect_room') && !room.livreeAt, deliver: hasPerm(ctx, 'verify_work'), reopen: hasPerm(ctx, 'manage_project'),
      entry: hasPerm(ctx, 'manage_defects') && !room.livreeAt, verify: hasPerm(ctx, 'verify_work'), editLot: hasPerm(ctx, 'edit_rooms'),
      audit: hasPerm(ctx, 'view_audit'), reports: hasPerm(ctx, 'view_reports'),
    },
  };
}
export type RoomSheetData = Awaited<ReturnType<typeof roomSheetData>>;
