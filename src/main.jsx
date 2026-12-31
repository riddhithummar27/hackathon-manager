import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Clock3,
  Copy,
  File,
  FileText,
  Folder,
  FolderPlus,
  KeyRound,
  Layers,
  LayoutGrid,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { supabase } from './lib/supabase';
import {
  addTeamHackathons,
  approveCollaborator,
  approveTeamMember,
  createFolder,
  createHackathon,
  createNote,
  createTeam,
  deleteFolder,
  deleteHackathon,
  deleteNote,
  deleteTeam,
  deleteWorkspaceFile,
  getCollaborators,
  getFolders,
  getHackathons,
  getNotes,
  getPendingJoinRequests,
  getTeams,
  getWorkspaceFiles,
  joinHackathonByCode,
  regenerateJoinCode,
  regenerateTeamJoinCode,
  removeCollaborator,
  removeTeamHackathon,
  removeTeamMember,
  updateCollaboratorRole,
  updateHackathon,
  updateNote,
  updateTeam,
  updateTeamMemberRole,
  uploadWorkspaceFile,
} from './lib/api';
import {
  AdminRequestsView,
  CreateTeamModal,
  TeamDetailView,
  TeamsOverviewView,
} from './components/TeamViews';
import AuthPage from './pages/AuthPage';
import './style.css';
import './simple.css';

const CHECKLIST_ITEMS = [
  { key: 'ps_done', label: 'PS Done' },
  { key: 'registration_done', label: 'Registration Done' },
  { key: 'ppt_submitted', label: 'PPT Submitted' },
  { key: 'result_announced', label: 'Result Announced' },
];

const HACKATHON_STATUSES = ['Upcoming', 'Going on', 'Past'];

function getStatusClass(status) {
  if (status === 'Going on') return 'is-going-on';
  if (status === 'Past') return 'is-past';
  return 'is-upcoming';
}

function formatDeadline(dateStr, short = false) {
  if (!dateStr) return '';
  const parsed = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(short ? {} : { year: 'numeric' }),
  });
}

function formatTime(value) {
  if (!value) return '';
  return new Date(value).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatLastEdited(value) {
  if (!value) return 'Just now';
  return new Date(value).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getAuthorTone(name) {
  const tones = ['tone-sage', 'tone-lilac', 'tone-peach', 'tone-sky', 'tone-rose'];
  const text = String(name || 'M').toLowerCase();
  let sum = 0;
  for (let i = 0; i < text.length; i += 1) {
    sum += text.charCodeAt(i);
  }
  return tones[sum % tones.length];
}

function renderLinkedText(content) {
  const parts = String(content || '').split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, idx) => {
    if (/^https?:\/\/[^\s]+$/i.test(part)) {
      return (
        <a key={idx} href={part} target="_blank" rel="noreferrer">
          {part}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function resolveUserName(user) {
  return (
    user?.user_metadata?.full_name?.trim() ||
    user?.user_metadata?.name?.trim() ||
    user?.user_metadata?.user_name?.trim() ||
    user?.email?.split('@')[0] ||
    'Member'
  );
}

function getAppRoute() {
  const path = window.location.pathname;
  const hackMatch = path.match(/^\/hackathons\/([^/]+)\/?$/i);
  if (hackMatch) {
    return { view: 'hackathon', id: decodeURIComponent(hackMatch[1]) };
  }
  const teamMatch = path.match(/^\/teams\/([^/]+)\/?$/i);
  if (teamMatch) {
    return { view: 'team', id: decodeURIComponent(teamMatch[1]) };
  }
  if (/^\/teams\/?$/i.test(path)) {
    return { view: 'teams', id: '' };
  }
  if (/^\/requests\/?$/i.test(path)) {
    return { view: 'requests', id: '' };
  }
  return { view: 'overview', id: '' };
}

function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [workspaces, setWorkspaces] = useState([]);
  const [teams, setTeams] = useState([]);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [requestsRefreshing, setRequestsRefreshing] = useState(false);
  const [workspacesLoaded, setWorkspacesLoaded] = useState(false);
  const [route, setRoute] = useState(getAppRoute);
  const activeId = route.view === 'hackathon' ? route.id : '';
  const activeTeamId = route.view === 'team' ? route.id : '';
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [createTeamOpen, setCreateTeamOpen] = useState(false);
  const [createTeamSaving, setCreateTeamSaving] = useState(false);
  const [folders, setFolders] = useState([]);
  const [folderId, setFolderId] = useState('');
  const [files, setFiles] = useState([]);
  const [members, setMembers] = useState([]);
  const [notes, setNotes] = useState([]);
  const [newName, setNewName] = useState('');

  const [requestRoles, setRequestRoles] = useState({});
  const [joinNotice, setJoinNotice] = useState('');

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [teamOpen, setTeamOpen] = useState(false);

  const [newNoteText, setNewNoteText] = useState('');
  const [editingNoteId, setEditingNoteId] = useState('');
  const [editingNoteText, setEditingNoteText] = useState('');
  const [notesSaving, setNotesSaving] = useState(false);
  const [noteToDelete, setNoteToDelete] = useState(null);
  const [notesDeleteStep, setNotesDeleteStep] = useState(0);
  const [newHackathonOpen, setNewHackathonOpen] = useState(false);
  const [workspaceModalMode, setWorkspaceModalMode] = useState('create');
  const [newHackathonName, setNewHackathonName] = useState('');
  const [newHackathonStatus, setNewHackathonStatus] = useState('Upcoming');
  const [newHackathonDeadline, setNewHackathonDeadline] = useState('');
  const [newHackathonSaving, setNewHackathonSaving] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinCodeSaving, setJoinCodeSaving] = useState(false);
  const [codeRotating, setCodeRotating] = useState(false);

  const fileInputRef = useRef(null);
  const editNoteInputRef = useRef(null);

  const current = activeId ? workspaces.find((item) => item.id === activeId) || null : null;
  const currentTeam = activeTeamId
    ? teams.find((item) => item.id === activeTeamId) || null
    : null;
  const pendingMembers = members.filter((member) => member.status === 'pending');
  const approvedMembers = members.filter((member) => member.status !== 'pending');
  const isOwner = current?.user_id === session?.user?.id;
  const canEdit =
    isOwner ||
    current?.access_role === 'editor' ||
    approvedMembers.some(
      (member) =>
        member.email === session?.user?.email?.toLowerCase() && member.role === 'editor'
    );
  const currentUserName = resolveUserName(session?.user);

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
    const onPopState = () => {
      setRoute(getAppRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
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
      let target = '/';
      if (route.view === 'hackathon' && route.id) {
        target = `/hackathons/${encodeURIComponent(route.id)}`;
      } else if (route.view === 'team' && route.id) {
        target = `/teams/${encodeURIComponent(route.id)}`;
      } else if (route.view === 'teams') {
        target = '/teams';
      } else if (route.view === 'requests') {
        target = '/requests';
      }
      window.history.replaceState({}, '', target);
    } else if ((!session || recoveryMode) && !isAuth && !hasAuthCallback) {
      window.history.replaceState({}, '', '/auth');
    }
  }, [authReady, session, recoveryMode, route.view, route.id]);

  useEffect(() => {
    if (!session?.user) {
      setWorkspaces([]);
      setTeams([]);
      setPendingRequests([]);
      setWorkspacesLoaded(false);
      return;
    }
    let alive = true;
    setWorkspacesLoaded(false);
    Promise.all([
      getHackathons(),
      getTeams().catch(() => []),
      getPendingJoinRequests().catch(() => []),
    ])
      .then(([rows, teamRows, reqRows]) => {
        if (!alive) return;
        setWorkspaces(rows);
        setTeams(teamRows);
        setPendingRequests(reqRows);
        setWorkspacesLoaded(true);
      })
      .catch((e) => {
        if (alive) setWorkspacesLoaded(true);
        setError(`Could not load your workspace: ${e.message}`);
      });
    return () => {
      alive = false;
    };
  }, [session]);

  async function refreshAllData() {
    const [rows, teamRows, reqRows] = await Promise.all([
      getHackathons(),
      getTeams().catch(() => []),
      getPendingJoinRequests().catch(() => []),
    ]);
    setWorkspaces(rows);
    setTeams(teamRows);
    setPendingRequests(reqRows);
  }

  async function refreshRequestsOnly() {
    setRequestsRefreshing(true);
    try {
      const reqRows = await getPendingJoinRequests();
      setPendingRequests(reqRows);
    } catch (e) {
      setError(`Could not load join requests: ${e.message}`);
    } finally {
      setRequestsRefreshing(false);
    }
  }

  function navigateTo(nextRoute, path) {
    setRoute(nextRoute);
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
  }

  function openAllHackathons() {
    navigateTo({ view: 'overview', id: '' }, '/');
  }

  function openHackathon(id) {
    if (!id) {
      openAllHackathons();
      return;
    }
    navigateTo({ view: 'hackathon', id }, `/hackathons/${encodeURIComponent(id)}`);
  }

  function openAllTeams() {
    navigateTo({ view: 'teams', id: '' }, '/teams');
  }

  function openJoinRequests() {
    navigateTo({ view: 'requests', id: '' }, '/requests');
    refreshRequestsOnly();
  }

  function openTeam(id) {
    if (!id) {
      openAllTeams();
      return;
    }
    navigateTo({ view: 'team', id }, `/teams/${encodeURIComponent(id)}`);
  }

  function touchLastEdited(hackathonId) {
    if (!hackathonId) return;
    const now = new Date().toISOString();
    setWorkspaces((rows) =>
      rows.map((item) => (item.id === hackathonId ? { ...item, updated_at: now } : item))
    );
  }

  useEffect(() => {
    setNewNoteText('');
    setEditingNoteId('');
    setEditingNoteText('');
    setNoteToDelete(null);
    setNotesDeleteStep(0);
    setRequestRoles({});

    if (!current?.id) {
      setFolders([]);
      setMembers([]);
      setNotes([]);
      setFolderId('');
      return;
    }
    let alive = true;
    Promise.all([
      getFolders(current.id),
      getCollaborators(current.id),
      getNotes(current.id).catch(() => []),
    ])
      .then(([nextFolders, nextMembers, nextNotes]) => {
        if (!alive) return;
        setFolders(nextFolders);
        setMembers(nextMembers);
        setNotes(nextNotes);
        setFolderId((old) =>
          nextFolders.some((folder) => folder.id === old) ? old : nextFolders[0]?.id || ''
        );
      })
      .catch((e) => setError(`Could not load workspace data: ${e.message}`));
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

  async function editMyDisplayName() {
    if (!session?.user || !supabase) return;
    const next = window.prompt('Your visible display name on notes & invites', currentUserName);
    if (!next?.trim()) return;
    setError('');
    const { data, error: updateErr } = await supabase.auth.updateUser({
      data: { full_name: next.trim() },
    });
    if (updateErr) {
      setError(updateErr.message);
      return;
    }
    if (data?.user) {
      setSession((prev) => (prev ? { ...prev, user: data.user } : prev));
    }
    setMessage(`Display name updated to ${next.trim()}`);
  }

  async function addNoteEntry(e) {
    e.preventDefault();
    if (!current || !canEdit || !newNoteText.trim()) return;
    setError('');
    setNotesSaving(true);
    try {
      const created = await createNote(current.id, {
        content: newNoteText,
        authorName: currentUserName,
      });
      setNotes((prev) => [created, ...prev]);
      setNewNoteText('');
      setMessage(`Saved note by ${created.author_name}`);
      touchLastEdited(current.id);
    } catch (err) {
      setError(`Note could not be saved: ${err.message}`);
    } finally {
      setNotesSaving(false);
    }
  }

  function startEditNote(note) {
    if (!canEdit) return;
    setEditingNoteId(note.id);
    setEditingNoteText(note.content || '');
    requestAnimationFrame(() => {
      const el = editNoteInputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
  }

  async function saveEditedNote(note) {
    if (!current || !canEdit) return;
    if (!editingNoteText.trim()) {
      setError('Note text cannot be empty. Use Delete if you want to remove it.');
      return;
    }
    setError('');
    setNotesSaving(true);
    try {
      const updated = await updateNote(current.id, {
        noteId: note.id,
        content: editingNoteText,
        editorName: currentUserName,
      });
      setNotes((prev) => prev.map((item) => (item.id === note.id ? updated : item)));
      setEditingNoteId('');
      setEditingNoteText('');
      setMessage('Note saved');
      touchLastEdited(current.id);
    } catch (err) {
      setError(`Note could not be saved: ${err.message}`);
    } finally {
      setNotesSaving(false);
    }
  }

  function requestDeleteNote(note) {
    if (!canEdit) return;
    setNoteToDelete(note);
    setNotesDeleteStep(1);
  }

  async function confirmDeleteNote() {
    if (!current || !canEdit || !noteToDelete) return;
    setError('');
    setNotesSaving(true);
    try {
      await deleteNote(current.id, noteToDelete.id);
      setNotes((prev) => prev.filter((item) => item.id !== noteToDelete.id));
      if (editingNoteId === noteToDelete.id) {
        setEditingNoteId('');
        setEditingNoteText('');
      }
      setNoteToDelete(null);
      setNotesDeleteStep(0);
      setMessage('Note deleted');
      touchLastEdited(current.id);
    } catch (err) {
      setError(`Note could not be deleted: ${err.message}`);
    } finally {
      setNotesSaving(false);
    }
  }

  async function toggleMilestone(item) {
    if (!current || !canEdit) return;
    setError('');
    const prevMilestones = {
      ps_done: false,
      registration_done: false,
      ppt_submitted: false,
      result_announced: false,
      ...(current.milestones || {}),
    };
    const nextValue = !prevMilestones[item.key];
    const nextMilestones = { ...prevMilestones, [item.key]: nextValue };

    setWorkspaces((rows) =>
      rows.map((ws) => (ws.id === current.id ? { ...ws, milestones: nextMilestones } : ws))
    );

    try {
      const updated = await updateHackathon(current.id, { milestones: nextMilestones });
      setWorkspaces((rows) =>
        rows.map((ws) => (ws.id === current.id ? { ...ws, ...updated } : ws))
      );
      setMessage(nextValue ? `Marked ${item.label}` : `Unchecked ${item.label}`);
      touchLastEdited(current.id);
    } catch (err) {
      setWorkspaces((rows) =>
        rows.map((ws) => (ws.id === current.id ? { ...ws, milestones: prevMilestones } : ws))
      );
      setError(`Could not update checklist: ${err.message}`);
    }
  }

  function addWorkspace() {
    setWorkspaceModalMode('create');
    setNewHackathonName('');
    setNewHackathonStatus('Upcoming');
    setNewHackathonDeadline('');
    setJoinNotice('');
    setError('');
    setNewHackathonOpen(true);
  }

  function openJoinWorkspace() {
    setWorkspaceModalMode('join');
    setJoinCodeInput('');
    setJoinNotice('');
    setError('');
    setNewHackathonOpen(true);
  }

  async function submitNewWorkspace(e) {
    e.preventDefault();
    if (!newHackathonName.trim() || !session?.user) return;
    setError('');
    setNewHackathonSaving(true);
    try {
      const item = await createHackathon({
        id: crypto.randomUUID(),
        name: newHackathonName.trim(),
        status: newHackathonStatus,
        deadline: newHackathonDeadline || null,
        notes: '',
        links: [],
      });
      setWorkspaces((rows) => [item, ...rows]);
      openHackathon(item.id);
      setNewHackathonOpen(false);
      setMessage(`Workspace created · Code ${item.join_code}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setNewHackathonSaving(false);
    }
  }

  async function updateStatus(nextStatus) {
    if (!current || !canEdit || current.status === nextStatus) return;
    setError('');
    const prevStatus = current.status || 'Upcoming';
    setWorkspaces((rows) =>
      rows.map((ws) => (ws.id === current.id ? { ...ws, status: nextStatus } : ws))
    );
    try {
      const updated = await updateHackathon(current.id, { status: nextStatus });
      setWorkspaces((rows) =>
        rows.map((ws) => (ws.id === current.id ? { ...ws, ...updated } : ws))
      );
      setMessage(`Status set to ${nextStatus}`);
      touchLastEdited(current.id);
    } catch (err) {
      setWorkspaces((rows) =>
        rows.map((ws) => (ws.id === current.id ? { ...ws, status: prevStatus } : ws))
      );
      setError(`Could not update status: ${err.message}`);
    }
  }

  async function submitJoinWorkspace(e) {
    e.preventDefault();
    const cleaned = joinCodeInput.trim();
    if (!cleaned || !session?.user) return;
    setError('');
    setJoinNotice('');
    setJoinCodeSaving(true);
    try {
      const result = await joinHackathonByCode(cleaned);
      if (result.pending || result.status === 'pending') {
        const noticeText = result.alreadyRequested
          ? `Join request already sent for "${result.name}". Waiting for the admin to accept.`
          : `Join request sent for "${result.name}". Access unlocks once the admin accepts your request.`;
        setJoinNotice(noticeText);
        setJoinCodeInput('');
        setMessage(noticeText);
        return;
      }

      if (result.kind === 'team' && result.team) {
        await refreshAllData();
        setNewHackathonOpen(false);
        setJoinCodeInput('');
        openTeam(result.team.id);
        setMessage(`Opened "${result.team.name}"`);
        return;
      }

      const item = result.hackathon;
      if (item) {
        setWorkspaces((rows) => [item, ...rows.filter((ws) => ws.id !== item.id)]);
        openHackathon(item.id);
      }
      setNewHackathonOpen(false);
      setJoinCodeInput('');
      setMessage(
        result.alreadyMember ? `Opened "${item.name}"` : `Joined "${item.name}"`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setJoinCodeSaving(false);
    }
  }

  async function copyJoinCode(code) {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setMessage(`Copied code ${code}`);
    } catch {
      setError(`Copy this hackathon code: ${code}`);
    }
  }

  async function rotateJoinCode() {
    if (!current || !isOwner || codeRotating) return;
    setError('');
    setCodeRotating(true);
    try {
      const updated = await regenerateJoinCode(current.id);
      setWorkspaces((rows) =>
        rows.map((ws) => (ws.id === current.id ? { ...ws, ...updated } : ws))
      );
      setMessage(`New hackathon code: ${updated.join_code}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setCodeRotating(false);
    }
  }

  async function updateDeadline(nextDate) {
    if (!current || !canEdit) return;
    setError('');
    const prevDeadline = current.deadline || null;
    const normalized = nextDate || null;
    setWorkspaces((rows) =>
      rows.map((ws) => (ws.id === current.id ? { ...ws, deadline: normalized } : ws))
    );
    try {
      const updated = await updateHackathon(current.id, { deadline: normalized });
      setWorkspaces((rows) =>
        rows.map((ws) => (ws.id === current.id ? { ...ws, ...updated } : ws))
      );
      setMessage(
        normalized ? `Deadline set to ${formatDeadline(normalized)}` : 'Deadline cleared'
      );
      touchLastEdited(current.id);
    } catch (err) {
      setWorkspaces((rows) =>
        rows.map((ws) => (ws.id === current.id ? { ...ws, deadline: prevDeadline } : ws))
      );
      setError(`Could not update deadline: ${err.message}`);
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
      touchLastEdited(current.id);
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
      touchLastEdited(current.id);
    } catch (e) {
      setError(e.message);
    }
  }

  async function upload(event) {
    const selected = [...(event.target.files || [])];
    event.target.value = '';
    if (!current || !selected.length) return;
    setError('');
    setLoading(true);
    try {
      let targetFolderId = folderId;
      if (!targetFolderId) {
        const created = await createFolder(current.id, 'General');
        setFolders([created]);
        setFolderId(created.id);
        targetFolderId = created.id;
      }
      for (const file of selected) {
        await uploadWorkspaceFile(current.id, targetFolderId, file);
      }
      setFiles(await getWorkspaceFiles(current.id, targetFolderId));
      setMessage(selected.length === 1 ? 'File uploaded' : `${selected.length} files uploaded`);
      touchLastEdited(current.id);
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
      touchLastEdited(current.id);
    } catch (e) {
      setError(e.message);
    }
  }

  async function acceptMember(email, role = 'editor') {
    if (!current || !isOwner) return;
    setError('');
    try {
      const updated = await approveCollaborator(current.id, email, role);
      setMembers((rows) =>
        rows.map((member) => (member.email === email ? updated : member))
      );
      setPendingRequests((rows) =>
        rows.filter((r) => !(r.kind === 'hackathon' && r.targetId === current.id && r.requesterEmail === email))
      );
      setMessage(`Accepted ${updated.name || email} (${updated.role})`);
      touchLastEdited(current.id);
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
      touchLastEdited(current.id);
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
      setPendingRequests((rows) =>
        rows.filter((r) => !(r.kind === 'hackathon' && r.targetId === current.id && r.requesterEmail === email))
      );
      setMessage(`Removed ${email}`);
      touchLastEdited(current.id);
    } catch (e) {
      setError(e.message);
    }
  }

  async function removeWorkspace() {
    if (!current || !window.confirm(`Delete “${current.name}” and its stored files?`)) return;
    setError('');
    try {
      await deleteHackathon(current.id);
      await refreshAllData();
      openAllHackathons();
    } catch (e) {
      setError(e.message);
    }
  }

  function openCreateTeamModal() {
    setError('');
    setCreateTeamOpen(true);
  }

  async function handleCreateTeam(payload) {
    setError('');
    setCreateTeamSaving(true);
    try {
      const result = await createTeam(payload);
      await refreshAllData();
      setCreateTeamOpen(false);
      const created = result.team;
      if (created?.id) openTeam(created.id);
      setMessage(`Created team "${created.name}" · Code ${created.join_code}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreateTeamSaving(false);
    }
  }

  async function handleRotateTeamCode(teamId) {
    setError('');
    try {
      const updated = await regenerateTeamJoinCode(teamId);
      setTeams((rows) => rows.map((t) => (t.id === teamId ? updated : t)));
      setMessage(`New team code: ${updated.join_code}`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRenameTeam(teamId, nextName) {
    setError('');
    try {
      const updated = await updateTeam(teamId, { name: nextName });
      setTeams((rows) => rows.map((t) => (t.id === teamId ? updated : t)));
      setMessage(`Team renamed to "${updated.name}"`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteTeam(team) {
    if (!team || !window.confirm(`Delete team "${team.name}"? (Hackathon workspaces stay intact.)`)) {
      return;
    }
    setError('');
    try {
      await deleteTeam(team.id);
      await refreshAllData();
      openAllTeams();
      setMessage(`Deleted team "${team.name}"`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleApproveTeamMember(teamId, email, role = 'editor') {
    setError('');
    try {
      const updated = await approveTeamMember(teamId, email, role);
      setTeams((rows) =>
        rows.map((t) =>
          t.id === teamId
            ? {
                ...t,
                members: (t.members || []).map((m) => (m.email === email ? updated : m)),
              }
            : t
        )
      );
      setPendingRequests((rows) =>
        rows.filter((r) => !(r.kind === 'team' && r.targetId === teamId && r.requesterEmail === email))
      );
      setMessage(`Accepted ${updated.name || email} (${updated.role})`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleChangeTeamRole(teamId, email, role) {
    setError('');
    try {
      const updated = await updateTeamMemberRole(teamId, email, role);
      setTeams((rows) =>
        rows.map((t) =>
          t.id === teamId
            ? {
                ...t,
                members: (t.members || []).map((m) => (m.email === email ? updated : m)),
              }
            : t
        )
      );
      setMessage(`Updated ${email} role to ${role}`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRemoveTeamMember(teamId, email) {
    setError('');
    try {
      await removeTeamMember(teamId, email);
      setTeams((rows) =>
        rows.map((t) =>
          t.id === teamId
            ? { ...t, members: (t.members || []).filter((m) => m.email !== email) }
            : t
        )
      );
      setPendingRequests((rows) =>
        rows.filter((r) => !(r.kind === 'team' && r.targetId === teamId && r.requesterEmail === email))
      );
      setMessage(`Removed ${email} from team`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function acceptInboxRequest(req, role = 'editor') {
    setError('');
    try {
      if (req.kind === 'team') {
        await approveTeamMember(req.targetId, req.requesterEmail, role);
      } else {
        await approveCollaborator(req.targetId, req.requesterEmail, role);
      }
      await refreshAllData();
      setMessage(`Accepted ${req.requesterName || req.requesterEmail} (${role})`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function declineInboxRequest(req) {
    setError('');
    try {
      if (req.kind === 'team') {
        await removeTeamMember(req.targetId, req.requesterEmail);
      } else {
        await removeCollaborator(req.targetId, req.requesterEmail);
      }
      await refreshAllData();
      setMessage(`Declined request from ${req.requesterName || req.requesterEmail}`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleEnterTeamHackathons(teamId, payload) {
    setError('');
    try {
      const result = await addTeamHackathons(teamId, payload);
      await refreshAllData();
      const count =
        (payload.newHackathons?.length || 0) + (payload.existingHackathonIds?.length || 0);
      setMessage(`Entered ${count} hackathon${count === 1 ? '' : 's'} for ${result.team.name}`);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  }

  async function handleRemoveHackathonFromTeam(teamId, hackathonId) {
    setError('');
    try {
      await removeTeamHackathon(teamId, hackathonId);
      await refreshAllData();
      setMessage('Removed hackathon from team');
    } catch (err) {
      setError(err.message);
    }
  }

  async function copyPlainText(text, customMessage = 'Copied to clipboard') {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setMessage(customMessage);
    } catch {
      setError('Could not access clipboard');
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

  return (
    <main className="simple-app">
      <header className="simple-topbar">
        <a
          className="simple-brand"
          href="/"
          aria-label="Hackbase home"
          onClick={(e) => {
            e.preventDefault();
            openAllHackathons();
          }}
        >
          <span className="brand-icon">H</span>
          <span>hackbase</span>
        </a>
        <div className="top-actions">
          <button
            type="button"
            className="user-pill"
            title="Click to edit your visible name"
            onClick={editMyDisplayName}
          >
            <span className={`author-dot ${getAuthorTone(currentUserName)}`}>
              {currentUserName.slice(0, 1).toUpperCase()}
            </span>
            <span className="user-name">{currentUserName}</span>
            <span className="user-email">({session.user.email})</span>
            <Pencil size={12} />
          </button>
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
          <button
            type="button"
            className="join-workspace-btn"
            onClick={openJoinWorkspace}
          >
            <KeyRound size={15} /> Join with code
          </button>
          <button
            type="button"
            className={`workspace-item all-nav-item ${route.view === 'overview' ? 'selected' : ''}`}
            onClick={openAllHackathons}
          >
            <LayoutGrid size={15} />
            <span className="workspace-item-name">All hackathons</span>
            <span className="nav-badge">{workspaces.length}</span>
          </button>
          <button
            type="button"
            className={`workspace-item requests-nav-item ${
              route.view === 'requests' ? 'selected' : ''
            } ${pendingRequests.length > 0 ? 'has-pending' : ''}`}
            onClick={openJoinRequests}
          >
            <UserCheck size={15} />
            <span className="workspace-item-name">Join requests</span>
            <span className={`nav-badge ${pendingRequests.length > 0 ? 'is-pending' : ''}`}>
              {pendingRequests.length}
            </span>
          </button>
          <nav className="workspace-list" aria-label="Your hackathons">
            {workspaces.map((item) => (
              <button
                key={item.id}
                className={`workspace-item ${current?.id === item.id ? 'selected' : ''}`}
                onClick={() => openHackathon(item.id)}
              >
                <span className="workspace-dot" />
                <span className="workspace-item-name">{item.name}</span>
                {item.deadline && (
                  <span className="workspace-deadline" title={`Deadline: ${formatDeadline(item.deadline)}`}>
                    {formatDeadline(item.deadline, true)}
                  </span>
                )}
              </button>
            ))}
          </nav>
          {!workspaces.length && (
            <p className="empty-sidebar">Create a hackathon to start a workspace.</p>
          )}
          {current && (
            <button className="team-link" onClick={() => setTeamOpen(true)}>
              <Users size={16} /> Team &amp; requests{' '}
              <span>
                {isOwner && pendingMembers.length > 0
                  ? `${pendingMembers.length} pending`
                  : approvedMembers.length}
              </span>
            </button>
          )}

          <div className="side-heading side-heading-teams">
            <h2>Teams</h2>
            <button className="icon-button" title="Create team" onClick={openCreateTeamModal}>
              <UserPlus size={16} />
            </button>
          </div>
          <button
            type="button"
            className="join-workspace-btn"
            onClick={openCreateTeamModal}
          >
            <UserPlus size={15} /> Create team
          </button>
          <button
            type="button"
            className={`workspace-item all-nav-item ${route.view === 'teams' ? 'selected' : ''}`}
            onClick={openAllTeams}
          >
            <Users size={15} />
            <span className="workspace-item-name">All teams</span>
            <span className="nav-badge">{teams.length}</span>
          </button>
          <nav className="workspace-list" aria-label="Your teams">
            {teams.map((t) => (
              <button
                key={t.id}
                className={`workspace-item ${currentTeam?.id === t.id ? 'selected' : ''}`}
                onClick={() => openTeam(t.id)}
              >
                <span className="workspace-dot team-dot" />
                <span className="workspace-item-name">{t.name}</span>
                <span className="nav-badge">{t.hackathons?.length || 0}</span>
              </button>
            ))}
          </nav>
        </aside>

        <section className="simple-content">
          {!workspacesLoaded ? (
            <div className="welcome-card">
              <span className="small-kicker">LOADING WORKSPACES</span>
              <h1>Loading your hackathons…</h1>
            </div>
          ) : route.view === 'requests' ? (
            <AdminRequestsView
              requests={pendingRequests}
              refreshing={requestsRefreshing}
              onRefresh={refreshRequestsOnly}
              onAccept={acceptInboxRequest}
              onDecline={declineInboxRequest}
              onOpenTeam={openTeam}
              onOpenHackathon={openHackathon}
            />
          ) : route.view === 'teams' ? (
            <TeamsOverviewView
              teams={teams}
              onOpenCreateTeam={openCreateTeamModal}
              onOpenJoinCode={openJoinWorkspace}
              onOpenTeam={openTeam}
            />
          ) : route.view === 'team' ? (
            !currentTeam ? (
              <div className="welcome-card">
                <span className="small-kicker">NOT FOUND</span>
                <h1>Team not found.</h1>
                <p>It may have been deleted or you no longer have access to this team.</p>
                <button className="main-button" onClick={openAllTeams}>
                  <ArrowLeft size={16} /> Back to all teams
                </button>
              </div>
            ) : (
              <TeamDetailView
                team={currentTeam}
                session={session}
                currentUserName={currentUserName}
                allHackathons={workspaces}
                onCopyText={copyPlainText}
                onRotateTeamCode={handleRotateTeamCode}
                onBackToTeams={openAllTeams}
                onRenameTeam={handleRenameTeam}
                onDeleteTeam={handleDeleteTeam}
                onApproveMember={handleApproveTeamMember}
                onChangeMemberRole={handleChangeTeamRole}
                onRemoveMember={handleRemoveTeamMember}
                onEnterHackathons={handleEnterTeamHackathons}
                onRemoveHackathonFromTeam={handleRemoveHackathonFromTeam}
                onOpenHackathon={openHackathon}
              />
            )
          ) : activeId && !current ? (
            <div className="welcome-card">
              <span className="small-kicker">NOT FOUND</span>
              <h1>Hackathon not found.</h1>
              <p>It may have been deleted or you no longer have access to this workspace.</p>
              <button className="main-button" onClick={openAllHackathons}>
                <ArrowLeft size={16} /> Back to all hackathons
              </button>
            </div>
          ) : !activeId ? (
            <div className="overview-page">
              <div className="overview-header">
                <div>
                  <span className="small-kicker">YOUR WORKSPACES</span>
                  <h1>
                    All hackathons <span className="overview-count">{workspaces.length}</span>
                  </h1>
                  <p>
                    Click any hackathon to open its checklist, team notes, files, and deadline.
                  </p>
                </div>
                <div className="overview-actions">
                  {workspaces.length > 0 && (
                    <div className="overview-search">
                      <Search size={15} />
                      <input
                        type="search"
                        placeholder="Search hackathons..."
                        aria-label="Search hackathons"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                    </div>
                  )}
                  <button type="button" className="quiet-button" onClick={openJoinWorkspace}>
                    <KeyRound size={15} /> Join with code
                  </button>
                  <button className="main-button" onClick={addWorkspace}>
                    <Plus size={16} /> New hackathon
                  </button>
                </div>
              </div>

              {!workspaces.length ? (
                <div className="welcome-card">
                  <span className="small-kicker">YOUR WORKSPACE</span>
                  <h1>Keep your hackathon work together.</h1>
                  <p>
                    Create a workspace for your checklist, team notes, folders, files, and
                    deadline — or join a teammate&apos;s hackathon with their code.
                  </p>
                  <div className="welcome-actions">
                    <button className="main-button" onClick={addWorkspace}>
                      <Plus size={17} /> Create your first hackathon
                    </button>
                    <button type="button" className="quiet-button" onClick={openJoinWorkspace}>
                      <KeyRound size={16} /> Join with code
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="status-filter-bar" role="tablist" aria-label="Filter by status">
                    {['All', ...HACKATHON_STATUSES].map((tab) => {
                      const count =
                        tab === 'All'
                          ? workspaces.length
                          : workspaces.filter(
                              (w) => (w.status || 'Upcoming') === tab
                            ).length;
                      return (
                        <button
                          key={tab}
                          type="button"
                          role="tab"
                          aria-selected={statusFilter === tab}
                          className={`status-filter-tab ${statusFilter === tab ? 'active' : ''}`}
                          onClick={() => setStatusFilter(tab)}
                        >
                          <span>{tab}</span>
                          <span className="status-filter-count">{count}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="overview-grid">
                    {workspaces
                      .filter(
                        (item) =>
                          (statusFilter === 'All' ||
                            (item.status || 'Upcoming') === statusFilter) &&
                          item.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
                      )
                      .map((item) => {
                        const doneCount = CHECKLIST_ITEMS.filter(
                          (m) => item.milestones?.[m.key]
                        ).length;
                        const roleLabel =
                          item.user_id === session.user.id
                            ? 'Owner'
                            : item.access_role || 'Collaborator';
                        const statusLabel = item.status || 'Upcoming';
                        return (
                          <article
                            key={item.id}
                            className="overview-card"
                            role="button"
                            tabIndex={0}
                            onClick={() => openHackathon(item.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openHackathon(item.id);
                              }
                            }}
                          >
                            <div className="overview-card-top">
                              <div className="overview-card-badges">
                                <span className={`status-badge ${getStatusClass(statusLabel)}`}>
                                  {statusLabel}
                                </span>
                                <span className="role-pill">{roleLabel}</span>
                                {item.join_code && (
                                  <span className="overview-code-chip" title="Hackathon join code">
                                    {item.join_code}
                                  </span>
                                )}
                                {(item.teams || []).map((t) => (
                                  <span key={t.id} className="overview-team-chip">
                                    <Users size={10} /> {t.name}
                                  </span>
                                ))}
                              </div>
                              {item.deadline ? (
                                <span className="overview-deadline">
                                  <CalendarDays size={12} /> {formatDeadline(item.deadline)}
                                </span>
                              ) : (
                                <span className="overview-no-deadline">No deadline</span>
                              )}
                            </div>

                            <h2 className="overview-card-title">{item.name}</h2>

                            <div className="overview-checklist">
                              <div className="overview-checklist-meta">
                                <span>Checklist</span>
                                <b>
                                  {doneCount}/{CHECKLIST_ITEMS.length}
                                </b>
                              </div>
                              <div className="overview-chips">
                                {CHECKLIST_ITEMS.map((m) => {
                                  const done = Boolean(item.milestones?.[m.key]);
                                  return (
                                    <span
                                      key={m.key}
                                      className={`overview-chip ${done ? 'is-done' : ''}`}
                                    >
                                      {done && <Check size={10} />}
                                      {m.label}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="overview-card-foot">
                              <small>
                                <Clock3 size={12} />{' '}
                                {formatLastEdited(item.updated_at || item.created_at)}
                              </small>
                              <span className="overview-open">
                                Open <ArrowRight size={14} />
                              </span>
                            </div>
                          </article>
                        );
                      })}

                    <button type="button" className="overview-add-card" onClick={addWorkspace}>
                      <span className="overview-add-icon">
                        <Plus size={20} />
                      </span>
                      <b>New hackathon</b>
                      <small>Start tracking a new event</small>
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              <div className="detail-crumb-row">
                <button
                  type="button"
                  className="back-to-all"
                  onClick={openAllHackathons}
                >
                  <ArrowLeft size={14} /> All hackathons
                </button>
              </div>
              <div className="workspace-header">
                <div className="workspace-title-block">
                  <span className="small-kicker">HACKATHON WORKSPACE</span>
                  <div className="workspace-title-row">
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
                          .then((updated) =>
                            setWorkspaces((rows) =>
                              rows.map((item) =>
                                item.id === current.id ? { ...item, ...updated } : item
                              )
                            )
                          )
                          .catch((err) => setError(err.message))
                      }
                    />
                    <div className="status-selector" role="group" aria-label="Hackathon status">
                      {HACKATHON_STATUSES.map((opt) => {
                        const active = (current.status || 'Upcoming') === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={!canEdit}
                            aria-pressed={active}
                            className={`status-pill-btn ${getStatusClass(opt)} ${active ? 'active' : ''}`}
                            onClick={() => updateStatus(opt)}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    <div className={`deadline-pill ${current.deadline ? 'has-date' : ''}`}>
                      <CalendarDays size={14} />
                      <span className="deadline-label">Deadline</span>
                      {canEdit ? (
                        <>
                          <input
                            type="date"
                            aria-label="Hackathon deadline"
                            className="deadline-input"
                            value={current.deadline || ''}
                            onChange={(e) => updateDeadline(e.target.value)}
                          />
                          {current.deadline && (
                            <button
                              type="button"
                              className="deadline-clear"
                              title="Clear deadline"
                              aria-label="Clear deadline"
                              onClick={() => updateDeadline('')}
                            >
                              <X size={13} />
                            </button>
                          )}
                        </>
                      ) : (
                        <span className="deadline-readonly">
                          {current.deadline ? formatDeadline(current.deadline) : 'Not set'}
                        </span>
                      )}
                    </div>
                    {current.join_code && (
                      <div className="join-code-pill">
                        <KeyRound size={13} />
                        <span className="join-code-label">Code</span>
                        <code className="join-code-value">{current.join_code}</code>
                        <button
                          type="button"
                          className="code-mini-btn"
                          title="Copy hackathon code"
                          aria-label="Copy hackathon code"
                          onClick={() => copyJoinCode(current.join_code)}
                        >
                          <Copy size={12} />
                        </button>
                        {isOwner && (
                          <button
                            type="button"
                            className="code-mini-btn"
                            title="Generate new hackathon code"
                            aria-label="Generate new hackathon code"
                            disabled={codeRotating}
                            onClick={rotateJoinCode}
                          >
                            <RefreshCw size={12} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <p>
                    Write collaborative notes with visible author names and keep every project
                    file in one place.
                  </p>
                </div>
                <div className="header-buttons">
                  <button className="quiet-button" onClick={() => setTeamOpen(true)}>
                    <Users size={16} /> Team &amp; Requests
                    {isOwner && pendingMembers.length > 0 && (
                      <span className="pending-count-chip">{pendingMembers.length}</span>
                    )}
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

              {isOwner && pendingMembers.length > 0 && (
                <section className="pending-requests-panel" aria-label="Pending join requests">
                  <div className="pending-panel-head">
                    <div className="pending-title-wrap">
                      <UserCheck size={16} />
                      <div>
                        <b>
                          {pendingMembers.length} pending join request
                          {pendingMembers.length === 1 ? '' : 's'}
                        </b>
                        <small>
                          Teammates entered code <code>{current.join_code}</code> — accept or
                          decline below.
                        </small>
                      </div>
                    </div>
                  </div>
                  <div className="pending-list">
                    {pendingMembers.map((req) => {
                      const label = req.name || req.email.split('@')[0];
                      const chosenRole = requestRoles[req.email] || 'editor';
                      return (
                        <div className="pending-row" key={req.email}>
                          <span className={`member-avatar ${getAuthorTone(label)}`}>
                            {label.slice(0, 1).toUpperCase()}
                          </span>
                          <div className="pending-user">
                            <b>{label}</b>
                            <small>{req.email}</small>
                          </div>
                          <select
                            className="role-select"
                            aria-label={`Approval role for ${req.email}`}
                            value={chosenRole}
                            onChange={(e) =>
                              setRequestRoles((prev) => ({
                                ...prev,
                                [req.email]: e.target.value,
                              }))
                            }
                          >
                            <option value="editor">editor</option>
                            <option value="viewer">viewer</option>
                          </select>
                          <button
                            type="button"
                            className="main-button note-btn"
                            onClick={() => acceptMember(req.email, chosenRole)}
                          >
                            <Check size={14} /> Accept
                          </button>
                          <button
                            type="button"
                            className="quiet-button note-btn danger-btn"
                            onClick={() => revoke(req.email)}
                          >
                            <X size={14} /> Decline
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className="checklist-panel" aria-label="Hackathon checklist">
                <div className="checklist-head">
                  <div>
                    <span className="small-kicker">HACKATHON CHECKLIST</span>
                    <span className="checklist-progress">
                      {CHECKLIST_ITEMS.filter((item) => current.milestones?.[item.key]).length} of{' '}
                      {CHECKLIST_ITEMS.length} completed
                    </span>
                  </div>
                </div>
                <div className="checklist-buttons">
                  {CHECKLIST_ITEMS.map((item) => {
                    const checked = Boolean(current.milestones?.[item.key]);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        disabled={!canEdit}
                        className={`checklist-btn ${checked ? 'is-done' : ''}`}
                        onClick={() => toggleMilestone(item)}
                      >
                        <span className="checklist-box">
                          {checked && <Check size={12} />}
                        </span>
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <div className="content-grid">
                <section className="notes-panel">
                  <div className="panel-heading">
                    <div>
                      <span className="small-kicker">COLLABORATIVE WORKSPACE NOTES</span>
                      <h2>Team notes</h2>
                    </div>
                    <span className="writing-as">
                      Writing as <b>{currentUserName}</b>
                    </span>
                  </div>

                  {canEdit && (
                    <form className="note-composer" onSubmit={addNoteEntry}>
                      <textarea
                        aria-label="Write a new note"
                        placeholder={`Write something as ${currentUserName}…`}
                        value={newNoteText}
                        disabled={notesSaving}
                        onChange={(e) => setNewNoteText(e.target.value)}
                        onKeyDown={(e) => {
                          if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                            e.preventDefault();
                            if (newNoteText.trim()) addNoteEntry(e);
                          }
                        }}
                      />
                      <div className="composer-foot">
                        <small>
                          Shown with your name: <b>{currentUserName}</b>
                        </small>
                        <button
                          type="submit"
                          className="main-button note-btn"
                          disabled={notesSaving || !newNoteText.trim()}
                        >
                          <Save size={14} /> {notesSaving ? 'Saving…' : 'Save note'}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="notes-feed">
                    {notes.map((note) => {
                      const isEditing = editingNoteId === note.id;
                      const authorLabel = note.author_name || 'Member';
                      return (
                        <article className="note-card" key={note.id}>
                          <div className="note-card-head">
                            <div className="note-author">
                              <span className={`author-dot ${getAuthorTone(authorLabel)}`}>
                                {authorLabel.slice(0, 1).toUpperCase()}
                              </span>
                              <div>
                                <b>{authorLabel}</b>{' '}
                                <span className="wrote-tag">wrote this</span>
                                <small>
                                  {formatTime(note.created_at)}
                                  {note.updated_by_name &&
                                  note.updated_at !== note.created_at
                                    ? ` · edited by ${note.updated_by_name}`
                                    : ''}
                                </small>
                              </div>
                            </div>

                            {canEdit && (
                              <div className="notes-actions">
                                <button
                                  type="button"
                                  className={`quiet-button note-btn ${isEditing ? 'is-active' : ''}`}
                                  onClick={() => startEditNote(note)}
                                  disabled={notesSaving}
                                >
                                  <Pencil size={13} /> Edit
                                </button>
                                <button
                                  type="button"
                                  className="main-button note-btn"
                                  onClick={() => saveEditedNote(note)}
                                  disabled={notesSaving || !isEditing}
                                >
                                  <Save size={13} /> Save
                                </button>
                                <button
                                  type="button"
                                  className="quiet-button note-btn danger-btn"
                                  onClick={() => requestDeleteNote(note)}
                                  disabled={notesSaving}
                                >
                                  <Trash2 size={13} /> Delete
                                </button>
                              </div>
                            )}
                          </div>

                          {isEditing ? (
                            <textarea
                              ref={editNoteInputRef}
                              aria-label={`Edit note by ${authorLabel}`}
                              className="note-edit-area"
                              value={editingNoteText}
                              disabled={notesSaving}
                              onChange={(e) => setEditingNoteText(e.target.value)}
                              onKeyDown={(e) => {
                                if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                                  e.preventDefault();
                                  saveEditedNote(note);
                                }
                              }}
                            />
                          ) : (
                            <div className="note-body">{renderLinkedText(note.content)}</div>
                          )}
                        </article>
                      );
                    })}

                    {!notes.length && (
                      <div className="empty-notes">
                        No notes yet. Write one above — your name will appear on it so teammates
                        know who wrote what.
                      </div>
                    )}
                  </div>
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
                      <>
                        <input
                          ref={fileInputRef}
                          type="file"
                          multiple
                          hidden
                          disabled={loading}
                          onChange={upload}
                        />
                        <button
                          type="button"
                          className="main-button"
                          disabled={loading}
                          onClick={() => fileInputRef.current?.click()}
                        >
                          <Upload size={16} />
                          {loading ? 'Uploading…' : 'Upload'}
                        </button>
                      </>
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

              </div>

              <div className="last-edited-bar">
                <Clock3 size={14} />
                <span>
                  Last edited {formatLastEdited(current.updated_at || current.created_at)}
                </span>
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
                <span className="small-kicker">JOIN CODE &amp; ADMIN APPROVAL</span>
                <h2 id="team-heading">Team &amp; Requests</h2>
              </div>
              <button
                className="icon-button"
                onClick={() => setTeamOpen(false)}
                aria-label="Close"
              >
                <X size={19} />
              </button>
            </div>
            {current.join_code && (
              <div className="share-code-box">
                <div>
                  <span className="small-kicker">HACKATHON JOIN CODE</span>
                  <div className="share-code-row">
                    <code className="share-code-value">{current.join_code}</code>
                    <button
                      type="button"
                      className="quiet-button note-btn"
                      onClick={() => copyJoinCode(current.join_code)}
                    >
                      <Copy size={13} /> Copy code
                    </button>
                    {isOwner && (
                      <button
                        type="button"
                        className="quiet-button note-btn"
                        disabled={codeRotating}
                        onClick={rotateJoinCode}
                      >
                        <RefreshCw size={13} /> {codeRotating ? 'Rotating…' : 'New code'}
                      </button>
                    )}
                  </div>
                  <small className="share-code-hint">
                    Share this code with teammates. Once they enter it under Join with code, accept
                    their request below.
                  </small>
                </div>
              </div>
            )}
            {isOwner && pendingMembers.length > 0 && (
              <div className="pending-requests-panel is-modal">
                <div className="pending-panel-head">
                  <div className="pending-title-wrap">
                    <UserCheck size={15} />
                    <b>Pending requests ({pendingMembers.length})</b>
                  </div>
                </div>
                <div className="pending-list">
                  {pendingMembers.map((req) => {
                    const label = req.name || req.email.split('@')[0];
                    const chosenRole = requestRoles[req.email] || 'editor';
                    return (
                      <div className="pending-row" key={req.email}>
                        <span className={`member-avatar ${getAuthorTone(label)}`}>
                          {label.slice(0, 1).toUpperCase()}
                        </span>
                        <div className="pending-user">
                          <b>{label}</b>
                          <small>{req.email}</small>
                        </div>
                        <select
                          className="role-select"
                          aria-label={`Modal role for ${req.email}`}
                          value={chosenRole}
                          onChange={(e) =>
                            setRequestRoles((prev) => ({
                              ...prev,
                              [req.email]: e.target.value,
                            }))
                          }
                        >
                          <option value="editor">editor</option>
                          <option value="viewer">viewer</option>
                        </select>
                        <button
                          type="button"
                          className="main-button note-btn"
                          onClick={() => acceptMember(req.email, chosenRole)}
                        >
                          <Check size={13} /> Accept
                        </button>
                        <button
                          type="button"
                          className="quiet-button note-btn danger-btn"
                          onClick={() => revoke(req.email)}
                        >
                          <X size={13} /> Decline
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="member-list">
              <div className="member-row">
                <span className={`member-avatar ${getAuthorTone(currentUserName)}`}>
                  {(isOwner ? currentUserName : current.name || 'H').slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <b>{isOwner ? `${currentUserName} (Admin)` : 'Workspace admin'}</b>
                  <small>{isOwner ? session.user.email : current.user_id}</small>
                </div>
                <span className="role-pill">Admin</span>
              </div>
              {approvedMembers.map((member) => {
                const label = member.name || member.email.split('@')[0];
                return (
                  <div className="member-row" key={member.email}>
                    <span className={`member-avatar ${getAuthorTone(label)}`}>
                      {label.slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <b>
                        {label}{' '}
                        <span className="member-email-inline">({member.email})</span>
                      </b>
                      <small>
                        {member.role === 'editor'
                          ? 'Approved · can write notes and upload files'
                          : 'Approved · can view notes and download'}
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
                );
              })}
              {!approvedMembers.length && (
                <p className="no-members">
                  No accepted teammates yet. Share code <code>{current.join_code}</code> to receive
                  join requests.
                </p>
              )}
            </div>
          </section>
        </div>
      )}

      {notesDeleteStep > 0 && current && noteToDelete && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !notesSaving) {
              setNotesDeleteStep(0);
              setNoteToDelete(null);
            }
          }}
        >
          <section
            className="confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-notes-heading"
          >
            <div className="dialog-head">
              <div className="confirm-title-wrap">
                <span className="confirm-icon">
                  <AlertTriangle size={18} />
                </span>
                <div>
                  <span className="small-kicker">
                    CONFIRM DELETE · STEP {notesDeleteStep} OF 2
                  </span>
                  <h2 id="delete-notes-heading">
                    {notesDeleteStep === 1
                      ? 'Delete this note?'
                      : 'Are you completely sure?'}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                className="icon-button"
                disabled={notesSaving}
                onClick={() => {
                  setNotesDeleteStep(0);
                  setNoteToDelete(null);
                }}
                aria-label="Close"
              >
                <X size={19} />
              </button>
            </div>
            <p className="confirm-copy">
              {notesDeleteStep === 1
                ? `This will remove the note written by ${noteToDelete.author_name || 'this member'} in "${current.name}". Do you want to continue?`
                : 'Second confirmation: deleting this note is permanent and cannot be undone.'}
            </p>
            <div className="confirm-actions">
              <button
                type="button"
                className="quiet-button"
                disabled={notesSaving}
                onClick={() => {
                  setNotesDeleteStep(0);
                  setNoteToDelete(null);
                }}
              >
                Cancel
              </button>
              {notesDeleteStep === 1 ? (
                <button
                  type="button"
                  className="danger-solid-button"
                  onClick={() => setNotesDeleteStep(2)}
                >
                  <Trash2 size={15} /> Yes, continue
                </button>
              ) : (
                <button
                  type="button"
                  className="danger-solid-button"
                  disabled={notesSaving}
                  onClick={confirmDeleteNote}
                >
                  <Check size={15} /> {notesSaving ? 'Deleting…' : 'Confirm delete note'}
                </button>
              )}
            </div>
          </section>
        </div>
      )}
      {newHackathonOpen && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !newHackathonSaving &&
              !joinCodeSaving
            ) {
              setNewHackathonOpen(false);
            }
          }}
        >
          <section
            className="confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-hackathon-heading"
          >
            <div className="dialog-head">
              <div>
                <span className="small-kicker">HACKATHON WORKSPACE</span>
                <h2 id="new-hackathon-heading">
                  {workspaceModalMode === 'join' ? 'Join a hackathon' : 'Create a hackathon'}
                </h2>
              </div>
              <button
                type="button"
                className="icon-button"
                disabled={newHackathonSaving || joinCodeSaving}
                onClick={() => setNewHackathonOpen(false)}
                aria-label="Close"
              >
                <X size={19} />
              </button>
            </div>
            <div className="modal-mode-tabs" role="tablist" aria-label="Workspace action">
              <button
                type="button"
                role="tab"
                aria-selected={workspaceModalMode === 'create'}
                className={`modal-mode-tab ${workspaceModalMode === 'create' ? 'active' : ''}`}
                disabled={newHackathonSaving || joinCodeSaving}
                onClick={() => {
                  setError('');
                  setWorkspaceModalMode('create');
                }}
              >
                <Plus size={14} /> Create hackathon
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={workspaceModalMode === 'join'}
                className={`modal-mode-tab ${workspaceModalMode === 'join' ? 'active' : ''}`}
                disabled={newHackathonSaving || joinCodeSaving}
                onClick={() => {
                  setError('');
                  setWorkspaceModalMode('join');
                }}
              >
                <KeyRound size={14} /> Join with code
              </button>
            </div>
            {error && (
              <p className="modal-inline-error" role="alert">
                {error}
              </p>
            )}
            {workspaceModalMode === 'create' ? (
              <form className="new-hackathon-form" onSubmit={submitNewWorkspace}>
                <label>
                  Hackathon name
                  <input
                    autoFocus
                    type="text"
                    required
                    placeholder="e.g. HackCrypt 2027"
                    value={newHackathonName}
                    onChange={(e) => setNewHackathonName(e.target.value)}
                  />
                </label>
                <label>
                  Status
                  <div className="modal-status-picker" role="group" aria-label="New hackathon status">
                    {HACKATHON_STATUSES.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={newHackathonStatus === opt}
                        className={`status-pill-btn ${getStatusClass(opt)} ${
                          newHackathonStatus === opt ? 'active' : ''
                        }`}
                        onClick={() => setNewHackathonStatus(opt)}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </label>
                <label>
                  Deadline (optional)
                  <input
                    type="date"
                    value={newHackathonDeadline}
                    onChange={(e) => setNewHackathonDeadline(e.target.value)}
                  />
                </label>
                <div className="confirm-actions">
                  <button
                    type="button"
                    className="quiet-button"
                    disabled={newHackathonSaving}
                    onClick={() => setNewHackathonOpen(false)}
                  >
                    Cancel
                  </button>
                  <button className="main-button" disabled={newHackathonSaving}>
                    <Plus size={15} /> {newHackathonSaving ? 'Creating…' : 'Create hackathon'}
                  </button>
                </div>
              </form>
            ) : (
              <form className="new-hackathon-form" onSubmit={submitJoinWorkspace}>
                {joinNotice && (
                  <div className="modal-inline-success" role="status">
                    {joinNotice}
                  </div>
                )}
                <label>
                  Hackathon or team code
                  <input
                    autoFocus
                    type="text"
                    required
                    className="join-code-input"
                    placeholder="e.g. HB-7K9M2X or TM-4P8Q2N"
                    value={joinCodeInput}
                    onChange={(e) => {
                      setJoinNotice('');
                      setJoinCodeInput(e.target.value.toUpperCase());
                    }}
                  />
                </label>
                <small className="join-help-text">
                  Enter a hackathon code (<code>HB-...</code>) or team code (<code>TM-...</code>)
                  shared by the admin. You&apos;ll unlock access once the admin accepts your request.
                </small>
                <div className="confirm-actions">
                  <button
                    type="button"
                    className="quiet-button"
                    disabled={joinCodeSaving}
                    onClick={() => setNewHackathonOpen(false)}
                  >
                    Cancel
                  </button>
                  <button
                    className="main-button"
                    disabled={joinCodeSaving || !joinCodeInput.trim()}
                  >
                    <KeyRound size={15} /> {joinCodeSaving ? 'Sending request…' : 'Request to join'}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
      <CreateTeamModal
        open={createTeamOpen}
        error={error}
        saving={createTeamSaving}
        onClose={() => setCreateTeamOpen(false)}
        onSubmit={handleCreateTeam}
      />
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
