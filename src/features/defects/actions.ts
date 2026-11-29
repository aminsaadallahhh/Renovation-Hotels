'use server';
import { and, eq, isNull } from 'drizzle-orm';
import { DEFECT_STATUSES, PRIORITIES } from '@/domain/labels';
import { cleanSurvey, FIELDS, SurveyError, type SurveyValues } from '@/domain/survey';
import { act, oneOf, req, str } from '@/server/action';
import { log } from '@/server/audit';
import { actionCtx, assertRoom, type Ctx } from '@/server/context';
import { defectCategories, defectPhotos, defectProofs, defects, rooms, trades, workers, type Defect } from '@/server/db/schema';
import { syncAutoDefects } from '@/server/defects';
import { AppError, bad, forbidden, notFound } from '@/server/errors';
import { getRoom, markInspected, nextDefectRef } from '@/server/rooms';
import { storeFile } from '@/server/storage';

async function getDefect(ctx: Ctx, id: string): Promise<Defect> {
  const [d] = await ctx.db.select().from(defects).where(eq(defects.id, id));
  if (!d) throw notFound('Défaut introuvable');
  return d;
}
async function defectRoom(ctx: Ctx, d: Defect, action: Parameters<typeof assertRoom>[2]) {
  const room = await getRoom(ctx.db, d.roomId);
  assertRoom(ctx, room, action);
  return room;
}

type DefectInput = { category_code: string; trade_code?: string; title: string; description?: string | null; priority?: string };
async function validateDefect(ctx: Ctx, body: DefectInput) {
  const [cat] = await ctx.db.select().from(defectCategories).where(eq(defectCategories.code, body.category_code || ''));
  if (!cat) throw bad('Catégorie : choisissez une catégorie');
  const trade = body.trade_code || cat.defaultTrade || 'polyvalent';
  const [tr] = await ctx.db.select({ code: trades.code }).from(trades).where(eq(trades.code, trade));
  if (!tr) throw bad('Métier responsable : valeur non autorisée');
  return {
    categoryCode: cat.code, tradeCode: trade,
    title: req(body.title, { max: 160, field: 'Titre' }),
    description: str(body.description, { max: 4000, field: 'Note' }),
    priority: oneOf(body.priority, PRIORITIES, 'Priorité', 'moyenne'),
  };
}

// ---------- Survey sheet (autosaved) ----------
export async function saveSurveyAction(roomId: string, values: Record<string, unknown>) {
  return act(async () => {
    const ctx = await actionCtx();
    const room = await getRoom(ctx.db, roomId);
    assertRoom(ctx, room, 'manage_defects');
    let clean: SurveyValues;
    try { clean = cleanSurvey(values || {}); } catch (e) { if (e instanceof SurveyError) throw bad(e.message); throw e; }
    const before = (room.survey || {}) as SurveyValues;
    await ctx.db.transaction(async (tx) => {
      const t = new Date();
      await tx.update(rooms).set({ survey: clean, surveyUpdatedAt: t, updatedAt: t }).where(eq(rooms.id, room.id));
      await markInspected(tx, ctx, room);
      const changed = Object.fromEntries(FIELDS.map((f) => f.key).filter((k) => String(before[k] ?? '') !== String(clean[k] ?? '')).map((k) => [k, clean[k] ?? null]));
      if (Object.keys(changed).length) await log(tx, ctx, 'survey', 'room', room.id, null, { changed: Object.keys(changed).length, fields: changed });
      await syncAutoDefects(tx, ctx, room, clean);
    });
    return { values: clean };
  }, { revalidate: false });
}

// ---------- Defects ----------
export async function addDefectAction(roomId: string, input: DefectInput) {
  return act(async () => {
    const ctx = await actionCtx();
    const room = await getRoom(ctx.db, roomId);
    assertRoom(ctx, room, 'manage_defects');
    const d = await validateDefect(ctx, input);
    return ctx.db.transaction(async (tx) => {
      const ref = await nextDefectRef(tx, room);
      const id = crypto.randomUUID();
      await tx.insert(defects).values({ id, ref, projectId: room.projectId, roomId: room.id, ...d, identifiedBy: ctx.user.id });
      await markInspected(tx, ctx, room);
      await log(tx, ctx, 'create', 'defect', id, null, { ref, ...d, room_number: room.number });
      await log(tx, ctx, 'defect_add', 'room', room.id, null, { ref, title: d.title, category: d.categoryCode });
      return { id, ref };
    });
  }, { revalidate: false });
}

export async function updateDefectAction(id: string, input: DefectInput) {
  return act(async () => {
    const ctx = await actionCtx();
    const old = await getDefect(ctx, id);
    await defectRoom(ctx, old, 'manage_defects');
    const d = await validateDefect(ctx, input);
    await ctx.db.update(defects).set({ ...d, updatedAt: new Date() }).where(eq(defects.id, old.id));
    await log(ctx.db, ctx, 'update', 'defect', old.id, Object.fromEntries(Object.keys(d).map((k) => [k, old[k as keyof Defect]])), d);
    return true;
  }, { revalidate: false });
}

/** A defect is never deleted: it is resolved, or cancelled with a reason. */
export async function setDefectStatusAction(id: string, status: string, reasonInput?: string) {
  return act(async () => {
    const ctx = await actionCtx();
    const old = await getDefect(ctx, id);
    await defectRoom(ctx, old, 'manage_defects');
    const st = oneOf(status, DEFECT_STATUSES, 'Statut', null);
    if (!st) throw bad('Statut : obligatoire');
    const reason = str(reasonInput, { max: 1000, field: 'Motif' });
    if (st === 'annule' && !reason) throw bad('Motif obligatoire pour annuler un défaut');
    await ctx.db.update(defects).set({ status: st, statusReason: reason, updatedAt: new Date() }).where(eq(defects.id, old.id));
    await log(ctx.db, ctx, 'status', 'defect', old.id, { status: old.status }, { status: st, reason });
    return true;
  }, { revalidate: false });
}

// ---------- Photos (never deleted: an annotated photo replaces the original on screen, the original is kept) ----------
export async function addPhotosAction(defectId: string, form: FormData) {
  return act(async () => {
    const ctx = await actionCtx();
    const defect = await getDefect(ctx, defectId);
    const room = await defectRoom(ctx, defect, 'manage_defects');
    const replacesId = String(form.get('replaces') || '') || null;
    const kind = oneOf(String(form.get('kind') || 'detail'), ['general', 'detail', 'reference'] as const, 'Type de photo', 'detail');
    const list = form.getAll('photo').filter((f): f is File => f instanceof File && f.size > 0);
    const takenAt = form.getAll('takenAt').map(String);
    if (!list.length) throw bad('Photo vide');
    let replaced: typeof defectPhotos.$inferSelect | undefined;
    if (replacesId) {
      [replaced] = await ctx.db.select().from(defectPhotos).where(and(eq(defectPhotos.id, replacesId), eq(defectPhotos.defectId, defect.id), isNull(defectPhotos.removedAt)));
      if (!replaced) throw bad('Photo d’origine introuvable');
    }
    const ids: string[] = [];
    for (const [i, file] of list.entries()) {
      const buf = Buffer.from(await file.arrayBuffer());
      // Image + its record + the link to the defect: all or nothing (no orphan photo if something fails).
      await ctx.db.transaction(async (tx) => {
        const fileId = await storeFile(tx, ctx.user.id, buf, { originalId: replaced?.fileId, takenAt: takenAt[i] || null });
        const id = crypto.randomUUID(), t = new Date();
        await tx.insert(defectPhotos).values({ id, defectId: defect.id, fileId, kind: replaced ? replaced.kind : kind, createdBy: ctx.user.id });
        if (replaced) await tx.update(defectPhotos).set({ removedAt: t, removedBy: ctx.user.id }).where(eq(defectPhotos.id, replaced.id));
        await log(tx, ctx, replaced ? 'photo_annotate' : 'photo_add', 'defect', defect.id, null, { photo: id, file: fileId });
        await tx.update(rooms).set({ sheetDirty: true }).where(eq(rooms.id, room.id));
        ids.push(id);
      });
    }
    return { ids };
  }, { revalidate: false });
}

export async function removePhotoAction(defectId: string, photoId: string) {
  return act(async () => {
    const ctx = await actionCtx();
    const defect = await getDefect(ctx, defectId);
    const room = await defectRoom(ctx, defect, 'manage_defects');
    const [p] = await ctx.db.select().from(defectPhotos).where(and(eq(defectPhotos.id, photoId), eq(defectPhotos.defectId, defect.id), isNull(defectPhotos.removedAt)));
    if (!p) throw notFound('Photo introuvable');
    await ctx.db.update(defectPhotos).set({ removedAt: new Date(), removedBy: ctx.user.id }).where(eq(defectPhotos.id, p.id));
    await log(ctx.db, ctx, 'photo_remove', 'defect', defect.id, { photo: p.id, file: p.fileId });
    await ctx.db.update(rooms).set({ sheetDirty: true }).where(eq(rooms.id, room.id));
    return true;
  }, { revalidate: false });
}

// ---------- Workers' tasks: to do → in progress → done (with proof) → verified by admin/manager (or « redo ») ----------
async function assertMyTask(ctx: Ctx, d: Defect) {
  if (!ctx.permissions.includes('do_work')) throw forbidden();
  await defectRoom(ctx, d, 'view_structure');
  const [w] = await ctx.db.select({ tradeCode: workers.tradeCode }).from(workers).where(eq(workers.userId, ctx.user.id));
  if (!w) throw bad('Aucun métier n’est associé à votre compte : demandez à l’administrateur');
  if (d.tradeCode !== w.tradeCode) throw new AppError(403, 'Ce défaut ne concerne pas votre métier');
  if (d.status !== 'ouvert') throw bad('Ce défaut est déjà clôturé');
}

export async function workAction(id: string, status: 'en_cours' | 'termine', noteInput?: string) {
  return act(async () => {
    const ctx = await actionCtx();
    const d = await getDefect(ctx, id);
    await assertMyTask(ctx, d);
    const st = oneOf(status, ['en_cours', 'termine'] as const, 'Avancement', null);
    if (!st) throw bad('Avancement : « en cours » ou « terminé »');
    const note = str(noteInput, { max: 2000, field: 'Note' });
    const t = new Date();
    await ctx.db.update(defects).set({ workStatus: st, ...(note ? { workNote: note } : {}), workBy: ctx.user.id, workAt: t, updatedAt: t }).where(eq(defects.id, d.id));
    await log(ctx.db, ctx, 'work', 'defect', d.id, { work_status: d.workStatus }, { work_status: st, note, ref: d.ref });
    return { workStatus: st };
  });
}

export async function addProofAction(id: string, form: FormData) {
  return act(async () => {
    const ctx = await actionCtx();
    const d = await getDefect(ctx, id);
    await assertMyTask(ctx, d);
    const file = form.get('photo');
    if (!(file instanceof File) || !file.size) throw bad('Photo vide');
    const buf = Buffer.from(await file.arrayBuffer());
    return ctx.db.transaction(async (tx) => {
      const fileId = await storeFile(tx, ctx.user.id, buf, { takenAt: String(form.get('takenAt') || '') || null });
      await tx.insert(defectProofs).values({ defectId: d.id, fileId, createdBy: ctx.user.id });
      await log(tx, ctx, 'proof', 'defect', d.id, null, { ref: d.ref, file: fileId });
      return { fileId };
    });
  });
}

/** The admin or manager validates (defect resolved) or sends back « à refaire » with a remark. */
export async function verifyAction(id: string, ok: boolean, noteInput?: string) {
  return act(async () => {
    const ctx = await actionCtx();
    const d = await getDefect(ctx, id);
    await defectRoom(ctx, d, 'verify_work');
    if (d.status !== 'ouvert') throw bad('Ce défaut est déjà clôturé');
    const note = str(noteInput, { max: 2000, field: 'Remarque' });
    if (!ok && !note) throw bad('Dites à l’ouvrier ce qu’il faut reprendre');
    const t = new Date();
    await ctx.db.update(defects).set(ok
      ? { status: 'resolu', workStatus: 'verifie', verifiedBy: ctx.user.id, verifiedAt: t, verifyNote: note, updatedAt: t }
      : { workStatus: 'a_refaire', verifiedBy: ctx.user.id, verifiedAt: t, verifyNote: note, updatedAt: t }).where(eq(defects.id, d.id));
    await log(ctx.db, ctx, 'verify', 'defect', d.id, { work_status: d.workStatus }, { work_status: ok ? 'verifie' : 'a_refaire', note, ref: d.ref });
    return true;
  });
}
