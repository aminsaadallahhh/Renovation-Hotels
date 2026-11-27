import { t } from '@/lib/i18n';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-md rounded-card border border-line bg-card p-6">
        <div className="mb-5 flex items-center gap-2.5 font-bold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="size-8" />
          <div>{t('app')}</div>
        </div>
        {children}
      </div>
    </div>
  );
}
