'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { homeByRole, readProfile } from '@/lib/auth-profile';
import { createClient } from '@/lib/supabase/server';

const credentials = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export async function signIn(_previous: string | null, formData: FormData) {
  const result = credentials.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });
  if (!result.success) return 'Podaj poprawny adres e-mail i hasło.';

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(result.data);
  if (error) {
    if (error.code === 'invalid_credentials') return 'Nieprawidłowy e-mail lub hasło.';
    return 'Logowanie nie powiodło się. Spróbuj ponownie.';
  }

  const { data: profile } = await readProfile(supabase, data.user.id);
  if (!profile || profile.blocked_at) {
    await supabase.auth.signOut({ scope: 'local' });
    return 'To konto nie ma dostępu do MosirManagera.';
  }

  redirect(homeByRole[profile.role]);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: 'local' });
  redirect('/login');
}
