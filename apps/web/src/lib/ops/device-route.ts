import 'server-only';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { getSuperAdminClient } from './super-admin';

type ServerClient = NonNullable<Awaited<ReturnType<typeof getSuperAdminClient>>>;

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

/**
 * Wspólny początek route handlerów symulatora: sprawdza super admina, waliduje body
 * i odczytuje sekret urządzenia (tylko po stronie serwera, przez service role – tabela bez polityk RLS).
 */
export async function prepareDeviceCall<T extends z.ZodType<{ deviceId: string }>>(
  request: Request,
  schema: T,
): Promise<
  | { ok: true; supabase: ServerClient; body: z.infer<T>; secret: string }
  | { ok: false; response: Response }
> {
  const supabase = await getSuperAdminClient();
  if (!supabase) {
    return {
      ok: false,
      response: jsonError('Symulator jest dostępny tylko dla MOSiR (super admin).', 403),
    };
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return { ok: false, response: jsonError('Nieprawidłowe dane żądania.', 400) };
  }

  const { data, error } = await createAdminClient()
    .from('device_secrets')
    .select('secret')
    .eq('device_id', parsed.data.deviceId)
    .maybeSingle();
  if (error) {
    return {
      ok: false,
      response: jsonError(`Nie udało się odczytać urządzenia: ${error.message}`, 500),
    };
  }
  if (!data) {
    return { ok: false, response: jsonError('Nie ma takiego urządzenia.', 404) };
  }

  return { ok: true, supabase, body: parsed.data, secret: data.secret };
}
