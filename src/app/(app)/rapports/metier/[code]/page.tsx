import { notFound } from 'next/navigation';
import { tradeReport } from '@/features/reports/queries';
import { FloorsBody, ReportShell } from '@/features/reports/report-parts';
import { t } from '@/lib/i18n';
import { pageCtx } from '@/server/context';

export const metadata = { title: 'Rapport par métier' };

export default async function TradeReportPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ statut?: string }> }) {
  const ctx = await pageCtx('view_reports');
  const { code } = await params;
  const status = (await searchParams).statut === 'tous' ? 'tous' : 'ouvert';
  const d = await tradeReport(ctx, code, status);
  if (!d) notFound();
  return (
    <ReportShell title={`Rapport ${d.trade.label}`} hotel={ctx.project.hotelName} address={ctx.project.address} who={ctx.user.name}
      back={{ href: '/rapports', label: t('reports.title') }} status={status} basePath={`/rapports/metier/${code}`} counts={d.counts}>
      <FloorsBody floors={d.floors} />
    </ReportShell>
  );
}
