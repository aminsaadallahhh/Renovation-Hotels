import { and, eq, inArray } from 'drizzle-orm';
import { Card, Empty, Note, PageHead } from '@/components/ui/card';
import { DefectPill } from '@/components/ui/pill';
import { describeRoom, type SurveyValues } from '@/domain/survey';
import { TaskCard } from '@/features/tasks/task-card';
import { t } from '@/lib/i18n';
import { fmtDate } from '@/lib/utils';
import { pageCtx } from '@/server/context';
import { defects, roomTypes, rooms } from '@/server/db/schema';
import { defectsWhere, listDefects } from '@/server/rooms';

export const metadata = { title: 'Mes tâches' };

export default async function MyTasksPage() {
  const ctx = await pageCtx('do_work');
  if (!ctx.worker) return <Note tone="warn">Aucun métier n’est associé à votre compte : demandez à l’administrateur</Note>;
  const trade = ctx.worker.tradeCode;
  const open = await listDefects(ctx.db, defectsWhere(ctx, [eq(defects.tradeCode, trade)], 'ouvert'));
  const verified = (await listDefects(ctx.db, defectsWhere(ctx, [eq(defects.tradeCode, trade), eq(defects.workStatus, 'verifie'), eq(defects.workBy, ctx.user.id)], 'resolu'))).slice(-30);
  const roomIds = [...new Set(open.map((d) => d.roomId))];
  const info = roomIds.length ? await ctx.db.select({ id: rooms.id, type: rooms.type, vue: rooms.vue, pmr: rooms.pmr, survey: rooms.survey, typeLabel: roomTypes.label })
    .from(rooms).leftJoin(roomTypes, and(eq(roomTypes.code, rooms.type), eq(roomTypes.projectId, rooms.projectId))).where(inArray(rooms.id, roomIds)) : [];
  const desc = new Map(info.map((r) => [r.id, describeRoom(r.typeLabel || r.type, r.vue, r.pmr, r.survey as SurveyValues)]));
  // Redo first, then in progress, then to do; done-and-waiting at the end.
  const rank: Record<string, number> = { a_refaire: 0, en_cours: 1, a_faire: 2, termine: 3 };
  const sorted = [...open].sort((a, b) => (rank[a.workStatus] ?? 9) - (rank[b.workStatus] ?? 9));
  return (
    <>
      <PageHead title={t('mytasks.title')} subtitle={t('mytasks.head', { trade: ctx.worker.tradeLabel, n: open.filter((d) => d.workStatus !== 'termine').length })} />
      <p className="text-sm text-ink-2">{t('mytasks.hint')}</p>
      {sorted.length ? sorted.map((d) => <TaskCard key={d.id} d={d} room={{ description: desc.get(d.roomId) || '' }} />) : <Empty>{t('mytasks.empty')}</Empty>}
      {verified.length ? (
        <Card>
          <h2>{t('mytasks.verified')}</h2>
          <ul className="divide-y divide-line-2 text-sm">
            {verified.map((d) => <li key={d.id} className="py-2">{t('room.title', { n: d.roomNumber })} · <b>{d.title}</b> <DefectPill status={d.status} /> <span className="text-xs text-ink-2">{fmtDate(d.verifiedAt, false)}</span></li>)}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
