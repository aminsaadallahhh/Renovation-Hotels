import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Soft filled fields (#F5F5F7), blue focus ring, 12px radius.
const control = 'w-full min-h-11 rounded-field border border-transparent bg-sunken px-3.5 py-2 text-ink placeholder:text-ink-3 transition-[border-color,box-shadow,background-color] duration-200 ease-[var(--ease-apple)] hover:border-line focus:border-primary focus:bg-card focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-primary)_18%,transparent)] focus:outline-none disabled:opacity-50';

export function Field({ label, required, hint, children, className }: { label: ReactNode; required?: boolean; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn('mb-4 block', className)}>
      <span className="mb-1.5 block text-[13px] font-medium text-ink-2">{label}{required ? ' *' : ''}</span>
      {children}
      {hint ? <span className="mt-1.5 block text-xs text-ink-3">{hint}</span> : null}
    </label>
  );
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(control, className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(control, 'cursor-pointer', className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(control, 'min-h-[96px] resize-y', className)} {...props} />;
}

export function Check({ label, className, ...props }: ComponentProps<'input'> & { label: ReactNode }) {
  return (
    <label className={cn('mb-3 flex cursor-pointer items-center gap-3', className)}>
      <input type="checkbox" className="size-5 shrink-0 cursor-pointer rounded accent-[var(--color-primary)]" {...props} />
      <span>{label}</span>
    </label>
  );
}

export function FormError({ error }: { error?: string | null }) {
  if (!error) return null;
  return <div role="alert" className="mb-4 rounded-field bg-bad-bg px-4 py-3 text-sm text-bad">{error}</div>;
}

/** Option chips: tap to choose, tap again to clear (survey fields). */
export function Chip({ on, tone, className, ...props }: ComponentProps<'button'> & { on?: boolean; tone?: 'ok' | 'warn' | 'bad' }) {
  const onTone = tone === 'ok' ? 'bg-ok text-white border-ok' : tone === 'warn' ? 'bg-warn-bg text-warn border-warn' : tone === 'bad' ? 'bg-bad text-white border-bad' : 'bg-primary text-on-primary border-primary';
  return (
    <button type="button" className={cn('press min-h-10 rounded-full border px-4 py-1.5 text-sm font-medium disabled:opacity-50',
      on ? onTone : 'border-line bg-card text-ink hover:bg-hover', className)} {...props} />
  );
}
