import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardHead, Empty, PageHead } from '@/components/ui/card';
import { Segmented } from '@/components/ui/segmented';
import { BarRow, Progress } from '@/components/ui/pill';
import { dashboardData } from '@/features/dashboard/queries';
import { PlanningEditor } from '@/features/planning/planning-editor';
import { planning } from '@/features/planning/queries';
import { t } from '@/lib/i18n';
import { cn, fmtDate, pct, TIME_ZONE, timeAgo } from '@/lib/utils';
import { hasPerm, pageCtx } from '@/server/context';

export const metadata = { title: 'Tableau de bord' };

const ICON_TONE = { grey: 'bg-line-2 text-ink', info: 'bg-info-bg text-info', accent: 'bg-accent-bg text-accent', bad: 'bg-bad-bg text-bad', purple: 'bg-purple-bg text-purple', ok: 'bg-ok-bg text-ok' } as const;
type ToneKey = keyof typeof ICON_TONE;
const ACT_ICON: Record<string, [string, ToneKey]> = { survey: ['📋', 'info'], sheet_sync: ['⇄', 'ok'], defect_add: ['⚑', 'purple'], photo_add: ['📷', 'info'], photo_annotate: ['✎', 'info'], inspect: ['✓', 'info'], status: ['↻', 'accent'], create: ['+', 'ok'], archive: ['×', 'bad'], update: ['✎', 'grey'] };

function activityText(a: { action: string; objectType: string; roomNumber: string | null; detail: Record<string, unknown> | null }) {
  const d = (a.detail || {}) as Record<string, string | number>;
  const room = a.roomNumber ? t('dashboard.act.room', { n: a.roomNumber }) : '';
  if (a.objectType === 'room') {
    if (a.action === 'inspect') return `${room} — ${t(`inspectionKinds.${d.kind}`)} : ${t(`inspectionResults.${d.result}`)}`;
    if (a.action === 'status') return `${room} — ${t(`roomStatuses.${d.status}`)}`;
    if (a.action === 'create') return `${room} — ${t(d.source === 'import' ? 'dashboard.act.imported' : 'dashboard.act.created')}`;
    if (a.action === 'archive') return `${room} — ${t('dashboard.act.deleted')}`;
    if (a.action === 'defect_add') return `${room} — ${d.title}`;
    if (a.action === 'survey') return `${room} — ${t('survey.changed', { n: d.changed })}`;
    if (a.action === 'sheet_sync') return `${room} — ${t(d.created ? 'sheet.createdFrom' : 'sheet.updatedFrom')}`;
    return `${room} — ${t('dashboard.act.updated')}`;
  }
  if (a.objectType === 'defect') return `${d.ref || t('objects.defect')} — ${d.title || t(`actions.${a.action}`)}`;
  return `${t(`objects.${a.objectType}`)} ${d.name || d.hotel || ''} — ${t(`actions.${a.action}`)}`;
}

function WeeklyChart({ weekly }: { weekly: { date: string; inspections: number }[] }) {
  const W = 340, H = 170, top = 22, bottom = 26, max = Math.max(1, ...weekly.map((d) => d.inspections));
  const slot = W / weekly.length, bw = Math.min(28, slot * 0.5);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('dashboard.weekly')} className="w-full">
      <line x1="0" x2={W} y1={H - bottom} y2={H - bottom} stroke="var(--color-line)" />
      {weekly.map((d, i) => {
        const h = Math.round(((H - top - bottom) * d.inspections) / max), x = i * slot + (slot - bw) / 2, y = H - bottom - h;
        const day = new Date(`${d.date}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short' });
        return (
          <g key={d.date}>
            <rect x={x} y={y} width={bw} height={Math.max(h, 0)} rx="6" fill={i === weekly.length - 1 ? 'var(--color-primary)' : 'color-mix(in srgb, var(--color-ink) 18%, transparent)'} />
            <text x={x + bw / 2} y={y - 6} textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--color-ink)">{d.inspections || ''}</text>
            <text x={x + bw / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--color-ink-2)">{day}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Kpi({ icon, tone, value, label, sub, href, bar }: { icon: string; tone: ToneKey; value: number; label: string; sub?: string; href: string; bar?: number }) {
  return (
    <Link href={href} className="press block rounded-card border border-line bg-card p-5 text-ink no-underline hover:no-underline hover:-translate-y-0.5 hover:shadow-[var(--shadow-float)]">
      <span className={cn('mb-4 inline-grid size-9 place-items-center rounded-full text-sm font-semibold', ICON_TONE[tone])}>{icon}</span>
      <div className="text-[34px] leading-none font-semibold tracking-[-0.03em] tabular-nums">{value}</div>
      <div className="mt-1.5 text-[14px] font-medium">{label}</div>
      {sub ? <div className="text-xs text-ink-3">{sub}</div> : null}
      {bar != null ? <div className="mt-3"><Progress value={bar} tone={tone === 'grey' ? undefined : (tone as 'info')} /></div> : null}
    </Link>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ tranche?: string }> }) {
  const ctx = await pageCtx('view_dashboard');
  const all = (await searchParams).tranche === 'all';
  const [d, plan] = await Promise.all([dashboardData(ctx, all ? 'all' : 'actif'), planning(ctx)]);
  const can = (x: Parameters<typeof hasPerm>[1]) => hasPerm(ctx, x);
  const r = d.rooms, p = ctx.project, first = (ctx.user.name || '').split(' ')[0];
  const lotSwitch = d.lots.delivered ? (
    <Segmented items={[
      { key: 'actif', label: t('lots.dashActive'), active: !all, href: '/tableau-de-bord' },
      { key: 'all', label: t('lots.dashAll'), active: all, href: '/tableau-de-bord?tranche=all' },
    ]} />
  ) : null;
  const head = (
    <PageHead title={t('dashboard.hello', { name: first })}
      subtitle={`${t('dashboard.subtitle', { hotel: p.hotelName })} · ${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TIME_ZONE })}`}>
      {lotSwitch}
    </PageHead>
  );
  if (!r.total && !d.lots.delivered) {
    return (
      <>
        {head}
        <Empty>
          <p>{t('dashboard.empty')}</p>
          {can('manage_structure') ? (
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <ButtonLink href="/generer" variant="primary">{t('gen.title')}</ButtonLink>
              <ButtonLink href="/structure">{t('dashboard.emptyAction')}</ButtonLink>
              <ButtonLink href="/import">{t('structure.import')}</ButtonLink>
            </div>
          ) : null}
        </Empty>
      </>
    );
  }
  const staff = ctx.user.role !== 'client';
  const progress = pct(r.inspected, r.total);
  const quick = ([
    can('inspect_room') && r.notInspected ? ['✓', 'info', 'inspect', '/chambres?statut=non_inspectee'] : null,
    can('manage_structure') ? ['⚡', 'ok', 'generate', '/generer'] : null,
    can('manage_structure') ? ['☑', 'info', 'bulk', '/chambres?selection=1'] : null,
    can('manage_structure') ? ['⇪', 'accent', 'import', '/import'] : null,
    can('view_reports') ? ['📄', 'purple', 'reports', '/rapports'] : null,
    ['Σ', 'accent', 'quant', '/quantitatif'],
    can('manage_users') ? ['👤', 'purple', 'user', '/utilisateurs?ajouter=1'] : null,
    ['▦', 'grey', 'grid', '/chambres'],
    can('manage_project') && !d.schedule ? ['📅', 'bad', 'dates', '/parametres'] : null,
  ].filter(Boolean) as [string, ToneKey, string, string][]);

  return (
    <>
      {head}
      <div className="rise mb-6 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-4">
        <Kpi icon="▦" tone="grey" value={r.total} label={t('dashboard.rooms')} sub={t('dashboard.floorsCount', { n: d.floors.length })} href="/chambres" />
        <Kpi icon="✓" tone="info" value={r.inspected} label={t('dashboard.inspected')} sub={t('dashboard.pctOfRooms', { n: progress })} href="/chambres?statut=inspectee" bar={progress} />
        <Kpi icon="!" tone="accent" value={r.notInspected} label={t('dashboard.notInspected')} sub={t('dashboard.toDo')} href="/chambres?statut=non_inspectee" bar={pct(r.notInspected, r.total)} />
        {r.closed ? <Kpi icon="🔒" tone="bad" value={r.closed} label={t('dashboard.closed')} sub={t('dashboard.closedSub')} href="/chambres?ferme=1" bar={pct(r.closed, r.total)} /> : null}
        <Kpi icon="▲" tone="bad" value={r.critical} label={t('dashboard.critical')} sub={t('dashboard.needAttention')} href="/chambres?priorite=critique" bar={pct(r.critical, r.total)} />
        {d.defects ? <Kpi icon="⚑" tone="purple" value={d.defects.open} label={t('dashboard.openDefects')} sub={t('dashboard.defectsCritical', { n: d.defects.critical })} href="/rapports" /> : null}
        {can('view_audit') ? <Kpi icon="〜" tone="ok" value={d.activityWeek} label={t('dashboard.activity')} sub={t('dashboard.thisWeek')} href="/journal" /> : null}
      </div>
      <Card className="mb-6">
        <CardHead title="Planning des travaux" />
        <p className="mb-4 text-sm text-ink-2">{can('manage_planning') ? 'Cliquez un lot pour fixer ses dates. Ordre du chantier : le premier qui entre en haut, le dernier qui sort en bas. Le client voit ce planning sur sa vue d’ensemble.' : 'Dates prévues de chaque lot, dans l’ordre du chantier.'}</p>
        <PlanningEditor rows={plan.rows} deadline={plan.deadline} canEdit={can('manage_planning')} />
      </Card>
      <div className="grid gap-5 lg:grid-cols-2 [&>*]:mb-0">
        {staff ? <Card><CardHead title={t('dashboard.weekly')}><span className="text-sm text-ink-2">{t('dashboard.last7')}</span></CardHead><WeeklyChart weekly={d.weekly} /></Card> : null}
        {staff ? (
          <Card>
            <h2>{t('dashboard.quick')}</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {quick.map(([ic, tone, k, href]) => (
                <Link key={k} href={href} className="press flex flex-col gap-0.5 rounded-[14px] bg-sunken p-3.5 text-ink no-underline hover:no-underline hover:bg-hover">
                  <span className={cn('mb-2 inline-grid size-8 place-items-center rounded-full text-sm', ICON_TONE[tone])}>{ic}</span>
                  <b className="text-sm">{t(`dashboard.qa.${k}`)}</b>
                  <span className="text-xs text-ink-2">{t(`dashboard.qa.${k}Sub`)}</span>
                </Link>
              ))}
            </div>
          </Card>
        ) : null}
        {d.lots.phases.length ? (
          <Card>
            <h2>{t('lots.dashPhases')}</h2>
            {d.lots.phases.map((ph) => (
              <BarRow key={ph.lot} label={<Link href={`/chambres?tranche=${ph.lot}`}>{t('lots.lotN', { n: ph.lot })}</Link>} value={ph.finished} max={ph.total} right={`${ph.finished} / ${ph.total}`} tone="ok" />
            ))}
          </Card>
        ) : null}
        <Card>
          <h2>{t('dashboard.project')}</h2>
          <h3 className="text-[21px] tracking-[-0.02em]">{p.hotelName}</h3>
          <p className="text-sm text-ink-2">{p.address || ''}{p.startDate ? ` · ${fmtDate(p.startDate, false)} → ${fmtDate(p.endDate, false)}` : ''}</p>
          <div className="text-sm text-ink-2">{t('dashboard.inspectionProgress')}</div>
          <div className="my-1 text-[40px] leading-none font-semibold tracking-[-0.03em]">{progress} %</div>
          <Progress value={progress} />
          {d.schedule ? (
            <p className="mt-3 text-sm">{t('dashboard.elapsed', { n: d.schedule.elapsedPct })} · {d.schedule.daysLeft >= 0 ? t('dashboard.daysLeft', { n: d.schedule.daysLeft }) : t('dashboard.overdue', { n: -d.schedule.daysLeft })}</p>
          ) : null}
          <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
            {([['prete_remise', 'completed', r.completed, 'ok'], ['en_renovation', 'underRenovation', r.underRenovation, 'info'], ['non_inspectee', 'notInspected', r.notInspected, 'bad']] as const).map(([st, k, v, tone]) => (
              <Link key={st} href={`/chambres?statut=${st}`} className={cn('press flex flex-col rounded-[14px] p-3 no-underline hover:no-underline', ICON_TONE[tone])}>
                <span className="text-xs">{t(`dashboard.${k}`)}</span><b className="text-lg">{v}</b>
              </Link>
            ))}
          </div>
        </Card>
        {can('view_audit') ? (
          <Card className="lg:col-span-2">
            <CardHead title={t('dashboard.recent')}><Link href="/journal" className="text-sm">{t('dashboard.viewAll')}</Link></CardHead>
            {d.recent.length ? (
              <ul className="divide-y divide-line-2">
                {d.recent.map((a, i) => {
                  const [ic, tone] = ACT_ICON[a.action] || ['•', 'grey'];
                  const inner = (
                    <>
                      <span className={cn('inline-grid size-9 shrink-0 place-items-center rounded-full text-sm', ICON_TONE[tone])}>{ic}</span>
                      <span className="min-w-0 flex-1"><b className="block truncate text-sm text-ink">{activityText(a)}</b><span className="text-xs text-ink-2">{a.actor || (a.action === 'sheet_sync' ? 'Google Sheet' : '—')}</span></span>
                      <span className="text-xs whitespace-nowrap text-ink-2">{timeAgo(a.createdAt)}</span>
                    </>
                  );
                  return (
                    <li key={i}>
                      {a.objectType === 'room' && a.action !== 'archive' && a.objectId
                        ? <Link href={`/chambres/${a.objectId}`} className="flex items-center gap-3 py-2 no-underline">{inner}</Link>
                        : <div className="flex items-center gap-3 py-2">{inner}</div>}
                    </li>
                  );
                })}
              </ul>
            ) : <p className="text-ink-2">{t('dashboard.noActivity')}</p>}
          </Card>
        ) : null}
        {d.defects && d.defects.byTrade.length ? (
          <Card>
            <CardHead title={t('dashboard.byTrade')}><Link href="/rapports" className="text-sm">{t('dashboard.viewAll')}</Link></CardHead>
            {d.defects.byTrade.map((tr) => (
              <BarRow key={tr.code} label={<Link href={`/rapports/metier/${tr.code}`}>{tr.label}</Link>} value={tr.open} max={d.defects!.byTrade[0].open} right={tr.open} tone="accent" />
            ))}
          </Card>
        ) : null}
        <Card>
          <h2>{t('dashboard.byFloor')}</h2>
          {d.floors.map((f) => <BarRow key={f.id} label={<Link href={`/chambres?etage=${f.id}`}>{f.name}</Link>} value={f.inspected} max={f.total} right={`${f.inspected} / ${f.total}`} />)}
          {d.floorsWithoutRooms ? <p className="mt-3 text-sm text-ink-2">{t('dashboard.floorsWithoutRooms', { n: d.floorsWithoutRooms })}</p> : null}
        </Card>
      </div>
    </>
  );
}
