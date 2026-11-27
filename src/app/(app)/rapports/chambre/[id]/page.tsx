import { roomReport } from '@/features/reports/queries';
import { DefectBlock, ReportShell } from '@/features/reports/report-parts';
import { roomSheetData } from '@/features/rooms/room-sheet-data';
import { t } from '@/lib/i18n';
import { pageCtx } from '@/server/context';

export const metadata = { title: 'Rapport de la chambre' };

export default async function RoomReportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ statut?: string }> }) {
  const ctx = await pageCtx('view_reports');
  const { id } = await params;
  const status = (await searchParams).statut === 'ouvert' ? 'ouvert' : 'tous';
  const room = await roomSheetData(ctx, id);
  const d = await roomReport(ctx, id, status);
  const r = room.room;
  return (
    <ReportShell title={`Rapport de la chambre ${r.number}`} hotel={ctx.project.hotelName} address={ctx.project.address} who={ctx.user.name}
      back={{ href: `/chambres/${id}`, label: t('room.title', { n: r.number }) }} status={status} basePath={`/rapports/chambre/${id}`} counts={d.counts}>
      <p className="text-sm">{room.floor.name} · {r.typeLabel} · {t(`roomStatuses.${r.status}`)} · {t(`priorities.${r.priority}`)}</p>
      {d.byCategory.length ? d.byCategory.map((c) => (
        <section key={c.code} className="mb-3">
          <h2 className="mt-3 border-b-2 border-ink pb-1">{c.label}</h2>
          {c.defects.map((x) => <DefectBlock key={x.id} d={x} />)}
        </section>
      )) : <p className="text-ink-2">{t('reports.nothing')}</p>}
    </ReportShell>
  );
}
