'use server';
import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import { floorName } from '@/domain/labels';
import { act, str } from '@/server/action';
import { log } from '@/server/audit';
import { actionCtx } from '@/server/context';
import type { Q } from '@/server/db';
import { buildings, floors, rooms } from '@/server/db/schema';
import { AppError, bad } from '@/server/errors';

function validateFloor(body: { level: number | string; name?: string }) {
  const level = Number(body.level);
  if (!Number.isInteger(level) || level < -10 || level > 200) throw bad('Niveau : nombre entier entre -10 et 200');
  return { name: str(body.name, { max: 60, field: 'Nom' }) || floorName(level), level };
}

async function defaultBuilding(q: Q, projectId: string) {
  const [b] = await q.select().from(buildings).where(eq(buildings.projectId, projectId)).orderBy(asc(buildings.sort), asc(buildings.createdAt)).limit(1);
  return b;
}

export async function createFloorAction(input: { level: number | string; name?: string }) {
  return act(async () => {
    const ctx = await actionCtx('manage_structure');
    const f = validateFloor(input);
    const b = await defaultBuilding(ctx.db, ctx.project.id);
    const [dup] = await ctx.db.select({ id: floors.id }).from(floors).where(and(eq(floors.buildingId, b.id), eq(floors.level, f.level), isNull(floors.archivedAt)));
    if (dup) throw bad(`Le niveau ${f.level} existe déjà`);
    const id = crypto.randomUUID();
    await ctx.db.insert(floors).values({ id, projectId: ctx.project.id, buildingId: b.id, ...f, createdBy: ctx.user.id });
    await log(ctx.db, ctx, 'create', 'floor', id, null, f);
    return { id };
  });
}

export async function updateFloorAction(id: string, input: { level: number | string; name?: string }) {
  return act(async () => {
    const ctx = await actionCtx('manage_structure');
    const [old] = await ctx.db.select().from(floors).where(and(eq(floors.id, id), eq(floors.projectId, ctx.project.id), isNull(floors.archivedAt)));
    if (!old) throw new AppError(404, 'Étage introuvable');
    const f = validateFloor(input);
    const [dup] = await ctx.db.select({ id: floors.id }).from(floors)
      .where(and(eq(floors.buildingId, old.buildingId), eq(floors.level, f.level), ne(floors.id, old.id), isNull(floors.archivedAt)));
    if (dup) throw bad(`Le niveau ${f.level} existe déjà`);
    await ctx.db.update(floors).set({ ...f, updatedAt: new Date() }).where(eq(floors.id, old.id));
    await log(ctx.db, ctx, 'update', 'floor', old.id, { name: old.name, level: old.level }, f);
    return { id: old.id };
  });
}

/** A floor with rooms is deleted only with the explicit confirmation of the screen (withRooms). */
export async function deleteFloorAction(id: string, withRooms: boolean) {
  return act(async () => {
    const ctx = await actionCtx('manage_structure');
    const [old] = await ctx.db.select().from(floors).where(and(eq(floors.id, id), eq(floors.projectId, ctx.project.id), isNull(floors.archivedAt)));
    if (!old) throw new AppError(404, 'Étage introuvable');
    const list = await ctx.db.select({ id: rooms.id, number: rooms.number }).from(rooms).where(and(eq(rooms.floorId, old.id), isNull(rooms.archivedAt)));
    if (list.length && !withRooms) throw new AppError(409, `Cet étage contient ${list.length} chambre(s)`, { rooms: list.length });
    return ctx.db.transaction(async (tx) => {
      const t = new Date();
      for (const r of list) {
        await tx.update(rooms).set({ archivedAt: t, updatedAt: t }).where(eq(rooms.id, r.id));
        await log(tx, ctx, 'archive', 'room', r.id, { number: r.number, reason: 'étage supprimé' });
      }
      await tx.update(floors).set({ archivedAt: t, updatedAt: t }).where(eq(floors.id, old.id));
      await log(tx, ctx, 'archive', 'floor', old.id, { name: old.name, level: old.level, rooms: list.length });
      return { rooms: list.length };
    });
  });
}
