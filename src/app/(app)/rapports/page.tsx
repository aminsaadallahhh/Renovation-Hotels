import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { Card, PageHead } from '@/components/ui/card';
import { Pill } from '@/components/ui/pill';
import { reportsIndex } from '@/features/reports/queries';
import { RoomFinder } from '@/features/reports/room-finder';
import { t } from '@/lib/i18n';
import { hasPerm, pageCtx } from '@/server/context';

export const metadata = { title: 'Rapports' };

export default async function ReportsPage() {
  const ctx = await pageCtx('view_reports');
  const d = await reportsIndex(ctx);
  const kpis: [number, string][] = [[d.counts.open, t('reports.openDefects')], [d.counts.critical, t('dashboard.critical')], [d.counts.rooms, t('reports.roomsWithDefects')], [d.counts.resolved, t('reports.resolved')]];
  return (
    <>
      <PageHead title={t('reports.title')} subtitle={t('reports.intro')} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {kpis.map(([v, l]) => <div key={l} className="rounded-card border border-line bg-card p-5"><div className="text-[34px] leading-none font-semibold tracking-[-0.03em] tabular-nums">{v}</div><div className="mt-1.5 text-sm text-ink-2">{l}</div></div>)}
      </div>
      <Card>
        <h2>{t('reports.byTrade')}</h2>
        <p className="text-sm text-ink-2">{t('reports.byTradeHint')}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {d.trades.map((tr) => (
            <Link key={tr.code} href={`/rapports/metier/${tr.code}`} className="flex flex-col rounded-xl border border-line-2 p-3 text-ink no-underline hover:border-line hover:bg-hover">
              <b className="text-sm">{tr.label}</b><span className="text-2xl font-bold">{tr.open}</span><span className="text-xs text-ink-2">{t('reports.openIn', { n: tr.rooms })}</span>
            </Link>
          ))}
        </div>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2>{t('reports.byWorker')}</h2>
          {d.workers.length ? (
            <ul className="divide-y divide-line-2">
              {d.workers.map((w) => (
                <li key={w.id}>
                  <Link href={`/rapports/ouvrier/${w.id}`} className="flex items-center gap-3 py-2 text-ink no-underline">
                    <span>👷</span>
                    <span className="flex-1"><b className="block">{w.name}</b><span className="text-xs text-ink-2">{w.tradeLabel}{w.company ? ` · ${w.company}` : ''}{w.active ? '' : ` · ${t('users.inactive')}`}</span></span>
                    <Pill tone="accent">{w.open}</Pill>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <>
              <p className="text-ink-2">{t('reports.noWorker')}</p>
              {hasPerm(ctx, 'manage_users') ? <ButtonLink href="/utilisateurs?ajouter=1">{t('users.add')}</ButtonLink> : null}
            </>
          )}
        </Card>
        <Card><h2>{t('reports.byRoom')}</h2><RoomFinder rooms={d.rooms} /></Card>
      </div>
    </>
  );
}
