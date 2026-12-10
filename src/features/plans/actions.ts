'use server';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { parseLevel, validRoomNumber } from '@/domain/labels';
import { act, str } from '@/server/action';
import { log } from '@/server/audit';
import { actionCtx } from '@/server/context';
import type { Q } from '@/server/db';
import { floorPlans, floors, rooms, type PlanZone } from '@/server/db/schema';
import { AppError, bad, notFound } from '@/server/errors';
import { storeFile } from '@/server/storage';

const r5 = (v: number) => Math.round(v * 1e5) / 1e5;
function cleanPolys(polys: unknown): [number, number][][] | null {
  if (!Array.isArray(polys) || !polys.length || polys.length > 20) return null;
  const out: [number, number][][] = [];
  for (const poly of polys) {
    if (!Array.isArray(poly) || poly.length < 3 || poly.length > 2000) return null;
    const pts: [number, number][] = [];
    for (const q of poly) {
      const x = Array.isArray(q) ? q[0] : q?.x, y = Array.isArray(q) ? q[1] : q?.y;
      if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y) || x < -0.01 || x > 1.01 || y < -0.01 || y > 1.01) return null;
      pts.push([r5(x), r5(y)]);
    }
    out.push(pts);
  }
  return out;
}
function centroid(polys: [number, number][][]): [number, number] {
  let sx = 0, sy = 0, n = 0;
  for (const p of polys) for (const [x, y] of p) { sx += x; sy += y; n++; }
  return [r5(sx / n), r5(sy / n)];
}
const roomByNumber = async (q: Q, projectId: string, number: string) =>
  (await q.select().from(rooms).where(and(eq(rooms.projectId, projectId), isNull(rooms.archivedAt), sql`lower(${rooms.number}) = lower(${number})`)))[0];

/** File exported by the room detection tool: { floors: { KEY: { label, dimensions, rooms: [{ id, number, polygonsNormalized }] } } }. */
export async function importPlansAction(form: FormData) {
  return act(async () => {
    const ctx = await actionCtx('number_plans');
    const p = ctx.project;
    const file = form.get('file');
    if (!(file instanceof File) || !file.size) throw bad('Fichier vide');
    let data: { floors?: Record<string, { label?: string; floor_id?: string; dimensions?: { width: number; height: number }; rooms?: unknown[] }>; sourceFile?: string };
    try { data = JSON.parse(await file.text()); } catch { throw bad('Fichier illisible : choisissez le fichier .json exporté par l’outil de détection'); }
    if (!data || typeof data.floors !== 'object' || !data.floors) throw bad('Ce fichier ne contient pas de plans d’étage (clé « floors » absente)');
    const keys = Object.keys(data.floors);
    if (!keys.length || keys.length > 60) throw bad('Nombre d’étages incorrect dans le fichier');
    const floorList = await ctx.db.select({ id: floors.id, level: floors.level }).from(floors).where(and(eq(floors.projectId, p.id), isNull(floors.archivedAt)));
    const summary = { plans: 0, zones: 0, linked: 0, kept: 0 };
    await ctx.db.transaction(async (tx) => {
      for (const key of keys) {
        const f = data.floors![key];
        if (!/^[\w\-. ]{1,40}$/.test(key) || !f || !Array.isArray(f.rooms)) throw bad(`Étage « ${key} » illisible dans le fichier`);
        const label = str(f.label || key, { max: 60, field: 'Nom de l’étage' })!;
        const w = Math.round(+(f.dimensions?.width ?? 0)), h = Math.round(+(f.dimensions?.height ?? 0));
        if (!(w > 0 && w < 100000 && h > 0 && h < 100000)) throw bad(`Dimensions du plan « ${label} » manquantes`);
        if (f.rooms.length > 3000) throw bad(`Trop de zones sur « ${label} »`);
        const [old] = await tx.select().from(floorPlans).where(and(eq(floorPlans.projectId, p.id), eq(floorPlans.planKey, key)));
        const oldZones = new Map((old?.zones || []).map((z) => [z.id, z]));
        // The app's floor: the one already chosen, else the one with the same level. Never guessed otherwise.
        let floorId = f.floor_id && floorList.some((x) => x.id === f.floor_id) ? f.floor_id : old?.floorId ?? null;
        if (!floorId) { const lv = parseLevel(label); floorId = lv === null ? null : floorList.find((x) => x.level === lv)?.id ?? null; }
        const zones: PlanZone[] = [];
        for (const zRaw of f.rooms) {
          const z = zRaw as { id?: string; number?: unknown; typo?: unknown; polygonsNormalized?: unknown };
          const polys = cleanPolys(z?.polygonsNormalized);
          if (!polys) continue;
          const id = String(z.id || `${key}_${zones.length + 1}`).slice(0, 60);
          let roomId: string | null = null, number = z.number != null && String(z.number).trim() ? String(z.number).trim().slice(0, 20) : null;
          if (number) { const room = await roomByNumber(tx, p.id, number); if (room) { roomId = room.id; summary.linked++; } }
          else if (oldZones.get(id)?.room_id) { roomId = oldZones.get(id)!.room_id; number = oldZones.get(id)!.number; summary.kept++; }
          const typo = z.typo != null && String(z.typo).trim() ? String(z.typo).trim().slice(0, 60) : oldZones.get(id)?.typo;
          const lp = oldZones.get(id)?.lp;
          zones.push({ id, number, room_id: roomId, polys, c: lp ?? centroid(polys), ...(lp ? { lp } : {}), ...(typo ? { typo } : {}) });
        }
        const src = data.sourceFile ? String(data.sourceFile).slice(0, 200) : null;
        if (old) await tx.update(floorPlans).set({ label, floorId, width: w, height: h, zones, sourceFile: src, updatedAt: new Date() }).where(eq(floorPlans.id, old.id));
        else await tx.insert(floorPlans).values({ projectId: p.id, planKey: key, label, floorId, width: w, height: h, zones, sourceFile: src });
        summary.plans++; summary.zones += zones.length;
      }
      await log(tx, ctx, 'import', 'floor_plan', null, null, summary);
    });
    return summary;
  });
}

/** Saves the editor's work: the full list of zones (numbers, merges, deletions). Creating missing rooms = admin only. */
export async function savePlanAction(id: string, body: { label?: string; floor_id?: string | null; zones: { id: string; number: string | null; polys: [number, number][][]; typo?: string | null; lp?: [number, number] | null }[]; createMissing?: boolean }) {
  return act(async () => {
    const ctx = await actionCtx('number_plans');
    const p = ctx.project;
    if (body.createMissing && !ctx.permissions.includes('manage_structure')) throw new AppError(403, 'Seul un administrateur peut créer des chambres : numérotez avec des numéros qui existent déjà');
    const [plan] = await ctx.db.select().from(floorPlans).where(and(eq(floorPlans.id, id), eq(floorPlans.projectId, p.id)));
    if (!plan) throw notFound('Plan introuvable');
    let floorId: string | null = null;
    if (body.floor_id) {
      const [f] = await ctx.db.select({ id: floors.id }).from(floors).where(and(eq(floors.id, body.floor_id), eq(floors.projectId, p.id), isNull(floors.archivedAt)));
      if (!f) throw bad('Étage : choisissez un étage existant');
      floorId = f.id;
    }
    const label = str(body.label || plan.label, { max: 60, field: 'Nom du plan' })!;
    if (!Array.isArray(body.zones) || body.zones.length > 3000) throw bad('Zones illisibles');
    const zones: PlanZone[] = [], seen = new Set<string>(), missing: string[] = [];
    for (const z of body.zones) {
      const polys = cleanPolys(z?.polys);
      if (!polys) throw bad('Une zone du plan est illisible');
      const number = z.number != null && String(z.number).trim() ? String(z.number).trim() : null;
      if (number && !validRoomNumber(number)) throw bad(`Numéro « ${number} » invalide`);
      if (number) {
        if (seen.has(number.toLowerCase())) throw bad(`La chambre ${number} est placée deux fois sur le plan`, { duplicate: number });
        seen.add(number.toLowerCase());
      }
      const room = number ? await roomByNumber(ctx.db, p.id, number) : undefined;
      if (number && !room) missing.push(number);
      const typo = z.typo != null && String(z.typo).trim() ? String(z.typo).trim().slice(0, 60) : null;
      // lp = where the number was placed by hand (long press); the number is drawn there instead of the zone centre.
      const lp = Array.isArray(z.lp) && z.lp.length === 2 && z.lp.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1) ? [r5(z.lp[0]), r5(z.lp[1])] as [number, number] : null;
      zones.push({ id: String(z.id || crypto.randomUUID()).slice(0, 60), number, room_id: room?.id ?? null, polys, c: lp ?? centroid(polys), ...(lp ? { lp } : {}), ...(typo ? { typo } : {}) });
    }
    return ctx.db.transaction(async (tx) => {
      let created = 0;
      if (missing.length) {
        if (!body.createMissing) throw new AppError(409, `${missing.length} chambre(s) n’existent pas encore`, { missing });
        if (!floorId) throw bad('Choisissez l’étage de ce plan avant de créer des chambres');
        for (const number of missing) {
          const rid = crypto.randomUUID();
          await tx.insert(rooms).values({ id: rid, projectId: p.id, floorId, number, type: 'standard', priority: 'moyenne', createdBy: ctx.user.id });
          await log(tx, ctx, 'create', 'room', rid, null, { number, floor_id: floorId, source: 'plan' });
          zones.find((x) => x.number?.toLowerCase() === number.toLowerCase())!.room_id = rid;
          created++;
        }
      }
      await tx.update(floorPlans).set({ label, floorId, zones, updatedAt: new Date() }).where(eq(floorPlans.id, plan.id));
      await log(tx, ctx, 'update', 'floor_plan', plan.id, null, { zones: zones.length, numbered: seen.size, created });
      return { zones: zones.length, numbered: seen.size, created };
    });
  });
}

export async function deletePlanAction(id: string) {
  return act(async () => {
    const ctx = await actionCtx('number_plans');
    const [plan] = await ctx.db.select().from(floorPlans).where(and(eq(floorPlans.id, id), eq(floorPlans.projectId, ctx.project.id)));
    if (!plan) throw notFound('Plan introuvable');
    await ctx.db.delete(floorPlans).where(eq(floorPlans.id, plan.id));
    await log(ctx.db, ctx, 'delete', 'floor_plan', plan.id, { label: plan.label }, null);
    return true;
  });
}

/** Background image of the plan (PNG/JPEG export of the PDF page), optional. */
export async function setPlanBackgroundAction(id: string, form: FormData) {
  return act(async () => {
    const ctx = await actionCtx('number_plans');
    const [plan] = await ctx.db.select().from(floorPlans).where(and(eq(floorPlans.id, id), eq(floorPlans.projectId, ctx.project.id)));
    if (!plan) throw notFound('Plan introuvable');
    const file = form.get('photo');
    if (!(file instanceof File) || !file.size) throw bad('Photo vide');
    const buf = Buffer.from(await file.arrayBuffer());
    return ctx.db.transaction(async (tx) => {
      const fileId = await storeFile(tx, ctx.user.id, buf);
      await tx.update(floorPlans).set({ bgFileId: fileId, updatedAt: new Date() }).where(eq(floorPlans.id, plan.id));
      await log(tx, ctx, 'update', 'floor_plan', plan.id, null, { background: fileId });
      return { fileId };
    });
  });
}

export async function setPlanFloorAction(id: string, floorId: string | null) {
  return act(async () => {
    const ctx = await actionCtx('number_plans');
    const [plan] = await ctx.db.select().from(floorPlans).where(and(eq(floorPlans.id, id), eq(floorPlans.projectId, ctx.project.id)));
    if (!plan) throw notFound('Plan introuvable');
    if (floorId) {
      const [f] = await ctx.db.select({ id: floors.id }).from(floors).where(and(eq(floors.id, floorId), eq(floors.projectId, ctx.project.id), isNull(floors.archivedAt)));
      if (!f) throw bad('Étage : choisissez un étage existant');
    }
    await ctx.db.update(floorPlans).set({ floorId, updatedAt: new Date() }).where(eq(floorPlans.id, plan.id));
    return true;
  });
}
