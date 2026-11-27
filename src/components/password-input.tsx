'use client';
import { useState, type ComponentProps } from 'react';
import { t } from '@/lib/i18n';
import { Input } from './ui/field';

export function PasswordInput(props: ComponentProps<'input'>) {
  const [show, setShow] = useState(false);
  return (
    <span className="flex gap-2">
      <Input type={show ? 'text' : 'password'} minLength={6} required {...props} />
      <button type="button" onClick={() => setShow((s) => !s)} className="rounded-md border border-line px-3 text-sm font-semibold hover:bg-bg">
        {t('login.show')}
      </button>
    </span>
  );
}
