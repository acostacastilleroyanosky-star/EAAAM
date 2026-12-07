import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function normalizeSupabaseUrl(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';

  // Si en el entorno se configuró únicamente el Project ID de Supabase (ej. xqpbzkrwkeyuxoguexhl),
  // lo convertimos automáticamente en la URL HTTPS estándar del proyecto.
  const candidate =
    /^[a-z0-9-]+$/i.test(trimmed)
      ? `https://${trimmed}.supabase.co`
      : /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString().replace(/\/+$/, '');
    }
    return '';
  } catch {
    return '';
  }
}

const supabaseUrl = normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL);
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export interface BackendConnectionStatus {
  configured: boolean;
  provider: 'Supabase';
  authReady: boolean;
  databaseReady: boolean;
  note: string;
}

export const BACKEND_STATUS: BackendConnectionStatus = {
  configured: isSupabaseConfigured,
  provider: 'Supabase',
  authReady: isSupabaseConfigured,
  databaseReady: isSupabaseConfigured,
  note: isSupabaseConfigured
    ? 'Cliente Supabase inicializado con variables de entorno.'
    : 'Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY para activar la conexión con Supabase.',
};
