'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Confirm } from '@/components/confirm';
import { Button } from '@/components/ui/button';
import { Card, Note } from '@/components/ui/card';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { t } from '@/lib/i18n';
import { savePlanAction } from './actions';
import { PanZoomSvg, zonePath, type ViewPlan, type ViewZone } from './plan-svg';

type Mode = 'number' | 'merge' | 'delete';
type Z = Pick<ViewZone, 'id' | 'number' | 'polys' | 'c' | 'typo'>;

/** « 101 » → « 102 », « B-09 » → « B-10 » (keeps prefix and zero padding). */
export function nextNumber(n: string) {
  const m = /^(.*?)(\d+)$/.exec(n);
  if (!m) return n;
  const next = String(Number(m[2]) + 1);
  return m[1] + (m[2].startsWith('0') ? next.padStart(m[2].length, '0') : next);
}
const center = (polys: [number, number][][]): [number, number] => {
  let sx = 0, sy = 0, k = 0;
  for (const p of polys) for (const [x, y] of p) { sx += x; sy += y; k++; }
  return [sx / k, sy / k];
};

export function PlanEditor({ plan, floors, canCreate }: { plan: ViewPlan; floors: { id: string; name: string }[]; canCreate: boolean }) {
  const router = useRouter();
  const draftKey = `planDraft:${plan.id}`;
  const initial: Z[] = useMemo(() => plan.zones.map(({ id, number, polys, c, typo }) => ({ id, number, polys, c, typo })), [plan.zones]);
  const [zones, setZones] = useState<Z[]>(initial);
  const [history, setHistory] = useState<Z[][]>([]);
  const [mode, setMode] = useState<Mode>('number');
  const [next, setNext] = useState('');
  const [floorId, setFloorId] = useState(plan.floorId ?? '');
  const [picked, setPicked] = useState<string[]>([]);
  const [rename, setRename] = useState<Z | null>(null);
  const [missing, setMissing] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState(false);

  useEffect(() => {
    try { const d = localStorage.getItem(draftKey); if (d) { setZones(JSON.parse(d)); setDraft(true); } } catch { /* storage unavailable */ }
  }, [draftKey]);
  const commit = (nz: Z[]) => {
    setHistory((h) => [...h.slice(-50), zones]); setZones(nz);
    try { localStorage.setItem(draftKey, JSON.stringify(nz)); } catch { /* storage unavailable */ }
  };
  const numbered = zones.filter((z) => z.number).length;
  const dups = useMemo(() => {
    const c = new Map<string, number>();
    zones.forEach((z) => { if (z.number) c.set(z.number.toLowerCase(), (c.get(z.number.toLowerCase()) || 0) + 1); });
    return [...c].filter(([, n]) => n > 1).map(([k]) => k);
  }, [zones]);

  function tap(id: string) {
    const z = zones.find((x) => x.id === id); if (!z) return;
    if (mode === 'delete') { commit(zones.filter((x) => x.id !== id)); return; }
    if (mode === 'merge') { setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])); return; }
    const n = next.trim();
    if (!n) { setRename(z); return; }
    const moved = zones.some((x) => x.id !== id && x.number?.toLowerCase() === n.toLowerCase());
    commit(zones.map((x) => (x.id === id ? { ...x, number: n } : x.number?.toLowerCase() === n.toLowerCase() ? { ...x, number: null } : x)));
    if (moved) toast(t('plans.moved', { n }));
    setNext(nextNumber(n));
  }
  function merge() {
    if (picked.length < 2) return;
    const [first, ...rest] = picked.map((id) => zones.find((z) => z.id === id)!);
    const polys = [first, ...rest].flatMap((z) => z.polys).slice(0, 20);
    const number = first.number || rest.find((z) => z.number)?.number || null;
    commit(zones.filter((z) => !rest.some((r) => r.id === z.id)).map((z) => (z.id === first.id ? { ...z, polys, c: center(polys), number } : z)));
    setPicked([]);
  }
  async function save(createMissing = false) {
    if (!floorId && createMissing) { toast.error(t('plans.chooseFloor')); return; }
    setSaving(true);
    const r = await savePlanAction(plan.id, { label: plan.label, floor_id: floorId || null, zones: zones.map(({ id, number, polys, typo }) => ({ id, number, polys, typo })), createMissing });
    setSaving(false);
    if (!r.ok) {
      const m = (r.details as { missing?: string[] } | undefined)?.missing;
      if (m?.length) { setMissing(m); return; }
      toast.error(r.error); return;
    }
    try { localStorage.removeItem(draftKey); } catch { /* storage unavailable */ }
    setDraft(false); setMissing(null);
    toast.success(t('plans.saved', { n: r.data.numbered, total: r.data.zones }) + (r.data.created ? ` · ${t('plans.created', { n: r.data.created })}` : ''));
    router.refresh();
  }

  const W = plan.width, H = plan.height;
  const view: ViewPlan = { ...plan, zones: zones.map((z) => ({ ...z, room_id: null, status: null, typo: z.typo ?? null })) };
  return (
    <>
      <Link href="/parametres" className="text-sm">← {t('nav.settings')}</Link>
      <h1>{t('plans.editTitle', { name: plan.floorName || plan.label })}</h1>
      {draft ? <Note>{t('plans.draftRestored')} <Button size="sm" onClick={() => { try { localStorage.removeItem(draftKey); } catch { /* */ } setZones(initial); setDraft(false); }}>{t('plans.discardDraft')}</Button></Note> : null}
      <Card className="no-print">
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t('plans.floor')} className="mb-0 min-w-48">
            <Select value={floorId} onChange={(e) => setFloorId(e.target.value)}><option value="">{t('plans.noFloor')}</option>{floors.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select>
          </Field>
          <div className="flex">
            {(['number', 'merge', 'delete'] as const).map((m, i) => (
              <Button key={m} variant={mode === m ? 'primary' : 'default'} className={i === 0 ? 'rounded-r-none' : i === 2 ? 'rounded-l-none' : 'rounded-none'}
                onClick={() => { setMode(m); setPicked([]); }}>{t(`plans.mode${m === 'number' ? 'Number' : m === 'merge' ? 'Merge' : 'Delete'}`)}</Button>
            ))}
          </div>
          {mode === 'number' ? <Field label={t('plans.nextNumber')} hint={t('plans.series')} className="mb-0 w-40"><Input value={next} onChange={(e) => setNext(e.target.value)} placeholder="101" /></Field> : null}
          {mode === 'merge' ? <Button variant="primary" disabled={picked.length < 2} onClick={merge}>{t('plans.mergeBtn', { n: picked.length })}</Button> : null}
          <Button disabled={!history.length} onClick={() => { setZones(history[history.length - 1]); setHistory((h) => h.slice(0, -1)); }}>↶ {t('plans.undo')}</Button>
          <Button variant="primary" disabled={saving || dups.length > 0} onClick={() => save(false)}>{t('common.save')}</Button>
        </div>
        <p className="mt-2 text-sm text-ink-2">{t(`plans.hint_${mode}`)}</p>
        <p className="text-sm font-semibold">{t('plans.count', { n: numbered, total: zones.length })}{dups.length ? <span className="text-bad"> · {t('plans.dups', { list: dups.join(', ') })}</span> : null}</p>
      </Card>
      <PanZoomSvg plan={view} onTap={tap} renderZone={(z, fs) => {
        const on = picked.includes(z.id), dup = !!z.number && dups.includes(z.number.toLowerCase());
        return (
          <g key={z.id} data-zone={z.id} className="cursor-pointer">
            <path d={zonePath(z, W, H)} fill={on ? 'rgba(9,105,218,.45)' : dup ? 'rgba(207,34,46,.35)' : z.number ? 'rgba(26,127,55,.25)' : 'rgba(232,113,10,.18)'}
              stroke={on ? '#0969da' : '#1f2328'} strokeWidth={fs / (on ? 6 : 14)} />
            {z.number ? <text x={z.c[0] * W} y={z.c[1] * H} fontSize={fs} textAnchor="middle" dominantBaseline="central" fontFamily="ui-monospace, monospace" fontWeight="700" fill="#1f2328">{z.number}</text> : null}
          </g>
        );
      }} />

      <Dialog open={!!rename} onClose={() => setRename(null)} title={t('plans.zoneTitle')}>
        {rename ? (
          <form onSubmit={(e) => {
            e.preventDefault();
            const v = String(new FormData(e.currentTarget).get('n') || '').trim() || null;
            commit(zones.map((x) => (x.id === rename.id ? { ...x, number: v } : v && x.number?.toLowerCase() === v.toLowerCase() ? { ...x, number: null } : x)));
            setRename(null);
          }}>
            <Field label={t('rooms.number')}><Input name="n" defaultValue={rename.number ?? ''} autoFocus maxLength={20} /></Field>
            <DialogActions>
              <Button variant="primary" type="submit">{t('common.save')}</Button>
              {rename.number ? <Button variant="danger" onClick={() => { commit(zones.map((x) => (x.id === rename.id ? { ...x, number: null } : x))); setRename(null); }}>{t('plans.clearNumber')}</Button> : null}
              <Button onClick={() => setRename(null)}>{t('common.cancel')}</Button>
            </DialogActions>
          </form>
        ) : null}
      </Dialog>
      {missing ? (
        canCreate ? (
          <Confirm open onClose={() => setMissing(null)} title={t('plans.missingTitle', { n: missing.length })} danger={false} okLabel={t('plans.createAndSave')} pending={saving}
            text={t('plans.missingText', { list: missing.join(', '), floor: floors.find((f) => f.id === floorId)?.name || '—' })} onConfirm={() => save(true)} />
        ) : (
          <Dialog open onClose={() => setMissing(null)} title={t('plans.missingTitle', { n: missing.length })}>
            <p>{t('plans.missingManager', { list: missing.join(', ') })}</p>
            <DialogActions><Button onClick={() => setMissing(null)}>{t('common.close')}</Button></DialogActions>
          </Dialog>
        )
      ) : null}
    </>
  );
}
