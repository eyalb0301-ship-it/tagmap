import type { Metadata, Viewport } from 'next';
import { Heebo } from 'next/font/google';
import type { ReactNode } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';
import { OG } from '@/lib/og';
import { Providers } from '@/components/Providers';

// Downloaded from Google Fonts at build time and served by the app itself, so it also works offline.
const heebo = Heebo({ subsets: ['hebrew', 'latin'], weight: ['400', '500', '600', '700'], variable: '--font-heebo', display: 'swap' });

// On a preview address, link previews must point there and not at the project's main site.
const host = process.env.VERCEL_ENV === 'preview' ? process.env.VERCEL_BRANCH_URL : process.env.VERCEL_PROJECT_PRODUCTION_URL;
const site = process.env.NEXT_PUBLIC_SITE_URL || (host ? `https://${host}` : 'http://localhost:3000');

const PITCH = 'משחק מחבואים אמיתי בחוץ, עם חברים ומפה חיה בטלפון. נכנסים מהקישור ומשחקים, בלי להתקין כלום.';

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: 'TagMap', template: '%s · TagMap' },
  description: PITCH,
  applicationName: 'TagMap',
  appleWebApp: { capable: true, title: 'TagMap', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icons/favicon.png', apple: '/icons/apple-touch-icon.png' },
  openGraph: { ...OG, title: 'TagMap · מחבואים אמיתיים, על מפה חיה', description: PITCH, url: '/' },
  twitter: { card: 'summary_large_image' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { themeColor: '#0b0d10', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

const beforePaint = `try{var l=JSON.parse(localStorage.getItem('tagmap.settings')).state.lang;if(l==='en'){var h=document.documentElement;h.lang='en';h.dir='ltr';h.classList.add('lang-pending')}}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="he" dir="rtl" className={heebo.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: beforePaint }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
