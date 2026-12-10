import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card, PageHead } from '@/components/ui/card';
import { clientPortal } from '@/features/client/queries';
import { BigPct, Legend, PctRow, StatusTag, phaseName } from '@/features/client/ui';
import { pageCtx } from '@/server/context';

const LOTS_LABEL = { termine: 'Lots terminés', en_cours: 'Lots en cours', pas_commence: 'Lots pas commencés' } as const;

export const metadata = { title: 'Chambre · Espace client' };

export default async function ClientRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await clientPortal(await pageCtx('view_client_portal'));
  // Only rooms of the client's hotel, not archived: anything else is « not found ».
  const r = d.rooms.find((x) => x.id === id);
  if (!r) notFound();
  const areaLabel = [...d.phases.flatMap((p) => p.areas), ...d.unplanned].find((a) => a.code === r.area)?.label;
  const back = r.phase ? `/client/phase/${r.phase}?zone=${r.area}` : '/client';
  const groups = (['termine', 'en_cours', 'pas_commence'] as const).map((s) => [s, r.lots.filter((l) => l.status === s).length] as const);
  return (
    <>
      <p className="mb-3 text-sm"><Link href={back}>← {areaLabel || 'Retour'}</Link></p>
      <PageHead title={`Chambre ${r.number}`} subtitle={[r.type, r.floor, areaLabel, r.phase ? phaseName(r.phase) : null].filter(Boolean).join(' · ')} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] [&>*]:mb-0">
        <Card className="rise self-start">
          <BigPct pct={r.pct} status={r.status} label="Avancement de la chambre" />
          {r.lots.length ? (
            <ul className="mt-5 space-y-1.5 text-sm">
              {groups.map(([s, n]) => <li key={s} className="flex justify-between"><span className="text-ink-2">{LOTS_LABEL[s]}</span><b className="tabular-nums">{n}</b></li>)}
            </ul>
          ) : null}
        </Card>
        <Card>
          <h2>Travaux lot par lot</h2>
          {r.lots.length ? r.lots.map((l) => (
            <PctRow key={l.code} label={<span className="flex items-center gap-2">{l.label}<StatusTag status={l.status} /></span>} pct={l.pct} status={l.status} />
          )) : <p className="text-ink-2">Aucun travail planifié dans cette chambre pour le moment.</p>}
          <Legend />
        </Card>
      </div>
    </>
  );
}
