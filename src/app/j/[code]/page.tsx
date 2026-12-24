import { redirect } from 'next/navigation';

/** Short invite link, also what the QR code holds. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  redirect(`/join?code=${encodeURIComponent((await params).code)}`);
}
