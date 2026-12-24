import type { Metadata } from 'next';
import { PlayScreen } from '@/components/lobby/PlayScreen';

export const metadata: Metadata = { title: 'Game', robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <PlayScreen id={(await params).id} />;
}
