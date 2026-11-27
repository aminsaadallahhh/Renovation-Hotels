'use server';
import { and, eq, isNull } from 'drizzle-orm';
import { applyRules, cleanRules, roomFacts, type Rule } from '@/domain/hebergement';
import { plain } from '@/domain/labels';
import { cleanSurvey, type SurveyValues } from '@/domain/survey';
import { act, req } from '@/server/action';
import { log } from '@/server/audit';
import { actionCtx } from '@/server/context';
import { blocks, floors, roomTypes, rooms } from '@/server/db/schema';
import { uniqueBlockCode } from '@/server/db/seed';
import { bad } from '@/server/errors';
import { applyHebergement, archiveAbsent, getRules, hebergementPlan, keepHebergementFile } from '@/server/hebergement';
import { blocksOf, roomTypesOf } from '@/server/rooms';
import { setSetting } from '@/server/settings';

const slug = (s: string) => plain(s).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'type';

/** Like the « Listes » tab of the Sheet: edit here, the rest of the app follows. Removed items are deactivated, never erased. */
export async function saveListsAction(input: { roomTypes: { code?: string; label: string; surface?: string | number | null }[]; blocks: { code?: string; label: string; phase: string }[] }) {
  return act(async () => {
    const ctx = await actionCtx('manage_project');
    const pid = ctx.project.id;
    return ctx.db.transaction(async (tx) => {
      if (Array.isArray(input.roomTypes)) {
        const existing = await roomTypesOf(tx, pid);
        const keep = new Set<string>();
        for (const [i, x] of input.roomTypes.entries()) {
          const label = req(x.label, { max: 80, field: 'Type' });
          const surface = x.surface === '' || x.surface == null ? null : Number(String(x.surface).replace(',', '.'));
          if (surface !== null && (!Number.isFinite(surface) || surface <= 0 || surface > 1000)) throw bad(`Surface de « ${label} » invalide`);
          let code = x.code || '';
          if (!code || !existing.some((t) => t.code === code)) {
            const taken = new Set((await roomTypesOf(tx, pid)).map((t) => t.code));
            const base = slug(label); code = base; let n = 2;
            while (taken.has(code)) code = `${base}_${n++}`;
            await tx.insert(roomTypes).values({ projectId: pid, code, label, surface, sort: i });
          } else await tx.update(roomTypes).set({ label, surface, sort: i, active: true }).where(and(eq(roomTypes.code, code), eq(roomTypes.projectId, pid)));
          keep.add(code);
        }
        for (const t of existing) if (!keep.has(t.code)) await tx.update(roomTypes).set({ active: false }).where(and(eq(roomTypes.code, t.code), eq(roomTypes.projectId, pid)));
      }
      if (Array.isArray(input.blocks)) {
        const existing = await blocksOf(tx, pid);
        const keep = new Set<string>();
        for (const [i, x] of input.blocks.entries()) {
          const label = req(x.label, { max: 80, field: 'Bloc' });
          const phase = req(x.phase, { max: 40, field: 'Phase' });
          let code = x.code || '';
          if (!code || !existing.some((b) => b.code === code)) {
            const base = slug(label);
            code = await uniqueBlockCode(tx, base);
            await tx.insert(blocks).values({ code, label, phase, sort: i, projectId: pid, baseCode: base });
          } else await tx.update(blocks).set({ label, phase, sort: i, active: true }).where(and(eq(blocks.code, code), eq(blocks.projectId, pid)));
          keep.add(code);
        }
        for (const b of existing) if (!keep.has(b.code)) await tx.update(blocks).set({ active: false }).where(eq(blocks.code, b.code));
      }
      await log(tx, ctx, 'update', 'lists', null, null, { roomTypes: (input.roomTypes || []).length, blocks: (input.blocks || []).length });
      return true;
    });
  });
}

export async function saveReferentielAction(input: { rules?: unknown; reset?: boolean }) {
  return act(async () => {
    const ctx = await actionCtx('manage_project');
    let rules: Rule[] | null;
    try { rules = input.reset === true ? null : cleanRules(input.rules); } catch (e) { throw bad((e as Error).message); }
    await setSetting(ctx.db, ctx.project.id, 'referentiel', rules ? JSON.stringify(rules) : null);
    await log(ctx.db, ctx, 'update', 'referentiel', null, null, { rules: rules ? rules.length : 'origine' });
    return true;
  });
}

/** Apply the rule base to the (unfinished) rooms of a phase, without a file. Only empty boxes unless overwrite. */
export async function applyReferentielAction(input: { lot?: string; overwrite?: boolean; dryRun?: boolean }) {
  return act(async () => {
    const ctx = await actionCtx('manage_project', { write: !input.dryRun });
    const lotQ = String(input.lot ?? '');
    const rules = await getRules(ctx.db, ctx.project.id);
    const list = (await ctx.db.select({ room: rooms, level: floors.level }).from(rooms).innerJoin(floors, eq(floors.id, rooms.floorId))
      .where(and(eq(rooms.projectId, ctx.project.id), isNull(rooms.archivedAt), isNull(rooms.livreeAt))))
      .filter((r) => !lotQ || (lotQ === 'none' ? r.room.lot == null : r.room.lot === Number(lotQ)));
    let changed = 0, fields = 0;
    const run = async (q: typeof ctx.db | Parameters<Parameters<typeof ctx.db.transaction>[0]>[0]) => {
      const t = new Date();
      for (const { room, level } of list) {
        const cur = (room.survey || {}) as SurveyValues;
        const set = applyRules(roomFacts(room, cur, level), rules);
        const next: SurveyValues = { ...cur };
        let n = 0;
        for (const [k, v] of Object.entries(set)) {
          const empty = cur[k] === undefined || cur[k] === null || cur[k] === '';
          if ((empty || input.overwrite === true) && String(cur[k] ?? '') !== String(v)) { next[k] = v; n++; }
        }
        if (!n) continue;
        changed++; fields += n;
        if (input.dryRun) continue;
        await q.update(rooms).set({ survey: cleanSurvey(next), surveyUpdatedAt: t, updatedAt: t }).where(eq(rooms.id, room.id));
        await log(q, ctx, 'update', 'room', room.id, null, { referentiel: n, source: 'référentiel' });
      }
    };
    if (input.dryRun) await run(ctx.db); else await ctx.db.transaction(run);
    return { rooms: list.length, changed, fields, dryRun: !!input.dryRun };
  }, { revalidate: input.dryRun ? false : '/' });
}

// ---------- Housekeeping manager's file ----------
async function fileOf(form: FormData) {
  const file = form.get('file');
  if (!(file instanceof File) || !file.size) throw bad('Fichier vide');
  if (file.size > 15 * 1024 * 1024) throw bad('Fichier trop volumineux');
  return { buf: Buffer.from(await file.arrayBuffer()), name: file.name };
}

export async function hebergementPreviewAction(form: FormData) {
  return act(async () => {
    const ctx = await actionCtx('manage_structure');
    const { buf, name } = await fileOf(form);
    const p = await hebergementPlan(ctx.db, ctx.project, buf, name, { lot: String(form.get('lot') || '') });
    await keepHebergementFile(ctx.db, ctx.project.id, name, buf);
    return {
      matched: p.items.length, finished: p.finished, outOfScope: p.outOfScope, changing: p.items.filter((i) => i.changes).length,
      missing: p.missing.map((m) => m.number), notInFile: p.notInFile, warnings: p.warnings,
      floorMismatch: p.items.filter((i) => i.floorMismatch).map((i) => ({ number: i.number, etage: i.floorMismatch })),
      keptCount: p.items.reduce((n, i) => n + i.kept.length, 0),
      items: p.items.filter((i) => i.changes).slice(0, 400).map((i) => ({ number: i.number, description: i.description, note: i.note, filled: Object.keys(i.filled).length, kept: i.kept.length })),
    };
  }, { revalidate: false });
}

export async function hebergementApplyAction(form: FormData) {
  return act(async () => {
    const ctx = await actionCtx('manage_structure');
    const { buf, name } = await fileOf(form);
    await keepHebergementFile(ctx.db, ctx.project.id, name, buf);
    // A room absent from the application is never added.
    return ctx.db.transaction((tx) => applyHebergement(tx, ctx, buf, name, { lot: String(form.get('lot') || '') }));
  });
}

export async function hebergementArchiveAction(form: FormData) {
  return act(async () => {
    const ctx = await actionCtx('manage_structure');
    const { buf, name } = await fileOf(form);
    return ctx.db.transaction((tx) => archiveAbsent(tx, ctx, buf, name));
  });
}
