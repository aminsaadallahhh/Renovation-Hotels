import { Card, PageHead } from '@/components/ui/card';
import { PlanningEditor } from '@/features/planning/planning-editor';
import { planning } from '@/features/planning/queries';
import { hasPerm, pageCtx } from '@/server/context';

export const metadata = { title: 'Planning' };

export default async function PlanningPage() {
  const ctx = await pageCtx('view_dashboard');
  const { rows, deadline } = await planning(ctx);
  const canEdit = hasPerm(ctx, 'manage_planning');
  return (
    <>
      <PageHead title="Planning des lots" subtitle={canEdit ? 'Cliquez un lot pour fixer ses dates de début et de fin. Les lots suivent l’ordre du chantier : le premier qui entre en haut, le dernier qui sort en bas.' : 'Dates prévues de chaque lot, dans l’ordre du chantier.'} />
      <Card><PlanningEditor rows={rows} deadline={deadline} canEdit={canEdit} /></Card>
    </>
  );
}
