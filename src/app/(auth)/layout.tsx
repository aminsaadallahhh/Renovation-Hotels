import { t } from '@/lib/i18n';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-bg p-4">
      <div className="rise w-full max-w-[420px]">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="size-14 rounded-[16px] shadow-[var(--shadow-float)]" />
          <div className="text-[15px] font-medium text-ink-2">{t('app')}</div>
        </div>
        <div className="rounded-[22px] border border-line bg-card p-8 shadow-[var(--shadow-float)] [&_button[type=submit]]:w-full [&_h1]:text-center [&_h1]:text-[28px]">
          {children}
        </div>
      </div>
    </div>
  );
}
