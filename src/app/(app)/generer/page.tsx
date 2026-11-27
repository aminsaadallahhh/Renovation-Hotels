import { GenerateView } from '@/features/import/import-views';
import { hotelLists, listFloors, lotsSummary } from '@/features/rooms/queries';
import { pageCtx } from '@/server/context';

export const metadata = { title: 'Créer une série de chambres' };

export default async function GeneratePage() {
  const ctx = await pageCtx('manage_structure');
  const [floors, lists, lots] = await Promise.all([listFloors(ctx), hotelLists(ctx), lotsSummary(ctx)]);
  return <GenerateView floors={floors.map((f) => ({ id: f.id, name: f.name }))} lists={lists} lots={lots.lots.map((l) => l.lot)} />;
}
