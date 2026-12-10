import { z } from 'zod';
import { jsonError, prepareDeviceCall } from '@/lib/ops/device-route';

const bodySchema = z.object({
  deviceId: z.uuid(),
  // null = urządzenie bez baterii (np. oświetlenie) – baza zostawia wtedy pustą wartość.
  batteryPct: z.int().min(0).max(100).nullable(),
  online: z.boolean(),
});

/** Symulowane urządzenie raportuje baterię i łączność (`report_device_status`); zwraca nowe alerty. */
export async function POST(request: Request) {
  const prepared = await prepareDeviceCall(request, bodySchema);
  if (!prepared.ok) return prepared.response;
  const { supabase, body, secret } = prepared;

  const { data, error } = await supabase.rpc('report_device_status', {
    p_device_id: body.deviceId,
    p_device_secret: secret,
    // `supabase gen types` nie oznacza argumentów funkcji jako nullable; SQL przyjmuje null.
    p_battery_pct: body.batteryPct as number,
    p_online: body.online,
  });
  if (error) return jsonError(error.message, 400);

  return Response.json({ alerts: data.map((a) => ({ id: a.alert_id, type: a.alert_type })) });
}
