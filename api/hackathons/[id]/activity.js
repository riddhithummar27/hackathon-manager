import { getActivity } from '../../_lib/activity.js';
import { errorJson, getHackathonId, json, requireAuth } from '../../_lib/supabase.js';

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase } = auth;
  const hackathonId = getHackathonId(request, context);
  if (!hackathonId) return errorJson('Workspace ID is required.', 400);

  const rawLimit = Number(new URL(request.url).searchParams.get('limit') || 25);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(1, rawLimit), 50) : 25;

  try {
    const activity = await getActivity(supabase, hackathonId, limit);
    return json({ activity });
  } catch (err) {
    console.error('[GET /api/hackathons/:id/activity]', err);
    return errorJson(err?.message || 'Failed to load workspace activity.', 500);
  }
}
