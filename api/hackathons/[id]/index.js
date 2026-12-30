import { getActivity, logActivity } from '../../_lib/activity.js';
import {
  errorJson,
  FILES_BUCKET,
  generateJoinCode,
  getHackathonId,
  getUserDisplayName,
  HACKATHON_STATUSES,
  json,
  mapSupabaseError,
  MILESTONE_KEYS,
  normalizeHackathonStatus,
  normalizeMilestones,
  parseDeadline,
  readJson,
  requireAuth,
} from '../../_lib/supabase.js';

const ALLOWED_STATUSES = new Set(HACKATHON_STATUSES);

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase } = auth;
  const hackathonId = getHackathonId(request, context);
  if (!hackathonId) return errorJson('Workspace ID is required.', 400);

  try {
    const [{ data: hackathon, error }, { data: folders }, { data: members }, activity] =
      await Promise.all([
        supabase.from('hackathons').select('*').eq('id', hackathonId).single(),
        supabase
          .from('hackathon_folders')
          .select('id,name,created_at')
          .eq('hackathon_id', hackathonId)
          .order('name'),
        supabase
          .from('hackathon_members')
          .select('email,role,created_at')
          .eq('hackathon_id', hackathonId)
          .order('created_at'),
        getActivity(supabase, hackathonId, 20),
      ]);

    if (error) {
      return errorJson(error.message, mapSupabaseError(error));
    }

    return json({
      hackathon: {
        ...hackathon,
        status: normalizeHackathonStatus(hackathon.status),
        milestones: normalizeMilestones(hackathon.milestones),
      },
      folders: folders || [],
      members: members || [],
      activity,
    });
  } catch (err) {
    console.error('[GET /api/hackathons/:id]', err);
    return errorJson(err?.message || 'Failed to load workspace.', 500);
  }
}

export async function PATCH(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const hackathonId = getHackathonId(request, context);
  if (!hackathonId) return errorJson('Workspace ID is required.', 400);

  try {
    const body = await readJson(request);
    if (!body || typeof body !== 'object') {
      return errorJson('Invalid JSON payload.', 400);
    }

    const patch = {};
    if (body.name !== undefined) {
      const trimmedName = String(body.name).trim();
      if (!trimmedName) return errorJson('Workspace name cannot be empty.', 400);
      if (trimmedName.length > 120) {
        return errorJson('Workspace name must be 120 characters or fewer.', 400);
      }
      patch.name = trimmedName;
    }
    if (body.notes !== undefined) patch.notes = String(body.notes);
    if (body.idea !== undefined) patch.idea = String(body.idea);
    if (body.location !== undefined) patch.location = String(body.location);
    if (body.team !== undefined) patch.team = String(body.team);
    if (body.color !== undefined) patch.color = String(body.color);
    if (body.links !== undefined) {
      if (!Array.isArray(body.links)) return errorJson('Links must be an array.', 400);
      patch.links = body.links;
    }
    if (body.status !== undefined) {
      if (!ALLOWED_STATUSES.has(body.status)) {
        return errorJson('Invalid status value.', 400);
      }
      patch.status = body.status;
    }
    if (body.milestones !== undefined) {
      if (!body.milestones || typeof body.milestones !== 'object' || Array.isArray(body.milestones)) {
        return errorJson('Milestones must be an object.', 400);
      }
      patch.milestones = normalizeMilestones(body.milestones);
    }
    if (body.deadline !== undefined) {
      const deadlineCheck = parseDeadline(body.deadline);
      if (!deadlineCheck.valid) {
        return errorJson('Invalid deadline date. Expected YYYY-MM-DD.', 400);
      }
      patch.deadline = deadlineCheck.value;
    }
    if (body.regenerate_join_code === true) {
      const { data: existing, error: ownerErr } = await supabase
        .from('hackathons')
        .select('user_id')
        .eq('id', hackathonId)
        .single();
      if (ownerErr) {
        return errorJson(ownerErr.message, mapSupabaseError(ownerErr));
      }
      if (existing.user_id !== user.id) {
        return errorJson('Only the workspace owner can generate a new hackathon code.', 403);
      }
      patch.join_code = generateJoinCode();
    }

    if (!Object.keys(patch).length) {
      return errorJson('No valid fields provided for update.', 400);
    }

    const { data, error } = await supabase
      .from('hackathons')
      .update(patch)
      .eq('id', hackathonId)
      .select()
      .single();

    if (error) {
      console.error('[PATCH /api/hackathons/:id]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    if (patch.name) {
      await logActivity(supabase, {
        hackathonId,
        user,
        action: 'workspace.renamed',
        summary: `${getUserDisplayName(user)} renamed workspace to "${patch.name}"`,
      });
    } else if (patch.status) {
      await logActivity(supabase, {
        hackathonId,
        user,
        action: 'status.updated',
        summary: `${getUserDisplayName(user)} marked hackathon as ${patch.status}`,
      });
    } else if (patch.milestones) {
      const doneLabels = MILESTONE_KEYS.filter((m) => patch.milestones[m.key]).map((m) => m.label);
      await logActivity(supabase, {
        hackathonId,
        user,
        action: 'milestones.updated',
        summary: doneLabels.length
          ? `${getUserDisplayName(user)} updated checklist (${doneLabels.join(', ')})`
          : `${getUserDisplayName(user)} cleared checklist items`,
      });
    } else if (patch.deadline !== undefined) {
      await logActivity(supabase, {
        hackathonId,
        user,
        action: 'deadline.updated',
        summary: patch.deadline
          ? `${getUserDisplayName(user)} set deadline to ${patch.deadline}`
          : `${getUserDisplayName(user)} cleared deadline`,
      });
    } else if (patch.join_code) {
      await logActivity(supabase, {
        hackathonId,
        user,
        action: 'join_code.rotated',
        summary: `${getUserDisplayName(user)} generated a new hackathon join code`,
      });
    } else if (patch.notes !== undefined) {
      await logActivity(supabase, {
        hackathonId,
        user,
        action: 'notes.updated',
        summary: `${getUserDisplayName(user)} updated workspace notes`,
      });
    }

    return json({
      hackathon: {
        ...data,
        status: normalizeHackathonStatus(data.status),
        milestones: normalizeMilestones(data.milestones),
      },
    });
  } catch (err) {
    console.error('[PATCH /api/hackathons/:id]', err);
    return errorJson(err?.message || 'Failed to update workspace.', 500);
  }
}

export async function DELETE(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase } = auth;
  const hackathonId = getHackathonId(request, context);
  if (!hackathonId) return errorJson('Workspace ID is required.', 400);

  try {
    const { data: folders, error: folderError } = await supabase
      .from('hackathon_folders')
      .select('id')
      .eq('hackathon_id', hackathonId);

    if (folderError) {
      return errorJson(folderError.message, mapSupabaseError(folderError));
    }

    for (const folder of folders || []) {
      const prefix = `${hackathonId}/${folder.id}`;
      const { data: objects, error: listError } = await supabase.storage
        .from(FILES_BUCKET)
        .list(prefix, { limit: 1000 });
      if (listError) {
        console.error('[DELETE /api/hackathons/:id] storage list error:', listError);
        return errorJson(listError.message, mapSupabaseError(listError));
      }
      const paths = (objects || [])
        .filter((item) => item.name && !item.name.startsWith('.'))
        .map((item) => `${prefix}/${item.name}`);
      if (paths.length) {
        const { error: removeError } = await supabase.storage.from(FILES_BUCKET).remove(paths);
        if (removeError) {
          console.error('[DELETE /api/hackathons/:id] storage remove error:', removeError);
          return errorJson(removeError.message, mapSupabaseError(removeError));
        }
      }
    }

    const { error } = await supabase.from('hackathons').delete().eq('id', hackathonId);
    if (error) {
      console.error('[DELETE /api/hackathons/:id]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    return json({ deleted: true, id: hackathonId });
  } catch (err) {
    console.error('[DELETE /api/hackathons/:id]', err);
    return errorJson(err?.message || 'Failed to delete workspace.', 500);
  }
}
