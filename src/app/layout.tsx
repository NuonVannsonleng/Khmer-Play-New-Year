import type { Metadata, Viewport } from 'next';
import './globals.css';
import { asset } from '@/url';

export const metadata: Metadata = {
  title: 'Khmer Play: New Year',
  description: 'Eight Khmer New Year games in one 3D village courtyard. Play solo or pass the phone to a friend.',
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3210'),
  openGraph: { title: 'Khmer Play: New Year', images: [{ url: '/brand/og.jpg' }], type: 'website' },
  icons: { icon: asset('/icon.svg') },
};
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#faf6f0' },
    { media: '(prefers-color-scheme: dark)', color: '#111214' },
  ],
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
