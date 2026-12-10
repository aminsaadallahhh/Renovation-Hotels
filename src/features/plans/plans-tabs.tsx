'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { t } from '@/lib/i18n';
import { Segmented } from '@/components/ui/segmented';
import { PlanViewer, type ViewPlan } from './plan-svg';

/** Floor plans on the Structure page: view only (numbering is done in Settings → Plans d’étage). */
export function PlansTabs({ plans, roomBase = '/chambres' }: { plans: ViewPlan[]; roomBase?: string }) {
  const router = useRouter();
  const [cur, setCur] = useState(plans[0].id);
  useEffect(() => {
    try { const s = localStorage.getItem('planTab'); if (s && plans.some((p) => p.id === s)) setCur(s); } catch { /* storage unavailable */ }
  }, [plans]);
  const plan = plans.find((p) => p.id === cur) || plans[0];
  return (
    <Card>
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="mb-0">{t('plans.title')}</h2>
        <Segmented label={t('plans.title')} items={plans.map((p) => ({
          key: p.id, label: p.floorName || p.label, active: p.id === plan.id,
          onClick: () => { setCur(p.id); try { localStorage.setItem('planTab', p.id); } catch { /* storage unavailable */ } },
        }))} />
      </header>
      <p className="text-sm text-ink-2">{t('plans.viewHint')}</p>
      <PlanViewer plan={plan} onOpen={(id) => router.push(`${roomBase}/${id}`)} />
    </Card>
  );
}
