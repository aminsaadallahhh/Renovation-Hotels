import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

const control = 'w-full min-h-[42px] rounded-md border border-line bg-white px-3 py-2 text-ink placeholder:text-ink-3 disabled:bg-bg';

export function Field({ label, required, hint, children, className }: { label: ReactNode; required?: boolean; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn('mb-3 block', className)}>
      <span className="mb-1 block text-[13px] font-semibold text-ink-2">{label}{required ? ' *' : ''}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-ink-2">{hint}</span> : null}
    </label>
  );
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(control, className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(control, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(control, 'min-h-[90px] resize-y', className)} {...props} />;
}

export function Check({ label, className, ...props }: ComponentProps<'input'> & { label: ReactNode }) {
  return (
    <label className={cn('mb-3 flex items-center gap-2.5', className)}>
      <input type="checkbox" className="size-5 accent-ink" {...props} />
      <span>{label}</span>
    </label>
  );
}

export function FormError({ error }: { error?: string | null }) {
  if (!error) return null;
  return <div role="alert" className="mb-3 rounded-md border border-[#ffcecb] bg-bad-bg px-3 py-2 text-sm text-bad">{error}</div>;
}

/** Option chips: tap to choose, tap again to clear (survey fields). */
export function Chip({ on, tone, className, ...props }: ComponentProps<'button'> & { on?: boolean; tone?: 'ok' | 'warn' | 'bad' }) {
  const onTone = tone === 'ok' ? 'bg-ok text-white border-ok' : tone === 'warn' ? 'bg-[#bf8700] text-white border-[#bf8700]' : tone === 'bad' ? 'bg-bad text-white border-bad' : 'bg-ink text-white border-ink';
  return (
    <button type="button" className={cn('min-h-10 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors disabled:opacity-60',
      on ? onTone : 'border-line bg-card text-ink hover:bg-bg', className)} {...props} />
  );
}
