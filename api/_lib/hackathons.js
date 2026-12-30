import { logActivity } from './activity.js';
import {
  errorJson,
  generateJoinCode,
  HACKATHON_STATUSES,
  mapSupabaseError,
  normalizeHackathonStatus,
  normalizeMilestones,
  parseDeadline,
} from './supabase.js';

export async function createHackathonRecord(supabase, user, input) {
  const name = String(input?.name || '').trim();
  if (!name) {
    return { errorResponse: errorJson('Hackathon name is required.', 400) };
  }
  if (name.length > 120) {
    return { errorResponse: errorJson('Hackathon name must be 120 characters or fewer.', 400) };
  }

  const deadlineCheck = parseDeadline(input?.deadline);
  if (!deadlineCheck.valid) {
    return { errorResponse: errorJson('Invalid deadline date. Expected YYYY-MM-DD.', 400) };
  }
  if (input?.status !== undefined && input?.status !== null && input?.status !== '') {
    const normalized = normalizeHackathonStatus(input.status);
    if (!HACKATHON_STATUSES.includes(input.status) && normalized === 'Upcoming' && input.status !== 'Planning') {
      return { errorResponse: errorJson('Status must be Upcoming, Going on, or Past.', 400) };
    }
  }

  const id = String(input?.id || '').trim() || crypto.randomUUID();
  const status = normalizeHackathonStatus(input?.status);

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
        location: String(input?.location || '').trim(),
        team: String(input?.team || '').trim(),
        idea: String(input?.idea || '').trim(),
        notes: String(input?.notes || ''),
        links: Array.isArray(input?.links) ? input.links : [],
        color: String(input?.color || 'lavender'),
        milestones: normalizeMilestones(input?.milestones),
      })
      .select()
      .single();
    data = result.data;
    error = result.error;
    if (!error || error.code !== '23505') break;
  }

  if (error) {
    return { errorResponse: errorJson(error.message, mapSupabaseError(error)) };
  }

  const { error: folderError } = await supabase.from('hackathon_folders').insert({
    hackathon_id: data.id,
    name: 'General',
    created_by: user.id,
  });

  if (folderError) {
    await supabase.from('hackathons').delete().eq('id', data.id);
    return { errorResponse: errorJson(folderError.message, mapSupabaseError(folderError)) };
  }

  await logActivity(supabase, {
    hackathonId: data.id,
    user,
    action: 'workspace.created',
    summary: `Created workspace "${data.name}"`,
  });

  return {
    hackathon: {
      ...data,
      milestones: normalizeMilestones(data.milestones),
      access_role: 'owner',
    },
  };
}
