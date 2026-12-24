import type { NewsItem } from './contracts';

/** Bundled announcements: shown offline and whenever the database has none. */
export const NEWS: NewsItem[] = [
  {
    id: 'welcome',
    title: { he: 'ברוכים הבאים ל-TagMap', en: 'Welcome to TagMap' },
    body: {
      he: 'מחבואים אמיתיים, על מפה חיה. לפני המשחק הראשון כדאי לעבור על המדריך הקצר.',
      en: 'Real-life hide and seek on a live map. Before your first game, take the short tutorial.',
    },
    publishedAt: Date.UTC(2026, 11, 23, 8),
  },
];
