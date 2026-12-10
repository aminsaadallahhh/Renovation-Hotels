import { Card, Empty, PageHead } from '@/components/ui/card';
import { clientPortal, type Status } from '@/features/client/queries';
import { FilterSelect } from '@/features/client/room-filters';
import { RoomTile, TileLegend, phaseName } from '@/features/client/ui';
import { pageCtx } from '@/server/context';

export const metadata = { title: 'Chambres · Espace client' };

/** All the rooms of the hotel, as on the site's room grid, with four filters only: phase, étage, bloc and type. */
export default async function ClientRooms({ searchParams }: { searchParams: Promise<{ phase?: string; etage?: string; bloc?: string; type?: string }> }) {
  const sp = await searchParams;
  const d = await clientPortal(await pageCtx('view_client_portal'));
  const areas = [...d.phases.flatMap((p) => p.areas), ...d.unplanned];
  const phase = sp.phase === '1' || sp.phase === '2' ? Number(sp.phase) : null;
  const inPhase = d.rooms.filter((r) => !phase || r.phase === phase);
  const etages = [...new Map(inPhase.map((r) => [r.floor, r.level])).entries()].sort((a, b) => a[1] - b[1]).map(([f]) => f);
  const etage = sp.etage && etages.includes(sp.etage) ? sp.etage : null;
  const inEtage = inPhase.filter((r) => !etage || r.floor === etage);
  const zones = areas.filter((a) => (!phase || a.phase === phase) && inEtage.some((r) => r.area === a.code));
  const bloc = zones.some((a) => a.code === sp.bloc) ? sp.bloc! : null;
  const types = [...new Set(inEtage.filter((r) => !bloc || r.area === bloc).map((r) => r.type))].sort((a, b) => a.localeCompare(b, 'fr'));
  const type = sp.type && types.includes(sp.type) ? sp.type : null;
  const shown = inEtage.filter((r) => (!bloc || r.area === bloc) && (!type || r.type === type));
  const counts: Record<Status, number> = { termine: 0, en_cours: 0, pas_commence: 0 };
  for (const r of shown) counts[r.status]++;
  const label = new Map(areas.map((a) => [a.code, a.label]));
  // Group as on site: by zone, then by floor.
  const groups = [...new Set(shown.map((r) => `${r.area}|${r.floor}`))].map((k) => {
    const [area, floor] = k.split('|');
    return { key: k, title: `${label.get(area) || 'Autres chambres'} · ${floor}`, rooms: shown.filter((r) => r.area === area && r.floor === floor) };
  });
  const planned = (!phase || phase === 2) && !etage && !bloc && !type ? d.phases[1].planned : 0;

  return (
    <>
      <PageHead title="Chambres" subtitle={`${shown.length} chambre${shown.length > 1 ? 's' : ''} affichée${shown.length > 1 ? 's' : ''} sur ${d.total}. Touchez une chambre pour voir ses travaux lot par lot.`} />
      <Card className="rise">
        <div className="grid grid-cols-2 gap-3">
          <FilterSelect name="phase" label="Phase" options={d.phases.map((p) => ({ value: String(p.n), label: phaseName(p.n) }))} />
          <FilterSelect name="etage" label="Étage" options={etages.map((f) => ({ value: f, label: f }))} />
          <FilterSelect name="bloc" label="Bloc" options={zones.map((a) => ({ value: a.code, label: a.label }))} />
          <FilterSelect name="type" label="Type de chambre" options={types.map((t) => ({ value: t, label: t }))} />
        </div>
        <div className="mt-4"><TileLegend counts={counts} /></div>
      </Card>
      {groups.length ? groups.map((g) => (
        <section key={g.key} className="mb-6">
          <h3 className="mb-3 text-[15px] text-ink-2">{g.title} <span className="text-ink-3">· {g.rooms.length}</span></h3>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
            {g.rooms.map((r) => <RoomTile key={r.id} room={r} />)}
          </div>
        </section>
      )) : <Empty>{phase === 2 ? 'Aucune chambre numérotée en phase 02 pour le moment.' : 'Aucune chambre avec ces filtres.'}</Empty>}
      {planned ? (
        <p className="text-sm text-ink-2">{phaseName(2)} : {planned} chambres prévues (Extension, Bloc A, Bloc B). Elles apparaîtront ici dès que leurs numéros seront saisis.</p>
      ) : null}
    </>
  );
}
