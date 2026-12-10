import type { Database } from '@mosir/shared';
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { homeByRole, readViewer } from './lib/auth-profile';
import { supabaseAnonKey, supabaseUrl } from './lib/supabase/env';

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies) {
        for (const { name, value } of cookies) request.cookies.set(name, value);
        const next = NextResponse.next({ request });
        for (const cookie of response.cookies.getAll()) next.cookies.set(cookie);
        for (const { name, value, options } of cookies) next.cookies.set(name, value, options);
        next.headers.set('Cache-Control', 'private, no-store');
        response = next;
      },
    },
  });

  const section = request.nextUrl.pathname.split('/')[1];
  if (section !== 'admin' && section !== 'school') {
    await supabase.auth.getClaims();
    return response;
  }

  const viewer = await readViewer(supabase);
  if (viewer?.role === 'super_admin' || (section === 'school' && viewer?.role === 'school_admin')) {
    return response;
  }

  const url = request.nextUrl.clone();
  url.pathname = viewer ? homeByRole[viewer.role] : '/login';
  url.search = '';
  const redirect = NextResponse.redirect(url);
  redirect.headers.set('Cache-Control', 'private, no-store');
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

export const config = {
  matcher: [
    '/',
    '/login',
    '/admin/:path*',
    '/school/:path*',
    '/rezerwacje',
    '/pay/:path*',
    '/simulator/:path*',
  ],
};
