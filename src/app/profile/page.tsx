import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { pageMeta } from '@/lib/pages';

export const metadata = pageMeta('/profile');
export default function Page() {
  return <ProfileScreen />;
}
