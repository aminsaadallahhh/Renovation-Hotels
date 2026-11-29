import Link from 'next/link';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

// Pill buttons with instant press feedback (.press = scale 0.97 on pointer-down).
const base = 'press inline-flex items-center justify-center gap-1.5 rounded-full border font-medium no-underline hover:no-underline cursor-pointer select-none disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap';
const variants = {
  default: 'border-line bg-card text-ink hover:bg-hover',
  primary: 'border-transparent bg-primary text-on-primary hover:bg-primary-hover',
  danger: 'border-transparent bg-bad-bg text-bad hover:brightness-95',
  ghost: 'border-transparent bg-transparent text-ink hover:bg-hover',
  link: 'border-0 bg-transparent p-0 min-h-0 text-primary hover:underline',
  side: 'border-line bg-card text-ink hover:bg-hover',
};
const sizes = { md: 'min-h-10 px-[18px] py-2 text-[15px]', sm: 'min-h-8 px-3.5 py-1 text-[13px]', lg: 'min-h-12 px-6 py-3 text-[17px]' };

export type ButtonProps = ComponentProps<'button'> & { variant?: keyof typeof variants; size?: keyof typeof sizes };

export function Button({ variant = 'default', size = 'md', className, type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={cn(base, variants[variant], variant !== 'link' && sizes[size], className)} {...props} />;
}

export function ButtonLink({ variant = 'default', size = 'md', className, ...props }: ComponentProps<typeof Link> & { variant?: keyof typeof variants; size?: keyof typeof sizes }) {
  return <Link className={cn(base, variants[variant], variant !== 'link' && sizes[size], className)} {...props} />;
}
