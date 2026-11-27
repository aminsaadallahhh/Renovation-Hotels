import { redirect } from 'next/navigation';
import { PasswordForm } from '@/features/auth/login-form';
import { t } from '@/lib/i18n';
import { getCtx } from '@/server/context';

export const metadata = { title: 'Mot de passe' };

export default async function ForcedPasswordPage() {
  const ctx = await getCtx();
  if (!ctx) redirect('/connexion');
  if (!ctx.user.mustChangePassword) redirect('/');
  return (
    <>
      <h1>{t('password.title')}</h1>
      <p className="text-ink-2">{t('password.forced')}</p>
      <PasswordForm after="home" />
    </>
  );
}
