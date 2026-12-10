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
import { PanZoomSvg, zonePath, type PlanPoint, type ViewPlan, type ViewZone } from './plan-svg';

type Mode = 'number' | 'merge' | 'delete';
type Z = Pick<ViewZone, 'id' | 'number' | 'polys' | 'c' | 'typo' | 'lp'>;
/** Zone made by a long press on an empty spot: a small square around the number, id « pt_… ». */
const isPoint = (z: Z) => z.id.startsWith('pt_');
const R = 0.012;
const pointPolys = (p: PlanPoint, W: number, H: number): [number, number][][] => {
  const rx = R, ry = (R * W) / H, cl = (v: number) => Math.min(1, Math.max(0, v));
  return [[[cl(p.x - rx), cl(p.y - ry)], [cl(p.x + rx), cl(p.y - ry)], [cl(p.x + rx), cl(p.y + ry)], [cl(p.x - rx), cl(p.y + ry)]]];
};
/** Gives number n to zone id (null = remove): the same number leaves any other zone; point zones without a number disappear. */
function assign(zs: Z[], id: string, n: string | null): Z[] {
  const k = n?.toLowerCase();
  return zs.map((x) => (x.id === id ? { ...x, number: n, ...(n ? {} : { lp: null }) } : k && x.number?.toLowerCase() === k ? { ...x, number: null } : x))
    .filter((x) => x.number || !isPoint(x));
}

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
  const W = plan.width, H = plan.height;
  const draftKey = `planDraft:${plan.id}`;
  const initial: Z[] = useMemo(() => plan.zones.map(({ id, number, polys, c, typo, lp }) => ({ id, number, polys, c, typo, lp })), [plan.zones]);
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
  /** Long press: the zone pressed (or a new spot) and where. */
  const [press, setPress] = useState<{ id: string | null; p: PlanPoint } | null>(null);
  const [moving, setMoving] = useState<string | null>(null);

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
    if (moving) return; // the next press places the number being moved (place())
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
    commit(zones.filter((z) => !rest.some((r) => r.id === z.id)).map((z) => (z.id === first.id ? { ...z, polys, c: center(polys), lp: null, number } : z)));
    setPicked([]);
  }
  /** Long-press changes are saved right away (same save as the Enregistrer button). */
  function apply(nz: Z[]) { commit(nz); void save(false, nz); }
  function place(p: PlanPoint) {
    const id = moving; setMoving(null);
    const z = zones.find((x) => x.id === id); if (!z) return;
    apply(zones.map((x) => (x.id === z.id ? { ...x, lp: [p.x, p.y], c: [p.x, p.y], ...(isPoint(x) ? { polys: pointPolys(p, W, H) } : {}) } : x)));
  }
  function pressSave(n: string | null) {
    if (!press) return;
    const z = press.id ? zones.find((x) => x.id === press.id) : null;
    setPress(null);
    if (z) {
      if ((z.number || null) === n) return;
      if (n && zones.some((x) => x.id !== z.id && x.number?.toLowerCase() === n.toLowerCase())) toast(t('plans.moved', { n }));
      apply(assign(zones, z.id, n));
    } else if (n) {
      const id = `pt_${crypto.randomUUID()}`;
      if (zones.some((x) => x.number?.toLowerCase() === n.toLowerCase())) toast(t('plans.moved', { n }));
      apply(assign([...zones, { id, number: null, polys: pointPolys(press.p, W, H), c: [press.p.x, press.p.y], lp: [press.p.x, press.p.y], typo: null }], id, n));
    }
  }
  async function save(createMissing = false, zs: Z[] = zones) {
    if (!floorId && createMissing) { toast.error(t('plans.chooseFloor')); return; }
    setSaving(true);
    const r = await savePlanAction(plan.id, { label: plan.label, floor_id: floorId || null, zones: zs.map(({ id, number, polys, typo, lp }) => ({ id, number, polys, typo, lp: lp ?? null })), createMissing });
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
        <p className="text-sm text-ink-2">{t('plans.pressHint')}</p>
        <p className="text-sm font-semibold">{t('plans.count', { n: numbered, total: zones.length })}{dups.length ? <span className="text-bad"> · {t('plans.dups', { list: dups.join(', ') })}</span> : null}</p>
      </Card>
      {moving ? (
        <Note>{t('plans.moveHint', { n: zones.find((x) => x.id === moving)?.number ?? '' })} <Button size="sm" onClick={() => setMoving(null)}>{t('common.cancel')}</Button></Note>
      ) : null}
      <PanZoomSvg plan={view} big onTap={tap}
        onPoint={(p) => { if (moving) place(p); }}
        onLongPress={(p, id) => { if (!moving && !saving) setPress({ id, p }); }}
        renderZone={(z, fs) => {
        const on = picked.includes(z.id), dup = !!z.number && dups.includes(z.number.toLowerCase());
        return (
          <g key={z.id} data-zone={z.id} className="cursor-pointer">
            {z.id.startsWith('pt_') ? <path d={zonePath(z, W, H)} fill={dup ? 'rgba(207,34,46,.35)' : 'transparent'} stroke="none" /> : (
              <path d={zonePath(z, W, H)} fill={on ? 'rgba(9,105,218,.45)' : dup ? 'rgba(207,34,46,.35)' : z.number ? 'rgba(26,127,55,.25)' : 'rgba(232,113,10,.18)'}
                stroke={on ? '#0969da' : '#1f2328'} strokeWidth={fs / (on ? 6 : 14)} />
            )}
            {z.number ? <text x={z.c[0] * W} y={z.c[1] * H} fontSize={fs} textAnchor="middle" dominantBaseline="central" fontFamily="ui-monospace, monospace" fontWeight="700" fill="#1f2328">{z.number}</text> : null}
          </g>
        );
      }} />

      <Dialog open={!!press} onClose={() => setPress(null)} title={t('plans.pressTitle')}>
        {press ? (() => {
          const z = press.id ? zones.find((x) => x.id === press.id) : null;
          return (
            <form onSubmit={(e) => { e.preventDefault(); pressSave(String(new FormData(e.currentTarget).get('n') || '').trim() || null); }}>
              {!z ? <p className="text-sm text-ink-2">{t('plans.pressNew')}</p> : null}
              <Field label={t('rooms.number')}><Input name="n" defaultValue={z?.number ?? ''} autoFocus maxLength={20} inputMode="text" placeholder="101" /></Field>
              <DialogActions>
                <Button variant="primary" type="submit">{t('common.save')}</Button>
                {z?.number ? <Button onClick={() => { setPress(null); setMoving(z.id); }}>{t('plans.move')}</Button> : null}
                {z?.number ? <Button variant="danger" onClick={() => pressSave(null)}>{t('plans.deleteNumber')}</Button> : null}
                <Button onClick={() => setPress(null)}>{t('common.cancel')}</Button>
              </DialogActions>
            </form>
          );
        })() : null}
      </Dialog>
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
