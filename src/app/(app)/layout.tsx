import { and, asc, count, eq, isNull } from 'drizzle-orm';
import { Shell, type NavItem } from '@/components/shell/sidebar';
import { MarksLayer } from '@/features/rooms/marks';
import { t } from '@/lib/i18n';
import { canSeeRoom, hasPerm, pageCtx } from '@/server/context';
import { defects, roomMarks, rooms } from '@/server/db/schema';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await pageCtx();
  const { db, project } = ctx;
  const p = (perm: Parameters<typeof hasPerm>[1]) => hasPerm(ctx, perm);

  let verifyCount = 0;
  if (p('verify_work')) {
    [{ n: verifyCount }] = await db.select({ n: count() }).from(defects)
      .where(and(eq(defects.projectId, project.id), eq(defects.status, 'ouvert'), eq(defects.workStatus, 'termine')));
  }
  const nav: NavItem[] = [
    p('view_dashboard') && { href: '/tableau-de-bord', label: t('nav.dashboard') },
    p('do_work') && { href: '/mes-taches', label: t('nav.mytasks') },
    p('verify_work') && { href: '/verifier', label: t('nav.verify'), badge: verifyCount },
    p('view_structure') && { href: '/structure', label: t('nav.structure'), also: ['/import'] },
    p('view_structure') && { href: '/chambres', label: t('nav.rooms'), also: ['/generer'] },
    p('view_dashboard') && { href: '/planning', label: t('nav.planning') },
    p('view_reports') && { href: '/rapports', label: t('nav.reports') },
    p('view_dashboard') && { href: '/quantitatif', label: t('nav.quant') },
    p('manage_users') && { href: '/utilisateurs', label: t('nav.users') },
    p('view_audit') && { href: '/journal', label: t('nav.audit') },
    p('view_client_portal') && { href: '/client', label: t('nav.clientPortal') },
    (p('manage_project') || p('number_plans')) && { href: '/parametres', label: t('nav.settings'), also: ['/plans', '/phases'] },
  ].filter(Boolean) as NavItem[];

  // « Pas pu ouvrir » (shared) and my « À revisiter » marks.
  const closed = await db.select({ id: rooms.id, projectId: rooms.projectId, floorId: rooms.floorId }).from(rooms)
    .where(and(eq(rooms.projectId, project.id), isNull(rooms.archivedAt), eq(rooms.pasOuverte, true)));
  const mine = await db.select({ id: rooms.id }).from(roomMarks).innerJoin(rooms, eq(rooms.id, roomMarks.roomId))
    .where(and(eq(roomMarks.userId, ctx.user.id), eq(rooms.projectId, project.id), isNull(rooms.archivedAt))).orderBy(asc(roomMarks.createdAt));
  const marks: [string, 'fermee' | 'revisiter'][] = closed.filter((r) => canSeeRoom(ctx, r)).map((r) => [r.id, 'fermee']);
  const closedIds = new Set(marks.map((m) => m[0]));
  for (const m of mine) if (!closedIds.has(m.id)) marks.push([m.id, 'revisiter']);

  return (
    <Shell
      nav={nav}
      hotels={ctx.projects.map((h) => ({ id: h.id, name: h.hotelName, archived: !!h.archivedAt }))}
      current={{ id: project.id, name: project.hotelName, archived: !!project.archivedAt }}
      canManage={p('manage_project')}
      user={{ name: ctx.user.name, role: ctx.user.role }}
      archived={!!project.archivedAt}
    >
      <MarksLayer initial={marks}>{children}</MarksLayer>
    </Shell>
  );
}
