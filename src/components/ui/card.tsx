import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Bento card: white (or #161617 in dark), hairline border, generous padding. */
export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('mb-5 rounded-card border border-line bg-card p-6 shadow-[0_1px_2px_rgb(0_0_0/0.03)]', className)} {...props} />;
}

export function CardHead({ title, children, className }: { title: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('mb-4 flex flex-wrap items-center justify-between gap-2', className)}>
      <h2 className="mb-0">{title}</h2>
      {children}
    </div>
  );
}

export function PageHead({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="rise mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1>{title}</h1>
        {subtitle ? <p className="mt-1 max-w-3xl text-[15px] text-ink-2">{subtitle}</p> : null}
      </div>
      {children ? <div className="no-print flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}

export function Muted({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('text-ink-2', className)} {...props} />;
}

export function Note({ className, tone = 'info', ...props }: ComponentProps<'div'> & { tone?: 'info' | 'warn' | 'bad' | 'ok' }) {
  const tones = { info: 'bg-info-bg text-ink', warn: 'bg-warn-bg text-ink', bad: 'bg-bad-bg text-bad', ok: 'bg-ok-bg text-ink' };
  return <div className={cn('mb-4 rounded-field px-4 py-3 text-sm', tones[tone], className)} {...props} />;
}

export function Empty({ children, className }: { children: ReactNode; className?: string }) {
  return <Card className={cn('py-14 text-center text-ink-2', className)}>{children}</Card>;
}
