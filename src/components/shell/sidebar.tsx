'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { logoutAction } from '@/features/auth/actions';
import { switchHotelAction } from '@/features/projects/actions';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type NavItem = { href: string; label: string; badge?: number; also?: string[] };
type Hotel = { id: string; name: string; archived: boolean };

export function Shell({ nav, hotels, current, canManage, user, archived, children }: {
  nav: NavItem[]; hotels: Hotel[]; current: Hotel | null; canManage: boolean;
  user: { name: string; role: string }; archived: boolean; children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setOpen(false); setMenu(false); }, [pathname]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [menu]);

  const active = (n: NavItem) => [n.href, ...(n.also || [])].some((h) => pathname === h || pathname.startsWith(`${h}/`));
  const switchable = hotels.length > 1 || canManage;

  async function switchTo(id: string) {
    setMenu(false);
    const r = await switchHotelAction(id);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(t('hotels.switched', { h: r.data.hotelName }));
    router.push('/');
    router.refresh();
  }

  const brand = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon.svg" alt="" className="size-[30px] shrink-0" />
      <div className="min-w-0 text-left">
        <div className="truncate">{current?.name ?? t('app')}</div>
        <small className="block text-xs font-normal text-[#b6bdc5]">{switchable ? t('hotels.switchHint') : t('app')}</small>
      </div>
    </>
  );

  return (
    <div className="min-h-screen md:grid md:grid-cols-[232px_minmax(0,1fr)]">
      <nav aria-label={t('nav.menu')}
        className={cn('no-print fixed inset-y-0 left-0 z-40 flex w-[260px] -translate-x-full flex-col gap-1 bg-side px-3 py-4 text-white transition-transform md:sticky md:top-0 md:h-screen md:w-auto md:translate-x-0',
          open && 'translate-x-0 shadow-2xl')}>
        <div className="relative" ref={menuRef}>
          {switchable ? (
            <button type="button" onClick={(e) => { e.stopPropagation(); setMenu((m) => !m); }} aria-haspopup="menu" title={t('hotels.select')}
              className="flex w-full items-center gap-2.5 rounded-md px-2 pt-1 pb-4 font-bold hover:bg-side-2">
              {brand}<span className="ml-auto text-[#b6bdc5]">▾</span>
            </button>
          ) : <div className="flex items-center gap-2.5 px-2 pt-1 pb-4 font-bold">{brand}</div>}
          {menu ? (
            <div role="menu" className="absolute inset-x-0 top-full z-50 flex flex-col overflow-hidden rounded-md border border-side-3 bg-side-2 py-1 text-sm shadow-xl">
              {hotels.map((h) => (
                <button key={h.id} role="menuitem" type="button" onClick={() => h.id !== current?.id && switchTo(h.id)}
                  className={cn('px-3 py-2 text-left hover:bg-side-3', h.id === current?.id && 'font-bold')}>
                  {h.id === current?.id ? '✓ ' : ''}{h.name}{h.archived ? <span className="text-xs text-[#b6bdc5]"> ({t('hotels.archived')})</span> : null}
                </button>
              ))}
              {canManage ? (
                <>
                  <Link role="menuitem" href="/parametres?hotel=nouveau" className="border-t border-side-3 px-3 py-2 text-white no-underline hover:bg-side-3">＋ {t('hotels.add')}</Link>
                  <Link role="menuitem" href="/parametres?hotel=gerer" className="px-3 py-2 text-white no-underline hover:bg-side-3">⚙ {t('hotels.manage')}</Link>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
        {nav.map((n) => (
          <Link key={n.href} href={n.href}
            className={cn('flex items-center justify-between gap-2.5 rounded-md px-3 py-2.5 text-sm text-[#d0d6dc] no-underline hover:bg-side-2 hover:text-white',
              active(n) && 'bg-side-3 text-white shadow-[inset_3px_0_0_var(--color-accent)]')}>
            {n.label}
            {n.badge ? <span className="rounded-full bg-accent px-2 text-xs font-bold text-white">{n.badge}</span> : null}
          </Link>
        ))}
        <div className="mt-auto border-t border-side-3 px-2 pt-3 text-[13px] text-[#b6bdc5]">
          <Link href="/compte" className="block text-[#b6bdc5] no-underline hover:text-white">
            <b className="block text-white">{user.name}</b>{t(`roles.${user.role}`)}
          </Link>
          <button type="button" className="mt-2 w-full rounded-md border border-[#444c56] bg-side-2 px-3 py-2 font-semibold text-white hover:bg-side-3"
            onClick={async () => { await logoutAction(); router.replace('/connexion'); router.refresh(); }}>
            {t('nav.logout')}
          </button>
        </div>
      </nav>
      {open ? <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setOpen(false)} /> : null}
      <div className="min-w-0">
        <div className="no-print sticky top-0 z-20 flex items-center gap-3 bg-side px-4 py-2.5 text-white md:hidden">
          <button type="button" aria-label={t('nav.menu')} onClick={() => setOpen(true)} className="rounded-md border border-[#444c56] px-3 py-1.5 text-lg">☰</button>
          <b className="truncate">{current?.name ?? t('app')}</b>
        </div>
        {archived ? <div className="no-print bg-warn-bg px-4 py-2 text-sm text-warn">🔒 {t('hotels.archivedBanner')}</div> : null}
        <main className="mx-auto w-full max-w-[1280px] px-4 pt-7 pb-16 md:px-[clamp(16px,3vw,40px)]">{children}</main>
      </div>
    </div>
  );
}
