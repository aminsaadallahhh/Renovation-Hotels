import 'server-only';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { manageableRoles } from '@/domain/permissions';
import type { Ctx } from '@/server/context';
import { projectMembers, trades, users, workers, type Project } from '@/server/db/schema';

export async function listUsers(ctx: Ctx & { project: Project }, all: boolean) {
  const roles = manageableRoles(ctx.user.role);
  if (!roles.length) return [];
  const rows = await ctx.db.select({ u: users, tradeCode: workers.tradeCode, company: workers.company, workerStatus: workers.status, tradeLabel: trades.labelFr })
    .from(users).leftJoin(workers, eq(workers.userId, users.id)).leftJoin(trades, eq(trades.code, workers.tradeCode))
    .where(inArray(users.role, roles)).orderBy(desc(users.active), asc(users.name));
  const members = await ctx.db.select().from(projectMembers);
  return rows.map(({ u, ...w }) => {
    const mine = members.filter((m) => m.userId === u.id);
    return {
      id: u.id, name: u.name, phone: u.phone, email: u.email, role: u.role, active: u.active, mustChangePassword: u.mustChangePassword, createdAt: u.createdAt,
      tradeCode: w.tradeCode, tradeLabel: w.tradeLabel, company: w.company, workerStatus: w.workerStatus,
      zones: u.role === 'chef_chantier' ? mine.find((m) => m.projectId === ctx.project.id)?.zones ?? null : null,
      projects: mine.map((m) => m.projectId),
    };
  }).filter((u) => all || u.role === 'admin' || u.projects.includes(ctx.project.id));
}
export type UserRow = Awaited<ReturnType<typeof listUsers>>[number];
