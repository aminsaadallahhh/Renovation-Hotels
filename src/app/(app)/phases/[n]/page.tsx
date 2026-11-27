import { and, asc, count, desc, eq, isNull } from 'drizzle-orm';
import Link from 'next/link';
import { Card, PageHead } from '@/components/ui/card';
import { PrintButton } from '@/features/reports/print-button';
import { t } from '@/lib/i18n';
import { fmtDate } from '@/lib/utils';
import { pageCtx } from '@/server/context';
import { defects, floors, lotClosures, roomTypes, rooms, trades, users } from '@/server/db/schema';
import { lotNumber, reservesOf, ROOM_ORDER } from '@/server/rooms';

export const metadata = { title: 'Bilan de la phase' };

/** Printable summary of a work phase: finished rooms, rooms with something left. */
export default async function PhaseReportPage({ params }: { params: Promise<{ n: string }> }) {
  const ctx = await pageCtx('view_reports');
  const { db, project: p } = ctx;
  const n = lotNumber((await params).n);
  const list = await db.select({ room: rooms, floorName: floors.name, livreeByName: users.name, typeLabel: roomTypes.label }).from(rooms)
    .innerJoin(floors, eq(floors.id, rooms.floorId)).leftJoin(users, eq(users.id, rooms.livreeBy))
    .leftJoin(roomTypes, and(eq(roomTypes.code, rooms.type), eq(roomTypes.projectId, rooms.projectId)))
    .where(and(eq(rooms.projectId, p.id), isNull(rooms.archivedAt), eq(rooms.lot, n))).orderBy(...ROOM_ORDER);
  const [closure] = await db.select({ closedAt: lotClosures.closedAt, closedBy: users.name }).from(lotClosures).leftJoin(users, eq(users.id, lotClosures.closedBy))
    .where(and(eq(lotClosures.projectId, p.id), eq(lotClosures.lot, n))).orderBy(desc(lotClosures.closedAt)).limit(1);
  const out = await Promise.all(list.map(async ({ room: r, floorName, livreeByName, typeLabel }) => ({
    id: r.id, number: r.number, floor: floorName, type: typeLabel || r.type, livreeAt: r.livreeAt, livreeBy: livreeByName,
    resolved: (await db.select({ n: count() }).from(defects).where(and(eq(defects.roomId, r.id), eq(defects.status, 'resolu'))))[0].n,
    open: await db.select({ ref: defects.ref, title: defects.title, trade: trades.labelFr }).from(defects).innerJoin(trades, eq(trades.code, defects.tradeCode))
      .where(and(eq(defects.roomId, r.id), eq(defects.status, 'ouvert'))).orderBy(asc(defects.identifiedAt)),
    reasons: r.livreeAt ? [] : await reservesOf(db, r),
  })));
  const done = out.filter((x) => x.livreeAt), res = out.filter((x) => !x.livreeAt);
  return (
    <>
      <PageHead title={<><Link href="/parametres" className="no-print block text-sm font-normal">← {t('nav.settings')}</Link>{t('lots.reportTitle', { n })}</>}><PrintButton /></PageHead>
      <Card className="print-plain">
        <div className="mb-3 border-b border-line pb-3">
          <div className="text-sm text-ink-2">{p.hotelName}</div>
          <div className="text-xs text-ink-2">{t('reports.generated', { d: fmtDate(new Date()), who: ctx.user.name })}{closure ? ` · ${t('actions.close_lot')} ${fmtDate(closure.closedAt, false)}` : ''}</div>
          <div className="mt-2 flex flex-wrap gap-4 text-sm"><span><b>{out.length}</b> {t('lots.rooms')}</span><span><b>{done.length}</b> {t('lots.deliveredCol')}</span><span><b>{res.length}</b> {t('lots.withReserves')}</span></div>
        </div>
        {res.length ? (
          <>
            <h2>{t('lots.withReserves')}</h2>
            <table className="mb-4 w-full text-sm">
              <thead className="text-left text-xs text-ink-2"><tr><th className="p-2">{t('rooms.number')}</th><th className="p-2">{t('rooms.floor')}</th><th className="p-2">{t('lots.toFinish')}</th></tr></thead>
              <tbody>{res.map((x) => (
                <tr key={x.id} className="border-t border-line-2 align-top">
                  <td className="p-2"><Link href={`/chambres/${x.id}`}><b>{x.number}</b></Link></td><td className="p-2">{x.floor}</td>
                  <td className="p-2">{x.reasons.length ? x.reasons.join(', ') : t('lots.readyToDeliver')}
                    {x.open.length ? <ul className="mt-1 list-disc pl-5 text-xs">{x.open.map((o) => <li key={o.ref}>{o.ref} · {o.title} <span className="text-ink-2">({o.trade})</span></li>)}</ul> : null}</td>
                </tr>
              ))}</tbody>
            </table>
          </>
        ) : null}
        <h2>{t('lots.deliveredCol')}</h2>
        {done.length ? (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-2"><tr><th className="p-2">{t('rooms.number')}</th><th className="p-2">{t('rooms.floor')}</th><th className="p-2">{t('rooms.type')}</th><th className="p-2 text-right">{t('lots.fixed')}</th><th className="p-2">{t('lots.deliveredOnCol')}</th></tr></thead>
            <tbody>{done.map((x) => (
              <tr key={x.id} className="border-t border-line-2"><td className="p-2 font-bold">{x.number}</td><td className="p-2">{x.floor}</td><td className="p-2">{x.type}</td>
                <td className="p-2 text-right">{x.resolved}</td><td className="p-2">{fmtDate(x.livreeAt, false)}{x.livreeBy ? ` · ${x.livreeBy}` : ''}</td></tr>
            ))}</tbody>
          </table>
        ) : <p className="text-ink-2">{t('common.none')}</p>}
      </Card>
    </>
  );
}
