import { logActivity } from '../../_lib/activity.js';
import {
  errorJson,
  FILES_BUCKET,
  getHackathonId,
  json,
  mapSupabaseError,
  readJson,
  requireAuth,
} from '../../_lib/supabase.js';

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const hackathonId = getHackathonId(request, context);
  if (!hackathonId) return errorJson('Workspace ID is required.', 400);

  try {
    const { data, error } = await supabase
      .from('hackathon_folders')
      .select('id,name,created_at')
      .eq('hackathon_id', hackathonId)
      .order('name');

    if (error) {
      console.error('[GET /api/hackathons/:id/folders]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    const folders = data || [];
    if (!folders.length) {
      const { data: created, error: createErr } = await supabase
        .from('hackathon_folders')
        .insert({ hackathon_id: hackathonId, name: 'General', created_by: user.id })
        .select('id,name,created_at')
        .single();
      if (!createErr && created) {
        return json({ folders: [created] });
      }
    }

    return json({ folders });
  } catch (err) {
    console.error('[GET /api/hackathons/:id/folders]', err);
    return errorJson(err?.message || 'Failed to load folders.', 500);
  }
}

export async function POST(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const hackathonId = getHackathonId(request, context);
  if (!hackathonId) return errorJson('Workspace ID is required.', 400);

  try {
    const body = await readJson(request);
    const name = String(body?.name || '').trim();
    if (!name) return errorJson('Folder name is required.', 400);
    if (name.length > 60) return errorJson('Folder name must be 60 characters or fewer.', 400);
    if (/[\\/]/.test(name)) return errorJson('Folder name cannot contain slashes.', 400);

    const { data, error } = await supabase
      .from('hackathon_folders')
      .insert({
        hackathon_id: hackathonId,
        name,
        created_by: user.id,
      })
      .select('id,name,created_at')
      .single();

    if (error) {
      if (error.code === '23505') {
        return errorJson('A folder with that name already exists.', 409);
      }
      console.error('[POST /api/hackathons/:id/folders]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    await logActivity(supabase, {
      hackathonId,
      user,
      action: 'folder.created',
      summary: `Created folder "${data.name}"`,
    });

    return json({ folder: data }, 201);
  } catch (err) {
    console.error('[POST /api/hackathons/:id/folders]', err);
    return errorJson(err?.message || 'Failed to create folder.', 500);
  }
}

export async function DELETE(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const hackathonId = getHackathonId(request, context);
  if (!hackathonId) return errorJson('Workspace ID is required.', 400);

  try {
    const url = new URL(request.url);
    const body = await readJson(request);
    const folderId = url.searchParams.get('folderId') || body?.folderId;
    if (!folderId) return errorJson('Folder ID is required.', 400);

    const { data: allFolders, error: countError } = await supabase
      .from('hackathon_folders')
      .select('id,name')
      .eq('hackathon_id', hackathonId);
    if (countError) {
      return errorJson(countError.message, mapSupabaseError(countError));
    }

    const target = (allFolders || []).find((f) => f.id === folderId);
    if (!target) return errorJson('Folder not found.', 404);
    if ((allFolders || []).length <= 1) {
      return errorJson('You must keep at least one folder in the workspace.', 400);
    }

    const prefix = `${hackathonId}/${folderId}`;
    const { data: objects, error: listError } = await supabase.storage
      .from(FILES_BUCKET)
      .list(prefix, { limit: 1000 });
    if (listError) {
      return errorJson(listError.message, mapSupabaseError(listError));
    }

    const paths = (objects || [])
      .filter((item) => item.name && !item.name.startsWith('.'))
      .map((item) => `${prefix}/${item.name}`);
    if (paths.length) {
      const { error: removeError } = await supabase.storage.from(FILES_BUCKET).remove(paths);
      if (removeError) {
        return errorJson(removeError.message, mapSupabaseError(removeError));
      }
    }

    const { error } = await supabase
      .from('hackathon_folders')
      .delete()
      .eq('hackathon_id', hackathonId)
      .eq('id', folderId);

    if (error) {
      console.error('[DELETE /api/hackathons/:id/folders]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    await logActivity(supabase, {
      hackathonId,
      user,
      action: 'folder.deleted',
      summary: `Deleted folder "${target.name}"`,
    });

    return json({ deleted: true, folderId });
  } catch (err) {
    console.error('[DELETE /api/hackathons/:id/folders]', err);
    return errorJson(err?.message || 'Failed to delete folder.', 500);
  }
}
