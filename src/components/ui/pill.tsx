import type { ReactNode } from 'react';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

// Soft status pills: tinted background + coloured text, no borders (work in light and dark).
const TONES = {
  grey: 'bg-sunken text-ink-2',
  info: 'bg-info-bg text-info',
  ok: 'bg-ok-bg text-ok',
  warn: 'bg-warn-bg text-warn',
  bad: 'bg-bad-bg text-bad',
  accent: 'bg-accent-bg text-accent',
  purple: 'bg-purple-bg text-purple',
} as const;
export type Tone = keyof typeof TONES;

export function Pill({ tone = 'grey', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap', TONES[tone], className)}>{children}</span>;
}

const STATUS_TONE: Record<string, Tone> = { non_inspectee: 'grey', inspectee: 'info', en_renovation: 'accent', attente_inspection_finale: 'purple', prete_remise: 'ok' };
const PRIORITY_TONE: Record<string, Tone> = { basse: 'grey', moyenne: 'info', haute: 'accent', critique: 'bad' };
const DEFECT_TONE: Record<string, Tone> = { ouvert: 'accent', resolu: 'ok', annule: 'grey' };
const WORK_TONE: Record<string, Tone> = { a_faire: 'grey', en_cours: 'info', termine: 'purple', verifie: 'ok', a_refaire: 'bad' };

export const StatusPill = ({ status }: { status: string }) => <Pill tone={STATUS_TONE[status]}>{t(`roomStatuses.${status}`)}</Pill>;
export const PriorityPill = ({ priority }: { priority: string }) => <Pill tone={PRIORITY_TONE[priority]}>{t(`priorities.${priority}`)}</Pill>;
export const DefectPill = ({ status }: { status: string }) => <Pill tone={DEFECT_TONE[status]}>{t(`defects.status.${status}`)}</Pill>;
export const WorkPill = ({ status }: { status: string }) => <Pill tone={WORK_TONE[status]}>{t(`work.${status}`)}</Pill>;

export function Progress({ value, max = 100, tone }: { value: number; max?: number; tone?: 'ok' | 'info' | 'accent' | 'bad' | 'purple' | 'phase2' }) {
  const color = tone ? `var(--color-${tone})` : undefined;
  return <progress max={max || 1} value={value} style={color ? ({ '--progress': color } as React.CSSProperties) : undefined} />;
}

export function BarRow({ label, value, max, right, tone }: { label: ReactNode; value: number; max: number; right: ReactNode; tone?: 'ok' | 'info' | 'accent' | 'bad' | 'purple' }) {
  return (
    <div className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)_72px] items-center gap-4 py-2">
      <div className="truncate text-[14px]">{label}</div>
      <Progress value={value} max={max} tone={tone} />
      <span className="text-right text-[13px] tabular-nums text-ink-2 whitespace-nowrap">{right}</span>
    </div>
  );
}
