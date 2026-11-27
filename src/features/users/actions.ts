'use server';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { manageableRoles } from '@/domain/permissions';
import { act, oneOf, req, str } from '@/server/action';
import { log } from '@/server/audit';
import { hashPassword, normalizePhone, validPassword, validPhone } from '@/server/auth/password';
import { destroyUserSessions } from '@/server/auth/session';
import { actionCtx, type Ctx } from '@/server/context';
import type { Q } from '@/server/db';
import { floors, projectMembers, projects, trades, users, workers } from '@/server/db/schema';
import { AppError, bad } from '@/server/errors';

export type UserInput = {
  name: string; phone: string; email?: string; role: string; password?: string; mustChange?: boolean; active?: boolean;
  zones?: string[] | null; projects?: string[]; trade_code?: string; company?: string; worker_status?: string;
};

async function zonesFrom(q: Q, projectId: string, zones: unknown): Promise<string[] | null> {
  if (zones == null) return null;
  if (!Array.isArray(zones)) throw bad('Zones : liste invalide');
  const valid = new Set((await q.select({ id: floors.id }).from(floors).where(and(eq(floors.projectId, projectId), isNull(floors.archivedAt)))).map((f) => f.id));
  for (const z of zones) if (!valid.has(z)) throw bad('Zones : étage inconnu');
  return zones as string[];
}

async function saveWorker(q: Q, userId: string, role: string, body: UserInput) {
  if (role !== 'ouvrier') return null;
  const [trade] = await q.select({ code: trades.code }).from(trades).where(eq(trades.code, body.trade_code || ''));
  if (!trade) throw bad('Métier : obligatoire pour un ouvrier');
  const w = { tradeCode: trade.code, company: str(body.company, { max: 120, field: 'Entreprise' }),
    status: oneOf(body.worker_status, ['salarie', 'sous_traitant'] as const, 'Statut', 'salarie') };
  await q.insert(workers).values({ userId, ...w }).onConflictDoUpdate({ target: workers.userId, set: { ...w, updatedAt: new Date() } });
  return w;
}

/** Hotels an account has access to (one checkbox per hotel). Without a list: nothing changes. */
async function setMemberships(q: Q, userId: string, list: unknown, keepId: string | null, by: string) {
  if (!Array.isArray(list)) return;
  const valid = new Set((await q.select({ id: projects.id }).from(projects)).map((x) => x.id));
  const want = new Set((list as string[]).filter((id) => valid.has(id)));
  if (keepId) want.add(keepId);
  if (!want.size) throw bad('Choisissez au moins un hôtel pour ce compte');
  for (const id of want) await q.insert(projectMembers).values({ projectId: id, userId, zones: null, createdBy: by }).onConflictDoNothing();
  for (const m of await q.select({ projectId: projectMembers.projectId }).from(projectMembers).where(eq(projectMembers.userId, userId))) {
    if (!want.has(m.projectId)) await q.delete(projectMembers).where(and(eq(projectMembers.projectId, m.projectId), eq(projectMembers.userId, userId)));
  }
}

async function manageable(ctx: Ctx, id: string) {
  const [target] = await ctx.db.select().from(users).where(eq(users.id, id));
  if (!target) throw new AppError(404, 'Utilisateur introuvable');
  if (!manageableRoles(ctx.user.role).includes(target.role)) throw new AppError(403, 'Vous ne pouvez pas gérer ce compte');
  return target;
}

export async function createUserAction(body: UserInput) {
  return act(async () => {
    const ctx = await actionCtx('manage_users');
    const { db, user, project: p } = ctx;
    const role = oneOf(body.role, manageableRoles(user.role), 'Rôle', null);
    if (!role) throw bad('Rôle : obligatoire');
    const name = req(body.name, { max: 100, field: 'Nom' });
    const phone = normalizePhone(body.phone);
    if (!validPhone(phone)) throw bad('Numéro de téléphone invalide');
    if (!validPassword(body.password)) throw bad('Le mot de passe doit contenir au moins 6 caractères');
    const [dup] = await db.select({ id: users.id }).from(users).where(eq(users.phone, phone));
    if (dup) throw bad('Ce numéro est déjà utilisé par un autre compte');
    const email = str(body.email, { max: 200, field: 'E-mail' });
    const passwordHash = await hashPassword(body.password);
    const id = crypto.randomUUID();
    await db.transaction(async (tx) => {
      await tx.insert(users).values({ id, name, phone, email, passwordHash, role, mustChangePassword: body.mustChange !== false, createdBy: user.id, currentProjectId: p.id });
      const zones = role === 'chef_chantier' ? await zonesFrom(tx, p.id, body.zones ?? null) : null;
      await tx.insert(projectMembers).values({ projectId: p.id, userId: id, zones, createdBy: user.id });
      await setMemberships(tx, id, body.projects, p.id, user.id);
      const worker = await saveWorker(tx, id, role, body);
      await log(tx, ctx, 'create', 'user', id, null, { name, phone, role, zones, ...(worker || {}) });
    });
    return { id };
  });
}

export async function updateUserAction(id: string, body: UserInput) {
  return act(async () => {
    const ctx = await actionCtx('manage_users');
    const { db, user, project: p } = ctx;
    const old = await manageable(ctx, id);
    const role = oneOf(body.role, manageableRoles(user.role), 'Rôle', old.role);
    const name = req(body.name, { max: 100, field: 'Nom' });
    const phone = normalizePhone(body.phone);
    if (!validPhone(phone)) throw bad('Numéro de téléphone invalide');
    const [dup] = await db.select({ id: users.id }).from(users).where(and(eq(users.phone, phone), ne(users.id, old.id)));
    if (dup) throw bad('Ce numéro est déjà utilisé par un autre compte');
    const active = body.active === undefined ? old.active : !!body.active;
    if (old.id === user.id && (!active || role !== old.role)) throw bad('Vous ne pouvez pas désactiver votre propre compte ni changer votre rôle');
    await db.transaction(async (tx) => {
      await tx.update(users).set({ name, phone, email: str(body.email, { max: 200, field: 'E-mail' }), role, active, updatedAt: new Date() }).where(eq(users.id, old.id));
      const zones = role === 'chef_chantier' ? await zonesFrom(tx, p.id, body.zones ?? null) : null;
      if (!Array.isArray(body.projects) || body.projects.includes(p.id)) {
        await tx.insert(projectMembers).values({ projectId: p.id, userId: old.id, zones, createdBy: user.id })
          .onConflictDoUpdate({ target: [projectMembers.projectId, projectMembers.userId], set: { zones } });
      }
      await setMemberships(tx, old.id, body.projects, null, user.id);
      if (!active) await destroyUserSessions(tx, old.id);
      const worker = await saveWorker(tx, old.id, role, body);
      await log(tx, ctx, 'update', 'user', old.id, { name: old.name, phone: old.phone, role: old.role, active: old.active }, { name, phone, role, active, zones, ...(worker || {}) });
    });
    return { id: old.id };
  });
}

/** New temporary password: the person must change it at next login; their sessions are closed. */
export async function resetPasswordAction(id: string, password: string) {
  return act(async () => {
    const ctx = await actionCtx('manage_users');
    const target = await manageable(ctx, id);
    if (!validPassword(password)) throw bad('Le mot de passe doit contenir au moins 6 caractères');
    await ctx.db.update(users).set({ passwordHash: await hashPassword(password), mustChangePassword: true, updatedAt: new Date() }).where(eq(users.id, target.id));
    await destroyUserSessions(ctx.db, target.id);
    await log(ctx.db, ctx, 'password_reset', 'user', target.id);
    return true;
  });
}
