'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, Note, PageHead } from '@/components/ui/card';
import { Field, FormError, Input, Select } from '@/components/ui/field';
import { PRIORITIES } from '@/domain/labels';
import type { ListsProp } from '@/features/rooms/room-dialog';
import { t } from '@/lib/i18n';
import { useAction } from '@/lib/use-action';
import type { AnalysedRow } from '@/server/imports';
import { commitRoomsAction, generatePreviewAction, importPreviewAction } from './actions';

type Preview = { rows: AnalysedRow[]; summary: { total: number; valid: number; errors: number; newFloors: string[] } };
const toImport = (rows: AnalysedRow[]) => rows.filter((r) => !r.errors.length).map(({ line, floor, number, type, block, priority, notes }) => ({ line, floor, number, type, block, priority, notes }));

function useCommit() {
  const router = useRouter();
  const commit = useAction(commitRoomsAction, { toastError: true, refresh: false });
  return {
    pending: commit.pending,
    run: async (rows: AnalysedRow[], lot: string | null, label: (n: number) => string) => {
      const res = await commit.run({ rows: toImport(rows), lot });
      if (!res) return;
      toast.success(label(res.created) + (res.filled ? ` · ${t('lots.genFilled', { n: res.filled, f: res.hebergementFile })}` : ''));
      router.push('/chambres'); router.refresh();
    },
  };
}

export function GenerateView({ floors, lists, lots }: { floors: { id: string; name: string }[]; lists: ListsProp; lots: number[] }) {
  const [floorSel, setFloorSel] = useState('');
  const [range, setRange] = useState({ from: '', to: '' });
  const [data, setData] = useState<Preview | null>(null);
  const [lot, setLot] = useState(String(Math.max(1, ...lots, 0)));
  const preview = useAction(generatePreviewAction, { refresh: false });
  const commit = useCommit();
  const result = useRef<HTMLDivElement>(null);
  const a = parseInt(range.from, 10), b = parseInt(range.to, 10);
  const top = Math.max(0, ...lots);
  const valid = data ? data.rows.filter((r) => !r.errors.length) : [];
  const badRows = data ? data.rows.filter((r) => r.errors.length) : [];
  const groups = [...new Set(valid.map((r) => r.floorName))].map((name) => ({ name, items: valid.filter((r) => r.floorName === name) }));

  return (
    <>
      <PageHead title={<><Link href="/chambres" className="block text-sm font-normal">← {t('nav.rooms')}</Link>{t('gen.title')}</>} subtitle={t('gen.intro')} />
      <Card>
        <form onSubmit={async (e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          const out = await preview.run({ from: f.from, to: f.to, exclude: f.exclude, prefix: f.prefix, type: f.type, block_code: f.block_code, priority: f.priority,
            floor_id: f.floor_id === '__new' ? '' : f.floor_id, floor: f.floor_id === '__new' ? f.floor : '' });
          if (out) { setData(out); setTimeout(() => result.current?.scrollIntoView({ behavior: 'smooth' }), 50); }
        }}>
          <FormError error={preview.error} />
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label={t('gen.from')} required><Input name="from" inputMode="numeric" pattern="[0-9]+" maxLength={6} placeholder="201" required value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} /></Field>
            <Field label={t('gen.to')} required><Input name="to" inputMode="numeric" pattern="[0-9]+" maxLength={6} placeholder="300" required value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} /></Field>
          </div>
          {Number.isInteger(a) && Number.isInteger(b) && b >= a ? <p className="font-semibold text-info">{t('gen.estimate', { n: b - a + 1 })}</p> : null}
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label={t('gen.exclude')}><Input name="exclude" placeholder="213, 250-255" /></Field>
            <Field label={t('gen.prefix')}><Input name="prefix" maxLength={5} placeholder="B-" /></Field>
            <Field label={t('rooms.floor')} required>
              <Select name="floor_id" required value={floorSel} onChange={(e) => setFloorSel(e.target.value)}>
                <option value="">{t('gen.floorChoose')}</option>
                {floors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                <option value="__new">{t('gen.floorNew')}</option>
              </Select>
            </Field>
            {floorSel === '__new' ? <Field label={t('gen.floorNewLabel')} required><Input name="floor" maxLength={40} placeholder={t('gen.floorNewPh')} required autoFocus /></Field> : null}
          </div>
          <Field label={t('rooms.block')}>
            <Select name="block_code"><option value="">—</option>{lists.blocks.filter((x) => x.active).map((x) => <option key={x.code} value={x.code}>{x.label} · {x.phase}</option>)}</Select>
          </Field>
          <Field label={t('lots.genLot')} hint={t('lots.genLotHelp')}>
            <Select value={lot} onChange={(e) => setLot(e.target.value)}>
              <option value="">{t('lots.noLot')}</option>
              {Array.from({ length: top + 1 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{t('lots.lotN', { n })}</option>)}
            </Select>
          </Field>
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label={t('rooms.type')}><Select name="type" defaultValue="standard">{lists.types.filter((x) => x.active).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</Select></Field>
            <Field label={t('rooms.priority')}><Select name="priority" defaultValue="moyenne">{PRIORITIES.map((p) => <option key={p} value={p}>{t(`priorities.${p}`)}</option>)}</Select></Field>
          </div>
          <p className="text-sm text-ink-2">{t('gen.later')}</p>
          <Button variant="primary" type="submit" disabled={preview.pending}>{t('gen.preview')}</Button>
        </form>
      </Card>
      <div ref={result}>
        {data ? (
          <Card>
            <h2>{t('gen.ready', { n: data.summary.valid })}</h2>
            {data.summary.newFloors.length ? <Note>{t('import.newFloors', { list: data.summary.newFloors.join(', ') })}</Note> : null}
            {badRows.length ? <Note tone="bad">{t('gen.skipped', { n: badRows.length })} {badRows.slice(0, 20).map((r) => `${r.number} (${r.errors.join(', ')})`).join(' · ')}{badRows.length > 20 ? ' …' : ''}</Note> : null}
            {groups.map((g) => (
              <div key={g.name}>
                <h3 className="mt-3">{g.name} <span className="text-sm font-normal text-ink-2">· {t('rooms.count', { n: g.items.length })}</span></h3>
                <div className="flex flex-wrap gap-1.5">{g.items.map((r) => <span key={r.number} className="rounded-xl border border-line bg-sunken px-2 py-1 text-sm font-semibold">{r.number}</span>)}</div>
              </div>
            ))}
            {valid.length ? <div className="mt-4"><Button variant="primary" disabled={commit.pending} onClick={() => commit.run(data.rows, lot || null, (n) => t('gen.done', { n }))}>{t('gen.create', { n: valid.length })}</Button></div> : null}
          </Card>
        ) : null}
      </div>
    </>
  );
}

export function ImportView() {
  const [data, setData] = useState<Preview | null>(null);
  const preview = useAction(importPreviewAction, { refresh: false });
  const commit = useCommit();
  return (
    <>
      <PageHead title={<><Link href="/structure" className="block text-sm font-normal">← {t('nav.structure')}</Link>{t('import.title')}</>} subtitle={t('import.intro')}>
        <a className="inline-flex min-h-10 items-center rounded-xl border border-line bg-card px-3.5 font-semibold text-ink no-underline hover:bg-hover" href="/api/import/rooms/template">{t('import.template')}</a>
      </PageHead>
      <Card>
        <FormError error={preview.error} />
        <label className="inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-primary bg-primary px-5 font-medium text-on-primary rounded-full">
          {preview.pending ? t('import.analysing') : t('import.choose')}
          <input type="file" accept=".xlsx,.csv" hidden onChange={async (e) => {
            const f = e.target.files?.[0]; if (!f) return;
            const fd = new FormData(); fd.append('file', f);
            setData(null);
            const out = await preview.run(fd);
            if (out) setData(out);
            e.target.value = '';
          }} />
        </label>
      </Card>
      {data ? (
        <Card>
          <h2>{t('import.summary', { valid: data.summary.valid, errors: data.summary.errors })}</h2>
          {data.summary.newFloors.length ? <Note>{t('import.newFloors', { list: data.summary.newFloors.join(', ') })}</Note> : null}
          {data.summary.errors ? <Note tone="warn">{t('import.fixFirst')}</Note> : null}
          <div className="max-h-[50vh] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-sunken text-left text-xs text-ink-2"><tr>
                <th className="p-2">{t('import.line')}</th><th className="p-2">{t('rooms.floor')}</th><th className="p-2">{t('rooms.number')}</th>
                <th className="p-2">{t('rooms.type')}</th><th className="p-2">{t('rooms.priority')}</th><th className="p-2">{t('import.errors')}</th>
              </tr></thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.line} className={r.errors.length ? 'bg-bad-bg' : 'border-t border-line-2'}>
                    <td className="p-2">{r.line}</td><td className="p-2">{r.floorName || r.floor}</td><td className="p-2 font-semibold">{r.number}</td>
                    <td className="p-2">{r.type}</td><td className="p-2">{r.priority}</td>
                    <td className="p-2">{r.errors.length ? <span className="text-bad">{r.errors.join(', ')}</span> : <span className="text-ok">{t('import.ok')}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.summary.valid ? (
            <div className="mt-4">
              <Button variant="primary" disabled={commit.pending} onClick={() => commit.run(data.rows, null, (n) => t('import.done', { n }))}>
                {data.summary.errors ? t('import.importValidOnly', { n: data.summary.valid }) : t('import.commit', { n: data.summary.valid })}
              </Button>
            </div>
          ) : null}
        </Card>
      ) : null}
    </>
  );
}
