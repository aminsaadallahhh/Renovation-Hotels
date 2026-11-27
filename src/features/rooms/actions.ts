'use server';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { INSPECTION_KINDS, INSPECTION_RESULTS, PRIORITIES, validRoomNumber, VUE_OPTIONS } from '@/domain/labels';
import { normNumber } from '@/domain/hebergement';
import { cleanSurvey, COPYABLE, type SurveyValues } from '@/domain/survey';
import { act, oneOf, req, str } from '@/server/action';
import { log } from '@/server/audit';
import { actionCtx, assertRoom, canSeeRoom, type Ctx } from '@/server/context';
import type { Q } from '@/server/db';
import { defects, floors, roomInspections, roomMarks, rooms, type Project, type Room } from '@/server/db/schema';
import { AppError, bad } from '@/server/errors';
import { blockCode, blocksOf, getRoom, lotNumber, markInspected, reservesOf, roomTypesOf, typeCode } from '@/server/rooms';

type RoomInput = {
  number: string; floor_id: string; type?: string; block_code?: string; priority?: string; notes?: string;
  client_visible?: boolean; vue?: string; pmr?: boolean;
};

async function validateRoom(q: Q, projectId: string, body: RoomInput) {
  const number = req(body.number, { max: 20, field: 'Numéro' });
  if (!validRoomNumber(number)) throw bad('Numéro : lettres, chiffres, tirets uniquement');
  const [floor] = await q.select().from(floors).where(and(eq(floors.id, body.floor_id || ''), eq(floors.projectId, projectId), isNull(floors.archivedAt)));
  if (!floor) throw bad('Étage : choisissez un étage existant');
  const type = typeCode(await roomTypesOf(q, projectId), body.type);
  if (!type) throw bad('Type : choisissez un type de la liste');
  const block = blockCode(await blocksOf(q, projectId), body.block_code);
  if (block === undefined) throw bad('Bloc : choisissez un bloc de la liste');
  const vue = str(body.vue, { max: 40, field: 'Vue' });
  if (vue && !(VUE_OPTIONS as readonly string[]).includes(vue)) throw bad('Vue : choisissez dans la liste');
  return {
    number, floorId: floor.id, type, blockCode: block,
    priority: oneOf(body.priority, PRIORITIES, 'Priorité', 'moyenne'),
    notes: str(body.notes, { max: 2000, field: 'Notes' }),
    clientVisible: !!body.client_visible, vue: vue || null, pmr: !!body.pmr,
  };
}

async function numberTaken(q: Q, projectId: string, number: string, exceptId?: string) {
  const [r] = await q.select({ id: rooms.id }).from(rooms)
    .where(and(eq(rooms.projectId, projectId), eq(rooms.number, number), isNull(rooms.archivedAt), exceptId ? ne(rooms.id, exceptId) : undefined));
  return !!r;
}

export async function createRoomAction(input: RoomInput) {
  return act(async () => {
    const ctx = await actionCtx('manage_structure');
    const r = await validateRoom(ctx.db, ctx.project.id, input);
    if (await numberTaken(ctx.db, ctx.project.id, r.number)) throw bad(`La chambre ${r.number} existe déjà`);
    const id = crypto.randomUUID();
    await ctx.db.insert(rooms).values({ id, projectId: ctx.project.id, ...r, createdBy: ctx.user.id });
    await log(ctx.db, ctx, 'create', 'room', id, null, r);
    return { id };
  });
}

export async function updateRoomAction(id: string, input: RoomInput) {
  return act(async () => {
    const ctx = await actionCtx();
    const old = await getRoom(ctx.db, id);
    assertRoom(ctx, old, 'edit_rooms');
    const r = await validateRoom(ctx.db, old.projectId, input);
    if (await numberTaken(ctx.db, old.projectId, r.number, old.id)) throw bad(`La chambre ${r.number} existe déjà`);
    await ctx.db.update(rooms).set({ ...r, updatedAt: new Date() }).where(eq(rooms.id, old.id));
    const before = Object.fromEntries(Object.keys(r).map((k) => [k, old[k as keyof Room]]));
    await log(ctx.db, ctx, 'update', 'room', old.id, before, r);
    return { id: old.id };
  });
}

/** Type, view or PMR changed from the room sheet chips. */
export async function setRoomIdentityAction(id: string, patch: { type?: string; vue?: string | null; pmr?: boolean }) {
  return act(async () => {
    const ctx = await actionCtx();
    const old = await getRoom(ctx.db, id);
    assertRoom(ctx, old, 'edit_rooms');
    const next: Partial<Room> = {};
    if (patch.type !== undefined) {
      const c = typeCode(await roomTypesOf(ctx.db, old.projectId), patch.type);
      if (!c) throw bad('Type : choisissez un type de la liste');
      next.type = c;
    }
    if (patch.vue !== undefined) {
      if (patch.vue && !(VUE_OPTIONS as readonly string[]).includes(patch.vue)) throw bad('Vue : choisissez dans la liste');
      next.vue = patch.vue || null;
    }
    if (patch.pmr !== undefined) next.pmr = !!patch.pmr;
    await ctx.db.update(rooms).set({ ...next, updatedAt: new Date() }).where(eq(rooms.id, old.id));
    await log(ctx.db, ctx, 'update', 'room', old.id, Object.fromEntries(Object.keys(next).map((k) => [k, old[k as keyof Room]])), next);
    return true;
  }, { revalidate: false });
}

/** The room is archived, never erased: its history stays available. */
export async function deleteRoomAction(id: string) {
  return act(async () => {
    const ctx = await actionCtx('manage_structure');
    const old = await getRoom(ctx.db, id);
    if (!old || old.archivedAt || old.projectId !== ctx.project.id) throw new AppError(404, 'Chambre introuvable');
    await ctx.db.update(rooms).set({ archivedAt: new Date(), updatedAt: new Date() }).where(eq(rooms.id, old.id));
    await log(ctx.db, ctx, 'archive', 'room', old.id, { number: old.number });
    return true;
  });
}

export async function inspectRoomAction(id: string, input: { kind?: string; result: string; notes?: string }) {
  return act(async () => {
    const ctx = await actionCtx();
    const room = await getRoom(ctx.db, id);
    assertRoom(ctx, room, 'inspect_room');
    const kind = oneOf(input.kind, INSPECTION_KINDS, "Type d'inspection", room.status === 'non_inspectee' ? 'initiale' : 'suivi');
    const result = oneOf(input.result, INSPECTION_RESULTS, 'Résultat', null);
    if (!result) throw bad('Résultat : obligatoire');
    const notes = str(input.notes, { max: 4000, field: 'Observations' });
    await ctx.db.transaction(async (tx) => {
      await tx.insert(roomInspections).values({ roomId: room.id, kind, result, notes, inspectorId: ctx.user.id });
      await markInspected(tx, ctx, room);
      await log(tx, ctx, 'inspect', 'room', room.id, null, { kind, result, notes });
    });
    return true;
  });
}

// « Pas pu ouvrir » (red): shared, sent to the Google Sheet. « À revisiter » (black): personal.
export async function setMarkAction(id: string, kind: 'revisiter' | 'fermee' | null) {
  return act(async () => {
    const ctx = await actionCtx();
    const room = await getRoom(ctx.db, id);
    assertRoom(ctx, room, 'view_structure');
    if (kind && !['revisiter', 'fermee'].includes(kind)) throw bad('Repère inconnu');
    const closed = kind === 'fermee';
    if (closed !== room.pasOuverte) assertRoom(ctx, room, 'manage_defects');
    await ctx.db.transaction(async (tx) => {
      if (closed !== room.pasOuverte) {
        await tx.update(rooms).set({ pasOuverte: closed, updatedAt: new Date() }).where(eq(rooms.id, room.id));
        await log(tx, ctx, 'update', 'room', room.id, { pas_ouverte: room.pasOuverte }, { pas_ouverte: closed });
      }
      if (kind === 'revisiter') await tx.insert(roomMarks).values({ userId: ctx.user.id, roomId: room.id }).onConflictDoNothing();
      else await tx.delete(roomMarks).where(and(eq(roomMarks.userId, ctx.user.id), eq(roomMarks.roomId, room.id)));
    });
    return { kind, number: room.number };
  }, { revalidate: false });
}

export async function bulkUpdateAction(input: { ids: string[]; floor_id?: string; type?: string; block_code?: string; priority?: string; client_visible?: boolean | null }) {
  return act(async () => {
    const ctx = await actionCtx('manage_structure');
    const { db, project: p } = ctx;
    if (!Array.isArray(input.ids) || !input.ids.length) throw bad('Aucune chambre sélectionnée');
    if (input.ids.length > 2000) throw bad('2000 chambres maximum à la fois');
    const changes: Partial<Room> = {};
    if (input.floor_id) {
      const [f] = await db.select({ id: floors.id }).from(floors).where(and(eq(floors.id, input.floor_id), eq(floors.projectId, p.id), isNull(floors.archivedAt)));
      if (!f) throw bad('Étage : choisissez un étage existant');
      changes.floorId = f.id;
    }
    if (input.type) { const c = typeCode(await roomTypesOf(db, p.id), input.type); if (!c) throw bad('Type : choisissez un type de la liste'); changes.type = c; }
    if (input.block_code) { const c = blockCode(await blocksOf(db, p.id), input.block_code); if (!c) throw bad('Bloc : choisissez un bloc de la liste'); changes.blockCode = c; }
    if (input.priority) changes.priority = oneOf(input.priority, PRIORITIES, 'Priorité', 'moyenne');
    if (input.client_visible === true || input.client_visible === false) changes.clientVisible = input.client_visible;
    const keys = Object.keys(changes) as (keyof Room)[];
    if (!keys.length) throw bad('Choisissez au moins une modification');
    return db.transaction(async (tx) => {
      let updated = 0;
      for (const id of input.ids) {
        const old = await getRoom(tx, id);
        if (!old || old.archivedAt || old.projectId !== p.id) throw bad('Une des chambres sélectionnées n’existe plus');
        if (old.livreeAt) throw bad(`Chambre ${old.number} livrée : rouvrez-la d’abord`);
        await tx.update(rooms).set({ ...changes, updatedAt: new Date() }).where(eq(rooms.id, id));
        await log(tx, ctx, 'update', 'room', id, Object.fromEntries(keys.map((k) => [k, old[k]])), { ...changes, source: 'groupe' });
        updated++;
      }
      return { updated };
    });
  });
}

// ---------- Work phases ----------
export async function setLotAction(ids: string[], lotInput: number | string | null) {
  return act(async () => {
    const ctx = await actionCtx('edit_rooms');
    const lot = lotInput === null || lotInput === '' ? null : lotNumber(lotInput);
    if (!Array.isArray(ids) || !ids.length || ids.length > 2000) throw bad('Choisissez au moins une chambre');
    return ctx.db.transaction(async (tx) => {
      let updated = 0;
      for (const id of ids) {
        const room = await getRoom(tx, id);
        assertRoom(ctx, room, 'edit_rooms');
        if (room.lot === lot) continue;
        await tx.update(rooms).set({ lot, updatedAt: new Date() }).where(eq(rooms.id, room.id));
        await log(tx, ctx, 'update', 'room', room.id, { lot: room.lot }, { lot, source: 'tranche' });
        updated++;
      }
      return { updated };
    });
  });
}

/**
 * « Terminée »: the room becomes read-only and counts as finished in its phase.
 * If something is left (open defect, could not open…) it must be confirmed (force);
 * resolveOpen = work is finished: open defects become resolved.
 */
async function finishRooms(q: Q, ctx: Ctx & { project: Project }, ids: string[], { force = false, resolveOpen = false } = {}) {
  const t = new Date(), reason = 'Travaux finis — chambre terminée';
  const done: string[] = [], blocked: { id: string; number: string; reasons: string[] }[] = [];
  for (const id of ids) {
    const room = await getRoom(q, id);
    assertRoom(ctx, room, 'view_structure');
    if (room.livreeAt) continue;
    const reasons = await reservesOf(q, room);
    if (reasons.length && !force) { blocked.push({ id: room.id, number: room.number, reasons }); continue; }
    if (resolveOpen) {
      const open = await q.select({ id: defects.id, ref: defects.ref }).from(defects).where(and(eq(defects.roomId, room.id), eq(defects.status, 'ouvert')));
      for (const d of open) {
        await q.update(defects).set({ status: 'resolu', statusReason: reason, updatedAt: t }).where(eq(defects.id, d.id));
        await log(q, ctx, 'status', 'defect', d.id, { status: 'ouvert' }, { status: 'resolu', reason, ref: d.ref });
      }
    }
    await q.update(rooms).set({ livreeAt: t, livreeBy: ctx.user.id, updatedAt: t }).where(eq(rooms.id, room.id));
    await log(q, ctx, 'deliver', 'room', room.id, null, { number: room.number, lot: room.lot, reasons });
    done.push(room.number);
  }
  return { finished: done.length, blocked };
}

export async function finishRoomsAction(ids: string[], opts: { force?: boolean; resolveOpen?: boolean } = {}) {
  return act(async () => {
    const ctx = await actionCtx('verify_work');
    if (!Array.isArray(ids) || !ids.length || ids.length > 2000) throw bad('Choisissez au moins une chambre');
    const out = await ctx.db.transaction((tx) => finishRooms(tx, ctx, ids, { force: opts.force === true, resolveOpen: opts.resolveOpen === true }));
    if (ids.length === 1 && out.blocked.length) throw bad(`Chambre ${out.blocked[0].number} : ${out.blocked[0].reasons.join(', ')}`, out.blocked);
    return out;
  });
}

export async function reopenRoomAction(id: string) {
  return act(async () => {
    const ctx = await actionCtx('manage_project');
    const room = await getRoom(ctx.db, id);
    assertRoom(ctx, room, 'view_structure');
    if (!room.livreeAt) throw bad('Cette chambre n’est pas livrée');
    await ctx.db.update(rooms).set({ livreeAt: null, livreeBy: null, updatedAt: new Date() }).where(eq(rooms.id, room.id));
    await log(ctx.db, ctx, 'reopen', 'room', room.id, { livree_at: room.livreeAt }, { number: room.number, lot: room.lot });
    return true;
  });
}

// ---------- Copy characteristics to identical rooms ----------
function parseTargets(text: string) {
  const out: string[] = [];
  for (const part of String(text || '').split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d+)\s*[-–à]\s*(\d+)$/.exec(part);
    if (m) {
      const a = Number(m[1]), b = Number(m[2]);
      if (b < a || b - a > 500) throw bad(`Plage « ${part} » incorrecte`);
      for (let n = a; n <= b; n++) out.push(String(n));
    } else out.push(part);
  }
  return [...new Set(out)];
}

export async function copyRoomAction(id: string, input: { targets: string; fields?: string[]; type?: boolean; confirm?: boolean }) {
  return act(async () => {
    const ctx = await actionCtx();
    const src = await getRoom(ctx.db, id);
    assertRoom(ctx, src, 'edit_rooms');
    const fields = (Array.isArray(input.fields) ? input.fields : COPYABLE).filter((k) => COPYABLE.includes(k));
    const withType = input.type !== false;
    if (!fields.length && !withType) throw bad('Choisissez au moins une caractéristique à copier');
    const numbers = parseTargets(input.targets);
    if (!numbers.length) throw bad('Indiquez les chambres de destination (ex. 101-110, 115)');
    const all = await ctx.db.select().from(rooms).where(and(eq(rooms.projectId, src.projectId), isNull(rooms.archivedAt)));
    const byNum = new Map(all.map((r) => [normNumber(r.number), r]));
    const unknown = numbers.filter((n) => !byNum.has(normNumber(n)));
    const targets = numbers.map((n) => byNum.get(normNumber(n))).filter((r): r is Room => !!r && r.id !== src.id && !r.livreeAt && canSeeRoom(ctx, r));
    if (!input.confirm) return { preview: true, count: targets.length, unknown, numbers: targets.map((r) => r.number), copied: 0 };
    const s = (src.survey || {}) as SurveyValues;
    await ctx.db.transaction(async (tx) => {
      const t = new Date();
      for (const r of targets) {
        const next: Record<string, unknown> = { ...(r.survey || {}) };
        for (const k of fields) { if (s[k] === undefined || s[k] === '') delete next[k]; else next[k] = s[k]; }
        await tx.update(rooms).set({ type: withType ? src.type : r.type, survey: cleanSurvey(next), surveyUpdatedAt: t, updatedAt: t }).where(eq(rooms.id, r.id));
        await log(tx, ctx, 'update', 'room', r.id, null, { copiedFrom: src.number, fields, type: withType ? src.type : undefined });
      }
    });
    return { preview: false, count: targets.length, unknown, numbers: targets.map((r) => r.number), copied: targets.length };
  });
}

