import { redirect } from 'next/navigation';
import { needsSetup } from '@/features/auth/actions';
import { SetupForm } from '@/features/auth/login-form';
import { t } from '@/lib/i18n';

export const metadata = { title: 'Bienvenue' };
export const dynamic = 'force-dynamic';

export default async function SetupPage() {
  if (!(await needsSetup())) redirect('/connexion');
  return (
    <>
      <h1>{t('setup.title')}</h1>
      <p className="text-ink-2">{t('setup.intro')}</p>
      <SetupForm />
      <div className="mt-6 border-t border-line pt-4 text-sm text-ink-2">
        <h2 className="text-[15px]">{t('setup.restoreTitle')}</h2>
        <p>
          Pour reprendre les données de l’application de bureau (hôtels, chambres, défauts, photos, comptes et mots de passe),
          lancez le script <code>npm run migrate:sqlite</code> décrit dans le README : il copie la base SQLite et les photos dans Neon.
        </p>
      </div>
    </>
  );
}
