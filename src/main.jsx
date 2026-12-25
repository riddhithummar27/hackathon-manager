import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { File, FileText, Folder, FolderPlus, Image, LogOut, Mail, Plus, Trash2, Upload, Users, X } from 'lucide-react';
import { supabase } from './lib/supabase';
import {
  createFolder,
  createHackathon,
  deleteHackathon,
  deleteWorkspaceFile,
  getCollaborators,
  getFolders,
  getHackathons,
  getWorkspaceFiles,
  inviteCollaborator,
  removeCollaborator,
  updateHackathon,
  uploadWorkspaceFile,
} from './lib/api';
import AuthPage from './pages/AuthPage';
import './style.css';
import './simple.css';

function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [workspaces, setWorkspaces] = useState([]);
  const [activeId, setActiveId] = useState('');
  const [folders, setFolders] = useState([]);
  const [folderId, setFolderId] = useState('');
  const [files, setFiles] = useState([]);
  const [members, setMembers] = useState([]);
  const [newName, setNewName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('editor');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [teamOpen, setTeamOpen] = useState(false);
  const notesTimer = useRef(null);
  const current = workspaces.find((item) => item.id === activeId) || workspaces[0];
  const isOwner = current?.user_id === session?.user?.id;
  const canEdit = isOwner || members.some((member) => member.email === session?.user?.email?.toLowerCase() && member.role === 'editor');

  useEffect(() => {
    let mounted = true;
    if (!supabase) { setAuthReady(true); return undefined; }
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) { setSession(data.session); setAuthReady(true); }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') setRecoveryMode(true);
      if (event === 'SIGNED_OUT') setRecoveryMode(false);
      setSession(nextSession);
      setAuthReady(true);
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!authReady || !supabase) return;
    const path = window.location.pathname.toLowerCase();
    const isAuth = path === '/auth' || path === '/login' || path === '/signup';
    const hasAuthCallback =
      window.location.hash.includes('access_token') ||
      window.location.search.includes('code=') ||
      window.location.search.includes('error=') ||
      window.location.hash.includes('error=');

    if (session && !recoveryMode && (isAuth || hasAuthCallback)) {
      window.history.replaceState({}, '', '/');
    } else if ((!session || recoveryMode) && !isAuth && !hasAuthCallback) {
      window.history.replaceState({}, '', '/auth');
    }
  }, [authReady, session, recoveryMode]);

  useEffect(() => {
    if (!session?.user) { setWorkspaces([]); setActiveId(''); return; }
    let alive = true;
    getHackathons().then((rows) => {
      if (!alive) return;
      setWorkspaces(rows);
      setActiveId((old) => rows.some((item) => item.id === old) ? old : rows[0]?.id || '');
    }).catch((e) => setError(`Could not load your workspace: ${e.message}`));
    return () => { alive = false; };
  }, [session]);

  useEffect(() => {
    if (!current?.id) { setFolders([]); setMembers([]); setFolderId(''); return; }
    let alive = true;
    Promise.all([getFolders(current.id), getCollaborators(current.id)]).then(([nextFolders, nextMembers]) => {
      if (!alive) return;
      setFolders(nextFolders);
      setMembers(nextMembers);
      setFolderId((old) => nextFolders.some((folder) => folder.id === old) ? old : nextFolders[0]?.id || '');
    }).catch((e) => setError(`Could not load folders or teammates: ${e.message}`));
    return () => { alive = false; };
  }, [current?.id]);

  useEffect(() => {
    if (!current?.id || !folderId) { setFiles([]); return; }
    let alive = true;
    getWorkspaceFiles(current.id, folderId).then((items) => { if (alive) setFiles(items); })
      .catch((e) => setError(`Could not load files: ${e.message}`));
    return () => { alive = false; };
  }, [current?.id, folderId]);

  function changeNotes(value) {
    setWorkspaces((rows) => rows.map((item) => item.id === current.id ? { ...item, notes: value } : item));
    clearTimeout(notesTimer.current);
    notesTimer.current = setTimeout(() => {
      updateHackathon(current.id, { notes: value }).catch((e) => setError(`Notes could not be saved: ${e.message}`));
    }, 500);
  }

  async function addWorkspace() {
    const name = window.prompt('Name this hackathon');
    if (!name?.trim() || !session?.user) return;
    setError('');
    try {
      const item = await createHackathon({ id: crypto.randomUUID(), name: name.trim(), notes: '', links: [] }, session.user.id);
      setWorkspaces((rows) => [item, ...rows]);
      setActiveId(item.id);
      setMessage('Workspace created');
    } catch (e) { setError(e.message); }
  }

  async function addFolder(event) {
    event.preventDefault();
    if (!newName.trim() || !current) return;
    try {
      const folder = await createFolder(current.id, newName, session.user.id);
      setFolders((rows) => [...rows, folder].sort((a, b) => a.name.localeCompare(b.name)));
      setFolderId(folder.id);
      setNewName('');
      setMessage('Folder added');
    } catch (e) { setError(e.message); }
  }

  async function upload(event) {
    const selected = [...(event.target.files || [])];
    event.target.value = '';
    if (!current || !folderId || !selected.length) return;
    setLoading(true);
    try {
      for (const file of selected) await uploadWorkspaceFile(current.id, folderId, file);
      setFiles(await getWorkspaceFiles(current.id, folderId));
      setMessage(selected.length === 1 ? 'File uploaded' : `${selected.length} files uploaded`);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }

  async function removeFile(file) {
    if (!window.confirm(`Remove “${file.name}”?`)) return;
    try { await deleteWorkspaceFile(file.path); setFiles((rows) => rows.filter((item) => item.path !== file.path)); }
    catch (e) { setError(e.message); }
  }

  async function sendInvite(event) {
    event.preventDefault();
    if (!current || !inviteEmail.trim()) return;
    try {
      const email = await inviteCollaborator(current.id, inviteEmail, inviteRole, session.user.id);
      setMembers((rows) => [...rows, { email, role: inviteRole }]);
      setInviteEmail('');
      setMessage(`Invite sent to ${email}`);
    } catch (e) { setError(e.message); }
  }

  async function revoke(email) {
    try { await removeCollaborator(current.id, email); setMembers((rows) => rows.filter((member) => member.email !== email)); }
    catch (e) { setError(e.message); }
  }

  async function removeWorkspace() {
    if (!current || !window.confirm(`Delete “${current.name}” and its stored files?`)) return;
    try {
      await deleteHackathon(current.id);
      const next = workspaces.filter((item) => item.id !== current.id);
      setWorkspaces(next);
      setActiveId(next[0]?.id || '');
    } catch (e) { setError(e.message); }
  }

  if (!authReady) return <div className="simple-loading">Loading Hackbase…</div>;
  if (!supabase) return <main className="simple-auth"><h1>Supabase setup needed</h1><p>Add your project URL and publishable key to <code>.env.local</code>, then restart the app.</p></main>;
  if (!session || recoveryMode) return <AuthPage initialMode={recoveryMode ? 'recovery' : 'signin'} onRecoveryDone={() => setRecoveryMode(false)} />;

  const userName =
    session.user.user_metadata?.full_name ||
    session.user.user_metadata?.name ||
    session.user.user_metadata?.user_name ||
    session.user.email;
  return (
    <main className="simple-app">
      <header className="simple-topbar">
        <a className="simple-brand" href="/" aria-label="Hackbase home"><span className="brand-icon">H</span><span>hackbase</span></a>
        <div className="top-actions"><span className="user-email">{session.user.email || userName}</span><button className="quiet-button" onClick={() => supabase.auth.signOut()}><LogOut size={16} /> Sign out</button></div>
      </header>

      <div className="simple-layout">
        <aside className="simple-sidebar">
          <div className="side-heading"><h2>Hackathons</h2><button className="icon-button" title="Add hackathon" onClick={addWorkspace}><Plus size={18} /></button></div>
          <button className="add-workspace" onClick={addWorkspace}><Plus size={16} /> New hackathon</button>
          <nav className="workspace-list" aria-label="Your hackathons">
            {workspaces.map((item) => <button key={item.id} className={`workspace-item ${current?.id === item.id ? 'selected' : ''}`} onClick={() => setActiveId(item.id)}><span className="workspace-dot" />{item.name}</button>)}
          </nav>
          {!workspaces.length && <p className="empty-sidebar">Create a hackathon to start a workspace.</p>}
          {current && <button className="team-link" onClick={() => setTeamOpen(true)}><Users size={16} /> Team & access <span>{members.length}</span></button>}
        </aside>

        <section className="simple-content">
          {!current ? (
            <div className="welcome-card"><span className="small-kicker">YOUR WORKSPACE</span><h1>Keep your hackathon work together.</h1><p>Create a workspace for notes, folders, pitch decks, and your teammates.</p><button className="main-button" onClick={addWorkspace}><Plus size={17} /> Create a hackathon</button></div>
          ) : (
            <>
              <div className="workspace-header"><div><span className="small-kicker">HACKATHON WORKSPACE</span><input className="workspace-title" aria-label="Hackathon name" value={current.name} disabled={!canEdit} onChange={(e) => setWorkspaces((rows) => rows.map((item) => item.id === current.id ? { ...item, name: e.target.value } : item))} onBlur={(e) => updateHackathon(current.id, { name: e.target.value }).catch((err) => setError(err.message))} /><p>Write anything and keep every project file in one place.</p></div><div className="header-buttons"><button className="quiet-button" onClick={() => setTeamOpen(true)}><Users size={16} /> Team</button>{isOwner && <button className="icon-button danger-icon" title="Delete hackathon" onClick={removeWorkspace}><Trash2 size={17} /></button>}</div></div>
              <div className="content-grid">
                <section className="notes-panel"><div className="panel-heading"><div><span className="small-kicker">WORKSPACE NOTES</span><h2>Write anything</h2></div><span className="save-label">Autosaves</span></div><textarea aria-label="Hackathon notes" placeholder="Ideas, tasks, links to remember, meeting notes…" value={current.notes || ''} disabled={!canEdit} onChange={(e) => changeNotes(e.target.value)} /></section>
                <section className="files-panel"><div className="panel-heading"><div><span className="small-kicker">FILES & FOLDERS</span><h2>{folders.find((folder) => folder.id === folderId)?.name || 'Your files'}</h2></div>{canEdit && <label className={`main-button upload-trigger ${loading ? 'disabled' : ''}`}><Upload size={16} />{loading ? 'Uploading…' : 'Upload'}<input type="file" multiple disabled={loading || !folderId} onChange={upload} /></label>}</div>
                  <div className="folder-bar">{folders.map((folder) => <button key={folder.id} className={`folder-chip ${folderId === folder.id ? 'active' : ''}`} onClick={() => setFolderId(folder.id)}><Folder size={15} />{folder.name}</button>)}{canEdit && <form className="new-folder-form" onSubmit={addFolder}><input aria-label="New folder name" placeholder="New folder name" value={newName} onChange={(e) => setNewName(e.target.value)} /><button title="Add folder" disabled={!newName.trim()}><FolderPlus size={16} /></button></form>}</div>
                  <div className="file-list">{files.map((file) => { const photo = file.type.startsWith('image/'); return <article className="file-row" key={file.path}>{photo ? <img className="file-thumb" src={file.url} alt="" /> : <span className="file-icon">{file.type.startsWith('text/') ? <FileText size={18} /> : <File size={18} />}</span>}<div className="file-info"><a href={file.url} target="_blank" rel="noreferrer">{file.name}</a><small>{file.size ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : 'File'}</small></div><a className="quiet-button open-file" href={file.url} target="_blank" rel="noreferrer">Open</a>{canEdit && <button className="icon-button danger-icon" title={`Remove ${file.name}`} onClick={() => removeFile(file)}><X size={16} /></button>}</article>; })}{!files.length && <div className="empty-files"><Folder size={22} /><p>This folder is empty.</p><span>Upload documents, presentations, text, photos, or other project files.</span></div>}</div>
                </section>
              </div>
            </>
          )}
          {(message || error) && <div className={`status-message ${error ? 'is-error' : ''}`}>{error || message}<button aria-label="Dismiss" onClick={() => { setError(''); setMessage(''); }}><X size={15} /></button></div>}
        </section>
      </div>

      {teamOpen && current && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setTeamOpen(false); }}><section className="team-dialog" role="dialog" aria-modal="true" aria-labelledby="team-heading"><div className="dialog-head"><div><span className="small-kicker">SHARED WORKSPACE</span><h2 id="team-heading">Team access</h2></div><button className="icon-button" onClick={() => setTeamOpen(false)} aria-label="Close"><X size={19} /></button></div><div className="member-list"><div className="member-row"><span className="member-avatar">{(current.name || 'H').slice(0, 1).toUpperCase()}</span><div><b>Workspace owner</b><small>{isOwner ? 'You' : current.user_id}</small></div><span className="role-pill">Owner</span></div>{members.map((member) => <div className="member-row" key={member.email}><span className="member-avatar"><Mail size={16} /></span><div><b>{member.email}</b><small>{member.role === 'editor' ? 'Can edit and upload' : 'Can view and download'}</small></div><span className="role-pill">{member.role}</span>{isOwner && <button className="icon-button danger-icon" title="Remove access" onClick={() => revoke(member.email)}><X size={16} /></button>}</div>)}{!members.length && <p className="no-members">No teammates yet.</p>}</div>{isOwner && <form className="invite-form" onSubmit={sendInvite}><label>Email address<input type="email" required placeholder="teammate@example.com" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} /></label><label>Access<select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}><option value="editor">Can edit and upload</option><option value="viewer">Can view and download</option></select></label><button className="main-button"><Mail size={16} /> Send invitation</button></form>}</section></div>}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
