import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { AppProvider } from '@/contexts/AppContext';
import { Header } from '@/components/Header';
import { InstallPrompt } from '@/components/InstallPrompt';
import { OfflineBanner } from '@/components/OfflineBanner';
import { SaveErrorBanner } from '@/components/SaveErrorBanner';
import { ServiceWorkerRegistration } from '@/components/ServiceWorkerRegistration';
import { MAIN_CONTENT_ID } from '@/lib/focus';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

export const metadata: Metadata = {
  title: 'Settle.It – Split Bills, Not Friendships',
  description: 'A fast, offline-first PWA to split bills, scan receipts, and track shared expenses among friends and groups.',
  manifest: `${basePath}/manifest.json`,
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Settle.It',
  },
  icons: {
    icon: [
      { url: `${basePath}/icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
      { url: `${basePath}/icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
    ],
    apple: `${basePath}/icons/apple-touch-icon.png`,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#c0392b' },
    { media: '(prefers-color-scheme: dark)', color: '#1e293b' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light">
      <body>
        <ThemeProvider>
          <AppProvider>
            <ServiceWorkerRegistration />
            <InstallPrompt />
            <OfflineBanner />
            <SaveErrorBanner />
            <Header />
            <main id={MAIN_CONTENT_ID} className="app-main" tabIndex={-1}>
              {children}
            </main>
          </AppProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
