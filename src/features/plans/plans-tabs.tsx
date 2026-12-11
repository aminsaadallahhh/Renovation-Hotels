'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Segmented } from '@/components/ui/segmented';
import { t } from '@/lib/i18n';
import { PlanViewer, type ViewPlan } from './plan-svg';

/**
 * Floor plans (Structure page, client overview): view only. « Plein écran » opens the same plan over the whole
 * screen, larger and readable on a phone; the plan in the page keeps its size.
 */
export function PlansTabs({ plans, roomBase = '/chambres' }: { plans: ViewPlan[]; roomBase?: string }) {
  const router = useRouter();
  const [cur, setCur] = useState(plans[0].id);
  const [full, setFull] = useState(false);
  useEffect(() => {
    try { const s = localStorage.getItem('planTab'); if (s && plans.some((p) => p.id === s)) setCur(s); } catch { /* storage unavailable */ }
  }, [plans]);
  useEffect(() => {
    if (!full) return;
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false); };
    window.addEventListener('keydown', esc);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', esc); };
  }, [full]);
  const plan = plans.find((p) => p.id === cur) || plans[0];
  const open = (id: string) => { setFull(false); router.push(`${roomBase}/${id}`); };
  const tabs = (
    <Segmented label={t('plans.title')} items={plans.map((p) => ({
      key: p.id, label: p.floorName || p.label, active: p.id === plan.id,
      onClick: () => { setCur(p.id); try { localStorage.setItem('planTab', p.id); } catch { /* storage unavailable */ } },
    }))} />
  );
  return (
    <Card>
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="mb-0">{t('plans.title')}</h2>
        <Button size="sm" onClick={() => setFull(true)} aria-label="Afficher le plan en plein écran">⤢ Plein écran</Button>
      </header>
      <div className="mb-3">{tabs}</div>
      <p className="text-sm text-ink-2">{t('plans.viewHint')}</p>
      <PlanViewer plan={plan} onOpen={open} />
      {full ? (
        <div role="dialog" aria-modal="true" aria-label={`${t('plans.title')} · ${plan.floorName || plan.label}`} className="fixed inset-0 z-50 flex flex-col bg-bg">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            {tabs}
            <Button variant="primary" size="sm" onClick={() => setFull(false)}>Fermer</Button>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden px-4 py-3">
            <PlanViewer plan={plan} onOpen={open} big fill maxHeight="calc(100dvh - 7.5rem)" />
          </div>
        </div>
      ) : null}
    </Card>
  );
}
