import { getSupabaseConfig, json } from './_lib/supabase.js';

export async function GET() {
  const { url, anonKey, serviceRoleKey } = getSupabaseConfig();
  return json({
    ok: true,
    service: 'hackbase-api',
    supabaseConfigured: Boolean(url && anonKey),
    adminConfigured: Boolean(serviceRoleKey),
    timestamp: new Date().toISOString(),
  });
}
