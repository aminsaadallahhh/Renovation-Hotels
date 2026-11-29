'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Confirm } from '@/components/confirm';
import { Card, CardHead } from '@/components/ui/card';
import { FormError, Select } from '@/components/ui/field';
import { t } from '@/lib/i18n';
import { useAction } from '@/lib/use-action';
import { deletePlanAction, importPlansAction, setPlanBackgroundAction, setPlanFloorAction } from './actions';

type PlanRow = { id: string; label: string; floorId: string | null; zones: number; numbered: number; bgFileId: string | null };

/** Settings: import the detection tool's file, choose each plan's floor, background image, open the editor. */
export function PlansCard({ plans, floors }: { plans: PlanRow[]; floors: { id: string; name: string }[] }) {
  const [del, setDel] = useState<PlanRow | null>(null);
  const imp = useAction(importPlansAction, { success: (s) => t('plans.imported', { plans: s.plans, zones: s.zones }) });
  const bg = useAction(setPlanBackgroundAction, { success: t('plans.bgSaved'), toastError: true });
  const fl = useAction(setPlanFloorAction, { success: t('common.saved'), toastError: true });
  const rm = useAction(deletePlanAction, { success: t('common.saved'), toastError: true });
  return (
    <Card>
      <CardHead title={`🗺 ${t('plans.title')}`}>
        <label className="inline-flex min-h-8 cursor-pointer items-center rounded-xl border border-line bg-card px-2.5 text-sm font-semibold hover:bg-hover">
          {t('plans.import')}<input type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const fd = new FormData(); fd.append('file', f); imp.run(fd); }} />
        </label>
      </CardHead>
      <p className="text-sm text-ink-2">{t('plans.importHint')}</p>
      <FormError error={imp.error} />
      {plans.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-2"><tr><th className="p-2">{t('plans.plan')}</th><th className="p-2">{t('plans.floor')}</th><th className="p-2">{t('plans.numbered')}</th><th className="p-2">{t('plans.background')}</th><th className="p-2" /></tr></thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.id} className="border-t border-line-2">
                  <td className="p-2 font-semibold">{p.label}</td>
                  <td className="p-2">
                    <Select className="min-h-9 py-1" defaultValue={p.floorId ?? ''} onChange={(e) => fl.run(p.id, e.target.value || null)}>
                      <option value="">{t('plans.noFloor')}</option>{floors.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </Select>
                  </td>
                  <td className="p-2">{p.numbered} / {p.zones}</td>
                  <td className="p-2">
                    <label className="cursor-pointer text-info">
                      {p.bgFileId ? t('plans.bgChange') : t('plans.bgAdd')}
                      <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const fd = new FormData(); fd.append('photo', f); bg.run(p.id, fd); }} />
                    </label>
                  </td>
                  <td className="p-2 text-right whitespace-nowrap">
                    <Link href={`/plans/${p.id}`} className="mr-3">{t('plans.edit')}</Link>
                    <button type="button" className="text-bad" onClick={() => setDel(p)}>🗑</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="text-ink-2">{t('plans.none')}</p>}
      <Confirm open={!!del} onClose={() => setDel(null)} title={t('plans.deleteTitle')} text={del ? t('plans.deleteText', { name: del.label }) : ''} okLabel={t('common.delete')}
        onConfirm={async () => { if (del && (await rm.run(del.id))) setDel(null); }} />
    </Card>
  );
}
