import { notFound } from 'next/navigation';
import { workerReport } from '@/features/reports/queries';
import { FloorsBody, ReportShell } from '@/features/reports/report-parts';
import { t } from '@/lib/i18n';
import { pageCtx } from '@/server/context';

export const metadata = { title: 'Rapport par ouvrier' };

export default async function WorkerReportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ statut?: string }> }) {
  const ctx = await pageCtx('view_reports');
  const { id } = await params;
  const status = (await searchParams).statut === 'tous' ? 'tous' : 'ouvert';
  const d = await workerReport(ctx, id, status);
  if (!d) notFound();
  return (
    <ReportShell title={`Rapport pour ${d.worker.name} — ${d.worker.tradeLabel}`} hotel={ctx.project.hotelName} address={ctx.project.address} who={ctx.user.name}
      back={{ href: '/rapports', label: t('reports.title') }} status={status} basePath={`/rapports/ouvrier/${id}`} counts={d.counts}>
      <p className="text-sm">{t('reports.workerLine', { name: d.worker.name, trade: d.worker.tradeLabel, phone: d.worker.phone })}{d.worker.company ? ` — ${d.worker.company}` : ''}</p>
      <FloorsBody floors={d.floors} />
    </ReportShell>
  );
}
