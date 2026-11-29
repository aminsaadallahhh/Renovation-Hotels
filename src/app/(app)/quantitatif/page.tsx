import { and, eq, isNull } from 'drizzle-orm';
import { Card, PageHead } from '@/components/ui/card';
import { INDICATORS, SHEET_TYPES, type QuantRow, type SurveyValues } from '@/domain/survey';
import { PrintButton } from '@/features/reports/print-button';
import { t } from '@/lib/i18n';
import { fmtDate } from '@/lib/utils';
import { pageCtx } from '@/server/context';
import { blocks, rooms } from '@/server/db/schema';
import { blocksOf, roomTypesOf } from '@/server/rooms';

export const metadata = { title: 'Quantitatif' };

/** Same totals as the « Synthèse » tab of the Google Sheet, per phase, from the survey sheets. */
export default async function QuantPage() {
  const ctx = await pageCtx('view_dashboard');
  const { db, project: p } = ctx;
  const scope = ctx.user.role === 'client' ? null : ctx.scope;
  const rows = (await db.select({ number: rooms.number, type: rooms.type, floorId: rooms.floorId, survey: rooms.survey, blockCode: rooms.blockCode, phase: blocks.phase })
    .from(rooms).leftJoin(blocks, eq(blocks.code, rooms.blockCode)).where(and(eq(rooms.projectId, p.id), isNull(rooms.archivedAt))))
    .filter((r) => scope === null || scope.includes(r.floorId))
    .map((r) => ({ ...r, s: (r.survey || {}) as SurveyValues, surveyed: !!r.survey }));
  const [types, blockList] = await Promise.all([roomTypesOf(db, p.id), blocksOf(db, p.id)]);
  const phases = [...new Set(blockList.filter((b) => b.active).map((b) => b.phase))];
  if (rows.some((r) => !r.phase)) phases.push('Sans bloc');
  const phaseOf = (r: { phase: string | null }) => r.phase || 'Sans bloc';
  const sum = (list: typeof rows, fn: (r: QuantRow & (typeof rows)[number]) => number) => list.reduce((a, r) => a + fn(r), 0);
  const line = (label: string, fn: (r: QuantRow & (typeof rows)[number]) => number, digits = 0) => ({
    label, values: phases.map((ph) => +sum(rows.filter((r) => phaseOf(r) === ph), fn).toFixed(digits)), total: +sum(rows, fn).toFixed(digits),
  });
  const groups = [
    { group: 'Avancement', rows: [line('Chambres enregistrées', () => 1), ...INDICATORS[0].rows.map(([l, fn, d]) => line(l, fn, d))] },
    { group: 'Chambres par type', rows: types.filter((x) => (x.active && SHEET_TYPES.has(x.code)) || rows.some((r) => r.type === x.code)).map((x) => line(x.label, (r) => (r.type === x.code ? 1 : 0))) },
    { group: 'Chambres par bloc', rows: blockList.filter((b) => b.active).map((b) => line(b.label, (r) => (r.blockCode === b.code ? 1 : 0))) },
    ...INDICATORS.slice(1).map((g) => ({ group: g.group, rows: g.rows.map(([l, fn, d]) => line(l, fn, d)) })),
  ];
  return (
    <>
      <PageHead title={t('quant.title')} subtitle={t('quant.intro')}><PrintButton /></PageHead>
      <Card className="print-plain overflow-x-auto">
        <div className="mb-2 text-sm text-ink-2">{p.hotelName} · {fmtDate(new Date())} · {rows.filter((r) => r.surveyed).length} / {rows.length} {t('quant.surveyed')}</div>
        <table className="w-full text-sm">
          <thead><tr className="border-b-2 border-ink text-left">
            <th className="p-2">{t('quant.indicator')}</th>
            {phases.map((ph) => <th key={ph} className="p-2 text-right">{ph}</th>)}
            <th className="p-2 text-right">{t('quant.total')}</th>
          </tr></thead>
          {groups.map((g) => (
            <tbody key={g.group} className="break-inside-avoid">
              <tr><th colSpan={phases.length + 2} className="bg-sunken p-2 text-left text-xs tracking-wide text-ink-2 uppercase">{g.group}</th></tr>
              {g.rows.map((r) => (
                <tr key={r.label} className="border-t border-line-2">
                  <td className="p-2">{r.label}</td>
                  {r.values.map((v, i) => <td key={i} className="p-2 text-right tabular-nums">{String(v).replace('.', ',')}</td>)}
                  <td className="p-2 text-right font-bold tabular-nums">{String(r.total).replace('.', ',')}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </Card>
    </>
  );
}
