import { asc } from 'drizzle-orm';
import { manageableRoles } from '@/domain/permissions';
import { listFloors } from '@/features/rooms/queries';
import { listUsers } from '@/features/users/queries';
import { UsersView } from '@/features/users/users-view';
import { pageCtx } from '@/server/context';
import { trades } from '@/server/db/schema';

export const metadata = { title: 'Utilisateurs' };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ tous?: string; ajouter?: string }> }) {
  const ctx = await pageCtx('manage_users');
  const sp = await searchParams;
  const all = sp.tous === '1';
  const [users, floors, tradeList] = await Promise.all([
    listUsers(ctx, all), listFloors(ctx),
    ctx.db.select({ code: trades.code, label: trades.labelFr }).from(trades).orderBy(asc(trades.sort)),
  ]);
  return (
    <UsersView users={users} all={all} hotelName={ctx.project.hotelName} roles={manageableRoles(ctx.user.role)}
      floors={floors.map((f) => ({ id: f.id, name: f.name }))} hotels={ctx.projects.map((p) => ({ id: p.id, name: p.hotelName }))}
      tradeList={tradeList} currentHotel={ctx.project.id} openAdd={!!sp.ajouter} />
  );
}
