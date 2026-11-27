import { redirect } from 'next/navigation';
import { pageCtx } from '@/server/context';

/** Home: workers land on their tasks, everyone else on the dashboard. */
export default async function Home() {
  const ctx = await pageCtx();
  redirect(ctx.user.role === 'ouvrier' ? '/mes-taches' : '/tableau-de-bord');
}
