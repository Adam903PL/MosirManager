'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getViewer } from '@/lib/viewer';

export async function removeSchoolBlock(blockId: string): Promise<{ error?: string }> {
  const viewer = await getViewer();
  if (!viewer || !['school_admin', 'super_admin'].includes(viewer.role)) {
    return { error: 'Nie masz uprawnień do zdejmowania blokad szkoły.' };
  }
  if (
    typeof blockId !== 'string' ||
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(blockId)
  ) {
    return { error: 'Nieprawidłowy identyfikator blokady.' };
  }
  const db = await createClient();
  // RPC checks school ownership, future end, timetable protection and all related pieces.
  const { error } = await db.rpc('remove_school_block', { p_block_id: blockId });
  if (error) return { error: error.message };
  revalidatePath('/school');
  return {};
}
