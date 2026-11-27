import { hotelLists, listFloors, listRooms } from '@/features/rooms/queries';
import { PlansSection } from '@/features/plans/plans-section';
import { StructureView } from '@/features/structure/structure-view';
import { hasPerm, pageCtx } from '@/server/context';

export const metadata = { title: 'Structure de l’hôtel' };

export default async function StructurePage() {
  const ctx = await pageCtx('view_structure');
  const [floors, rooms, lists] = await Promise.all([listFloors(ctx), listRooms(ctx), hotelLists(ctx)]);
  return (
    <StructureView
      floors={floors}
      rooms={rooms.map((r) => ({ id: r.id, number: r.number, floorId: r.floorId, status: r.status, livreeAt: r.livreeAt, lot: r.lot }))}
      lists={lists}
      admin={hasPerm(ctx, 'manage_structure')}
      plans={<PlansSection />}
    />
  );
}
