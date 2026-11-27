import { redirect } from 'next/navigation';
import { needsSetup } from '@/features/auth/actions';
import { LoginForm } from '@/features/auth/login-form';
import { t } from '@/lib/i18n';
import { getCtx } from '@/server/context';

export const metadata = { title: 'Connexion' };

export default async function LoginPage() {
  if (await needsSetup()) redirect('/bienvenue');
  if (await getCtx()) redirect('/');
  return (
    <>
      <h1>{t('login.title')}</h1>
      <LoginForm />
    </>
  );
}
