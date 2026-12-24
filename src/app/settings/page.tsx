import { SettingsScreen } from '@/components/settings/SettingsScreen';
import { pageMeta } from '@/lib/pages';

export const metadata = pageMeta('/settings');
export default function Page() {
  return <SettingsScreen />;
}
