import type { Metadata, Viewport } from 'next';
import GlobalErrorBoundary, { WebVitalsReporter } from '@/components/GlobalErrorBoundary';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pub Poker',
  description: 'Texas Hold\'em for the pub — no chips, no cards, no problem.',
};

// Zoom stays enabled. Capping the scale locks out anybody who needs to
// magnify the table, and the accessibility contract requires 200% to work.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full flex flex-col bg-[#0d1117] text-[#e6edf3] antialiased">
        <WebVitalsReporter />
        <GlobalErrorBoundary>{children}</GlobalErrorBoundary>
      </body>
    </html>
  );
}
