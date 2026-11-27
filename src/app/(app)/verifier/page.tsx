import { eq } from 'drizzle-orm';
import { Empty, PageHead } from '@/components/ui/card';
import { VerifyCard } from '@/features/tasks/task-card';
import { t } from '@/lib/i18n';
import { pageCtx } from '@/server/context';
import { defects } from '@/server/db/schema';
import { defectsWhere, listDefects } from '@/server/rooms';

export const metadata = { title: 'À vérifier' };

export default async function VerifyPage() {
  const ctx = await pageCtx('verify_work');
  const list = await listDefects(ctx.db, defectsWhere(ctx, [eq(defects.workStatus, 'termine')], 'ouvert'));
  return (
    <>
      <PageHead title={t('work.title')} subtitle={t('work.hint')} />
      {list.length ? <div className="grid gap-4 md:grid-cols-2 [&>*]:mb-0">{list.map((d) => <VerifyCard key={d.id} d={d} />)}</div> : <Empty>{t('work.empty')}</Empty>}
    </>
  );
}
