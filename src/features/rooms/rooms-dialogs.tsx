'use client';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { Check, Field, FormError, Select } from '@/components/ui/field';
import { PRIORITIES } from '@/domain/labels';
import { t } from '@/lib/i18n';
import { useAction } from '@/lib/use-action';
import { bulkUpdateAction, finishRoomsAction, setLotAction } from './actions';
import type { ListsProp } from './room-dialog';

export function BulkDialog({ ids, floors, lists, onClose }: { ids: string[] | null; floors: { id: string; name: string }[]; lists: ListsProp; onClose: (done?: boolean) => void }) {
  const save = useAction(bulkUpdateAction, { success: (d) => t('bulk.done', { n: d.updated }) });
  const keep = <option value="">{t('bulk.keep')}</option>;
  return (
    <Dialog open={!!ids} onClose={() => onClose()} title={t('bulk.title', { n: ids?.length ?? 0 })}>
      <p className="text-ink-2">{t('bulk.intro')}</p>
      <form onSubmit={async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        const out = await save.run({ ids: ids!, floor_id: f.floor_id || undefined, type: f.type || undefined, block_code: f.block_code || undefined,
          priority: f.priority || undefined, client_visible: f.client_visible === '' ? null : f.client_visible === '1' });
        if (out) onClose(true);
      }}>
        <FormError error={save.error} />
        <Field label={t('rooms.floor')}><Select name="floor_id">{keep}{floors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Field label={t('rooms.type')}><Select name="type">{keep}{lists.types.filter((x) => x.active).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</Select></Field>
          <Field label={t('rooms.block')}><Select name="block_code">{keep}{lists.blocks.filter((b) => b.active).map((b) => <option key={b.code} value={b.code}>{b.label} · {b.phase}</option>)}</Select></Field>
          <Field label={t('rooms.priority')}><Select name="priority">{keep}{PRIORITIES.map((p) => <option key={p} value={p}>{t(`priorities.${p}`)}</option>)}</Select></Field>
          <Field label={t('rooms.clientVisible')}><Select name="client_visible">{keep}<option value="1">{t('common.yes')}</option><option value="0">{t('common.no')}</option></Select></Field>
        </div>
        <DialogActions><Button variant="primary" type="submit" disabled={save.pending}>{t('common.save')}</Button><Button onClick={() => onClose()}>{t('common.cancel')}</Button></DialogActions>
      </form>
    </Dialog>
  );
}

export function LotDialog({ ids, lots, onClose }: { ids: string[] | null; lots: number[]; onClose: (done?: boolean) => void }) {
  const save = useAction(setLotAction, { success: (d) => t('lots.setDone', { n: d.updated }) });
  const top = Math.max(0, ...lots);
  const nums = Array.from({ length: top + 1 }, (_, i) => i + 1);
  return (
    <Dialog open={!!ids} onClose={() => onClose()} title={t('lots.setTitle', { n: ids?.length ?? 0 })}>
      <form onSubmit={async (e) => {
        e.preventDefault();
        const v = String(new FormData(e.currentTarget).get('lot'));
        if (await save.run(ids!, v === '' ? null : Number(v))) onClose(true);
      }}>
        <FormError error={save.error} />
        <Field label={t('lots.lot')}>
          <Select name="lot" defaultValue={String(Math.max(1, top))}>
            {nums.map((n) => <option key={n} value={n}>{t('lots.lotN', { n })}</option>)}
            <option value="">{t('lots.noLot')}</option>
          </Select>
        </Field>
        <DialogActions><Button variant="primary" type="submit" disabled={save.pending}>{t('common.save')}</Button><Button onClick={() => onClose()}>{t('common.cancel')}</Button></DialogActions>
      </form>
    </Dialog>
  );
}

/** « Terminée » for one or more rooms: if something is left, show it and ask. */
export function useFinish(onDone: () => void) {
  const [blocked, setBlocked] = useState<{ id: string; number: string; reasons: string[] }[] | null>(null);
  const [resolve, setResolve] = useState(true);
  const first = useAction(finishRoomsAction, { refresh: true, toastError: true });
  const force = useAction(finishRoomsAction, { success: (d) => t('lots.finishDone', { n: d.finished }), toastError: true });

  async function start(ids: string[]) {
    const r = await first.run(ids, {});
    if (!r) return;
    if (r.finished) toast.success(t('lots.finishDone', { n: r.finished }));
    if (r.blocked.length) { setResolve(true); setBlocked(r.blocked); } else onDone();
  }
  const dialog = (
    <Dialog open={!!blocked} onClose={() => setBlocked(null)} title={t('lots.finishTitle', { n: blocked?.length ?? 0 })}>
      {blocked ? (
        <>
          <p>{t('lots.remaining', { n: blocked.length })}</p>
          <ul className="mb-3 max-h-60 list-disc overflow-auto pl-5 text-sm">
            {blocked.map((x) => <li key={x.id}><Link href={`/chambres/${x.id}`}>{t('room.title', { n: x.number })}</Link> : {x.reasons.join(', ')}</li>)}
          </ul>
          {blocked.some((x) => /défaut/.test(x.reasons.join())) ? <Check label={t('lots.resolveCheck')} checked={resolve} onChange={(e) => setResolve(e.target.checked)} /> : null}
          <DialogActions>
            <Button variant="primary" disabled={force.pending} onClick={async () => {
              if (await force.run(blocked.map((x) => x.id), { force: true, resolveOpen: resolve })) { setBlocked(null); onDone(); }
            }}>{t('lots.finishAnyway')}</Button>
            <Button onClick={() => setBlocked(null)}>{t('common.cancel')}</Button>
          </DialogActions>
        </>
      ) : null}
    </Dialog>
  );
  return { start, dialog, pending: first.pending };
}
