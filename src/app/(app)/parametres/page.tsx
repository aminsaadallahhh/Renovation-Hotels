import { and, count, eq, isNull } from 'drizzle-orm';
import Link from 'next/link';
import { Card, PageHead } from '@/components/ui/card';
import { DEFAULT_RULES } from '@/domain/hebergement';
import { ThemeSwitch } from '@/components/theme-switch';
import { PasswordForm } from '@/features/auth/login-form';
import { listPlans } from '@/features/plans/queries';
import { PlansCard } from '@/features/plans/plans-card';
import { hotelLists, listFloors, lotsSummary } from '@/features/rooms/queries';
import { HebergementCard, HotelsCard, ListsCard, ProjectForm, ReferentielCard } from '@/features/settings/cards';
import { SheetCard } from '@/features/sheet/sheet-card';
import { t } from '@/lib/i18n';
import { hasPerm, pageCtx } from '@/server/context';
import { rooms } from '@/server/db/schema';
import { getRules, storedHebergement } from '@/server/hebergement';
import { account, config, status } from '@/server/sheet-sync';

export const metadata = { title: 'Paramètres' };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ hotel?: string }> }) {
  const ctx = await pageCtx();
  const can = (x: Parameters<typeof hasPerm>[1]) => hasPerm(ctx, x);
  if (!can('manage_project') && !can('number_plans')) return <p>{t('common.error')}</p>;
  const { db, project: p } = ctx;
  const admin = can('manage_project');
  const [floors, lists, lots] = await Promise.all([listFloors(ctx), hotelLists(ctx), lotsSummary(ctx)]);
  const lotNums = lots.lots.map((l) => l.lot);

  let hotels: { id: string; name: string; archived: boolean; current: boolean; rooms: number }[] = [];
  let sheet = null;
  let rules = null;
  if (admin) {
    hotels = await Promise.all(ctx.projects.map(async (h) => ({
      id: h.id, name: h.hotelName, archived: !!h.archivedAt, current: h.id === p.id,
      rooms: (await db.select({ n: count() }).from(rooms).where(and(eq(rooms.projectId, h.id), isNull(rooms.archivedAt))))[0].n,
    })));
    const cfg = await config(db, p.id), acc = await account(db);
    sheet = {
      account: { configured: !!(acc.url && acc.token), gmail: acc.gmail }, sheetId: cfg.sheetId, configured: !!(cfg.url && cfg.token), enabled: cfg.enabled,
      url: cfg.url || '', link: cfg.link || '', appUrl: cfg.appUrl, hasToken: !!cfg.token, status: await status(db, p.id),
      pending: (await db.select({ n: count() }).from(rooms).where(and(eq(rooms.sheetDirty, true), eq(rooms.projectId, p.id))))[0].n,
    };
    rules = await getRules(db, p.id);
  }
  const plans = can('number_plans') ? await listPlans(ctx) : [];
  const stored = can('manage_structure') ? await storedHebergement(db, p.id) : null;
  const last = [...ctx.projects].sort((a, b) => +b.createdAt - +a.createdAt)[0];

  return (
    <>
      <PageHead title={t('settings.titleHotel', { h: p.hotelName })} subtitle={t('settings.perHotel')} />
      <div className="grid gap-4 md:grid-cols-2 [&>*]:mb-0">
        {admin ? <Card><h2>{t('settings.project')}</h2><ProjectForm p={p} /></Card> : null}
        <Card>
          <h2>Apparence</h2>
          <p className="mb-3 text-sm text-ink-2">Mode clair ou sombre sur cet appareil. « Système » suit le réglage de l’ordinateur ou du téléphone.</p>
          <ThemeSwitch />
        </Card>
        <Card>
          <h2>{t('settings.account')}</h2>
          <dl className="mb-3 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-ink-2">{t('users.name')}</dt><dd>{ctx.user.name}</dd>
            <dt className="text-ink-2">{t('users.phone')}</dt><dd>{ctx.user.phone}</dd>
            <dt className="text-ink-2">{t('users.role')}</dt><dd>{t(`roles.${ctx.user.role}`)}</dd>
          </dl>
          <h3>{t('password.title')}</h3>
          <PasswordForm />
        </Card>
      </div>
      <div className="mt-4">
        {admin ? <HotelsCard hotels={hotels} last={last?.hotelName ?? ''} focus={(await searchParams).hotel} /> : null}
        {admin ? (
          <Card>
            <h2>🧱 {t('lots.title')}</h2>
            <p className="text-sm text-ink-2">{t('lots.intro')}</p>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-ink-2"><tr><th className="p-2">{t('lots.lot')}</th><th className="p-2 text-right">{t('lots.rooms')}</th><th className="p-2 text-right">{t('lots.deliveredCol')}</th><th className="p-2" /></tr></thead>
              <tbody>
                {lots.lots.map((x) => (
                  <tr key={x.lot} className="border-t border-line-2">
                    <td className="p-2 font-bold">{t('lots.lotN', { n: x.lot })}</td><td className="p-2 text-right">{x.total}</td><td className="p-2 text-right">{x.delivered}</td>
                    <td className="p-2 text-right"><Link href={`/chambres?tranche=${x.lot}`} className="mr-3">{t('lots.see')}</Link><Link href={`/phases/${x.lot}`}>📄 {t('lots.report')}</Link></td>
                  </tr>
                ))}
                <tr className="border-t border-line-2">
                  <td className="p-2">{t('lots.noLot')}</td><td className="p-2 text-right">{lots.unassigned}</td><td />
                  <td className="p-2 text-right">{lots.unassigned ? <Link href="/chambres?tranche=none&selection=1">{t('lots.choose')}</Link> : null}</td>
                </tr>
              </tbody>
            </table>
          </Card>
        ) : null}
        {admin ? (
          <ReferentielCard rules={rules || DEFAULT_RULES} isDefault={!rules} lots={lotNums}
            types={lists.types.filter((x) => x.active).map((x) => [x.code, x.label])} blocks={lists.blocks.filter((b) => b.active).map((b) => [b.code, b.label])}
            floors={floors.map((f) => [f.level, f.name])} />
        ) : null}
        {can('manage_structure') ? <HebergementCard lots={lotNums} stored={stored ? { name: stored.name, at: stored.at } : null} /> : null}
        {can('number_plans') ? (
          <PlansCard floors={floors.map((f) => ({ id: f.id, name: f.name }))}
            plans={plans.map((pl) => ({ id: pl.id, label: pl.label, floorId: pl.floorId, zones: pl.zones.length, numbered: pl.zones.filter((z) => z.number).length, bgFileId: pl.bgFileId }))} />
        ) : null}
        {admin && sheet ? <SheetCard s={sheet} hotel={p.hotelName} /> : null}
        {admin ? <ListsCard types={lists.types} blocks={lists.blocks} /> : null}
      </div>
    </>
  );
}
