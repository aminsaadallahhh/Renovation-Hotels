import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { Toaster } from 'sonner';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Maida Riviera Design', template: '%s · Maida Riviera Design' },
  description: 'Gestion de la rénovation d’un hôtel : structure, chambres, relevés, défauts, tâches, contrôle qualité.',
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = { themeColor: '#1f2328', width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // « Clair » / « Sombre » chosen in Paramètres; no cookie = follow the system.
  const v = (await cookies()).get('theme')?.value;
  const theme = v === 'light' || v === 'dark' ? v : undefined;
  return (
    // Browser extensions (e.g. « webcrx ») add attributes to <html>/<body> before React loads: not an app error.
    <html lang="fr" suppressHydrationWarning data-theme={theme}>
      <body suppressHydrationWarning>
        {children}
        <Toaster position="bottom-center" richColors closeButton />
      </body>
    </html>
  );
}
