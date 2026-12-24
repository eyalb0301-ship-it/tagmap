import type { Metadata } from 'next';
import { NewsScreen } from '@/components/news/NewsScreen';

export const metadata: Metadata = { title: 'News' };
export default function Page() {
  return <NewsScreen />;
}
