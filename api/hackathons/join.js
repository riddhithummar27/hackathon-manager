import {
  errorJson,
  json,
  mapSupabaseError,
  normalizeJoinCode,
  normalizeMilestones,
  readJson,
  requireAuth,
} from '../_lib/supabase.js';

export async function POST(request) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;

  try {
    const body = await readJson(request);
    const code = normalizeJoinCode(body?.code);
    if (!code) {
      return errorJson('Please enter a hackathon code.', 400);
    }

    const { data: rpcResult, error: rpcError } = await supabase.rpc('join_hackathon_by_code', {
      invite_code: code,
    });

    if (rpcError) {
      const msg = rpcError.message || 'Could not join hackathon with that code.';
      const status = msg.toLowerCase().includes('invalid hackathon code') ? 404 : 400;
      return errorJson(msg, status);
    }

    const { data: hackathon, error: fetchError } = await supabase
      .from('hackathons')
      .select('*')
      .eq('id', rpcResult.hackathon_id)
      .single();

    if (fetchError) {
      console.error('[POST /api/hackathons/join] fetch joined workspace failed:', fetchError);
      return errorJson(fetchError.message, mapSupabaseError(fetchError));
    }

    return json({
      hackathon: {
        ...hackathon,
        milestones: normalizeMilestones(hackathon.milestones),
        access_role:
          hackathon.user_id === user.id ? 'owner' : rpcResult.role || 'editor',
      },
      alreadyMember: Boolean(rpcResult.already_member),
    });
  } catch (err) {
    console.error('[POST /api/hackathons/join]', err);
    return errorJson(err?.message || 'Failed to join hackathon.', 500);
  }
}
