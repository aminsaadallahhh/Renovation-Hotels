import { notFound } from 'next/navigation';
import { Card, Empty, PageHead } from '@/components/ui/card';
import { Segmented } from '@/components/ui/segmented';
import { clientPortal, lotSummary, type Status } from '@/features/client/queries';
import { plannedTotal } from '@/domain/phase2-plan';
import { BigPct, Counts, LotsCard, PctRow, RoomTile, STATUS_LABEL, StatusTag, phaseName } from '@/features/client/ui';
import { pageCtx } from '@/server/context';

export const metadata = { title: 'Phase · Espace client' };
const FILTERS = ['tous', 'en_cours', 'termine', 'pas_commence'] as const;

export default async function ClientPhase({ params, searchParams }: {
  params: Promise<{ n: string }>; searchParams: Promise<{ zone?: string; statut?: string }>;
}) {
  const { n } = await params;
  const sp = await searchParams;
  const d = await clientPortal(await pageCtx('view_client_portal'));
  const ph = d.phases.find((x) => String(x.n) === n);
  if (!ph) notFound();
  const withRooms = ph.areas.filter((a) => a.rooms.length);
  const zone = withRooms.find((a) => a.code === sp.zone) || withRooms[0];
  const filter = (FILTERS as readonly string[]).includes(sp.statut || '') ? sp.statut! : 'tous';
  const shown = zone ? zone.rooms.filter((r) => filter === 'tous' || r.status === filter) : [];
  const floors = [...new Set(shown.map((r) => r.floor))];
  const q = (o: { zone?: string; statut?: string }) => {
    const s = new URLSearchParams({ ...(zone ? { zone: zone.code } : {}), ...(filter !== 'tous' ? { statut: filter } : {}), ...o });
    if (s.get('statut') === 'tous') s.delete('statut');
    return `/client/phase/${ph.n}${s.size ? `?${s}` : ''}`;
  };

  const plannedAreas = ph.areas.filter((a) => a.planned);
  const plannedGrid = plannedAreas.length ? (
            <div className="grid gap-5 lg:grid-cols-3 [&>*]:mb-0">
              {plannedAreas.map((a) => (
                <Card key={a.code}>
                  <div className="mb-3 flex items-center justify-between gap-2"><h2 className="mb-0">{a.label}</h2><StatusTag status="pas_commence" /></div>
                  <p className="mb-3 text-[28px] leading-none font-semibold tabular-nums text-phase2">{a.size} <span className="text-sm font-normal text-ink-2">chambres prévues</span></p>
                  <ul className="divide-y divide-line-2 text-sm">
                    {a.planned!.floors.map((fl) => (
                      <li key={fl.floor} className="py-2">
                        <div className="flex justify-between"><b>{fl.floor}</b><span className="tabular-nums">{plannedTotal(fl)}</span></div>
                        <div className="text-xs text-ink-2">{fl.types.map(([t, n]) => `${n} ${t.toLowerCase()}`).join(' · ')}</div>
                      </li>
                    ))}
                  </ul>
                </Card>
              ))}
            </div>
    ) : null;

  return (
    <>
      <PageHead title={<span className={ph.n === 2 ? 'text-phase2' : undefined}>{phaseName(ph.n)}</span>}
        subtitle={ph.rooms ? `${ph.rooms} chambres réparties en ${withRooms.length} zone${withRooms.length > 1 ? 's' : ''}.` : ph.planned ? `${ph.planned} chambres prévues. Les travaux de cette phase n’ont pas encore commencé.` : 'Cette phase n’a pas encore commencé.'} />
      {!ph.rooms && ph.planned ? (
        <>
          <Card className="rise border-phase2/30"><BigPct pct={0} status="pas_commence" phase={ph.n} label={`Avancement de la ${phaseName(ph.n).toLowerCase()}`} />
            <p className="mt-4 text-sm text-ink-2">Les numéros de chambres de cette phase seront ajoutés au démarrage des travaux. L’avancement s’affichera alors ici, chambre par chambre et lot par lot.</p></Card>
          {plannedGrid}
        </>
      ) : !ph.rooms ? (
        <Empty>
          <p className="mb-1 text-[17px] font-medium text-ink">Pas encore commencée</p>
          <p>Aucune zone de cette phase n’est en travaux pour le moment{ph.areas.length ? ` (${ph.areas.map((a) => a.label).join(', ')})` : ''}.</p>
        </Empty>
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-2 [&>*]:mb-0">
            <Card className="rise"><BigPct phase={ph.n} pct={ph.pct} status={ph.status} label={`Avancement de la ${phaseName(ph.n).toLowerCase()}`} /><div className="mt-5"><Counts counts={ph.counts} noun="chambres" /></div></Card>
            <Card>
              <h2>Zones</h2>
              {withRooms.map((a) => (
                <PctRow key={a.code} label={<>{a.label}{a.code === zone?.code ? <span className="ml-2 text-xs font-normal text-accent">● affichée</span> : null}</>}
                  phase={ph.n} pct={a.pct} status={a.status} href={q({ zone: a.code, statut: 'tous' })} sub={`${a.rooms.length} chambres · ${a.counts.termine} terminée${a.counts.termine > 1 ? 's' : ''}`} />
              ))}
            </Card>
          </div>
          {zone ? (
            <section className="mt-8">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div><h2 className="mb-0">{zone.label}</h2><p className="text-sm text-ink-2">{zone.pct}% · {zone.rooms.length} chambres. Touchez une chambre pour voir le détail par lot.</p></div>
                <Segmented label="Filtrer les chambres" items={FILTERS.map((f) => ({ key: f, active: f === filter, href: q({ statut: f }),
                  label: f === 'tous' ? `Toutes (${zone.rooms.length})` : `${STATUS_LABEL[f as Status]} (${zone.counts[f as Status]})` }))} />
              </div>
              {floors.length ? floors.map((f) => (
                <div key={f} className="mb-6">
                  <h3 className="mb-3 text-[15px] text-ink-2">{f}</h3>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
                    {shown.filter((r) => r.floor === f).map((r) => <RoomTile key={r.id} room={r} />)}
                  </div>
                </div>
              )) : <Empty>Aucune chambre dans ce filtre.</Empty>}
              <LotsCard phase={ph.n} lots={lotSummary(zone.rooms)} title={`Avancement par lot · ${zone.label}`} />
            </section>
          ) : null}
          {plannedGrid ? <section className="mt-8"><h2>Zones prévues</h2>{plannedGrid}</section> : null}
        </>
      )}
    </>
  );
}
