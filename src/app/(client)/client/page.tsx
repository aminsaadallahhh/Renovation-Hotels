import Link from 'next/link';
import { Card, PageHead } from '@/components/ui/card';
import { clientPlans, clientPortal, lotSummary } from '@/features/client/queries';
import { PlansTabs } from '@/features/plans/plans-tabs';
import { Gantt } from '@/features/planning/gantt';
import { planning } from '@/features/planning/queries';
import { BigPct, Counts, Legend, LotsCard, PctRow, PhaseTag, StatusTag } from '@/features/client/ui';
import { cn } from '@/lib/utils';
import { fmtDate } from '@/lib/utils';
import { pageCtx } from '@/server/context';

export const metadata = { title: 'Espace client' };

export default async function ClientOverview() {
  const ctx = await pageCtx('view_client_portal');
  const d = await clientPortal(ctx);
  const [plans, plan] = await Promise.all([clientPlans(ctx, d.rooms), planning(ctx)]);
  const p = d.project;
  const dates = p.start ? `${fmtDate(p.start, false)} → ${p.end ? fmtDate(p.end, false) : '…'}` : null;
  const areas = [...d.phases.flatMap((ph) => ph.areas), ...d.unplanned].filter((a) => a.size);
  return (
    <>
      <PageHead title={p.hotel} subtitle={`Suivi de la rénovation${p.address ? ` · ${p.address}` : ''}${dates ? ` · ${dates}` : ''}`} />
      {/* Computer: left = floor plan + overall progress, right = planning (same height); phone: one under the other. */}
      <div className="mb-5 grid gap-5 lg:grid-cols-[5fr_7fr] [&>*]:min-w-0">
        <div className="flex flex-col gap-5 [&>*]:mb-0">
          {plans.length ? <PlansTabs plans={plans} roomBase="/client/chambre" /> : null}
        <Card className="rise mb-0">
          <BigPct pct={d.pct} status={d.status} label="Avancement global de la rénovation" />
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {d.phases.map((ph) => (
              <Link key={ph.n} href={`/client/phase/${ph.n}`}
                className={cn('press flex flex-col gap-2 rounded-[16px] p-4 text-ink no-underline hover:bg-hover hover:no-underline', ph.n === 2 ? 'border border-phase2/30 bg-phase2-bg' : 'bg-sunken')}>
                <span><PhaseTag n={ph.n} /></span>
                <b className={cn('text-[28px] leading-none tabular-nums', ph.n === 2 && 'text-phase2')}>{ph.pct}%</b>
                <span className="text-xs text-ink-2">{ph.rooms ? `${ph.rooms} chambres · ${ph.areas.filter((a) => a.rooms.length).length} zones` : ph.planned ? `${ph.planned} chambres prévues · ${ph.areas.filter((a) => a.size).length} zones` : 'Pas encore de zone en travaux'}</span>
                <span><StatusTag status={ph.status} /></span>
              </Link>
            ))}
          </div>
        </Card>
        </div>
        <Card className="mb-0">
          <h2>Planning des travaux</h2>
          <p className="mb-4 text-sm text-ink-2">Dates prévues de chaque lot, dans l’ordre du chantier : du premier corps de métier qui entre au dernier qui sort.</p>
          <Gantt rows={plan.rows} deadline={plan.deadline} defaultScale="mois" />
        </Card>
      </div>
      <div className="grid gap-5 lg:grid-cols-2 [&>*]:mb-0">
        <Card>
          <h2>Chambres</h2>
          <Counts counts={d.counts} noun="chambres" />
          <p className="mt-3 text-sm text-ink-2">{d.total} chambres suivies{d.phases[1].planned ? ` · ${d.phases[1].planned} chambres prévues en phase 02` : ''}.</p>
        </Card>
        <Card>
          <h2>Avancement par zone</h2>
          {areas.length ? areas.map((a) => (
            <PctRow key={a.code} phase={a.phase} label={a.label} pct={a.pct} status={a.status} href={a.phase ? `/client/phase/${a.phase}?zone=${a.code}` : undefined}
              sub={<span className="inline-flex flex-wrap items-center gap-2">{a.phase ? <PhaseTag n={a.phase} /> : 'Phase à confirmer'}{a.planned ? `${a.size} chambres prévues · pas encore commencé` : `${a.rooms.length} chambres · ${a.counts.termine} terminée${a.counts.termine > 1 ? 's' : ''}`}</span>} />
          )) : <p className="text-ink-2">Aucune zone en travaux pour le moment.</p>}
        </Card>
        <div className="lg:col-span-2">
          <LotsCard lots={lotSummary(d.rooms)} title="Avancement par lot de travaux" />
          <Legend />
        </div>
      </div>
    </>
  );
}
