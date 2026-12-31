import { supabase } from './supabase';

const FILES_BUCKET = 'hackathon-files';

async function getAccessToken() {
  if (!supabase) throw new Error('Supabase client is not configured.');
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const token = data?.session?.access_token;
  if (!token) throw new Error('Your session has expired. Please sign in again.');
  return token;
}

async function apiFetch(path, options = {}) {
  const token = await getAccessToken();
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json')
    ? await response.json()
    : { error: await response.text() };

  if (!response.ok) {
    throw new Error(payload?.error || `Request failed (${response.status})`);
  }
  return payload;
}

export async function getBackendHealth() {
  const res = await fetch('/api/health');
  return res.json();
}

export async function getHackathons() {
  const data = await apiFetch('/api/hackathons');
  return data.hackathons || [];
}

export async function createHackathon(values) {
  const data = await apiFetch('/api/hackathons', {
    method: 'POST',
    body: JSON.stringify(values),
  });
  return data.hackathon;
}

export async function joinHackathonByCode(code) {
  return apiFetch('/api/hackathons/join', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function regenerateJoinCode(id) {
  return updateHackathon(id, { regenerate_join_code: true });
}

export async function updateHackathon(id, patch) {
  const data = await apiFetch(`/api/hackathons/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.hackathon;
}

export async function deleteHackathon(id) {
  return apiFetch(`/api/hackathons/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function getFolders(hackathonId) {
  const data = await apiFetch(`/api/hackathons/${encodeURIComponent(hackathonId)}/folders`);
  return data.folders || [];
}

export async function createFolder(hackathonId, name) {
  const data = await apiFetch(`/api/hackathons/${encodeURIComponent(hackathonId)}/folders`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  return data.folder;
}

export async function deleteFolder(hackathonId, folderId) {
  return apiFetch(
    `/api/hackathons/${encodeURIComponent(hackathonId)}/folders?folderId=${encodeURIComponent(folderId)}`,
    { method: 'DELETE' }
  );
}

export async function uploadWorkspaceFile(hackathonId, folderId, file) {
  const { path, token } = await apiFetch(
    `/api/hackathons/${encodeURIComponent(hackathonId)}/files`,
    {
      method: 'POST',
      body: JSON.stringify({
        action: 'upload-url',
        folderId,
        filename: file.name,
      }),
    }
  );

  const { error } = await supabase.storage
    .from(FILES_BUCKET)
    .uploadToSignedUrl(path, token, file, {
      contentType: file.type || 'application/octet-stream',
    });
  if (error) throw error;

  await apiFetch(`/api/hackathons/${encodeURIComponent(hackathonId)}/files`, {
    method: 'POST',
    body: JSON.stringify({
      action: 'record',
      folderId,
      name: file.name,
      size: file.size,
      type: file.type || '',
    }),
  }).catch(() => {});

  return { path, name: file.name, size: file.size, type: file.type || '' };
}

export async function getWorkspaceFiles(hackathonId, folderId) {
  const data = await apiFetch(
    `/api/hackathons/${encodeURIComponent(hackathonId)}/files?folderId=${encodeURIComponent(folderId)}`
  );
  return data.files || [];
}

export async function deleteWorkspaceFile(hackathonId, path) {
  return apiFetch(`/api/hackathons/${encodeURIComponent(hackathonId)}/files`, {
    method: 'DELETE',
    body: JSON.stringify({ path }),
  });
}

export async function getNotes(hackathonId) {
  const data = await apiFetch(`/api/hackathons/${encodeURIComponent(hackathonId)}/notes`);
  return data.notes || [];
}

export async function createNote(hackathonId, payload) {
  const data = await apiFetch(`/api/hackathons/${encodeURIComponent(hackathonId)}/notes`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.note;
}

export async function updateNote(hackathonId, payload) {
  const data = await apiFetch(`/api/hackathons/${encodeURIComponent(hackathonId)}/notes`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return data.note;
}

export async function deleteNote(hackathonId, noteId) {
  return apiFetch(
    `/api/hackathons/${encodeURIComponent(hackathonId)}/notes?noteId=${encodeURIComponent(noteId)}`,
    { method: 'DELETE' }
  );
}

export async function getCollaborators(hackathonId) {
  const data = await apiFetch(`/api/hackathons/${encodeURIComponent(hackathonId)}/members`);
  return data.members || [];
}

export async function approveCollaborator(hackathonId, email, role = 'editor') {
  const data = await apiFetch(`/api/hackathons/${encodeURIComponent(hackathonId)}/members`, {
    method: 'PATCH',
    body: JSON.stringify({ email, role, status: 'approved' }),
  });
  return data.member;
}

export async function updateCollaboratorRole(hackathonId, email, role) {
  const data = await apiFetch(`/api/hackathons/${encodeURIComponent(hackathonId)}/members`, {
    method: 'PATCH',
    body: JSON.stringify({ email, role }),
  });
  return data.member;
}

export async function removeCollaborator(hackathonId, email) {
  return apiFetch(
    `/api/hackathons/${encodeURIComponent(hackathonId)}/members?email=${encodeURIComponent(email)}`,
    { method: 'DELETE' }
  );
}

export async function getWorkspaceActivity(hackathonId) {
  const data = await apiFetch(`/api/hackathons/${encodeURIComponent(hackathonId)}/activity`);
  return data.activity || [];
}

export async function getTeams() {
  const data = await apiFetch('/api/teams');
  return data.teams || [];
}

export async function getPendingJoinRequests() {
  const data = await apiFetch('/api/teams?sub=requests');
  return data.requests || [];
}

export async function createTeam(payload) {
  return apiFetch('/api/teams', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateTeam(teamId, patch) {
  const data = await apiFetch(`/api/teams/${encodeURIComponent(teamId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.team;
}

export async function regenerateTeamJoinCode(teamId) {
  return updateTeam(teamId, { regenerate_join_code: true });
}

export async function deleteTeam(teamId) {
  return apiFetch(`/api/teams/${encodeURIComponent(teamId)}`, {
    method: 'DELETE',
  });
}

export async function approveTeamMember(teamId, email, role = 'editor') {
  const data = await apiFetch(`/api/teams/${encodeURIComponent(teamId)}?sub=members`, {
    method: 'PATCH',
    body: JSON.stringify({ email, role, status: 'approved' }),
  });
  return data.member;
}

export async function updateTeamMemberRole(teamId, email, role) {
  const data = await apiFetch(`/api/teams/${encodeURIComponent(teamId)}?sub=members`, {
    method: 'PATCH',
    body: JSON.stringify({ email, role }),
  });
  return data.member;
}

export async function removeTeamMember(teamId, email) {
  return apiFetch(
    `/api/teams/${encodeURIComponent(teamId)}?sub=members&email=${encodeURIComponent(email)}`,
    { method: 'DELETE' }
  );
}

export async function addTeamHackathons(teamId, payload) {
  return apiFetch(`/api/teams/${encodeURIComponent(teamId)}?sub=hackathons`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function removeTeamHackathon(teamId, hackathonId) {
  return apiFetch(
    `/api/teams/${encodeURIComponent(teamId)}?sub=hackathons&hackathonId=${encodeURIComponent(hackathonId)}`,
    { method: 'DELETE' }
  );
}
