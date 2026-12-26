import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity,
  File,
  FileText,
  Folder,
  FolderPlus,
  LogOut,
  Mail,
  Plus,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { supabase } from './lib/supabase';
import {
  createFolder,
  createHackathon,
  deleteFolder,
  deleteHackathon,
  deleteWorkspaceFile,
  getCollaborators,
  getFolders,
  getHackathons,
  getWorkspaceActivity,
  getWorkspaceFiles,
  inviteCollaborator,
  removeCollaborator,
  updateCollaboratorRole,
  updateHackathon,
  uploadWorkspaceFile,
} from './lib/api';
import AuthPage from './pages/AuthPage';
import './style.css';
import './simple.css';

function formatTime(value) {
  if (!value) return '';
  return new Date(value).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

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
  const [activity, setActivity] = useState([]);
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
  const canEdit =
    isOwner ||
    current?.access_role === 'editor' ||
    members.some(
      (member) =>
        member.email === session?.user?.email?.toLowerCase() && member.role === 'editor'
    );

  useEffect(() => {
    let mounted = true;
    if (!supabase) {
      setAuthReady(true);
      return undefined;
    }
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        setSession(data.session);
        setAuthReady(true);
      }
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') setRecoveryMode(true);
      if (event === 'SIGNED_OUT') setRecoveryMode(false);
      setSession(nextSession);
      setAuthReady(true);
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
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
    if (!session?.user) {
      setWorkspaces([]);
      setActiveId('');
      return;
    }
    let alive = true;
    getHackathons()
      .then((rows) => {
        if (!alive) return;
        setWorkspaces(rows);
        setActiveId((old) => (rows.some((item) => item.id === old) ? old : rows[0]?.id || ''));
      })
      .catch((e) => setError(`Could not load your workspace: ${e.message}`));
    return () => {
      alive = false;
    };
  }, [session]);

  async function refreshActivity(hackathonId) {
    if (!hackathonId) return;
    try {
      const items = await getWorkspaceActivity(hackathonId);
      setActivity(items);
    } catch {
      // Activity feed is non-critical
    }
  }

  useEffect(() => {
    if (!current?.id) {
      setFolders([]);
      setMembers([]);
      setActivity([]);
      setFolderId('');
      return;
    }
    let alive = true;
    Promise.all([
      getFolders(current.id),
      getCollaborators(current.id),
      getWorkspaceActivity(current.id).catch(() => []),
    ])
      .then(([nextFolders, nextMembers, nextActivity]) => {
        if (!alive) return;
        setFolders(nextFolders);
        setMembers(nextMembers);
        setActivity(nextActivity);
        setFolderId((old) =>
          nextFolders.some((folder) => folder.id === old) ? old : nextFolders[0]?.id || ''
        );
      })
      .catch((e) => setError(`Could not load folders or teammates: ${e.message}`));
    return () => {
      alive = false;
    };
  }, [current?.id]);

  useEffect(() => {
    if (!current?.id || !folderId) {
      setFiles([]);
      return;
    }
    let alive = true;
    getWorkspaceFiles(current.id, folderId)
      .then((items) => {
        if (alive) setFiles(items);
      })
      .catch((e) => setError(`Could not load files: ${e.message}`));
    return () => {
      alive = false;
    };
  }, [current?.id, folderId]);

  function changeNotes(value) {
    setWorkspaces((rows) =>
      rows.map((item) => (item.id === current.id ? { ...item, notes: value } : item))
    );
    clearTimeout(notesTimer.current);
    notesTimer.current = setTimeout(() => {
      updateHackathon(current.id, { notes: value })
        .then(() => refreshActivity(current.id))
        .catch((e) => setError(`Notes could not be saved: ${e.message}`));
    }, 500);
  }

  async function addWorkspace() {
    const name = window.prompt('Name this hackathon');
    if (!name?.trim() || !session?.user) return;
    setError('');
    try {
      const item = await createHackathon({
        id: crypto.randomUUID(),
        name: name.trim(),
        notes: '',
        links: [],
      });
      setWorkspaces((rows) => [item, ...rows]);
      setActiveId(item.id);
      setMessage('Workspace created');
    } catch (e) {
      setError(e.message);
    }
  }

  async function addFolder(event) {
    event.preventDefault();
    if (!newName.trim() || !current) return;
    setError('');
    try {
      const folder = await createFolder(current.id, newName);
      setFolders((rows) => [...rows, folder].sort((a, b) => a.name.localeCompare(b.name)));
      setFolderId(folder.id);
      setNewName('');
      setMessage('Folder added');
      refreshActivity(current.id);
    } catch (e) {
      setError(e.message);
    }
  }

  async function removeFolder(folder) {
    if (!current || folders.length <= 1) return;
    if (!window.confirm(`Delete folder “${folder.name}” and all files inside it?`)) return;
    setError('');
    try {
      await deleteFolder(current.id, folder.id);
      const remaining = folders.filter((f) => f.id !== folder.id);
      setFolders(remaining);
      if (folderId === folder.id) {
        setFolderId(remaining[0]?.id || '');
      }
      setMessage(`Folder "${folder.name}" deleted`);
      refreshActivity(current.id);
    } catch (e) {
      setError(e.message);
    }
  }

  async function upload(event) {
    const selected = [...(event.target.files || [])];
    event.target.value = '';
    if (!current || !folderId || !selected.length) return;
    setError('');
    setLoading(true);
    try {
      for (const file of selected) {
        await uploadWorkspaceFile(current.id, folderId, file);
      }
      setFiles(await getWorkspaceFiles(current.id, folderId));
      setMessage(selected.length === 1 ? 'File uploaded' : `${selected.length} files uploaded`);
      refreshActivity(current.id);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function removeFile(file) {
    if (!current || !window.confirm(`Remove “${file.name}”?`)) return;
    setError('');
    try {
      await deleteWorkspaceFile(current.id, file.path);
      setFiles((rows) => rows.filter((item) => item.path !== file.path));
      refreshActivity(current.id);
    } catch (e) {
      setError(e.message);
    }
  }

  async function sendInvite(event) {
    event.preventDefault();
    if (!current || !inviteEmail.trim()) return;
    setError('');
    try {
      const member = await inviteCollaborator(current.id, inviteEmail, inviteRole);
      setMembers((rows) => [...rows, member]);
      setInviteEmail('');
      setMessage(`Added ${member.email} as ${member.role}`);
      refreshActivity(current.id);
    } catch (e) {
      setError(e.message);
    }
  }

  async function changeRole(email, nextRole) {
    if (!current) return;
    setError('');
    try {
      const updated = await updateCollaboratorRole(current.id, email, nextRole);
      setMembers((rows) =>
        rows.map((member) => (member.email === email ? updated : member))
      );
      setMessage(`Updated ${email} to ${nextRole}`);
      refreshActivity(current.id);
    } catch (e) {
      setError(e.message);
    }
  }

  async function revoke(email) {
    if (!current) return;
    setError('');
    try {
      await removeCollaborator(current.id, email);
      setMembers((rows) => rows.filter((member) => member.email !== email));
      setMessage(`Removed ${email}`);
      refreshActivity(current.id);
    } catch (e) {
      setError(e.message);
    }
  }

  async function removeWorkspace() {
    if (!current || !window.confirm(`Delete “${current.name}” and its stored files?`)) return;
    setError('');
    try {
      await deleteHackathon(current.id);
      const next = workspaces.filter((item) => item.id !== current.id);
      setWorkspaces(next);
      setActiveId(next[0]?.id || '');
    } catch (e) {
      setError(e.message);
    }
  }

  if (!authReady) return <div className="simple-loading">Loading Hackbase…</div>;
  if (!supabase) {
    return (
      <main className="simple-auth">
        <h1>Supabase setup needed</h1>
        <p>
          Add your project URL and publishable key to <code>.env.local</code>, then restart the app.
        </p>
      </main>
    );
  }
  if (!session || recoveryMode) {
    return (
      <AuthPage
        initialMode={recoveryMode ? 'recovery' : 'signin'}
        onRecoveryDone={() => setRecoveryMode(false)}
      />
    );
  }

  const userName =
    session.user.user_metadata?.full_name ||
    session.user.user_metadata?.name ||
    session.user.user_metadata?.user_name ||
    session.user.email;

  return (
    <main className="simple-app">
      <header className="simple-topbar">
        <a className="simple-brand" href="/" aria-label="Hackbase home">
          <span className="brand-icon">H</span>
          <span>hackbase</span>
        </a>
        <div className="top-actions">
          <span className="user-email">{session.user.email || userName}</span>
          <button className="quiet-button" onClick={() => supabase.auth.signOut()}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </header>

      <div className="simple-layout">
        <aside className="simple-sidebar">
          <div className="side-heading">
            <h2>Hackathons</h2>
            <button className="icon-button" title="Add hackathon" onClick={addWorkspace}>
              <Plus size={18} />
            </button>
          </div>
          <button className="add-workspace" onClick={addWorkspace}>
            <Plus size={16} /> New hackathon
          </button>
          <nav className="workspace-list" aria-label="Your hackathons">
            {workspaces.map((item) => (
              <button
                key={item.id}
                className={`workspace-item ${current?.id === item.id ? 'selected' : ''}`}
                onClick={() => setActiveId(item.id)}
              >
                <span className="workspace-dot" />
                {item.name}
              </button>
            ))}
          </nav>
          {!workspaces.length && (
            <p className="empty-sidebar">Create a hackathon to start a workspace.</p>
          )}
          {current && (
            <button className="team-link" onClick={() => setTeamOpen(true)}>
              <Users size={16} /> Team & access <span>{members.length}</span>
            </button>
          )}
        </aside>

        <section className="simple-content">
          {!current ? (
            <div className="welcome-card">
              <span className="small-kicker">YOUR WORKSPACE</span>
              <h1>Keep your hackathon work together.</h1>
              <p>Create a workspace for notes, folders, pitch decks, and your teammates.</p>
              <button className="main-button" onClick={addWorkspace}>
                <Plus size={17} /> Create a hackathon
              </button>
            </div>
          ) : (
            <>
              <div className="workspace-header">
                <div>
                  <span className="small-kicker">HACKATHON WORKSPACE</span>
                  <input
                    className="workspace-title"
                    aria-label="Hackathon name"
                    value={current.name}
                    disabled={!canEdit}
                    onChange={(e) =>
                      setWorkspaces((rows) =>
                        rows.map((item) =>
                          item.id === current.id ? { ...item, name: e.target.value } : item
                        )
                      )
                    }
                    onBlur={(e) =>
                      updateHackathon(current.id, { name: e.target.value })
                        .then(() => refreshActivity(current.id))
                        .catch((err) => setError(err.message))
                    }
                  />
                  <p>Write anything and keep every project file in one place.</p>
                </div>
                <div className="header-buttons">
                  <button className="quiet-button" onClick={() => setTeamOpen(true)}>
                    <Users size={16} /> Team
                  </button>
                  {isOwner && (
                    <button
                      className="icon-button danger-icon"
                      title="Delete hackathon"
                      onClick={removeWorkspace}
                    >
                      <Trash2 size={17} />
                    </button>
                  )}
                </div>
              </div>

              <div className="content-grid">
                <section className="notes-panel">
                  <div className="panel-heading">
                    <div>
                      <span className="small-kicker">WORKSPACE NOTES</span>
                      <h2>Write anything</h2>
                    </div>
                    <span className="save-label">Autosaves</span>
                  </div>
                  <textarea
                    aria-label="Hackathon notes"
                    placeholder="Ideas, tasks, links to remember, meeting notes…"
                    value={current.notes || ''}
                    disabled={!canEdit}
                    onChange={(e) => changeNotes(e.target.value)}
                  />
                </section>

                <section className="files-panel">
                  <div className="panel-heading">
                    <div>
                      <span className="small-kicker">FILES & FOLDERS</span>
                      <h2>
                        {folders.find((folder) => folder.id === folderId)?.name || 'Your files'}
                      </h2>
                    </div>
                    {canEdit && (
                      <label className={`main-button upload-trigger ${loading ? 'disabled' : ''}`}>
                        <Upload size={16} />
                        {loading ? 'Uploading…' : 'Upload'}
                        <input
                          type="file"
                          multiple
                          disabled={loading || !folderId}
                          onChange={upload}
                        />
                      </label>
                    )}
                  </div>

                  <div className="folder-bar">
                    {folders.map((folder) => (
                      <div
                        key={folder.id}
                        className={`folder-chip-wrap ${folderId === folder.id ? 'active' : ''}`}
                      >
                        <button
                          className={`folder-chip ${folderId === folder.id ? 'active' : ''}`}
                          onClick={() => setFolderId(folder.id)}
                        >
                          <Folder size={15} />
                          {folder.name}
                        </button>
                        {canEdit && folders.length > 1 && (
                          <button
                            className="folder-remove"
                            title={`Delete folder ${folder.name}`}
                            aria-label={`Delete folder ${folder.name}`}
                            onClick={() => removeFolder(folder)}
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                    {canEdit && (
                      <form className="new-folder-form" onSubmit={addFolder}>
                        <input
                          aria-label="New folder name"
                          placeholder="New folder name"
                          value={newName}
                          onChange={(e) => setNewName(e.target.value)}
                        />
                        <button title="Add folder" disabled={!newName.trim()}>
                          <FolderPlus size={16} />
                        </button>
                      </form>
                    )}
                  </div>

                  <div className="file-list">
                    {files.map((file) => {
                      const photo = file.type.startsWith('image/');
                      return (
                        <article className="file-row" key={file.path}>
                          {photo ? (
                            <img className="file-thumb" src={file.url} alt="" />
                          ) : (
                            <span className="file-icon">
                              {file.type.startsWith('text/') ? (
                                <FileText size={18} />
                              ) : (
                                <File size={18} />
                              )}
                            </span>
                          )}
                          <div className="file-info">
                            <a href={file.url} target="_blank" rel="noreferrer">
                              {file.name}
                            </a>
                            <small>
                              {file.size ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : 'File'}
                            </small>
                          </div>
                          <a
                            className="quiet-button open-file"
                            href={file.url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Open
                          </a>
                          {canEdit && (
                            <button
                              className="icon-button danger-icon"
                              title={`Remove ${file.name}`}
                              onClick={() => removeFile(file)}
                            >
                              <X size={16} />
                            </button>
                          )}
                        </article>
                      );
                    })}
                    {!files.length && (
                      <div className="empty-files">
                        <Folder size={22} />
                        <p>This folder is empty.</p>
                        <span>
                          Upload documents, presentations, text, photos, or other project files.
                        </span>
                      </div>
                    )}
                  </div>
                </section>

                {activity.length > 0 && (
                  <section className="activity-panel">
                    <div className="panel-heading">
                      <div>
                        <span className="small-kicker">RECENT ACTIVITY</span>
                        <h2>Workspace log</h2>
                      </div>
                      <Activity size={16} className="activity-icon" />
                    </div>
                    <ul className="activity-list">
                      {activity.slice(0, 8).map((entry) => (
                        <li key={entry.id}>
                          <span>{entry.summary}</span>
                          <small>
                            {entry.actor_email || 'Member'} · {formatTime(entry.created_at)}
                          </small>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </>
          )}

          {(message || error) && (
            <div className={`status-message ${error ? 'is-error' : ''}`}>
              {error || message}
              <button
                aria-label="Dismiss"
                onClick={() => {
                  setError('');
                  setMessage('');
                }}
              >
                <X size={15} />
              </button>
            </div>
          )}
        </section>
      </div>

      {teamOpen && current && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setTeamOpen(false);
          }}
        >
          <section className="team-dialog" role="dialog" aria-modal="true" aria-labelledby="team-heading">
            <div className="dialog-head">
              <div>
                <span className="small-kicker">SHARED WORKSPACE</span>
                <h2 id="team-heading">Team access</h2>
              </div>
              <button
                className="icon-button"
                onClick={() => setTeamOpen(false)}
                aria-label="Close"
              >
                <X size={19} />
              </button>
            </div>
            <div className="member-list">
              <div className="member-row">
                <span className="member-avatar">
                  {(current.name || 'H').slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <b>Workspace owner</b>
                  <small>{isOwner ? 'You' : current.user_id}</small>
                </div>
                <span className="role-pill">Owner</span>
              </div>
              {members.map((member) => (
                <div className="member-row" key={member.email}>
                  <span className="member-avatar">
                    <Mail size={16} />
                  </span>
                  <div>
                    <b>{member.email}</b>
                    <small>
                      {member.role === 'editor'
                        ? 'Can edit and upload'
                        : 'Can view and download'}
                    </small>
                  </div>
                  {isOwner ? (
                    <select
                      className="role-select"
                      aria-label={`Role for ${member.email}`}
                      value={member.role}
                      onChange={(e) => changeRole(member.email, e.target.value)}
                    >
                      <option value="editor">editor</option>
                      <option value="viewer">viewer</option>
                    </select>
                  ) : (
                    <span className="role-pill">{member.role}</span>
                  )}
                  {isOwner && (
                    <button
                      className="icon-button danger-icon"
                      title="Remove access"
                      onClick={() => revoke(member.email)}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              ))}
              {!members.length && <p className="no-members">No teammates yet.</p>}
            </div>
            {isOwner && (
              <form className="invite-form" onSubmit={sendInvite}>
                <label>
                  Email address
                  <input
                    type="email"
                    required
                    placeholder="teammate@example.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                  />
                </label>
                <label>
                  Access
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value)}
                  >
                    <option value="editor">Can edit and upload</option>
                    <option value="viewer">Can view and download</option>
                  </select>
                </label>
                <button className="main-button">
                  <Plus size={16} /> Grant access
                </button>
              </form>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
