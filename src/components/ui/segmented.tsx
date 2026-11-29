import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Item = { key: string; label: ReactNode; active: boolean; href?: string; onClick?: () => void };

/** Apple segmented control: grey track, the selected segment is a raised white pill. Links or buttons. */
export function Segmented({ items, className, label }: { items: Item[]; className?: string; label?: string }) {
  return (
    <div role="tablist" aria-label={label} className={cn('inline-flex flex-wrap rounded-full bg-sunken p-1', className)}>
      {items.map((it) => {
        const cls = cn('press rounded-full px-4 py-1.5 text-[13px] font-medium no-underline hover:no-underline whitespace-nowrap',
          it.active ? 'bg-card text-ink shadow-[0_1px_3px_rgb(0_0_0/0.12)]' : 'text-ink-2 hover:text-ink');
        return it.href
          ? <Link key={it.key} href={it.href} role="tab" aria-selected={it.active} className={cls}>{it.label}</Link>
          : <button key={it.key} type="button" role="tab" aria-selected={it.active} onClick={it.onClick} className={cls}>{it.label}</button>;
      })}
    </div>
  );
}
