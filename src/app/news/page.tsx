import { NewsScreen } from '@/components/news/NewsScreen';
import { pageMeta } from '@/lib/pages';

export const metadata = pageMeta('/news');
export default function Page() {
  return <NewsScreen />;
}
