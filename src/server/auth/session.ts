import 'server-only';
import crypto from 'node:crypto';
import { and, eq, gt, lt } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { getDb, type Q } from '@/server/db';
import { loginAttempts, sessions, users } from '@/server/db/schema';
import { sha256 } from './password';

export const SESSION_COOKIE = 'sid';
const SESSION_DAYS = 30;

export async function createSession(db: Q, userId: string) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 864e5);
  await db.insert(sessions).values({ tokenHash: sha256(token), userId, expiresAt });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', path: '/', maxAge: SESSION_DAYS * 86400,
    secure: process.env.SECURE_COOKIES === '1' || process.env.NODE_ENV === 'production' && process.env.SECURE_COOKIES !== '0',
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
  }
  jar.delete(SESSION_COOKIE);
}

export async function destroyUserSessions(db: Q, userId: string) {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export type SessionUser = {
  id: string; name: string; phone: string; role: string; language: string;
  mustChangePassword: boolean; currentProjectId: string | null;
};

export async function userFromCookie(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const [row] = await db.select({
    id: users.id, name: users.name, phone: users.phone, role: users.role, language: users.language, active: users.active,
    mustChangePassword: users.mustChangePassword, currentProjectId: users.currentProjectId,
  }).from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date())));
  if (!row || !row.active) return null;
  return { id: row.id, name: row.name, phone: row.phone, role: row.role, language: row.language, mustChangePassword: row.mustChangePassword, currentProjectId: row.currentProjectId };
}

// ---------- Too many attempts: 8 failures in 15 minutes block the number (shared across instances) ----------
const WINDOW = 15 * 60 * 1000, MAX_FAILS = 8;

export async function loginBlocked(db: Q, key: string) {
  await db.delete(loginAttempts).where(lt(loginAttempts.firstAt, new Date(Date.now() - WINDOW)));
  const [row] = await db.select().from(loginAttempts).where(eq(loginAttempts.key, key));
  return !!row && row.count >= MAX_FAILS;
}
export async function loginFailed(db: Q, key: string) {
  const [row] = await db.select().from(loginAttempts).where(eq(loginAttempts.key, key));
  if (!row) await db.insert(loginAttempts).values({ key, firstAt: new Date(), count: 1 }).onConflictDoNothing();
  else await db.update(loginAttempts).set({ count: row.count + 1 }).where(eq(loginAttempts.key, key));
}
export async function loginSucceeded(db: Q, key: string) {
  await db.delete(loginAttempts).where(eq(loginAttempts.key, key));
}
