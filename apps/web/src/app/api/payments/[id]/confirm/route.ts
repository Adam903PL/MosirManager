import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';

// Publiczna bramka mock: losowy UUID płatności jest uprawnieniem do jej opłacenia.
// Klient nie podaje kwoty, właściciela ani docelowego statusu.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const origin = request.headers.get('origin');
  // Za reverse proxy request.url może wskazywać wewnętrzny host Next.
  // Przeglądarka wysyła publiczną domenę w Host i Origin.
  let allowedOrigin = !origin;
  if (origin) {
    try {
      const source = new URL(origin);
      allowedOrigin =
        ['http:', 'https:'].includes(source.protocol) &&
        source.host === request.headers.get('host');
    } catch {
      allowedOrigin = false;
    }
  }
  if (!allowedOrigin)
    return NextResponse.json({ error: 'Niedozwolone źródło żądania.' }, { status: 403 });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success)
    return NextResponse.json({ error: 'Nieprawidłowa płatność.' }, { status: 400 });
  const admin = createAdminClient();
  const { data, error } = await admin.rpc('confirm_payment', {
    p_payment_id: id,
    p_provider_tx_id: `mock_${crypto.randomUUID()}`,
  });
  if (error)
    return NextResponse.json(
      { error: error.message },
      { status: error.code === 'P0002' ? 404 : 400 },
    );
  return NextResponse.json(
    { status: data?.[0]?.payment_status },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
