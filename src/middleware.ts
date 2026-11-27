import { NextResponse, type NextRequest } from 'next/server';

// Fast redirect to the login page when there is no session cookie at all.
// The real check (valid, unexpired session, active account) is done on the server for every page and action.
const PUBLIC = ['/connexion', '/bienvenue', '/manifest.webmanifest', '/icon.svg'];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`)) || pathname.startsWith('/api/cron/')) return NextResponse.next();
  if (!req.cookies.get('sid')) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Connexion requise' }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = '/connexion';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
