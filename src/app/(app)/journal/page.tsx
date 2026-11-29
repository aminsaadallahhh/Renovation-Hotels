import { desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { Card, PageHead } from '@/components/ui/card';
import { t } from '@/lib/i18n';
import { fmtDate } from '@/lib/utils';
import { pageCtx } from '@/server/context';
import { activityLogs, users } from '@/server/db/schema';

export const metadata = { title: 'Journal d’activité' };

const short = (v: unknown) => {
  if (v == null) return '';
  const s = JSON.stringify(v);
  return s.length > 160 ? `${s.slice(0, 160)}…` : s;
};

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ limit?: string }> }) {
  const ctx = await pageCtx('view_audit');
  const limit = Math.min(500, Math.max(1, parseInt((await searchParams).limit || '', 10) || 100));
  const rows = await ctx.db.select({ id: activityLogs.id, action: activityLogs.action, objectType: activityLogs.objectType, objectId: activityLogs.objectId,
    before: activityLogs.before, after: activityLogs.after, createdAt: activityLogs.createdAt, actor: users.name })
    .from(activityLogs).leftJoin(users, eq(users.id, activityLogs.actorId)).orderBy(desc(activityLogs.createdAt)).limit(limit);
  return (
    <>
      <PageHead title={t('audit.title')}>
        {limit < 500 ? <Link href="/journal?limit=500">500</Link> : null}
      </PageHead>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-sunken text-left text-xs text-ink-2"><tr>
            <th className="p-2.5">{t('audit.when')}</th><th className="p-2.5">{t('audit.who')}</th><th className="p-2.5">{t('audit.what')}</th>
            <th className="p-2.5">{t('audit.object')}</th><th className="p-2.5">{t('audit.detail')}</th>
          </tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="border-t border-line-2 align-top">
                <td className="p-2.5 whitespace-nowrap">{fmtDate(a.createdAt)}</td>
                <td className="p-2.5">{a.actor || (a.action === 'sheet_sync' ? 'Google Sheet' : '—')}</td>
                <td className="p-2.5">{t(`actions.${a.action}`)}</td>
                <td className="p-2.5">{a.objectType === 'room' && a.objectId ? <Link href={`/chambres/${a.objectId}`}>{t('objects.room')}</Link> : t(`objects.${a.objectType}`)}</td>
                <td className="max-w-md p-2.5 font-mono text-xs break-all text-ink-2">{short(a.after ?? a.before)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
