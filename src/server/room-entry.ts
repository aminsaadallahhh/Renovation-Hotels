import 'server-only';
import { and, eq } from 'drizzle-orm';
import { DEFECT_TEMPLATES } from '@/domain/catalog';
import { VUE_OPTIONS } from '@/domain/labels';
import type { EntryChanges, EntryState } from '@/domain/room-entry';
import { cleanSurvey, FIELDS, SurveyError, type SurveyValues } from '@/domain/survey';
import { req } from '@/server/action';
import { log } from '@/server/audit';
import { assertRoom, type Ctx } from '@/server/context';
import type { Q } from '@/server/db';
import { defectCategories, defects, rooms, type Room } from '@/server/db/schema';
import { syncAutoDefects } from '@/server/defects';
import { bad } from '@/server/errors';
import { getRoom, listDefects, markInspected, nextDefectRef, roomTypesOf, typeCode } from '@/server/rooms';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const clean = (v: Record<string, unknown>, fill: boolean): SurveyValues => {
  try { return cleanSurvey(v, { fill }); } catch (e) { if (e instanceof SurveyError) throw bad(e.message); throw e; }
};

/**
 * Saves what was touched on a room sheet: only the changed boxes, so two people (or a late retry) never overwrite
 * each other's other boxes. Safe to receive twice: the phone re-sends when it got no answer.
 */
export async function saveRoomEntry(ctx: Ctx, roomId: string, changes: EntryChanges): Promise<EntryState> {
  const survey = changes.survey ?? {}, ident = changes.ident ?? {}, adds = changes.adds ?? [];
  if (adds.length > 100) throw bad('Trop de défauts à la fois');
  const seen = await getRoom(ctx.db, roomId);
  assertRoom(ctx, seen, 'manage_defects');
  if (Object.keys(ident).length) assertRoom(ctx, seen, 'edit_rooms');
  const keys = FIELDS.map((f) => f.key).filter((k) => k in survey);
  clean(survey, false);

  const next: Partial<Pick<Room, 'type' | 'vue' | 'pmr'>> = {};
  if (ident.type !== undefined) {
    const c = typeCode(await roomTypesOf(ctx.db, seen.projectId), ident.type);
    if (!c) throw bad('Type : choisissez un type de la liste');
    next.type = c;
  }
  if (ident.vue !== undefined) {
    if (ident.vue && !(VUE_OPTIONS as readonly string[]).includes(ident.vue)) throw bad('Vue : choisissez dans la liste');
    next.vue = ident.vue || null;
  }
  if (ident.pmr !== undefined) next.pmr = !!ident.pmr;

  await ctx.db.transaction(async (tx) => {
    // The room row is locked: simultaneous saves take turns, each one starting from the values of the previous one.
    const [room] = await tx.select().from(rooms).where(eq(rooms.id, seen.id)).for('update');
    assertRoom(ctx, room, 'manage_defects');
    if (keys.length) {
      const before = (room.survey || {}) as SurveyValues;
      const merged = clean({ ...before, ...Object.fromEntries(keys.map((k) => [k, survey[k]])) }, true);
      const changed = Object.fromEntries(FIELDS.map((f) => f.key).filter((k) => String(before[k] ?? '') !== String(merged[k] ?? '')).map((k) => [k, merged[k] ?? null]));
      if (Object.keys(changed).length) {
        const t = new Date();
        await tx.update(rooms).set({ survey: merged, surveyUpdatedAt: t, updatedAt: t }).where(eq(rooms.id, room.id));
        await log(tx, ctx, 'survey', 'room', room.id, null, { changed: Object.keys(changed).length, fields: changed });
        await syncAutoDefects(tx, ctx, room, merged);
      }
    }
    const diff = (Object.keys(next) as (keyof typeof next)[]).filter((k) => next[k] !== room[k]);
    if (diff.length) {
      const after = Object.fromEntries(diff.map((k) => [k, next[k]]));
      await tx.update(rooms).set({ ...after, updatedAt: new Date() }).where(eq(rooms.id, room.id));
      await log(tx, ctx, 'update', 'room', room.id, Object.fromEntries(diff.map((k) => [k, room[k]])), after);
    }
    for (const a of adds) await addDefect(tx, ctx, room, a);
    if (keys.length || adds.length) await markInspected(tx, ctx, room);
  });

  const at = Date.now(); // taken before reading: anything newer than this answer has a later time
  const [room, list] = await Promise.all([getRoom(ctx.db, seen.id), listDefects(ctx.db, eq(defects.roomId, seen.id), 'room')]);
  return { at, survey: (room!.survey || {}) as SurveyValues, ident: { type: room!.type, vue: room!.vue, pmr: room!.pmr }, defects: list };
}

async function addDefect(tx: Q, ctx: Ctx, room: Room, a: { id: string; category: string; title: string }) {
  if (!UUID.test(String(a?.id))) throw bad('Défaut : identifiant invalide');
  const title = req(a.title, { max: 160, field: 'Titre' });
  const [cat] = await tx.select().from(defectCategories).where(eq(defectCategories.code, String(a.category || '')));
  if (!cat) throw bad('Catégorie : choisissez une catégorie');
  // Already received (the answer was lost and the phone sent it again).
  const [same] = await tx.select({ id: defects.id }).from(defects).where(eq(defects.id, a.id));
  if (same) return;
  // Same ready-made problem already open in this room (added from another phone).
  if ((DEFECT_TEMPLATES[cat.code] || []).includes(title)) {
    const [dup] = await tx.select({ id: defects.id }).from(defects)
      .where(and(eq(defects.roomId, room.id), eq(defects.categoryCode, cat.code), eq(defects.title, title), eq(defects.status, 'ouvert')));
    if (dup) return;
  }
  const ref = await nextDefectRef(tx, room);
  const d = { categoryCode: cat.code, tradeCode: cat.defaultTrade || 'polyvalent', title, description: null, priority: 'moyenne' };
  await tx.insert(defects).values({ id: a.id, ref, projectId: room.projectId, roomId: room.id, ...d, identifiedBy: ctx.user.id });
  await log(tx, ctx, 'create', 'defect', a.id, null, { ref, ...d, room_number: room.number });
  await log(tx, ctx, 'defect_add', 'room', room.id, null, { ref, title, category: cat.code });
}
