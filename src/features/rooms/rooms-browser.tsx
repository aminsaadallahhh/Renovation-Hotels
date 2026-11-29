'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, Empty, PageHead } from '@/components/ui/card';
import { Segmented } from '@/components/ui/segmented';
import { Input, Select } from '@/components/ui/field';
import { Pill, PriorityPill, StatusPill } from '@/components/ui/pill';
import { PRIORITIES, ROOM_STATUSES } from '@/domain/labels';
import { t } from '@/lib/i18n';
import { cn, fmtDate } from '@/lib/utils';
import { useMarks } from './marks';
import { RoomDialog, type ListsProp } from './room-dialog';
import { BulkDialog, LotDialog, useFinish } from './rooms-dialogs';

export type BrowserRoom = {
  id: string; number: string; type: string; typeLabel: string | null; priority: string; status: string; floorId: string; floorName: string;
  lot: number | null; livreeAt: Date | null; blockCode: string | null; blockLabel: string | null; phase: string | null;
  surveyed: boolean; lastInspection: Date | null; openDefects: number;
};

const lotPred = (q: string) => (q === 'all' ? () => true : q === 'actif' ? (r: BrowserRoom) => !r.livreeAt : q === 'livree' ? (r: BrowserRoom) => !!r.livreeAt
  : q === 'none' ? (r: BrowserRoom) => r.lot == null : (r: BrowserRoom) => r.lot === Number(q));

const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};

function LotBadge({ r }: { r: BrowserRoom }) {
  if (r.livreeAt) return <Pill tone="ok">✓ {t('lots.deliveredShort', { n: r.lot ?? '' })}</Pill>;
  return r.lot ? <Pill>{t('lots.short', { n: r.lot })}</Pill> : null;
}

export function RoomsBrowser({ rooms: allRooms, floors, lists, lots, unassigned, perms, initial }: {
  rooms: BrowserRoom[]; floors: { id: string; name: string }[]; lists: ListsProp; lots: number[]; unassigned: number;
  perms: { admin: boolean; editor: boolean; verify: boolean };
  initial: { floor?: string; status?: string; priority?: string; lot?: string; selection?: boolean; add?: boolean; closed?: boolean };
}) {
  const router = useRouter();
  const marks = useMarks();
  const [lotF, setLotF] = useState(initial.lot || 'actif');
  const [f, setF] = useState({ floor: initial.floor || '', status: initial.status || '', priority: initial.priority || '', type: '', block: '', q: '', marked: initial.closed ? 'fermee' : '' });
  const [mode, setMode] = useState<'grille' | 'liste'>('grille');
  const [selecting, setSelecting] = useState(!!initial.selection && perms.editor);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dlg, setDlg] = useState<null | 'add' | 'bulk' | 'lot'>(initial.add && perms.admin ? 'add' : null);
  const finish = useFinish(() => { setSelected(new Set()); router.refresh(); });

  useEffect(() => {
    const m = store.get('roomsView'); if (m === 'liste' || m === 'grille') setMode(m);
    if (!initial.lot) { const l = store.get('roomsLot'); if (l) setLotF(l); }
    if (!initial.floor && !initial.status && !initial.priority && !initial.closed) {
      try { const s = sessionStorage.getItem('roomsF'); if (s) setF((x) => ({ ...x, ...JSON.parse(s) })); } catch { /* storage unavailable */ }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { sessionStorage.setItem('roomsF', JSON.stringify(f)); } catch { /* storage unavailable */ } }, [f]);

  const rooms = useMemo(() => allRooms.filter(lotPred(lotF)), [allRooms, lotF]);
  // A closed room (« Pas pu ouvrir ») was never inspected: it never matches a status filter.
  const isClosed = (r: BrowserRoom) => marks.get(r.id) === 'fermee';
  const visible = rooms.filter((r) => (!f.status || (r.status === f.status && !isClosed(r))) && (!f.floor || r.floorId === f.floor) && (!f.type || r.type === f.type)
    && (!f.priority || r.priority === f.priority) && (!f.block || r.blockCode === f.block) && (!f.q || r.number.toLowerCase().includes(f.q.toLowerCase()))
    && (!f.marked || marks.get(r.id) === f.marked));
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const toggle = (r: BrowserRoom) => {
    if (r.livreeAt) { toast.error(t('lots.lockedRoom')); return; }
    setSelected((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; });
  };
  const ids = [...selected];
  const closeDlg = (done?: boolean) => { setDlg(null); if (done) setSelected(new Set()); };

  return (
    <>
      <PageHead title={t('rooms.title')}>
        <Segmented items={(['grille', 'liste'] as const).map((m) => ({
          key: m, label: t(m === 'grille' ? 'rooms.grid' : 'rooms.list'), active: mode === m,
          onClick: () => { setMode(m); store.set('roomsView', m); },
        }))} />
        {perms.editor ? <Button variant={selecting ? 'primary' : 'default'} onClick={() => { setSelecting((s) => !s); setSelected(new Set()); }}>{selecting ? t('bulk.stop') : t('bulk.select')}</Button> : null}
        {perms.admin ? (
          <>
            <ButtonLink href="/generer" variant="primary">{t('gen.title')}</ButtonLink>
            <Button size="sm" onClick={() => setDlg('add')}>＋ {t('rooms.add')}</Button>
            <ButtonLink size="sm" href="/import">{t('structure.import')}</ButtonLink>
          </>
        ) : null}
      </PageHead>

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {(['', ...ROOM_STATUSES] as const).map((s) => (
          <button key={s} type="button" onClick={() => set('status', s)}
            className={cn('press rounded-card border bg-card px-4 py-3.5 text-left', s && `st-${s}`,
              f.status === s ? 'border-primary shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-primary)_20%,transparent)]' : 'border-line hover:border-ink-3')}>
            <div className="flex items-center gap-2">
              {s ? <span className="size-2 rounded-full bg-[var(--st)]" /> : null}
              <span className="text-[28px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{s ? rooms.filter((r) => r.status === s && !isClosed(r)).length : rooms.length}</span>
            </div>
            <div className="mt-1.5 text-[13px] text-ink-2">{s ? t(`roomStatuses.${s}`) : t('rooms.total')}</div>
          </button>
        ))}
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2.5 rounded-card border border-line bg-card p-3 md:grid-cols-4">
        <Select aria-label={t('lots.filter')} value={lotF} onChange={(e) => { setLotF(e.target.value); store.set('roomsLot', e.target.value); setSelected(new Set()); }}>
          <option value="actif">{t('lots.fActive')}</option><option value="all">{t('lots.fAll')}</option>
          {lots.map((n) => <option key={n} value={n}>{t('lots.lotN', { n })}</option>)}
          <option value="none">{t('lots.fNone', { n: unassigned })}</option><option value="livree">{t('lots.fDelivered')}</option>
        </Select>
        <Input type="search" placeholder={t('rooms.searchNumber')} inputMode="search" value={f.q} onChange={(e) => set('q', e.target.value.trim())} />
        <Select value={f.floor} onChange={(e) => set('floor', e.target.value)}><option value="">{t('rooms.allFloors')}</option>{floors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
        <Select value={f.type} onChange={(e) => set('type', e.target.value)}><option value="">{t('rooms.allTypes')}</option>{lists.types.filter((x) => x.active).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</Select>
        <Select value={f.block} onChange={(e) => set('block', e.target.value)}><option value="">{t('rooms.allBlocks')}</option>{lists.blocks.filter((b) => b.active).map((b) => <option key={b.code} value={b.code}>{b.label} · {b.phase}</option>)}</Select>
        <Select value={f.priority} onChange={(e) => set('priority', e.target.value)}><option value="">{t('rooms.allPriorities')}</option>{PRIORITIES.map((p) => <option key={p} value={p}>{t(`priorities.${p}`)}</option>)}</Select>
        {(['revisiter', 'fermee'] as const).map((k) => (
          <Button key={k} variant={f.marked === k ? 'primary' : 'default'} className={k === 'fermee' ? 'text-bad' : ''} onClick={() => set('marked', f.marked === k ? '' : k)}>
            {t(`marks.filter_${k}`, { n: rooms.filter((r) => marks.get(r.id) === k).length })}
          </Button>
        ))}
      </div>
      <p className="mb-4 text-[13px] text-ink-3">{t('marks.hint')}</p>

      {selecting ? (
        <div className="glass sticky top-16 z-10 mb-4 flex flex-wrap items-center gap-2 rounded-full border border-line px-3 py-2 shadow-[var(--shadow-float)] md:top-3">
          <b className="mr-2">{t('bulk.count', { n: selected.size })}</b>
          <Button size="sm" onClick={() => setSelected(new Set(visible.filter((r) => !r.livreeAt).map((r) => r.id)))}>{t('bulk.all')}</Button>
          <Button size="sm" onClick={() => setSelected(new Set())}>{t('bulk.none')}</Button>
          <Button size="sm" variant="primary" disabled={!selected.size} onClick={() => setDlg('lot')}>{t('lots.setLot')}</Button>
          {perms.verify ? <Button size="sm" disabled={!selected.size || finish.pending} onClick={() => finish.start(ids)}>{t('lots.finishSel')}</Button> : null}
          {perms.admin ? <Button size="sm" disabled={!selected.size} onClick={() => setDlg('bulk')}>{t('bulk.edit')}</Button> : null}
        </div>
      ) : null}

      <p className="text-sm text-ink-2">{t('rooms.count', { n: visible.length })}</p>
      {!visible.length ? <Empty>{t('rooms.empty')}</Empty> : mode === 'grille' ? (
        floors.map((fl) => ({ fl, items: visible.filter((r) => r.floorId === fl.id) })).filter((g) => g.items.length).map((g) => (
          <section key={g.fl.id} className="mb-5">
            <h3 className="mt-6 mb-3 text-[17px]">{g.fl.name} <span className="text-sm font-normal text-ink-2">· {t('rooms.count', { n: g.items.length })}</span></h3>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
              {g.items.map((r) => {
                // A room we could not get into: nothing was surveyed or inspected there — only number, type, block, « Fermée ».
                const closed = marks.get(r.id) === 'fermee';
                return (
                <Link key={r.id} href={`/chambres/${r.id}`} data-room={r.id} data-room-number={r.number}
                  onClick={(e) => { if (selecting) { e.preventDefault(); toggle(r); } }}
                  className={cn(`st-${r.livreeAt ? 'livree' : r.status}`, 'press relative flex flex-col items-start gap-1.5 rounded-card border border-line bg-card p-4 text-ink no-underline select-none hover:no-underline hover:-translate-y-0.5 hover:shadow-[var(--shadow-float)]',
                    selected.has(r.id) && 'border-primary shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-primary)_22%,transparent)]')}>
                  {selecting ? <span className={cn('absolute top-3 right-3 grid size-6 place-items-center rounded-full border text-xs', selected.has(r.id) ? 'border-primary bg-primary text-on-primary' : 'border-line')}>{selected.has(r.id) ? '✓' : ''}</span> : null}
                  <span className="flex items-center gap-2"><span className={cn('size-2 rounded-full', closed ? 'bg-bad' : 'bg-[var(--st)]')} /><span className="text-[22px] leading-none font-semibold tracking-[-0.02em]">{r.number}</span></span>
                  <span className="text-xs text-ink-2">{r.typeLabel || t(`roomTypes.${r.type}`)}</span>
                  {closed ? (
                    <>
                      {r.blockLabel ? <span className="text-xs text-ink-2">{r.blockLabel} · {r.phase}</span> : null}
                      <span className="rounded-full bg-bad px-2 py-0.5 text-xs font-bold text-white">🔒 {t('rooms.closed')}</span>
                    </>
                  ) : (
                  <>
                  <LotBadge r={r} />
                  {r.blockLabel ? <span className="text-xs text-ink-2">{r.blockLabel} · {r.phase}</span> : null}
                  {r.surveyed ? <span className="text-xs font-semibold text-ok">✓ {t('survey.done')}</span> : null}
                  <StatusPill status={r.status} />
                  {r.priority === 'critique' || r.priority === 'haute' ? <PriorityPill priority={r.priority} /> : null}
                  {r.openDefects ? <span className="text-xs font-semibold text-accent">{t('defects.nOpen', { n: r.openDefects })}</span> : null}
                  {r.lastInspection ? <span className="text-xs text-ink-3">{t('rooms.inspectedOn', { d: fmtDate(r.lastInspection, false) })}</span> : null}
                  </>
                  )}
                </Link>
                );
              })}
            </div>
          </section>
        ))
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-sunken text-left text-xs text-ink-2">
              <tr>{selecting ? <th className="p-2" /> : null}{['number', 'floor', 'type', 'priority', 'status', 'lastInspection'].map((k) => <th key={k} className="p-2.5">{t(`rooms.${k}`)}</th>)}</tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id} data-room={r.id} data-room-number={r.number} className={cn('cursor-pointer border-t border-line-2 hover:bg-hover', selected.has(r.id) && 'bg-info-bg')}
                  onClick={() => (selecting ? toggle(r) : router.push(`/chambres/${r.id}`))}>
                  {selecting ? <td className="p-2"><input type="checkbox" readOnly checked={selected.has(r.id)} aria-label={r.number} /></td> : null}
                  <td className="p-2.5"><b>{r.number}</b> <LotBadge r={r} /></td>
                  <td className="p-2.5">{r.floorName}</td>
                  <td className="p-2.5">{r.typeLabel || r.type}</td>
                  <td className="p-2.5"><PriorityPill priority={r.priority} /></td>
                  <td className="p-2.5">{marks.get(r.id) === 'fermee' ? <span className="rounded-full bg-bad px-2 py-0.5 text-xs font-bold text-white">🔒 {t('rooms.closed')}</span> : <StatusPill status={r.status} />}</td>
                  <td className="p-2.5">{marks.get(r.id) === 'fermee' ? '—' : r.lastInspection ? fmtDate(r.lastInspection, false) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <RoomDialog open={dlg === 'add'} onClose={() => setDlg(null)} floors={floors} lists={lists} />
      <BulkDialog ids={dlg === 'bulk' ? ids : null} floors={floors} lists={lists} onClose={closeDlg} />
      <LotDialog ids={dlg === 'lot' ? ids : null} lots={lots} onClose={closeDlg} />
      {finish.dialog}
    </>
  );
}
