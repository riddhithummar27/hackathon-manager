import { logActivity } from '../../_lib/activity.js';
import {
  errorJson,
  getHackathonId,
  getUserDisplayName,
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
      .from('hackathon_notes')
      .select(
        'id,hackathon_id,author_id,author_name,author_email,updated_by_name,updated_by_email,content,created_at,updated_at'
      )
      .eq('hackathon_id', hackathonId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[GET /api/hackathons/:id/notes]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    const notes = data || [];
    if (!notes.length) {
      const { data: ws } = await supabase
        .from('hackathons')
        .select('id,user_id,notes,created_at,updated_at')
        .eq('id', hackathonId)
        .maybeSingle();

      if (ws?.notes?.trim()) {
        const fallbackName =
          ws.user_id === user.id ? getUserDisplayName(user) : 'Workspace Owner';
        const { data: migrated } = await supabase
          .from('hackathon_notes')
          .insert({
            hackathon_id: hackathonId,
            author_id: user.id,
            author_name: fallbackName,
            author_email: ws.user_id === user.id ? (user.email || '').toLowerCase() : '',
            content: ws.notes,
          })
          .select(
            'id,hackathon_id,author_id,author_name,author_email,updated_by_name,updated_by_email,content,created_at,updated_at'
          )
          .single();

        if (migrated) {
          return json({ notes: [migrated] });
        }
      }
    }

    return json({ notes });
  } catch (err) {
    console.error('[GET /api/hackathons/:id/notes]', err);
    return errorJson(err?.message || 'Failed to load notes.', 500);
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
    const content = String(body?.content || '').trimEnd();
    if (!content.trim()) {
      return errorJson('Note content cannot be empty.', 400);
    }
    if (content.length > 20000) {
      return errorJson('Note must be 20,000 characters or fewer.', 400);
    }

    const authorName = String(body?.authorName || '').trim() || getUserDisplayName(user);
    const authorEmail = (user.email || '').toLowerCase();

    const { data, error } = await supabase
      .from('hackathon_notes')
      .insert({
        hackathon_id: hackathonId,
        author_id: user.id,
        author_name: authorName,
        author_email: authorEmail,
        content,
      })
      .select(
        'id,hackathon_id,author_id,author_name,author_email,updated_by_name,updated_by_email,content,created_at,updated_at'
      )
      .single();

    if (error) {
      console.error('[POST /api/hackathons/:id/notes]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    await logActivity(supabase, {
      hackathonId,
      user,
      action: 'note.created',
      summary: `${authorName} wrote a note`,
    });

    return json({ note: data }, 201);
  } catch (err) {
    console.error('[POST /api/hackathons/:id/notes]', err);
    return errorJson(err?.message || 'Failed to save note.', 500);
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
    const noteId = String(body?.noteId || '').trim();
    const content = String(body?.content || '').trimEnd();

    if (!noteId) return errorJson('noteId is required.', 400);
    if (!content.trim()) return errorJson('Note content cannot be empty.', 400);
    if (content.length > 20000) {
      return errorJson('Note must be 20,000 characters or fewer.', 400);
    }

    const editorName = String(body?.editorName || '').trim() || getUserDisplayName(user);
    const editorEmail = (user.email || '').toLowerCase();

    const { data, error } = await supabase
      .from('hackathon_notes')
      .update({
        content,
        updated_by_name: editorName,
        updated_by_email: editorEmail,
      })
      .eq('hackathon_id', hackathonId)
      .eq('id', noteId)
      .select(
        'id,hackathon_id,author_id,author_name,author_email,updated_by_name,updated_by_email,content,created_at,updated_at'
      )
      .single();

    if (error) {
      console.error('[PATCH /api/hackathons/:id/notes]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    await logActivity(supabase, {
      hackathonId,
      user,
      action: 'note.updated',
      summary: `${editorName} edited a note`,
    });

    return json({ note: data });
  } catch (err) {
    console.error('[PATCH /api/hackathons/:id/notes]', err);
    return errorJson(err?.message || 'Failed to update note.', 500);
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
    const noteId = String(url.searchParams.get('noteId') || body?.noteId || '').trim();
    if (!noteId) return errorJson('noteId is required.', 400);

    const { error } = await supabase
      .from('hackathon_notes')
      .delete()
      .eq('hackathon_id', hackathonId)
      .eq('id', noteId);

    if (error) {
      console.error('[DELETE /api/hackathons/:id/notes]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    const { count } = await supabase
      .from('hackathon_notes')
      .select('id', { count: 'exact', head: true })
      .eq('hackathon_id', hackathonId);

    if (count === 0) {
      await supabase.from('hackathons').update({ notes: '' }).eq('id', hackathonId);
    }

    const actorName = getUserDisplayName(user);
    await logActivity(supabase, {
      hackathonId,
      user,
      action: 'note.deleted',
      summary: `${actorName} deleted a note`,
    });

    return json({ deleted: true, noteId });
  } catch (err) {
    console.error('[DELETE /api/hackathons/:id/notes]', err);
    return errorJson(err?.message || 'Failed to delete note.', 500);
  }
}
