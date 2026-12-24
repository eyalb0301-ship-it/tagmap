import type { Metadata } from 'next';
import { pageMeta } from '@/lib/pages';
import { PlayScreen } from '@/components/lobby/PlayScreen';

export const metadata: Metadata = { ...pageMeta('/play/x'), robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <PlayScreen id={(await params).id} />;
}
