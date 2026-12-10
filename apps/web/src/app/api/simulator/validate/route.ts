import { z } from 'zod';
import { jsonError, prepareDeviceCall } from '@/lib/ops/device-route';

const bodySchema = z.object({
  deviceId: z.uuid(),
  code: z.string().trim().min(1).max(200),
});

/** Symulowany zamek: przekazuje kod (PIN lub token QR) do `validate_access` z sekretem urządzenia. */
export async function POST(request: Request) {
  const prepared = await prepareDeviceCall(request, bodySchema);
  if (!prepared.ok) return prepared.response;
  const { supabase, body, secret } = prepared;

  const { data, error } = await supabase.rpc('validate_access', {
    p_device_id: body.deviceId,
    p_device_secret: secret,
    p_code: body.code,
  });
  if (error) return jsonError(error.message, 400);

  const result = data[0];
  if (!result) return jsonError('Zamek nie zwrócił odpowiedzi.', 502);
  return Response.json({ granted: result.granted, reason: result.reason });
}
