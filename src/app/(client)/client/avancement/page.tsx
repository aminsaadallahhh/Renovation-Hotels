import { Card, PageHead } from '@/components/ui/card';
import { Segmented } from '@/components/ui/segmented';
import { clientPortal, lotSummary, statusOf } from '@/features/client/queries';
import { Legend, LotsCard, PctRow, phaseName } from '@/features/client/ui';
import { pageCtx } from '@/server/context';

export const metadata = { title: 'Avancement · Espace client' };

export default async function ClientProgress({ searchParams }: { searchParams: Promise<{ phase?: string }> }) {
  const sp = await searchParams;
  const d = await clientPortal(await pageCtx('view_client_portal'));
  const ph = d.phases.find((p) => String(p.n) === sp.phase);
  const rs = ph ? d.rooms.filter((r) => r.phase === ph.n) : d.rooms;
  const floors = [...new Map(rs.map((r) => [r.floor, r.level])).entries()].sort((a, b) => a[1] - b[1]).map(([f]) => {
    const x = rs.filter((r) => r.floor === f);
    const pct = Math.round(x.reduce((a, r) => a + r.pct, 0) / x.length);
    return { f, pct, n: x.length, done: x.filter((r) => r.status === 'termine').length };
  });
  return (
    <>
      <PageHead title="Avancement des travaux" subtitle="Chaque lot de travaux, du gros œuvre aux finitions, pour tout l’hôtel ou une phase.">
        <Segmented label="Phase" items={[{ key: 'all', label: 'Tout l’hôtel', active: !ph, href: '/client/avancement' },
          ...d.phases.map((p) => ({ key: String(p.n), label: phaseName(p.n), active: ph?.n === p.n, href: `/client/avancement?phase=${p.n}` }))]} />
      </PageHead>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] [&>*]:mb-0">
        <LotsCard lots={lotSummary(rs)} title="Lot par lot" empty="Aucun travail planifié dans cette phase pour le moment." />
        <Card className="self-start">
          <h2>Par étage</h2>
          {floors.length ? floors.map((f) => (
            <PctRow key={f.f} label={f.f} pct={f.pct} status={statusOf(f.pct)} sub={`${f.n} chambres · ${f.done} terminée${f.done > 1 ? 's' : ''}`} />
          )) : <p className="text-ink-2">Aucune chambre en travaux dans cette phase.</p>}
        </Card>
      </div>
      <Legend />
    </>
  );
}
