'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { PlanViewer, type ViewPlan } from './plan-svg';

/** Floor plans on the Structure page: view only (numbering is done in Settings → Plans d’étage). */
export function PlansTabs({ plans }: { plans: ViewPlan[] }) {
  const router = useRouter();
  const [cur, setCur] = useState(plans[0].id);
  useEffect(() => {
    try { const s = localStorage.getItem('planTab'); if (s && plans.some((p) => p.id === s)) setCur(s); } catch { /* storage unavailable */ }
  }, [plans]);
  const plan = plans.find((p) => p.id === cur) || plans[0];
  return (
    <Card>
      <header className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="mb-0">{t('plans.title')}</h2>
        <div className="flex flex-wrap" role="tablist">
          {plans.map((p, i) => (
            <button key={p.id} type="button" role="tab" aria-selected={p.id === plan.id}
              onClick={() => { setCur(p.id); try { localStorage.setItem('planTab', p.id); } catch { /* storage unavailable */ } }}
              className={cn('border border-line px-3 py-1.5 text-sm font-semibold', i === 0 && 'rounded-l-md', i === plans.length - 1 && 'rounded-r-md',
                p.id === plan.id ? 'border-ink bg-ink text-white' : 'bg-card hover:bg-bg')}>
              {p.floorName || p.label}
            </button>
          ))}
        </div>
      </header>
      <p className="text-sm text-ink-2">{t('plans.viewHint')}</p>
      <PlanViewer plan={plan} onOpen={(id) => router.push(`/chambres/${id}`)} />
    </Card>
  );
}
