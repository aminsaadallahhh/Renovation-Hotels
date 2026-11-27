'use server';
import { and, desc, eq, ne, isNull, sql } from 'drizzle-orm';
import { act, isoDate, req, str } from '@/server/action';
import { log } from '@/server/audit';
import { actionCtx, getCtx, userProjects } from '@/server/context';
import { blocks, buildings, projectMembers, projects, roomTypes, users } from '@/server/db/schema';
import { seedProjectLists, uniqueBlockCode } from '@/server/db/seed';
import { AppError, bad, notFound } from '@/server/errors';
import { getSetting, setSetting } from '@/server/settings';

/** Choose the hotel you work on (remembered for the account, on every device). Allowed even in an archived hotel. */
export async function switchHotelAction(projectId: string) {
  return act(async () => {
    const ctx = await getCtx();
    if (!ctx) throw new AppError(401, 'Connexion requise');
    const p = (await userProjects(ctx.db, ctx.user)).find((x) => x.id === projectId);
    if (!p) throw new AppError(403, 'Vous n’avez pas accès à cet hôtel');
    await ctx.db.update(users).set({ currentProjectId: p.id }).where(eq(users.id, ctx.user.id));
    return { hotelName: p.hotelName };
  });
}

export async function updateProjectAction(input: { name: string; hotel_name: string; address?: string; start_date?: string; end_date?: string }) {
  return act(async () => {
    const ctx = await actionCtx('manage_project');
    const next = {
      name: req(input.name, { field: 'Nom du projet' }),
      hotelName: req(input.hotel_name, { field: "Nom de l'hôtel" }),
      address: str(input.address, { max: 300, field: 'Adresse' }),
      startDate: isoDate(input.start_date, 'Date de début'),
      endDate: isoDate(input.end_date, 'Date de fin prévue'),
    };
    await ctx.db.update(projects).set({ ...next, updatedAt: new Date() }).where(eq(projects.id, ctx.project.id));
    await log(ctx.db, ctx, 'update', 'project', ctx.project.id, { name: ctx.project.name, hotel: ctx.project.hotelName }, next);
    return true;
  });
}

/** New hotel = copy of the configuration of the last hotel created (types, blocks, settings), without its rooms. */
export async function createProjectAction(input: { hotel_name: string; address?: string }) {
  return act(async () => {
    const ctx = await actionCtx('manage_project', { write: false });
    const { db, user } = ctx;
    const hotel = req(input.hotel_name, { max: 120, field: 'Nom de l’hôtel' });
    const [dup] = await db.select({ id: projects.id }).from(projects).where(sql`lower(${projects.hotelName}) = lower(${hotel})`);
    if (dup) throw bad('Un hôtel porte déjà ce nom');
    const [src] = await db.select().from(projects).orderBy(desc(projects.createdAt)).limit(1);
    const id = crypto.randomUUID();
    await db.transaction(async (tx) => {
      await tx.insert(projects).values({ id, name: `Rénovation ${hotel}`, hotelName: hotel, address: str(input.address, { max: 300, field: 'Adresse' }), createdBy: user.id });
      await tx.insert(buildings).values({ projectId: id, name: 'Bâtiment principal', createdBy: user.id });
      await tx.insert(projectMembers).values({ projectId: id, userId: user.id, zones: null, createdBy: user.id });
      if (src) {
        const types = await tx.select().from(roomTypes).where(eq(roomTypes.projectId, src.id));
        if (types.length) await tx.insert(roomTypes).values(types.map((x) => ({ ...x, projectId: id })));
        for (const b of await tx.select().from(blocks).where(eq(blocks.projectId, src.id)).orderBy(blocks.sort)) {
          const base = b.baseCode || b.code;
          await tx.insert(blocks).values({ code: await uniqueBlockCode(tx, base), label: b.label, phase: b.phase, sort: b.sort, active: b.active, projectId: id, baseCode: base });
        }
        // Rule base, plan detection settings and app URL are copied, then editable for the new hotel.
        for (const k of ['referentiel', 'detection', 'app_url']) {
          const v = await getSetting(tx, src.id, k);
          if (v) await setSetting(tx, id, k, v);
        }
      }
      await seedProjectLists(tx, id);
      await tx.update(users).set({ currentProjectId: id }).where(eq(users.id, user.id));
      await log(tx, { ...ctx, project: { id } }, 'create', 'project', id, null, { hotel, copiedFrom: src ? src.hotelName : null });
    });
    return { id, copiedFrom: src ? src.hotelName : null };
  });
}

/** A finished hotel is archived (read-only); it can be reactivated. */
export async function archiveProjectAction(projectId: string, archived: boolean) {
  return act(async () => {
    const ctx = await actionCtx('manage_project', { write: false });
    const [p] = await ctx.db.select().from(projects).where(eq(projects.id, projectId));
    if (!p) throw notFound('Hôtel introuvable');
    if (archived) {
      const [other] = await ctx.db.select({ id: projects.id }).from(projects).where(and(ne(projects.id, p.id), isNull(projects.archivedAt)));
      if (!other) throw bad('Gardez au moins un hôtel actif');
    }
    await ctx.db.update(projects).set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() }).where(eq(projects.id, p.id));
    await log(ctx.db, { ...ctx, project: p }, archived ? 'archive' : 'update', 'project', p.id, null, { hotel: p.hotelName, archived });
    return true;
  });
}
