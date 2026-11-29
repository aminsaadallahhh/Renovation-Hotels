'use server';
import { count, eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { act, req } from '@/server/action';
import { log } from '@/server/audit';
import { hashPassword, normalizePhone, validPassword, validPhone, verifyPassword } from '@/server/auth/password';
import { createSession, destroySession, loginBlocked, loginFailed, loginSucceeded } from '@/server/auth/session';
import { getCtx } from '@/server/context';
import { getDb } from '@/server/db';
import { buildings, projectMembers, projects, users } from '@/server/db/schema';
import { seedProjectLists } from '@/server/db/seed';
import { AppError, bad } from '@/server/errors';

export async function needsSetup() {
  const db = await getDb();
  const [{ n }] = await db.select({ n: count() }).from(users);
  return n === 0;
}

/** First use: creates the hotel and the administrator account. */
export async function setupAction(input: { hotelName: string; name: string; phone: string; password: string }) {
  return act(async () => {
    const db = await getDb();
    if (!(await needsSetup())) throw new AppError(409, 'La configuration est déjà faite');
    const hotel = req(input.hotelName, { field: "Nom de l'hôtel" });
    const name = req(input.name, { field: 'Votre nom' });
    const phone = normalizePhone(input.phone);
    if (!validPhone(phone)) throw bad('Numéro de téléphone invalide');
    if (!validPassword(input.password)) throw bad('Le mot de passe doit contenir au moins 6 caractères');
    const passwordHash = await hashPassword(input.password);
    const userId = crypto.randomUUID(), projectId = crypto.randomUUID();
    await db.transaction(async (tx) => {
      await tx.insert(users).values({ id: userId, name, phone, passwordHash, role: 'admin', currentProjectId: projectId });
      await tx.insert(projects).values({ id: projectId, name: `Rénovation ${hotel}`, hotelName: hotel, createdBy: userId });
      await tx.insert(buildings).values({ projectId, name: 'Bâtiment principal', createdBy: userId });
      await tx.insert(projectMembers).values({ projectId, userId, zones: null, createdBy: userId });
      await seedProjectLists(tx, projectId);
      await log(tx, { user: { id: userId }, project: { id: projectId } }, 'setup', 'project', projectId, null, { hotel });
    });
    await createSession(db, userId);
    return { ok: true };
  });
}

export async function loginAction(input: { phone: string; password: string }) {
  return act(async () => {
    const db = await getDb();
    const phone = normalizePhone(input.phone);
    // Same rule as the desktop app: the number tried, or the visitor's IP address when no number is given.
    const h = await headers();
    const ip = (h.get('x-forwarded-for') || '').split(',')[0].trim() || h.get('x-real-ip') || 'unknown';
    const key = phone || `ip:${ip}`;
    if (await loginBlocked(db, key)) throw new AppError(429, 'Trop d’essais. Réessayez dans 15 minutes.');
    const [u] = await db.select().from(users).where(eq(users.phone, phone));
    const ok = !!u && u.active && typeof input.password === 'string' && (await verifyPassword(input.password, u.passwordHash));
    if (!ok) {
      await loginFailed(db, key);
      throw new AppError(401, 'Numéro ou mot de passe incorrect');
    }
    await loginSucceeded(db, key);
    await createSession(db, u.id);
    await log(db, { user: u, project: u.currentProjectId ? { id: u.currentProjectId } : null }, 'login', 'user', u.id);
    return { mustChangePassword: u.mustChangePassword, role: u.role };
  });
}

export async function logoutAction() {
  return act(async () => { await destroySession(); return true; });
}

export async function changePasswordAction(input: { current: string; next: string }) {
  return act(async () => {
    const ctx = await getCtx();
    if (!ctx) throw new AppError(401, 'Connexion requise');
    const [u] = await ctx.db.select().from(users).where(eq(users.id, ctx.user.id));
    if (!(await verifyPassword(String(input.current || ''), u.passwordHash))) throw bad('Mot de passe actuel incorrect');
    if (!validPassword(input.next)) throw bad('Le nouveau mot de passe doit contenir au moins 6 caractères');
    await ctx.db.update(users).set({ passwordHash: await hashPassword(input.next), mustChangePassword: false, updatedAt: new Date() })
      .where(eq(users.id, u.id));
    await log(ctx.db, ctx, 'password_change', 'user', u.id);
    return true;
  });
}
