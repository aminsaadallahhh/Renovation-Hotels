import Link from 'next/link';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

const base = 'inline-flex items-center justify-center gap-1.5 rounded-md border font-semibold no-underline transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap';
const variants = {
  default: 'border-line bg-card text-ink hover:bg-bg',
  primary: 'border-ink bg-ink text-white hover:bg-[#32383f]',
  danger: 'border-[#f0b8bd] bg-card text-bad hover:bg-bad-bg',
  ghost: 'border-transparent bg-transparent text-ink hover:bg-line-2',
  link: 'border-0 bg-transparent p-0 min-h-0 text-info font-medium hover:underline',
  side: 'border-[#444c56] bg-side-2 text-white hover:bg-side-3',
};
const sizes = { md: 'min-h-10 px-3.5 py-2', sm: 'min-h-8 px-2.5 py-1 text-sm', lg: 'min-h-12 px-5 py-3 text-base' };

export type ButtonProps = ComponentProps<'button'> & { variant?: keyof typeof variants; size?: keyof typeof sizes };

export function Button({ variant = 'default', size = 'md', className, type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={cn(base, variants[variant], variant !== 'link' && sizes[size], className)} {...props} />;
}

export function ButtonLink({ variant = 'default', size = 'md', className, ...props }: ComponentProps<typeof Link> & { variant?: keyof typeof variants; size?: keyof typeof sizes }) {
  return <Link className={cn(base, variants[variant], variant !== 'link' && sizes[size], className)} {...props} />;
}
