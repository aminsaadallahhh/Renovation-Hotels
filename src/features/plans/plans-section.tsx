import { pageCtx } from '@/server/context';
import { listPlans } from './queries';
import { PlansTabs } from './plans-tabs';

/** Floor plans block on the Structure page (view only, tap a room to open it). */
export async function PlansSection() {
  const ctx = await pageCtx('view_structure');
  const plans = await listPlans(ctx);
  if (!plans.length) return null;
  return <PlansTabs plans={plans} />;
}
