import { Card, PageHead } from '@/components/ui/card';
import { ThemeSwitch } from '@/components/theme-switch';
import { PasswordForm } from '@/features/auth/login-form';
import { t } from '@/lib/i18n';
import { pageCtx } from '@/server/context';

export const metadata = { title: 'Mon compte' };

export default async function AccountPage() {
  const ctx = await pageCtx();
  const u = ctx.user;
  return (
    <>
      <PageHead title={t('settings.account')} />
      <Card className="max-w-lg">
        <dl className="mb-4 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-ink-2">{t('users.name')}</dt><dd>{u.name}</dd>
          <dt className="text-ink-2">{t('users.phone')}</dt><dd>{u.phone}</dd>
          <dt className="text-ink-2">{t('users.role')}</dt><dd>{t(`roles.${u.role}`)}</dd>
          {ctx.worker ? <><dt className="text-ink-2">{t('users.trade')}</dt><dd>{ctx.worker.tradeLabel}</dd></> : null}
        </dl>
        <h3>{t('password.title')}</h3>
        <PasswordForm />
      </Card>
      <Card className="max-w-lg">
        <h2>Apparence</h2>
        <ThemeSwitch />
      </Card>
    </>
  );
}
