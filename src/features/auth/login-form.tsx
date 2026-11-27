'use client';
import { useRouter } from 'next/navigation';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input } from '@/components/ui/field';
import { t } from '@/lib/i18n';
import { useAction } from '@/lib/use-action';
import { changePasswordAction, loginAction, setupAction } from './actions';

export function LoginForm() {
  const router = useRouter();
  const { run, pending, error } = useAction(loginAction, { refresh: false });
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const r = await run({ phone: String(f.get('phone')), password: String(f.get('password')) });
      if (r) { router.replace(r.mustChangePassword ? '/mot-de-passe' : '/'); router.refresh(); }
    }}>
      <FormError error={error} />
      <Field label={t('login.phone')} required><Input name="phone" type="tel" inputMode="tel" autoComplete="username" required /></Field>
      <Field label={t('login.password')} required><PasswordInput name="password" autoComplete="current-password" /></Field>
      <div className="mt-4"><Button variant="primary" type="submit" disabled={pending}>{t('login.submit')}</Button></div>
    </form>
  );
}

export function SetupForm() {
  const router = useRouter();
  const { run, pending, error } = useAction(setupAction, { refresh: false });
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
      if (await run({ hotelName: f.hotelName, name: f.name, phone: f.phone, password: f.password })) { router.replace('/structure'); router.refresh(); }
    }}>
      <FormError error={error} />
      <Field label={t('setup.hotel')} required><Input name="hotelName" required /></Field>
      <Field label={t('setup.name')} required><Input name="name" autoComplete="name" required /></Field>
      <Field label={t('setup.phone')} required><Input name="phone" type="tel" inputMode="tel" autoComplete="tel" required /></Field>
      <Field label={t('setup.password')} required><PasswordInput name="password" autoComplete="new-password" /></Field>
      <div className="mt-4"><Button variant="primary" type="submit" disabled={pending}>{t('setup.submit')}</Button></div>
    </form>
  );
}

export function PasswordForm({ after }: { after?: 'home' | 'stay' }) {
  const router = useRouter();
  const { run, pending, error, setError } = useAction(changePasswordAction, { success: t('password.done'), refresh: false });
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
      if (f.next !== f.again) { setError(t('password.mismatch')); return; }
      if (await run({ current: f.current, next: f.next })) {
        form.reset();
        if (after === 'home') router.replace('/');
        router.refresh();
      }
    }}>
      <FormError error={error} />
      <Field label={t('password.current')} required><PasswordInput name="current" autoComplete="current-password" /></Field>
      <Field label={t('password.next')} required><PasswordInput name="next" autoComplete="new-password" /></Field>
      <Field label={t('password.confirm')} required><PasswordInput name="again" autoComplete="new-password" /></Field>
      <div className="mt-4"><Button variant="primary" type="submit" disabled={pending}>{t('common.save')}</Button></div>
    </form>
  );
}
