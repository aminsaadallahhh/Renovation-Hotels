import { notFound } from 'next/navigation';
import { PlanEditor } from '@/features/plans/plan-editor';
import { listPlans } from '@/features/plans/queries';
import { listFloors } from '@/features/rooms/queries';
import { hasPerm, pageCtx } from '@/server/context';

export const metadata = { title: 'Plan d’étage' };

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx('number_plans');
  const { id } = await params;
  const [plan] = await listPlans(ctx, id);
  if (!plan) notFound();
  const floors = await listFloors(ctx);
  return <PlanEditor plan={plan} floors={floors.map((f) => ({ id: f.id, name: f.name }))} canCreate={hasPerm(ctx, 'manage_structure')} />;
}
