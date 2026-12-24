import { PrivacyScreen } from '@/components/settings/PrivacyScreen';
import { pageMeta } from '@/lib/pages';

export const metadata = pageMeta('/settings/privacy');
export default function Page() {
  return <PrivacyScreen />;
}
