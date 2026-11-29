'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Confirm } from '@/components/confirm';
import { Button } from '@/components/ui/button';
import { Card, CardHead, Note } from '@/components/ui/card';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { Check, Field, FormError, Input, Select } from '@/components/ui/field';
import type { Rule } from '@/domain/hebergement';
import { VUE_OPTIONS } from '@/domain/labels';
import { archiveProjectAction, createProjectAction, switchHotelAction, updateProjectAction } from '@/features/projects/actions';
import { t } from '@/lib/i18n';
import { useAction } from '@/lib/use-action';
import { cn, fmtDate } from '@/lib/utils';
import { applyReferentielAction, hebergementApplyAction, hebergementArchiveAction, hebergementPreviewAction, saveListsAction, saveReferentielAction } from './actions';

export function ProjectForm({ p }: { p: { name: string; hotelName: string; address: string | null; startDate: string | null; endDate: string | null } }) {
  const save = useAction(updateProjectAction, { success: t('common.saved') });
  return (
    <form onSubmit={(e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; save.run({ name: f.name, hotel_name: f.hotel_name, address: f.address, start_date: f.start_date, end_date: f.end_date }); }}>
      <FormError error={save.error} />
      <Field label={t('settings.hotel')} required><Input name="hotel_name" defaultValue={p.hotelName} required /></Field>
      <Field label={t('settings.projectName')} required><Input name="name" defaultValue={p.name} required /></Field>
      <Field label={t('settings.address')}><Input name="address" defaultValue={p.address ?? ''} /></Field>
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Field label={t('settings.start')}><Input type="date" name="start_date" defaultValue={p.startDate ?? ''} /></Field>
        <Field label={t('settings.end')}><Input type="date" name="end_date" defaultValue={p.endDate ?? ''} /></Field>
      </div>
      <Button variant="primary" type="submit" disabled={save.pending}>{t('common.save')}</Button>
    </form>
  );
}

type HotelRow = { id: string; name: string; archived: boolean; current: boolean; rooms: number };
export function HotelsCard({ hotels, last, focus }: { hotels: HotelRow[]; last: string; focus?: string }) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [arch, setArch] = useState<HotelRow | null>(null);
  const create = useAction(createProjectAction, { refresh: false });
  const archive = useAction((id: string, v: boolean) => archiveProjectAction(id, v), { toastError: true });
  useEffect(() => {
    if (!focus) return;
    setTimeout(() => { ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); if (focus === 'nouveau') nameRef.current?.focus(); }, 300);
  }, [focus]);
  return (
    <div ref={ref}>
      <Card>
        <h2>🏨 {t('hotels.title')}</h2>
        <p className="text-sm text-ink-2">{t('hotels.intro')}</p>
        <div className="mb-4 grid gap-2">
          {hotels.map((p) => (
            <div key={p.id} className={cn('flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3', p.current ? 'border-primary' : 'border-line', p.archived && 'opacity-70')}>
              <div><b>{p.name}</b><div className="text-xs text-ink-2">{t('hotels.rooms', { n: p.rooms })}{p.archived ? ` · ${t('hotels.archived')}` : ''}{p.current ? <> · <b>{t('hotels.current')}</b></> : null}</div></div>
              <div className="flex gap-2">
                {p.current ? null : <Button size="sm" onClick={async () => { const r = await switchHotelAction(p.id); if (r.ok) { toast.success(t('hotels.switched', { h: r.data.hotelName })); router.push('/'); router.refresh(); } else toast.error(r.error); }}>{t('hotels.open')}</Button>}
                <Button size="sm" onClick={() => (p.archived ? archive.run(p.id, false) : setArch(p))}>{t(p.archived ? 'hotels.unarchive' : 'hotels.archive')}</Button>
              </div>
            </div>
          ))}
        </div>
        <form onSubmit={async (e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          if (await create.run({ hotel_name: f.hotel_name, address: f.address })) { toast.success(t('hotels.created', { h: f.hotel_name })); router.push('/'); router.refresh(); }
        }}>
          <h3>＋ {t('hotels.add')}</h3>
          <FormError error={create.error} />
          <Field label={t('hotels.name')} required><Input ref={nameRef} name="hotel_name" maxLength={120} required /></Field>
          <Field label={t('settings.address')}><Input name="address" /></Field>
          <p className="text-sm text-ink-2">{t('hotels.copyNote', { h: last })}</p>
          <Button variant="primary" type="submit" disabled={create.pending}>{t('hotels.create')}</Button>
        </form>
      </Card>
      <Confirm open={!!arch} onClose={() => setArch(null)} title={t('hotels.archive')} text={arch ? t('hotels.archiveConfirm', { h: arch.name }) : ''} okLabel={t('hotels.archive')}
        onConfirm={async () => { if (arch && (await archive.run(arch.id, true))) setArch(null); }} />
    </div>
  );
}

type TypeRow = { code: string; label: string; surface: number | null; active: boolean };
type BlockRow = { code: string; label: string; phase: string; active: boolean };
export function ListsCard({ types, blocks }: { types: TypeRow[]; blocks: BlockRow[] }) {
  const [tl, setTl] = useState(() => types.filter((x) => x.active).map((x) => ({ code: x.code, label: x.label, surface: x.surface == null ? '' : String(x.surface).replace('.', ',') })));
  const [bl, setBl] = useState(() => blocks.filter((x) => x.active).map((x) => ({ code: x.code, label: x.label, phase: x.phase })));
  const save = useAction(saveListsAction, { success: t('common.saved') });
  return (
    <Card>
      <h2>{t('lists.title')}</h2>
      <p className="text-sm text-ink-2">{t('lists.intro')}</p>
      <FormError error={save.error} />
      <h3>{t('lists.types')}</h3>
      <div className="mb-2 grid grid-cols-[minmax(0,1fr)_120px_40px] gap-2 text-xs font-semibold text-ink-2"><span>{t('rooms.type')}</span><span>{t('survey.surface')} (m²)</span><span /></div>
      {tl.map((x, i) => (
        <div key={i} className="mb-2 grid grid-cols-[minmax(0,1fr)_120px_40px] gap-2">
          <Input value={x.label} maxLength={80} onChange={(e) => setTl((l) => l.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
          <Input value={x.surface} inputMode="decimal" placeholder={t('survey.toMeasure')} onChange={(e) => setTl((l) => l.map((y, j) => (j === i ? { ...y, surface: e.target.value } : y)))} />
          <Button variant="danger" onClick={() => setTl((l) => l.filter((_, j) => j !== i))}>×</Button>
        </div>
      ))}
      <Button size="sm" onClick={() => setTl((l) => [...l, { code: '', label: '', surface: '' }])}>＋ {t('lists.addType')}</Button>
      <h3 className="mt-5">{t('lists.blocks')}</h3>
      <div className="mb-2 grid grid-cols-[minmax(0,1fr)_160px_40px] gap-2 text-xs font-semibold text-ink-2"><span>{t('rooms.block')}</span><span>{t('survey.phase')}</span><span /></div>
      {bl.map((x, i) => (
        <div key={i} className="mb-2 grid grid-cols-[minmax(0,1fr)_160px_40px] gap-2">
          <Input value={x.label} maxLength={80} onChange={(e) => setBl((l) => l.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
          <Input value={x.phase} maxLength={40} onChange={(e) => setBl((l) => l.map((y, j) => (j === i ? { ...y, phase: e.target.value } : y)))} />
          <Button variant="danger" onClick={() => setBl((l) => l.filter((_, j) => j !== i))}>×</Button>
        </div>
      ))}
      <Button size="sm" onClick={() => setBl((l) => [...l, { code: '', label: '', phase: '' }])}>＋ {t('lists.addBlock')}</Button>
      <div className="mt-4"><Button variant="primary" disabled={save.pending} onClick={() => save.run({ roomTypes: tl, blocks: bl })}>{t('common.save')}</Button></div>
    </Card>
  );
}

const WHEN_SELECTS = ['type', 'vue', 'pmr', 'balcon', 'baignoire', 'bloc', 'etage'] as const;
export function ReferentielCard({ rules: initial, isDefault, types, blocks, floors, lots }: {
  rules: Rule[]; isDefault: boolean; types: [string, string][]; blocks: [string, string][]; floors: [number, string][]; lots: number[];
}) {
  const [rules, setRules] = useState<Rule[]>(initial);
  const [reset, setReset] = useState(false);
  const [applyOpen, setApplyOpen] = useState(false);
  useEffect(() => setRules(initial), [initial]);
  const save = useAction(saveReferentielAction, { success: t('common.saved') });
  const yn: [string, string][] = [['oui', t('ref.yes')], ['non', t('ref.no')]];
  const opts: Record<(typeof WHEN_SELECTS)[number], [string | number, string][]> = {
    type: types, vue: VUE_OPTIONS.map((x) => [x, x]), pmr: yn, balcon: yn, baignoire: yn, bloc: blocks, etage: floors,
  };
  const upd = (i: number, part: 'when' | 'set', k: string, v: string) => setRules((l) => l.map((r, j) => {
    if (j !== i) return r;
    const next = { ...r[part] } as Record<string, string | number>;
    if (v === '') delete next[k]; else next[k] = v;
    return { ...r, [part]: next };
  }));
  const num = (i: number, k: string, ph = 'cm') => <Input className="min-h-9 py-1" inputMode="decimal" placeholder={ph} value={String(rules[i].set[k] ?? '')} onChange={(e) => upd(i, 'set', k, e.target.value)} />;
  const sel = (i: number, k: string, list: readonly string[]) => (
    <Select className="min-h-9 py-1" value={String(rules[i].set[k] ?? '')} onChange={(e) => upd(i, 'set', k, e.target.value)}><option value="">—</option>{list.map((x) => <option key={x}>{x}</option>)}</Select>
  );
  return (
    <Card>
      <CardHead title={`📐 ${t('ref.title')}`}><Button size="sm" onClick={() => setApplyOpen(true)}>{t('ref.apply')}</Button></CardHead>
      <p className="text-sm text-ink-2">{t('ref.intro')}</p>
      <p className="text-sm text-ink-2">{t('ref.groupNote')}</p>
      {isDefault ? <Note>{t('ref.isDefault')}</Note> : null}
      <FormError error={save.error} />
      {rules.map((r, i) => (
        <div key={i} className="mb-3 grid gap-3 rounded-xl border border-line p-3 lg:grid-cols-2">
          <div>
            <b className="text-sm">{t('ref.when')}</b>
            <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {WHEN_SELECTS.map((k) => (
                <label key={k} className="text-xs text-ink-2">{t(`ref.${k}`)}
                  <Select className="min-h-9 py-1" value={String(r.when[k] ?? '')} onChange={(e) => upd(i, 'when', k, e.target.value)}>
                    <option value="">{t('ref.any')}</option>{opts[k].map(([v, l]) => <option key={String(v)} value={String(v)}>{l}</option>)}
                  </Select>
                </label>
              ))}
            </div>
          </div>
          <div>
            <b className="text-sm">{t('ref.then')}</b>
            <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="text-xs text-ink-2">{t('ref.ouverture')}{sel(i, 'type_ouverture', ['Fenêtre', 'Porte-fenêtre', 'Baie coulissante', 'Moucharabieh'])}</label>
              <label className="text-xs text-ink-2">{t('ref.largeur')}{num(i, 'largeur_ouverture')}</label>
              <label className="text-xs text-ink-2">{t('ref.hauteur')}{num(i, 'hauteur_ouverture')}</label>
              <label className="text-xs text-ink-2">{t('ref.menuiserie')}{sel(i, 'menuiserie', ['Bois', 'Aluminium', 'PVC'])}</label>
              <label className="text-xs text-ink-2">{t('ref.gcL')}{num(i, 'longueur_gc')}</label>
              <label className="text-xs text-ink-2">{t('ref.gcH')}{num(i, 'hauteur_gc')}</label>
              <label className="text-xs text-ink-2">{t('ref.bain')}{num(i, 'dim_baignoire', 'ex. 155x70')}</label>
              <div className="flex items-end"><Button variant="danger" size="sm" aria-label={t('common.delete')} onClick={() => setRules((l) => l.filter((_, j) => j !== i))}>×</Button></div>
            </div>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setRules((l) => [...l, { when: {}, set: {} }])}>＋ {t('ref.add')}</Button>
        <Button variant="primary" disabled={save.pending} onClick={() => save.run({ rules })}>{t('common.save')}</Button>
        {isDefault ? null : <Button onClick={() => setReset(true)}>{t('ref.reset')}</Button>}
      </div>
      <Confirm open={reset} onClose={() => setReset(false)} title={t('ref.reset')} text={t('ref.resetText')} okLabel={t('ref.reset')}
        onConfirm={async () => { if (await save.run({ reset: true })) setReset(false); }} />
      {applyOpen ? <ApplyRefDialog lots={lots} onClose={() => setApplyOpen(false)} /> : null}
    </Card>
  );
}

function ApplyRefDialog({ lots, onClose }: { lots: number[]; onClose: () => void }) {
  const [lot, setLot] = useState('');
  const [overwrite, setOverwrite] = useState(false);
  const [preview, setPreview] = useState<string>('');
  const apply = useAction(applyReferentielAction, { success: (d) => t('ref.applyDone', { c: d.changed }) });
  useEffect(() => {
    applyReferentielAction({ lot, overwrite, dryRun: true }).then((r) => setPreview(r.ok ? (r.data.changed ? t('ref.applyPreview', { c: r.data.changed, f: r.data.fields }) : t('ref.none')) : r.error));
  }, [lot, overwrite]);
  return (
    <Dialog open onClose={onClose} title={t('ref.applyTitle')}>
      <Field label={t('ref.applyWhich')}>
        <Select value={lot} onChange={(e) => setLot(e.target.value)}>
          <option value="">{t('lots.hebScopeAll')}</option>{lots.map((n) => <option key={n} value={n}>{t('lots.lotN', { n })}</option>)}<option value="none">{t('lots.noLot')}</option>
        </Select>
      </Field>
      <Check label={t('ref.overwrite')} checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />
      {preview ? <Note>{preview}</Note> : null}
      <DialogActions>
        <Button variant="primary" disabled={apply.pending} onClick={async () => { if (await apply.run({ lot, overwrite })) onClose(); }}>{t('ref.apply').replace('…', '')}</Button>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
      </DialogActions>
    </Dialog>
  );
}

type HebPreview = Extract<Awaited<ReturnType<typeof hebergementPreviewAction>>, { ok: true }>['data'];
export function HebergementCard({ lots, stored }: { lots: number[]; stored: { name: string; at: string } | null }) {
  const [file, setFile] = useState<File | null>(null);
  const [lot, setLot] = useState('');
  const [p, setP] = useState<HebPreview | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const preview = useAction(hebergementPreviewAction, { refresh: false });
  const apply = useAction(hebergementApplyAction, { success: (r) => t('heb.done', { updated: r.updated }) });
  const archive = useAction(hebergementArchiveAction, { success: (r) => t('heb.archived', { n: r.archived.length }) + (r.kept.length ? ` ${t('heb.archiveKept', { list: r.kept.join(', ') })}` : '') });
  const form = (f: File) => { const fd = new FormData(); fd.append('file', f); fd.append('lot', lot); return fd; };
  const run = async (f: File | null) => { if (!f) return; setP(null); const out = await preview.run(form(f)); if (out) setP(out); };
  useEffect(() => { run(file); }, [lot]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Card>
      <CardHead title={`🏨 ${t('heb.title')}`}>
        <label className="inline-flex min-h-8 cursor-pointer items-center rounded-xl border border-line bg-card px-2.5 text-sm font-semibold hover:bg-hover">
          {t('heb.choose')}<input type="file" accept=".xlsx,.csv" hidden onChange={(e) => { const f = e.target.files?.[0] || null; e.target.value = ''; setFile(f); run(f); }} />
        </label>
      </CardHead>
      <p className="text-sm text-ink-2">{t('heb.hint')}</p>
      <Field label={t('lots.hebScope')}>
        <Select value={lot} onChange={(e) => setLot(e.target.value)}>
          <option value="">{t('lots.hebScopeAll')}</option>{lots.map((n) => <option key={n} value={n}>{t('lots.lotN', { n })}</option>)}<option value="none">{t('lots.noLot')}</option>
        </Select>
      </Field>
      {stored ? <p className="text-sm text-ink-2">{t('lots.hebStored', { f: stored.name, d: fmtDate(stored.at) })}</p> : null}
      <FormError error={preview.error || apply.error || archive.error} />
      {preview.pending ? <p className="text-ink-2">…</p> : null}
      {p && file ? (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {([[p.matched, 'heb.matched'], [p.changing, 'heb.changing'], [p.missing.length, 'heb.missing'], [p.notInFile.length, 'heb.notInFile']] as const).map(([v, k]) => (
              <div key={k} className="rounded-xl bg-sunken p-2"><b className="block text-xl">{v}</b><span className="text-xs text-ink-2">{t(k)}</span></div>
            ))}
          </div>
          {p.finished ? <p className="text-sm text-ink-2">{t('lots.hebFinished', { n: p.finished })}</p> : null}
          {p.outOfScope ? <p className="text-sm text-ink-2">{t('lots.hebOut', { n: p.outOfScope })}</p> : null}
          {p.keptCount ? <Note>{t('heb.kept', { n: p.keptCount })}</Note> : null}
          {p.floorMismatch.length ? <Note tone="warn">{t('heb.floorMismatch', { list: p.floorMismatch.map((x) => `${x.number} (${x.etage})`).join(', ') })}</Note> : null}
          {p.warnings.length ? <Note tone="warn">{p.warnings.join(' · ')}</Note> : null}
          {p.notInFile.length ? (
            <p className="text-sm text-ink-2">{t('heb.notInFileList', { list: p.notInFile.join(', ') })} <Button size="sm" variant="danger" onClick={() => setConfirmArchive(true)}>{t('heb.archive', { n: p.notInFile.length })}</Button></p>
          ) : null}
          {p.missing.length ? <p className="text-sm text-ink-2">{t('heb.missingList', { list: p.missing.join(', ') })}</p> : null}
          <Button variant="primary" disabled={!p.changing || apply.pending} onClick={async () => { if (await apply.run(form(file))) setP(null); }}>{t('heb.apply', { n: p.changing })}</Button>
          <details className="mt-3">
            <summary className="cursor-pointer text-sm">{t('heb.detail', { n: p.items.length })}</summary>
            <table className="mt-2 w-full text-sm">
              <thead className="text-left text-xs text-ink-2"><tr><th className="p-1.5">{t('rooms.number')}</th><th className="p-1.5">{t('heb.description')}</th><th className="p-1.5">{t('heb.filled')}</th></tr></thead>
              <tbody>{p.items.map((i) => (
                <tr key={i.number} className="border-t border-line-2"><td className="p-1.5 font-bold">{i.number}</td><td className="p-1.5">{i.description}{i.note ? <div className="text-xs text-ink-2">{i.note}</div> : null}</td>
                  <td className="p-1.5">{i.filled}{i.kept ? <span className="text-xs text-ink-2"> ({t('heb.keptShort', { n: i.kept })})</span> : null}</td></tr>
              ))}</tbody>
            </table>
          </details>
          <Confirm open={confirmArchive} onClose={() => setConfirmArchive(false)} title={t('heb.archiveTitle', { n: p.notInFile.length })} text={t('heb.archiveText', { list: p.notInFile.join(', ') })}
            okLabel={t('common.delete')} pending={archive.pending} onConfirm={async () => { if (await archive.run(form(file))) { setConfirmArchive(false); run(file); } }} />
        </>
      ) : null}
    </Card>
  );
}
