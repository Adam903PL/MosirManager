import 'server-only';
import { cache } from 'react';
import { readViewer } from './auth-profile';
import { createClient } from './supabase/server';

export const getViewer = cache(async () => readViewer(await createClient()));
