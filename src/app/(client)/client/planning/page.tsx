import { Card, PageHead } from '@/components/ui/card';
import { Gantt } from '@/features/planning/gantt';
import { planning } from '@/features/planning/queries';
import { pageCtx } from '@/server/context';

export const metadata = { title: 'Planning' };

/** Client: planned dates of the lots (read only), with the real progress of each lot. */
export default async function ClientPlanning() {
  const { rows, deadline } = await planning(await pageCtx('view_client_portal'));
  return (
    <>
      <PageHead title="Planning des travaux" subtitle="Dates prévues de chaque lot, dans l’ordre du chantier : du premier corps de métier qui entre au dernier qui sort." />
      <Card><Gantt rows={rows} deadline={deadline} /></Card>
    </>
  );
}
