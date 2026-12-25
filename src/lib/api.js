import { supabase } from './supabase';

const FILES_BUCKET = 'hackathon-files';

export async function getHackathons() {
  const { data, error } = await supabase
    .from('hackathons')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createHackathon(values, userId) {
  const { data, error } = await supabase
    .from('hackathons')
    .insert({ ...values, user_id: userId })
    .select()
    .single();
  if (error) throw error;
  const { error: folderError } = await supabase.from('hackathon_folders').insert({
    hackathon_id: data.id,
    name: 'General',
    created_by: userId,
  });
  if (folderError) {
    await supabase.from('hackathons').delete().eq('id', data.id);
    throw folderError;
  }
  return data;
}

export async function updateHackathon(id, patch) {
  const { data, error } = await supabase
    .from('hackathons')
    .update(patch)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteHackathon(id) {
  const folders = await getFolders(id);
  for (const folder of folders) {
    const prefix = `${id}/${folder.id}`;
    const { data, error: listError } = await supabase.storage
      .from(FILES_BUCKET)
      .list(prefix, { limit: 1000 });
    if (listError) throw listError;
    const paths = (data || [])
      .filter((item) => item.name && !item.name.startsWith('.'))
      .map((item) => `${prefix}/${item.name}`);
    if (paths.length) {
      const { error: removeError } = await supabase.storage.from(FILES_BUCKET).remove(paths);
      if (removeError) throw removeError;
    }
  }
  const { error } = await supabase.from('hackathons').delete().eq('id', id);
  if (error) throw error;
}

export async function getFolders(hackathonId) {
  const { data, error } = await supabase
    .from('hackathon_folders')
    .select('id,name,created_at')
    .eq('hackathon_id', hackathonId)
    .order('name');
  if (error) throw error;
  return data || [];
}

export async function createFolder(hackathonId, name, userId) {
  const { data, error } = await supabase
    .from('hackathon_folders')
    .insert({ hackathon_id: hackathonId, name: name.trim(), created_by: userId })
    .select('id,name,created_at')
    .single();
  if (error) throw error;
  return data;
}

function safeFilename(name) {
  return name.replace(/[\\/\\?#%:*|"<>]/g, '_').replace(/\s+/g, '_');
}

export async function uploadWorkspaceFile(hackathonId, folderId, file) {
  const path = `${hackathonId}/${folderId}/${crypto.randomUUID()}-${safeFilename(file.name)}`;
  const { error } = await supabase.storage.from(FILES_BUCKET).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type || 'application/octet-stream',
  });
  if (error) throw error;
  return { path, name: file.name, size: file.size, type: file.type || '' };
}

export async function getWorkspaceFiles(hackathonId, folderId) {
  const prefix = `${hackathonId}/${folderId}`;
  const { data, error } = await supabase.storage.from(FILES_BUCKET).list(prefix, {
    limit: 200,
    sortBy: { column: 'created_at', order: 'desc' },
  });
  if (error) throw error;
  return Promise.all(
    (data || [])
      .filter((item) => item.name && !item.name.startsWith('.'))
      .map(async (item) => {
        const path = `${prefix}/${item.name}`;
        const { data: signed, error: signedError } = await supabase.storage
          .from(FILES_BUCKET)
          .createSignedUrl(path, 60 * 30);
        if (signedError) throw signedError;
        const originalName = item.name.replace(/^[0-9a-f-]+-/i, '');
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
}

export async function deleteWorkspaceFile(path) {
  const { error } = await supabase.storage.from(FILES_BUCKET).remove([path]);
  if (error) throw error;
}

export async function getCollaborators(hackathonId) {
  const { data, error } = await supabase
    .from('hackathon_members')
    .select('email,role,created_at')
    .eq('hackathon_id', hackathonId)
    .order('created_at');
  if (error) throw error;
  return data || [];
}

export async function inviteCollaborator(hackathonId, email, role, userId) {
  const invitedEmail = email.trim().toLowerCase();
  const { error } = await supabase.from('hackathon_members').insert({
    hackathon_id: hackathonId,
    email: invitedEmail,
    role,
    invited_by: userId,
  });
  if (error) throw error;

  const { error: mailError } = await supabase.auth.signInWithOtp({
    email: invitedEmail,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: `${window.location.origin}/auth`,
    },
  });
  if (mailError) {
    await supabase
      .from('hackathon_members')
      .delete()
      .eq('hackathon_id', hackathonId)
      .eq('email', invitedEmail);
    throw mailError;
  }
  return invitedEmail;
}

export async function removeCollaborator(hackathonId, email) {
  const { error } = await supabase
    .from('hackathon_members')
    .delete()
    .eq('hackathon_id', hackathonId)
    .eq('email', email);
  if (error) throw error;
}
