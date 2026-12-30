import { logActivity } from '../_lib/activity.js';
import {
  errorJson,
  generateJoinCode,
  json,
  mapSupabaseError,
  normalizeMilestones,
  parseDeadline,
  readJson,
  requireAuth,
} from '../_lib/supabase.js';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;

  try {
    const { data, error } = await supabase
      .from('hackathons')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[GET /api/hackathons]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    const workspaces = data || [];
    let membershipMap = new Map();
    if (workspaces.length && user.email) {
      const { data: memberships } = await supabase
        .from('hackathon_members')
        .select('hackathon_id,role')
        .eq('email', user.email.toLowerCase());
      for (const m of memberships || []) {
        membershipMap.set(m.hackathon_id, m.role);
      }
    }

    const enriched = workspaces.map((item) => ({
      ...item,
      milestones: normalizeMilestones(item.milestones),
      access_role:
        item.user_id === user.id ? 'owner' : membershipMap.get(item.id) || 'viewer',
    }));

    return json({ hackathons: enriched });
  } catch (err) {
    console.error('[GET /api/hackathons]', err);
    return errorJson(err?.message || 'Failed to load workspaces.', 500);
  }
}

export async function POST(request) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;

  try {
    const body = await readJson(request);
    const name = String(body?.name || '').trim();
    if (!name) {
      return errorJson('Hackathon name is required.', 400);
    }
    if (name.length > 120) {
      return errorJson('Hackathon name must be 120 characters or fewer.', 400);
    }

    const id = String(body?.id || '').trim() || crypto.randomUUID();
    const status = ['Planning', 'In progress', 'Completed'].includes(body?.status)
      ? body.status
      : 'Planning';
    const deadlineCheck = parseDeadline(body?.deadline);
    if (!deadlineCheck.valid) {
      return errorJson('Invalid deadline date. Expected YYYY-MM-DD.', 400);
    }

    let data = null;
    let error = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const result = await supabase
        .from('hackathons')
        .insert({
          id,
          user_id: user.id,
          name,
          status,
          deadline: deadlineCheck.value,
          join_code: generateJoinCode(),
          location: String(body?.location || '').trim(),
          team: String(body?.team || '').trim(),
          idea: String(body?.idea || '').trim(),
          notes: String(body?.notes || ''),
          links: Array.isArray(body?.links) ? body.links : [],
          color: String(body?.color || 'lavender'),
          milestones: normalizeMilestones(body?.milestones),
        })
        .select()
        .single();
      data = result.data;
      error = result.error;
      if (!error || error.code !== '23505') break;
    }

    if (error) {
      console.error('[POST /api/hackathons]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    const { error: folderError } = await supabase.from('hackathon_folders').insert({
      hackathon_id: data.id,
      name: 'General',
      created_by: user.id,
    });

    if (folderError) {
      await supabase.from('hackathons').delete().eq('id', data.id);
      console.error('[POST /api/hackathons] default folder failed:', folderError);
      return errorJson(folderError.message, mapSupabaseError(folderError));
    }

    await logActivity(supabase, {
      hackathonId: data.id,
      user,
      action: 'workspace.created',
      summary: `Created workspace "${data.name}"`,
    });

    return json(
      {
        hackathon: {
          ...data,
          milestones: normalizeMilestones(data.milestones),
          access_role: 'owner',
        },
      },
      201
    );
  } catch (err) {
    console.error('[POST /api/hackathons]', err);
    return errorJson(err?.message || 'Failed to create workspace.', 500);
  }
}
