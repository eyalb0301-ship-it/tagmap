import type { Metadata } from 'next';

/** Shared parts of the link card. A page that sets its own openGraph replaces the whole object, so it spreads this. */
export const OG = {
  type: 'website', siteName: 'TagMap', locale: 'he_IL', alternateLocale: 'en_US',
  images: [{ url: '/og.jpg', width: 1200, height: 630, type: 'image/jpeg', alt: 'TagMap: מחבואים אמיתיים, על מפה חיה' }],
} satisfies Metadata['openGraph'];
