import { z } from 'zod';
import { getSuperAdminClient } from '@/lib/ops/super-admin';
import { createAdminClient } from '@/lib/supabase/admin';

const schema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('invite'),
    email: z.email().trim().toLowerCase(),
    schoolId: z.uuid(),
  }),
  z.object({ action: z.literal('resend'), userId: z.uuid() }),
  z.object({ action: z.literal('block'), userId: z.uuid() }),
]);

function json(body: object, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: Request) {
  // Next może mieć wewnętrzny URL localhost, także za proxy Railway.
  // Porównujemy z publicznym hostem/protokołem przekazanym przez reverse proxy.
  const url = new URL(request.url);
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? url.host;
  const protocol = request.headers.get('x-forwarded-proto') ?? url.protocol.slice(0, -1);
  const origin = `${protocol}://${host}`;
  if (request.headers.get('origin') !== origin)
    return json({ error: 'Niedozwolone źródło żądania.' }, 403);
  const supabase = await getSuperAdminClient();
  if (!supabase) return json({ error: 'Wymagane uprawnienia MOSiR.' }, 403);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return json({ error: 'Podaj poprawny e-mail i szkołę lub identyfikator administratora.' }, 400);
  const body = parsed.data;

  if (body.action === 'block') {
    const { error } = await supabase.rpc('block_school_admin', { p_user_id: body.userId });
    if (error) return json({ error: error.message }, 400);
    const { error: banError } = await createAdminClient().auth.admin.updateUserById(body.userId, {
      ban_duration: '876000h',
    });
    if (banError)
      return json(
        {
          error:
            'Dostęp do szkół został odebrany, ale blokada logowania nie powiodła się. Ponów blokadę logowania.',
        },
        502,
      );
    return json({ message: 'Administrator zablokowany i odpięty od szkół.' });
  }

  let email: string;
  if (body.action === 'invite') {
    email = body.email;
    const { data, error } = await supabase.rpc('create_admin_invitation', {
      p_email: email,
      p_school_id: body.schoolId,
    });
    if (error) return json({ error: error.message }, 400);
    if (!data?.[0]) return json({ error: 'Nie udało się utworzyć zaproszenia.' }, 502);
    if (data[0].existing_user)
      return json({
        message: 'Istniejący administrator został przypisany do szkoły.',
        actionLink: null,
      });
  } else {
    // E-mail pobieramy z chronionego RPC, nigdy z danych podanych przez klienta.
    const { data, error } = await supabase.rpc('list_school_admins');
    if (error) return json({ error: error.message }, 400);
    const invited = data?.find(
      (admin) => admin.user_id === body.userId && admin.status === 'invited',
    );
    if (!invited) return json({ error: 'To konto nie oczekuje na przyjęcie zaproszenia.' }, 400);
    email = invited.email;
  }

  const { data, error } = await createAdminClient().auth.admin.generateLink({
    type: 'invite',
    email,
    options: { redirectTo: `${origin}/invite/accept` },
  });
  if (error || !data.properties?.action_link)
    return json(
      {
        error:
          'Nie udało się wygenerować linku. Spróbuj ponownie; jeśli konto pojawiło się na liście, użyj „Ponów zaproszenie”.',
      },
      502,
    );
  return json({
    message: 'Zaproszenie gotowe. Skopiuj link i przekaż administratorowi.',
    actionLink: data.properties.action_link,
  });
}
