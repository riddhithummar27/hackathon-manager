import { createClient } from '@supabase/supabase-js';

export const FILES_BUCKET = 'hackathon-files';

export const MILESTONE_KEYS = [
  { key: 'ps_done', label: 'PS Done' },
  { key: 'registration_done', label: 'Registration Done' },
  { key: 'ppt_submitted', label: 'PPT Submitted' },
  { key: 'result_announced', label: 'Result Announced' },
];

export const DEFAULT_MILESTONES = {
  ps_done: false,
  registration_done: false,
  ppt_submitted: false,
  result_announced: false,
};

export const HACKATHON_STATUSES = ['Upcoming', 'Going on', 'Past'];

const LEGACY_STATUS_MAP = {
  Planning: 'Upcoming',
  'In progress': 'Going on',
  Completed: 'Past',
};

export function normalizeHackathonStatus(value) {
  const mapped = LEGACY_STATUS_MAP[value] || value;
  return HACKATHON_STATUSES.includes(mapped) ? mapped : 'Upcoming';
}

export function normalizeMilestones(input) {
  const src = input && typeof input === 'object' ? input : {};
  return {
    ps_done: Boolean(src.ps_done),
    registration_done: Boolean(src.registration_done),
    ppt_submitted: Boolean(src.ppt_submitted),
    result_announced: Boolean(src.result_announced),
  };
}

export function parseDeadline(value) {
  if (value === null || value === undefined || value === '') {
    return { valid: true, value: null };
  }
  const str = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return { valid: false, value: null };
  }
  const parsed = new Date(`${str}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== str) {
    return { valid: false, value: null };
  }
  return { valid: true, value: str };
}

const JOIN_CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateJoinCode(prefix = 'HB') {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += JOIN_CODE_CHARS[bytes[i] % JOIN_CODE_CHARS.length];
  }
  return `${prefix}-${suffix}`;
}

export function normalizeJoinCode(value, prefix = 'HB') {
  const cleaned = String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!cleaned) return '';
  if (/^[A-Z0-9]{6}$/.test(cleaned)) {
    return `${prefix}-${cleaned}`;
  }
  return cleaned;
}

export function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anonKey =
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  return { url, anonKey, serviceRoleKey };
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export function errorJson(message, status = 400, details) {
  return json(details ? { error: message, details } : { error: message }, status);
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function getResourceId(request, context, prefix) {
  if (context?.params?.id) {
    return decodeURIComponent(context.params.id);
  }
  const pathname = new URL(request.url).pathname;
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = pathname.match(new RegExp(`^${escaped}/([^/]+)`));
  return match ? decodeURIComponent(match[1]) : '';
}

export function getHackathonId(request, context) {
  return getResourceId(request, context, '/api/hackathons');
}

export function getTeamId(request, context) {
  return getResourceId(request, context, '/api/teams');
}

export function mapSupabaseError(error, fallback = 'Database operation failed') {
  const status = Number(error?.status);
  if (status >= 400 && status < 600) return status;
  if (error?.code === '23505') return 409;
  if (error?.code === '42501') return 403;
  if (error?.code === 'PGRST116') return 404;
  return 400;
}

export async function requireAuth(request) {
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey) {
    return { response: errorJson('Supabase environment variables are missing on the server.', 500) };
  }

  const authHeader = request.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return { response: errorJson('Missing bearer authorization token.', 401) };
  }

  const authClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data?.user) {
    return { response: errorJson(error?.message || 'Invalid or expired session.', 401) };
  }

  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    accessToken: async () => token,
  });

  return { supabase, user: data.user, token };
}

export function getUserDisplayName(user) {
  const meta = user?.user_metadata || {};
  const candidate =
    meta.full_name ||
    meta.name ||
    meta.user_name ||
    (user?.email ? user.email.split('@')[0] : '') ||
    'Member';
  return String(candidate).trim();
}

export function createAdminClient() {
  const { url, serviceRoleKey } = getSupabaseConfig();
  if (!url || !serviceRoleKey) return null;
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
