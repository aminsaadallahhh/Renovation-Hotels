import type { Metadata, Viewport } from 'next';
import { Toaster } from 'sonner';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Rénovation hôtel', template: '%s · Rénovation hôtel' },
  description: 'Gestion de la rénovation d’un hôtel : structure, chambres, relevés, défauts, tâches, contrôle qualité.',
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = { themeColor: '#1f2328', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // Browser extensions (e.g. « webcrx ») add attributes to <html>/<body> before React loads: not an app error.
    <html lang="fr" suppressHydrationWarning>
      <body suppressHydrationWarning>
        {children}
        <Toaster position="bottom-center" richColors closeButton />
      </body>
    </html>
  );
}
