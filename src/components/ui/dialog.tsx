'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Modal dialog on the native <dialog> element (focus trap, Escape, backdrop click). */
export function Dialog({ open, onClose, title, children, className, wide }: {
  open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; className?: string; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className={cn('m-auto max-h-[88vh] w-[calc(100%-24px)] overflow-auto rounded-[22px] border border-line bg-card p-7 text-ink shadow-[var(--shadow-pop)]',
        wide ? 'max-w-3xl' : 'max-w-lg', className)}
    >
      {open ? (
        <>
          {title ? <h2>{title}</h2> : null}
          {children}
        </>
      ) : null}
    </dialog>
  );
}

export function DialogActions({ children }: { children: ReactNode }) {
  return <div className="mt-6 flex flex-row-reverse flex-wrap items-center justify-start gap-2">{children}</div>;
}
