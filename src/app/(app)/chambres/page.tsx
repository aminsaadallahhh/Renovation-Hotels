import { hotelLists, listFloors, listRooms, lotsSummary } from '@/features/rooms/queries';
import { RoomsBrowser } from '@/features/rooms/rooms-browser';
import { hasPerm, pageCtx } from '@/server/context';

export const metadata = { title: 'Chambres' };

type SP = { etage?: string; statut?: string; priorite?: string; tranche?: string; selection?: string; ajouter?: string; ferme?: string };

export default async function RoomsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await pageCtx('view_structure');
  const sp = await searchParams;
  const [floors, rooms, lists, lots] = await Promise.all([listFloors(ctx), listRooms(ctx), hotelLists(ctx), lotsSummary(ctx)]);
  return (
    <RoomsBrowser
      rooms={rooms}
      floors={floors.map((f) => ({ id: f.id, name: f.name }))}
      lists={lists}
      lots={lots.lots.map((x) => x.lot).sort((a, b) => a - b)}
      unassigned={lots.unassigned}
      perms={{ admin: hasPerm(ctx, 'manage_structure'), editor: hasPerm(ctx, 'edit_rooms'), verify: hasPerm(ctx, 'verify_work') }}
      initial={{ floor: sp.etage, status: sp.statut, priority: sp.priorite, lot: sp.tranche, selection: !!sp.selection, add: !!sp.ajouter, closed: !!sp.ferme }}
    />
  );
}
