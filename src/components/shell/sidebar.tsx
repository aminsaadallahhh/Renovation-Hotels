'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { logoutAction } from '@/features/auth/actions';
import { switchHotelAction } from '@/features/projects/actions';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** exact: active on that very page only, not on its sub-pages (e.g. the client overview /client); `also` still adds prefixes. */
export type NavItem = { href: string; label: string; badge?: number; also?: string[]; exact?: boolean };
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

  const under = (h: string) => pathname === h || pathname.startsWith(`${h}/`);
  const active = (n: NavItem) => (n.exact ? pathname === n.href : under(n.href)) || (n.also || []).some(under);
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
      <img src="/icon.svg" alt="" className="size-8 shrink-0 rounded-[9px] shadow-[0_1px_3px_rgb(0_0_0/0.15)]" />
      <div className="min-w-0 text-left">
        <div className="truncate text-[15px] font-semibold tracking-[-0.015em]">{current?.name ?? t('app')}</div>
        <small className="block text-xs font-normal text-ink-3">{switchable ? t('hotels.switchHint') : t('app')}</small>
      </div>
    </>
  );

  return (
    <div className="min-h-screen md:grid md:grid-cols-[248px_minmax(0,1fr)]">
      {/* Sidebar: frosted material, the active section tinted with the accent. */}
      <nav aria-label={t('nav.menu')}
        className={cn('glass no-print fixed inset-y-0 left-0 z-40 flex w-[272px] -translate-x-full flex-col gap-0.5 border-r border-line px-3 py-5 text-ink transition-transform duration-300 ease-[var(--ease-apple)] md:sticky md:top-0 md:h-screen md:w-auto md:translate-x-0',
          open && 'translate-x-0 shadow-[var(--shadow-pop)]')}>
        <div className="relative mb-3" ref={menuRef}>
          {switchable ? (
            <button type="button" onClick={(e) => { e.stopPropagation(); setMenu((m) => !m); }} aria-haspopup="menu" title={t('hotels.select')}
              className="press flex w-full items-center gap-3 rounded-[12px] px-2.5 py-2 hover:bg-hover">
              {brand}<span className="ml-auto text-ink-3">⌄</span>
            </button>
          ) : <div className="flex items-center gap-3 px-2.5 py-2">{brand}</div>}
          {menu ? (
            <div role="menu" className="glass absolute inset-x-0 top-full z-50 mt-1 flex flex-col overflow-hidden rounded-[14px] border border-line p-1 text-sm shadow-[var(--shadow-pop)]">
              {hotels.map((h) => (
                <button key={h.id} role="menuitem" type="button" onClick={() => h.id !== current?.id && switchTo(h.id)}
                  className={cn('rounded-[9px] px-3 py-2 text-left hover:bg-hover', h.id === current?.id && 'font-semibold')}>
                  {h.id === current?.id ? '✓ ' : ''}{h.name}{h.archived ? <span className="text-xs text-ink-3"> ({t('hotels.archived')})</span> : null}
                </button>
              ))}
              {canManage ? (
                <>
                  <div className="my-1 h-px bg-line" />
                  <Link role="menuitem" href="/parametres?hotel=nouveau" className="rounded-[9px] px-3 py-2 text-ink hover:bg-hover hover:no-underline">＋ {t('hotels.add')}</Link>
                  <Link role="menuitem" href="/parametres?hotel=gerer" className="rounded-[9px] px-3 py-2 text-ink hover:bg-hover hover:no-underline">⚙ {t('hotels.manage')}</Link>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
        {nav.map((n) => (
          <Link key={n.href} href={n.href}
            className={cn('press flex items-center justify-between gap-2.5 rounded-[10px] px-3 py-2 text-[14px] text-ink no-underline hover:bg-hover hover:no-underline',
              active(n) && 'bg-[color-mix(in_srgb,var(--color-primary)_12%,transparent)] font-semibold text-primary hover:bg-[color-mix(in_srgb,var(--color-primary)_16%,transparent)]')}>
            {n.label}
            {n.badge ? <span className="min-w-5 rounded-full bg-primary px-1.5 text-center text-[11px] leading-5 font-semibold text-on-primary">{n.badge}</span> : null}
          </Link>
        ))}
        <div className="mt-auto border-t border-line px-1 pt-4 text-[13px]">
          <Link href="/compte" className="block rounded-[10px] px-2 py-1.5 text-ink-2 hover:bg-hover hover:no-underline">
            <b className="block font-semibold text-ink">{user.name}</b>{t(`roles.${user.role}`)}
          </Link>
          <button type="button" className="press mt-2 w-full rounded-full border border-line bg-card px-3 py-2 text-[13px] font-medium text-ink hover:bg-hover"
            onClick={async () => { await logoutAction(); router.replace('/connexion'); router.refresh(); }}>
            {t('nav.logout')}
          </button>
        </div>
      </nav>
      {open ? <div className="fixed inset-0 z-30 bg-black/30 backdrop-blur-[2px] md:hidden" onClick={() => setOpen(false)} /> : null}
      <div className="min-w-0">
        {/* Mobile top bar: frosted, content scrolls underneath. */}
        <div className="glass no-print sticky top-0 z-20 flex items-center gap-3 border-b border-line px-4 py-2.5 md:hidden">
          <button type="button" aria-label={t('nav.menu')} onClick={() => setOpen(true)} className="press grid size-9 place-items-center rounded-full text-lg hover:bg-hover">☰</button>
          <b className="truncate text-[15px] font-semibold tracking-[-0.015em]">{current?.name ?? t('app')}</b>
        </div>
        {archived ? <div className="no-print bg-warn-bg px-4 py-2.5 text-center text-sm text-warn">🔒 {t('hotels.archivedBanner')}</div> : null}
        <main className="mx-auto w-full max-w-[1200px] px-4 pt-8 pb-20 md:px-[clamp(20px,4vw,48px)] md:pt-12">{children}</main>
      </div>
    </div>
  );
}
