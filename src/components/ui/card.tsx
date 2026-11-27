import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('mb-4 rounded-card border border-line bg-card p-[18px]', className)} {...props} />;
}

export function CardHead({ title, children, className }: { title: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('mb-3 flex flex-wrap items-baseline justify-between gap-2', className)}>
      <h2 className="mb-0">{title}</h2>
      {children}
    </div>
  );
}

export function PageHead({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1>{title}</h1>
        {subtitle ? <p className="text-ink-2">{subtitle}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2 no-print">{children}</div> : null}
    </div>
  );
}

export function Muted({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('text-ink-2', className)} {...props} />;
}

export function Note({ className, tone = 'info', ...props }: ComponentProps<'div'> & { tone?: 'info' | 'warn' | 'bad' | 'ok' }) {
  const tones = { info: 'bg-info-bg border-[#b6e3ff]', warn: 'bg-warn-bg border-[#eac54f]', bad: 'bg-bad-bg border-[#ffcecb] text-bad', ok: 'bg-ok-bg border-[#aceebb]' };
  return <div className={cn('mb-3 rounded-md border px-3 py-2 text-sm', tones[tone], className)} {...props} />;
}

export function Empty({ children, className }: { children: ReactNode; className?: string }) {
  return <Card className={cn('py-10 text-center text-ink-2', className)}>{children}</Card>;
}
