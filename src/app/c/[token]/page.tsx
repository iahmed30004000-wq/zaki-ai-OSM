import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { readConfirmLink } from '@/lib/confirm-link';
import { getClientIp, rateLimitByIp, UNKNOWN_IP } from '@/lib/rate-limit';
import { ConfirmLinkScreen } from '@/components/confirm-link/ConfirmLinkScreen';

/**
 * «رابط التأكيد» — THE CUSTOMER'S ONE-TAP PAGE (2/12). See `src/lib/confirm-link.ts` for what a tap does and
 * `ConfirmLinkScreen` for what is shown (never the phone or the address).
 *
 * No login, like /s and /v: the signed token is the credential, checked here on the server before anything is drawn.
 * Reading the page writes nothing — only a press does (`POST /api/public/confirm-link/<token>`).
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'تأكيد الطلب',
  // A signed link has nothing for a search engine, and keeping it out of an index keeps a crawler off its forms.
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

interface Props {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ e?: string | string[] }>;
}

export default async function ConfirmLinkPage({ params, searchParams }: Props) {
  const { token } = await params;
  const { e } = await searchParams;

  // A coarse counter per address, only for an address we can tell apart (the door's own reason): a grinder reads the
  // «busy» line instead of the database.
  const ip = getClientIp(new Request('http://c.local/', { headers: await headers() }));
  if (ip !== UNKNOWN_IP && !rateLimitByIp('confirm_link_page', ip, 60, 10 * 60_000).allowed) {
    return <ConfirmLinkScreen token={token} read={{ ok: false, reason: 'BUSY' }} />;
  }

  const read = await readConfirmLink(token);
  return <ConfirmLinkScreen token={token} read={read} error={typeof e === 'string' ? e : null} />;
}
