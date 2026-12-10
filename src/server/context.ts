import 'server-only';
import { and, asc, eq, sql } from 'drizzle-orm';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { can, PERMISSIONS, READ_ONLY_ACTIONS, type Permission } from '@/domain/permissions';
import { userFromCookie, type SessionUser } from '@/server/auth/session';
import { getDb, type DB } from '@/server/db';
import { projectMembers, projects, trades, workers, type Project, type Room } from '@/server/db/schema';
import { AppError, forbidden, notFound } from '@/server/errors';

export type Ctx = {
  db: DB;
  user: SessionUser;
  /** The hotel chosen by the user (hotel switcher). Every request works inside it. */
  project: Project | null;
  projects: Project[];
  permissions: Permission[];
  /** Floors the user may see: null = all; array = only those floors. */
  scope: string[] | null;
  worker: { tradeCode: string; tradeLabel: string } | null;
  ip: string | null;
};

/** Hotels a user can open: all of them for an admin, otherwise those where they are a member. */
export async function userProjects(db: DB, user: { id: string; role: string }) {
  const order = [sql`${projects.archivedAt} IS NOT NULL`, asc(projects.createdAt)];
  if (user.role === 'admin') return db.select().from(projects).orderBy(...order);
  return db.select({ p: projects }).from(projects).innerJoin(projectMembers, eq(projectMembers.projectId, projects.id))
    .where(eq(projectMembers.userId, user.id)).orderBy(...order).then((r) => r.map((x) => x.p));
}

/** Request context, computed once per request. null = not signed in. */
export const getCtx = cache(async (): Promise<Ctx | null> => {
  const user = await userFromCookie();
  if (!user) return null;
  const db = await getDb();
  const list = await userProjects(db, user);
  const project = list.find((p) => p.id === user.currentProjectId) || list.find((p) => !p.archivedAt) || list[0] || null;
  let scope: string[] | null = null;
  if (user.role === 'chef_chantier') {
    if (!project) scope = [];
    else {
      const [m] = await db.select({ zones: projectMembers.zones }).from(projectMembers)
        .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, user.id)));
      scope = !m ? [] : m.zones ?? null;
    }
  } else if (!['admin', 'client', 'ouvrier'].includes(user.role)) scope = [];
  let worker: Ctx['worker'] = null;
  if (user.role === 'ouvrier') {
    const [w] = await db.select({ tradeCode: workers.tradeCode, tradeLabel: trades.labelFr }).from(workers)
      .innerJoin(trades, eq(trades.code, workers.tradeCode)).where(eq(workers.userId, user.id));
    worker = w || null;
  }
  const h = await headers();
  const ip = (h.get('x-forwarded-for') || '').split(',')[0].trim() || h.get('x-real-ip') || null;
  return { db, user, project, projects: list, permissions: PERMISSIONS.filter((p) => can(user.role, p)), scope, worker, ip };
});

/** For pages: signed in (else → login), password changed, optional permission. */
export async function pageCtx(permission?: Permission): Promise<Ctx & { project: Project }> {
  const ctx = await getCtx();
  if (!ctx) redirect('/connexion');
  if (ctx.user.mustChangePassword) redirect('/mot-de-passe');
  // The client only ever sees the client portal: every internal page sends them there.
  if (ctx.user.role === 'client' && permission !== 'view_client_portal') redirect('/client');
  if (permission && !can(ctx.user.role, permission)) redirect('/');
  if (!ctx.project) throw new AppError(409, "Aucun hôtel : terminez d'abord la configuration");
  return ctx as Ctx & { project: Project };
}

/**
 * For Server Actions and route handlers. Throws AppError (401/403).
 * `write`: refuses changes in an archived hotel (read-only), except the always-allowed actions.
 */
export async function actionCtx(permission?: Permission, { write = true } = {}): Promise<Ctx & { project: Project }> {
  const ctx = await getCtx();
  if (!ctx) throw new AppError(401, 'Connexion requise');
  // The client portal is read-only: no internal action is ever allowed to a client.
  if (ctx.user.role === 'client') throw forbidden();
  if (permission && !can(ctx.user.role, permission)) throw forbidden();
  if (!ctx.project) throw new AppError(409, "Aucun hôtel : terminez d'abord la configuration");
  if (write && ctx.project.archivedAt) {
    throw new AppError(403, 'Cet hôtel est archivé : consultation seulement. Réactivez-le dans Paramètres pour le modifier.');
  }
  return ctx as Ctx & { project: Project };
}

export const hasPerm = (ctx: Ctx, p: Permission) => ctx.permissions.includes(p);

export function canSeeRoom(ctx: Ctx, room: Pick<Room, 'projectId' | 'floorId'> | null | undefined) {
  if (!room || !ctx.project || room.projectId !== ctx.project.id) return false;
  if (!hasPerm(ctx, 'view_structure')) return false;
  return ctx.scope === null || ctx.scope.includes(room.floorId);
}

/** Permission + room visible + not archived; a finished ("livrée") room is read-only until the admin reopens it. */
export function assertRoom(ctx: Ctx, room: Room | null | undefined, action: Permission): asserts room is Room {
  if (!can(ctx.user.role, action)) throw forbidden();
  if (!room || room.archivedAt) throw notFound('Chambre introuvable');
  if (!canSeeRoom(ctx, room)) throw new AppError(403, 'Cette chambre est hors de votre zone');
  if (room.livreeAt && !READ_ONLY_ACTIONS.has(action)) {
    throw new AppError(403, `Chambre ${room.number} terminée${room.lot ? ` (phase ${room.lot})` : ''} : consultation seulement. L’admin peut la rouvrir.`);
  }
}
