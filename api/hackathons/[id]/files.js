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

function safeFilename(name) {
  return String(name || 'file')
    .replace(/[\\/?#%:*|"<>]/g, '_')
    .replace(/\s+/g, '_');
}

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase } = auth;
  const hackathonId = getHackathonId(request, context);
  if (!hackathonId) return errorJson('Workspace ID is required.', 400);

  const folderId = new URL(request.url).searchParams.get('folderId');
  if (!folderId) return errorJson('folderId query parameter is required.', 400);

  try {
    const prefix = `${hackathonId}/${folderId}`;
    const { data, error } = await supabase.storage.from(FILES_BUCKET).list(prefix, {
      limit: 200,
      sortBy: { column: 'created_at', order: 'desc' },
    });

    if (error) {
      console.error('[GET /api/hackathons/:id/files]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    const files = await Promise.all(
      (data || [])
        .filter((item) => item.name && !item.name.startsWith('.'))
        .map(async (item) => {
          const path = `${prefix}/${item.name}`;
          const { data: signed, error: signedError } = await supabase.storage
            .from(FILES_BUCKET)
            .createSignedUrl(path, 60 * 30);
          if (signedError) throw signedError;
          const originalName = item.name.replace(
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i,
            ''
          );
          return {
            path,
            name: originalName.replace(/_/g, ' '),
            size: item.metadata?.size || 0,
            type: item.metadata?.mimetype || '',
            url: signed.signedUrl,
            createdAt: item.created_at,
          };
        })
    );

    return json({ files });
  } catch (err) {
    console.error('[GET /api/hackathons/:id/files]', err);
    return errorJson(err?.message || 'Failed to list files.', 500);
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
    const action = body?.action || 'upload-url';

    if (action === 'record') {
      const fileName = String(body?.name || '').trim();
      if (!fileName) return errorJson('File name is required.', 400);
      await logActivity(supabase, {
        hackathonId,
        user,
        action: 'file.uploaded',
        summary: `Uploaded "${fileName}"`,
        metadata: {
          folderId: body?.folderId || '',
          size: Number(body?.size || 0),
          type: String(body?.type || ''),
        },
      });
      return json({ recorded: true }, 201);
    }

    const folderId = String(body?.folderId || '').trim();
    const filename = String(body?.filename || '').trim();
    if (!folderId || !filename) {
      return errorJson('folderId and filename are required.', 400);
    }

    const { data: folder, error: folderErr } = await supabase
      .from('hackathon_folders')
      .select('id')
      .eq('hackathon_id', hackathonId)
      .eq('id', folderId)
      .maybeSingle();

    if (folderErr) {
      return errorJson(folderErr.message, mapSupabaseError(folderErr));
    }
    if (!folder) {
      return errorJson('Folder not found in this workspace.', 404);
    }

    const path = `${hackathonId}/${folderId}/${crypto.randomUUID()}-${safeFilename(filename)}`;
    const { data: signedUpload, error } = await supabase.storage
      .from(FILES_BUCKET)
      .createSignedUploadUrl(path);

    if (error) {
      console.error('[POST /api/hackathons/:id/files] signed upload url failed:', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    return json(
      {
        path,
        token: signedUpload.token,
        signedUrl: signedUpload.signedUrl,
      },
      201
    );
  } catch (err) {
    console.error('[POST /api/hackathons/:id/files]', err);
    return errorJson(err?.message || 'Failed to prepare file upload.', 500);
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
    const filePath = String(url.searchParams.get('path') || body?.path || '').trim();
    if (!filePath || !filePath.startsWith(`${hackathonId}/`) || filePath.includes('..')) {
      return errorJson('Invalid file path for this workspace.', 400);
    }

    const { error } = await supabase.storage.from(FILES_BUCKET).remove([filePath]);
    if (error) {
      console.error('[DELETE /api/hackathons/:id/files]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    const displayName = filePath
      .split('/')
      .pop()
      ?.replace(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i,
        ''
      )
      .replace(/_/g, ' ');

    await logActivity(supabase, {
      hackathonId,
      user,
      action: 'file.deleted',
      summary: `Removed file "${displayName || 'file'}"`,
    });

    return json({ deleted: true, path: filePath });
  } catch (err) {
    console.error('[DELETE /api/hackathons/:id/files]', err);
    return errorJson(err?.message || 'Failed to delete file.', 500);
  }
}
