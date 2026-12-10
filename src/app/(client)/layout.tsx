import { Shell, type NavItem } from '@/components/shell/sidebar';
import { hasPerm, pageCtx } from '@/server/context';

/** Client portal: same look as the app, its own short menu, no internal page reachable from here. */
export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const ctx = await pageCtx('view_client_portal');
  const { project } = ctx;
  const nav: NavItem[] = [
    // Phase 01 / Phase 02 are opened from the overview (their cards), not from the menu.
    { href: '/client', label: 'Vue d’ensemble', exact: true, also: ['/client/phase'] },
    { href: '/client/chambres', label: 'Chambres' },
    { href: '/client/avancement', label: 'Avancement des travaux' },
    { href: '/client/planning', label: 'Planning' },
  ];
  // An admin previews the portal: give them the way back to the management interface.
  if (hasPerm(ctx, 'view_dashboard')) nav.push({ href: '/tableau-de-bord', label: '← Interface de gestion' });
  return (
    <Shell nav={nav} hotels={ctx.projects.map((h) => ({ id: h.id, name: h.hotelName, archived: !!h.archivedAt }))}
      current={{ id: project.id, name: project.hotelName, archived: !!project.archivedAt }}
      canManage={false} user={{ name: ctx.user.name, role: ctx.user.role }} archived={false}>
      {children}
    </Shell>
  );
}
