import Link from 'next/link';
import { Fragment } from 'react';
import { ButtonLink } from '@/components/ui/button';
import { Card, Note } from '@/components/ui/card';
import { DefectPill, Pill, PriorityPill, StatusPill, WorkPill } from '@/components/ui/pill';
import { CHAR_KEYS, describeRoom, FIELD_BY_KEY, STATE_KEYS } from '@/domain/survey';
import { RoomEntry } from '@/features/defects/room-entry';
import { hotelLists, listFloors } from '@/features/rooms/queries';
import { InspectionForm, RoomLotBar, RoomTopActions } from '@/features/rooms/room-actions-bar';
import { roomSheetData } from '@/features/rooms/room-sheet-data';
import { t } from '@/lib/i18n';
import { fmtDate } from '@/lib/utils';
import { pageCtx } from '@/server/context';

export const metadata = { title: 'Chambre' };

function describeHistory(h: { action: string; before: unknown; after: unknown }) {
  const a = h.after as Record<string, unknown> | null, b = h.before as Record<string, unknown> | null;
  if (h.action === 'status' && a && b) return `${t(`roomStatuses.${b.status}`)} → ${t(`roomStatuses.${a.status}`)}`;
  if (h.action === 'defect_add' && a) return `${a.ref} : ${a.title}`;
  if (h.action === 'survey' && a) return t('survey.changed', { n: a.changed as number });
  if (h.action === 'sheet_sync' && a) return a.created ? t('sheet.createdFrom') : t('sheet.updatedFrom');
  if (h.action === 'inspect' && a) return `${t(`inspectionKinds.${a.kind}`)} : ${t(`inspectionResults.${a.result}`)}`;
  if (h.action === 'update' && a && b) {
    const labels: Record<string, string> = { number: t('rooms.number'), floorId: t('rooms.floor'), type: t('rooms.type'), priority: t('rooms.priority'), notes: t('rooms.notes'), clientVisible: t('rooms.clientVisible') };
    return Object.keys(a).filter((k) => k !== 'source' && String(a[k] ?? '') !== String(b[k] ?? '')).map((k) => {
      const label = labels[k] || k;
      if (k === 'priority') return `${label} : ${t(`priorities.${b[k]}`)} → ${t(`priorities.${a[k]}`)}`;
      if (k === 'clientVisible') return `${label} : ${a[k] ? t('common.yes') : t('common.no')}`;
      if (k === 'floorId') return label;
      return `${label} : ${String(b[k] ?? '—')} → ${String(a[k] ?? '—')}`;
    }).join(' · ') || '—';
  }
  return '';
}

export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx('view_structure');
  const { id } = await params;
  const [d, floors, lists] = await Promise.all([roomSheetData(ctx, id), listFloors(ctx), hotelLists(ctx)]);
  const r = d.room;
  const staff = ctx.user.role !== 'client';
  const open = d.defects.filter((x) => x.status === 'ouvert');
  const myTrade = ctx.worker?.tradeCode;
  const mine = myTrade ? open.filter((x) => x.tradeCode === myTrade).length : 0;
  const dl = (keys: string[]) => keys.map((k) => FIELD_BY_KEY[k]).filter((f) => f && d.survey[f.key] !== undefined && d.survey[f.key] !== '' && f.key !== 'observations');

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/chambres" className="text-sm">← {t('nav.rooms')}</Link>
          <h1 data-room={r.id} data-room-number={r.number} title={t('marks.hint')} className="select-none">{t('room.title', { n: r.number })}</h1>
          <p className="text-ink-2">{describeRoom(r.typeLabel, r.vue, r.pmr, d.survey)}</p>
          <div className="flex flex-wrap gap-1.5">
            <StatusPill status={r.status} /><PriorityPill priority={r.priority} />
            {r.livreeAt ? <Pill tone="ok">✓ {t('lots.deliveredShort', { n: r.lot ?? '' })}</Pill> : r.lot ? <Pill>{t('lots.short', { n: r.lot })}</Pill> : null}
          </div>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <RoomTopActions can={{ edit: d.can.edit, manage: d.can.manage }} survey={d.survey} typeLabel={r.typeLabel} floors={floors} lists={lists}
            room={{ id: r.id, number: r.number, floorId: r.floorId, type: r.type, blockCode: r.blockCode, priority: r.priority, notes: r.notes, clientVisible: r.clientVisible, vue: r.vue, pmr: r.pmr }} />
        </div>
      </div>

      <RoomLotBar roomId={r.id} number={r.number} lot={r.lot} maxLot={d.maxLot} reasons={d.reasons}
        livree={r.livreeAt ? { at: r.livreeAt, by: d.livreeByName } : null} can={{ editLot: d.can.editLot, deliver: d.can.deliver, reopen: d.can.reopen }} />

      <div className="no-print mb-4 flex items-center justify-between gap-2">
        {d.prev ? <ButtonLink href={`/chambres/${d.prev.id}`}>← {d.prev.number}</ButtonLink> : <span />}
        {d.can.reports ? <ButtonLink size="sm" href={`/rapports/chambre/${r.id}`}>📄 {t('reports.roomReport')}</ButtonLink> : <span />}
        {d.next ? <ButtonLink variant="primary" href={`/chambres/${d.next.id}`}>{t('defects.nextRoom', { n: d.next.number })} →</ButtonLink> : <span />}
      </div>

      {d.can.entry ? (
        <RoomEntry key={r.id} roomId={r.id} initial={{ at: d.at, survey: d.survey, ident: { type: r.type, vue: r.vue, pmr: r.pmr }, defects: d.defects }}
          types={d.types} canEditRoom={d.can.edit} canVerify={d.can.verify} />
      ) : (
        <>
          {mine ? <Note>{t('work.yourTasks', { n: mine })} · <Link href="/mes-taches">{t('work.seeTasks')}</Link></Note> : null}
          <div className="grid gap-4 md:grid-cols-2">
            {([['entry.partChar', CHAR_KEYS], ['entry.partState', STATE_KEYS]] as const).map(([title, keys]) => (
              <Card key={title}>
                <h2>{t(title)}</h2>
                {dl([...keys]).length ? (
                  <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
                    {dl([...keys]).map((f) => <Fragment key={f.key}><dt className="text-ink-2">{f.label}</dt><dd>{String(d.survey[f.key])}</dd></Fragment>)}
                  </dl>
                ) : <p className="text-ink-2">{t('entry.nothingYet')}</p>}
                {title === 'entry.partState' && d.survey.observations ? <p className="mt-3 text-sm"><b>{t('room.observations')} :</b> {String(d.survey.observations)}</p> : null}
              </Card>
            ))}
          </div>
          <Card>
            <h2>{t('entry.defectsHeading')} · {t('defects.nOpen', { n: open.length })}</h2>
            {d.defects.length ? (
              <ul className="divide-y divide-line-2">
                {d.defects.map((x) => (
                  <li key={x.id} className={`py-2 ${x.tradeCode === myTrade ? 'border-l-4 border-l-accent pl-2' : ''}`}>
                    <b>{x.title}</b> {x.status === 'ouvert' ? <WorkPill status={x.workStatus} /> : <DefectPill status={x.status} />}
                    <div className="text-sm text-ink-2">{x.categoryLabel} · {x.tradeLabel}{x.description ? ` · ${x.description}` : ''}</div>
                  </li>
                ))}
              </ul>
            ) : <p className="text-ink-2">{t('defects.none')}</p>}
          </Card>
        </>
      )}

      <details className="mt-6">
        <summary className="mb-3 cursor-pointer font-semibold">{t('entry.more')}</summary>
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <h2>{t('room.info')}</h2>
            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-ink-2">{t('rooms.floor')}</dt><dd>{d.floor.name}</dd>
              <dt className="text-ink-2">{t('rooms.type')}</dt><dd>{r.typeLabel}</dd>
              <dt className="text-ink-2">{t('rooms.vue')}</dt><dd>{r.vue || '—'}</dd>
              <dt className="text-ink-2">{t('rooms.pmr')}</dt><dd>{r.pmr ? t('common.yes') : t('common.no')}</dd>
              <dt className="text-ink-2">{t('survey.surface')}</dt><dd>{r.surface ? `${String(r.surface).replace('.', ',')} m²` : t('survey.toMeasure')}</dd>
              <dt className="text-ink-2">{t('rooms.block')}</dt><dd>{r.blockLabel ? <>{r.blockLabel} · <b>{r.phase}</b></> : '—'}</dd>
              <dt className="text-ink-2">{t('rooms.priority')}</dt><dd>{t(`priorities.${r.priority}`)}</dd>
              <dt className="text-ink-2">{t('rooms.status')}</dt><dd>{t(`roomStatuses.${r.status}`)}</dd>
              {r.notes ? <><dt className="text-ink-2">{t('rooms.notes')}</dt><dd>{r.notes}</dd></> : null}
              {staff ? <><dt className="text-ink-2">{t('rooms.clientVisible')}</dt><dd>{r.clientVisible ? t('common.yes') : t('common.no')}</dd></> : null}
            </dl>
          </Card>
          {d.can.inspect ? <Card><h2>{t('room.inspect')}</h2><InspectionForm roomId={r.id} firstTime={r.status === 'non_inspectee'} /></Card> : null}
        </div>
        {staff ? (
          <Card>
            <h2>{t('room.inspections')}</h2>
            {d.inspections.length ? (
              <ul className="divide-y divide-line-2">
                {d.inspections.map((i) => (
                  <li key={i.id} className="py-2">
                    <b>{t(`inspectionKinds.${i.kind}`)}</b> <Pill tone={i.result === 'conforme' ? 'ok' : 'accent'}>{t(`inspectionResults.${i.result}`)}</Pill>
                    <div className="text-xs text-ink-2">{fmtDate(i.createdAt)} · {t('room.inspector')} {i.inspector}</div>
                    {i.notes ? <p className="mt-1 text-sm">{i.notes}</p> : null}
                  </li>
                ))}
              </ul>
            ) : <p className="text-ink-2">{t('room.noInspection')}</p>}
          </Card>
        ) : null}
        {d.can.audit && d.history.length ? (
          <Card>
            <h2>{t('room.history')}</h2>
            <ul className="divide-y divide-line-2">
              {d.history.map((h, i) => (
                <li key={i} className="py-2 text-sm">
                  <b>{t(`actions.${h.action}`)}</b> <span className="text-ink-2">{describeHistory(h)}</span>
                  <div className="text-xs text-ink-2">{fmtDate(h.createdAt)} · {h.actor || (h.action === 'sheet_sync' ? 'Google Sheet' : '—')}</div>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </details>
    </>
  );
}
