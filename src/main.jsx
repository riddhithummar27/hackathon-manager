import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity,
  ArrowDownUp,
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  CircleHelp,
  ExternalLink,
  FileText,
  FolderOpen,
  Grid2X2,
  LayoutDashboard,
  Link2,
  LogOut,
  Mail,
  Menu,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { supabase } from './lib/supabase';
import AuthPage from './pages/AuthPage';
import './style.css';

const prettyDate = (d) =>
  d
    ? new Date(`${d}T12:00:00`).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : 'Date TBD';

function getAuthModeFromLocation() {
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode');
  if (modeParam === 'recovery') return 'recovery';
  if (path === '/signup' || modeParam === 'signup') return 'signup';
  if (modeParam === 'magic') return 'magic';
  if (modeParam === 'forgot') return 'forgot';
  return 'signin';
}

function isAuthPath(pathname) {
  const p = pathname.toLowerCase();
  return p === '/auth' || p === '/login' || p === '/signup';
}

function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [authRouteMode, setAuthRouteMode] = useState(getAuthModeFromLocation);
  const [rows, setRows] = useState([]);
  const [active, setActive] = useState('');
  const [filter, setFilter] = useState('All hackathons');
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState('');
  const [draft, setDraft] = useState(null);
  const [toast, setToast] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const searchRef = useRef(null);

  const flash = (m) => {
    setToast(m);
    setTimeout(() => setToast(''), 2600);
  };

  useEffect(() => {
    const onPopState = () => {
      setAuthRouteMode(getAuthModeFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        setSession(data.session);
        setAuthReady(true);
      }
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
      } else if (event === 'SIGNED_OUT') {
        setRecoveryMode(false);
      }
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
    const hasAuthCallback =
      window.location.hash.includes('access_token') ||
      window.location.search.includes('code=');
    if (hasAuthCallback) {
      if (session && !recoveryMode) {
        window.history.replaceState({}, '', '/');
      }
      return;
    }

    if (!session || recoveryMode) {
      if (!isAuthPath(window.location.pathname)) {
        window.history.replaceState({}, '', '/auth');
      }
    } else if (isAuthPath(window.location.pathname)) {
      window.history.replaceState({}, '', '/');
    }
  }, [authReady, session, recoveryMode]);

  useEffect(() => {
    const load = async () => {
      if (!session?.user || !supabase) {
        setRows([]);
        setActive('');
        return;
      }
      const { data, error } = await supabase
        .from('hackathons')
        .select('*')
        .order('date', { ascending: true });
      if (error) {
        flash('Could not load your workspace: ' + error.message);
        return;
      }
      const records = data || [];
      setRows(records);
      setActive((current) =>
        records.some((item) => item.id === current) ? current : records[0]?.id || ''
      );
    };
    load();
  }, [session]);

  const current = rows.find((r) => r.id === active) || rows[0];
  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (filter === 'All hackathons' || r.status === filter) &&
          (r.name.toLowerCase().includes(query.toLowerCase()) ||
            r.team.toLowerCase().includes(query.toLowerCase()))
      ),
    [rows, filter, query]
  );
  const teamNames = useMemo(
    () => [...new Set(rows.map((r) => r.team?.trim()).filter(Boolean))],
    [rows]
  );
  const userLabel =
    session?.user?.user_metadata?.full_name?.trim() ||
    session?.user?.user_metadata?.name?.trim() ||
    session?.user?.email?.split('@')[0] ||
    'there';
  const today = new Date();

  async function update(patch) {
    if (!current || !session?.user || !supabase) return;
    const next = { ...current, ...patch };
    setRows((prev) => prev.map((r) => (r.id === current.id ? next : r)));
    const { error } = await supabase
      .from('hackathons')
      .upsert({ ...next, user_id: session.user.id });
    if (error) flash('Save failed: ' + error.message);
  }

  function startNew() {
    setDraft({
      name: '',
      status: 'Planning',
      date: '',
      location: '',
      team: '',
      idea: '',
      notes: '',
      links: [],
      members: [],
      color: 'lavender',
    });
    setModal('hackathon');
  }

  async function saveNew(e) {
    e.preventDefault();
    if (!supabase || !session?.user) return;
    const item = { ...draft, id: crypto.randomUUID() };
    const { error } = await supabase
      .from('hackathons')
      .insert({ ...item, user_id: session.user.id });
    if (error) {
      flash('Could not save: ' + error.message);
      return;
    }
    setRows((prev) => [...prev, item]);
    setActive(item.id);
    setModal('');
    flash('Hackathon added');
  }

  async function removeCurrent() {
    if (!current || !supabase) return;
    const { error } = await supabase.from('hackathons').delete().eq('id', current.id);
    if (error) {
      flash('Could not delete: ' + error.message);
      return;
    }
    setRows((prev) => prev.filter((r) => r.id !== current.id));
    setActive(rows.find((r) => r.id !== current.id)?.id || '');
    setModal('');
    flash('Hackathon removed');
  }

  function addLink(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const label = f.get('label');
    const url = f.get('url');
    if (!url) return;
    update({ links: [...(current.links || []), { label: label || 'Presentation', url }] });
    setModal('');
    flash('Link added');
  }

  function handleModeRoute(nextMode) {
    setAuthRouteMode(nextMode);
    const target =
      nextMode === 'signup'
        ? '/signup'
        : nextMode === 'signin'
          ? '/auth'
          : `/auth?mode=${nextMode}`;
    if (window.location.pathname + window.location.search !== target) {
      window.history.pushState({}, '', target);
    }
  }

  const activeRows = rows.filter((r) => r.status === 'In progress').length;
  const upcoming = rows.filter(
    (r) => r.date && new Date(r.date + 'T12:00:00') >= new Date()
  ).length;

  if (!authReady) {
    return (
      <main className="auth-bg">
        <div className="auth-card auth-single">
          <div className="brand-mark">
            <Sparkles size={19} />
          </div>
          <h1>Loading your workspace…</h1>
        </div>
      </main>
    );
  }

  if (!supabase) {
    return (
      <main className="auth-bg">
        <div className="auth-card auth-single">
          <div className="brand-mark">
            <Sparkles size={19} />
          </div>
          <div className="eyebrow">SUPABASE SETUP NEEDED</div>
          <h1>Connect your workspace.</h1>
          <p className="auth-copy">
            Connect your Supabase project to sign in and keep your hackathon workspace in sync.
            Add its URL and publishable key to <code>.env.local</code>, then restart the app.
          </p>
          <div className="auth-foot">
            <span className="lock-dot">✦</span>
            <span>Your hackathon records stay private behind Supabase sign-in.</span>
          </div>
        </div>
      </main>
    );
  }

  if (!session || recoveryMode) {
    return (
      <AuthPage
        initialMode={recoveryMode ? 'recovery' : authRouteMode}
        onModeRoute={handleModeRoute}
        onRecoveryDone={() => {
          setRecoveryMode(false);
          window.history.replaceState({}, '', '/');
          flash('Password updated');
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="brand">
          <span className="brand-mark">
            <Sparkles size={17} />
          </span>
          <span>hackbase</span>
          <button className="icon-button sidebar-close" onClick={() => setMenuOpen(false)}>
            <X size={18} />
          </button>
        </div>
        <div className="workspace">
          <div className="workspace-avatar">H</div>
          <div>
            <b>Hackathon HQ</b>
            <small>{session?.user?.email}</small>
          </div>
          <ChevronDown size={15} />
        </div>
        <div className="nav-label">WORKSPACE</div>
        <button className="nav-item selected">
          <LayoutDashboard size={17} />
          Overview
        </button>
        <button className="nav-item" onClick={() => setFilter('All hackathons')}>
          <Grid2X2 size={17} />
          Hackathons<span className="nav-count">{rows.length}</span>
        </button>
        <button className="nav-item" onClick={() => setModal('team')}>
          <Users size={17} />
          My teams
        </button>
        <button className="nav-item" onClick={() => current && setModal('files')}>
          <FolderOpen size={17} />
          Resources
        </button>
        <div className="nav-label section-label">
          YOUR TEAMS{' '}
          <button onClick={() => setModal('team')}>
            <Plus size={14} />
          </button>
        </div>
        {teamNames.map((team, index) => (
          <div className="team-nav" key={team}>
            <span className={'team-dot ' + (index % 2 ? 'orange' : 'lilac')} />
            {team}
          </div>
        ))}
        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon">
              <CircleHelp size={17} />
            </div>
            <b>Need a hand?</b>
            <small>Keep your next big idea moving.</small>
            <button
              onClick={() => flash('Tip: add your notes and links on each hackathon page.')}
            >
              Explore tips <ArrowRight size={14} />
            </button>
          </div>
          {session ? (
            <button className="profile" onClick={() => supabase?.auth.signOut()}>
              <div className="profile-avatar">
                {userLabel[0]?.toUpperCase() || 'U'}
              </div>
              <div>
                <b>{userLabel}</b>
                <small>Sign out</small>
              </div>
              <LogOut size={16} />
            </button>
          ) : (
            <div className="profile"></div>
          )}
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMenuOpen(!menuOpen)}>
            <Menu size={19} />
          </button>
          <div className="crumb">
            Workspace <span>/</span> <b>Overview</b>
          </div>
          <div className="top-actions">
            <div className="searchbox">
              <Search size={16} />
              <input
                ref={searchRef}
                placeholder="Search hackathons..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <kbd>⌘ K</kbd>
            </div>
            <button
              className="icon-button notify"
              onClick={() => flash('You’re all caught up!')}
            >
              <Bell size={18} />
              <i />
            </button>
            <div className="top-avatar">{userLabel[0]?.toUpperCase()}</div>
          </div>
        </header>
        <div className="content">
          <div className="welcome-row">
            <div>
              <div className="eyebrow">
                {today
                  .toLocaleDateString(undefined, {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  })
                  .toUpperCase()}
              </div>
              <h1>
                Welcome, {userLabel} <span>✳</span>
              </h1>
              <p>Ready to turn your next idea into something real?</p>
            </div>
            <button className="primary" onClick={startNew}>
              <Plus size={17} /> New hackathon
            </button>
          </div>
          <section className="stats">
            <div className="stat-card">
              <div className="stat-top">
                <span>Total hackathons</span>
                <div className="stat-icon lavender-bg">
                  <Grid2X2 size={17} />
                </div>
              </div>
              <strong>{rows.length.toString().padStart(2, '0')}</strong>
              <small>In your workspace</small>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>In progress</span>
                <div className="stat-icon mint-bg">
                  <Activity size={17} />
                </div>
              </div>
              <strong>{activeRows.toString().padStart(2, '0')}</strong>
              <small>Keep the momentum going</small>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Coming up</span>
                <div className="stat-icon peach-bg">
                  <CalendarDays size={17} />
                </div>
              </div>
              <strong>{upcoming.toString().padStart(2, '0')}</strong>
              <small>On your calendar</small>
            </div>
          </section>
          <div className="section-head">
            <div>
              <h2>
                Your hackathons <span className="count-pill">{filtered.length}</span>
              </h2>
              <p>Everything you’re building, at a glance.</p>
            </div>
            <div className="head-controls">
              <button
                className="filter-button"
                onClick={() =>
                  setFilter(
                    filter === 'All hackathons'
                      ? 'In progress'
                      : filter === 'In progress'
                        ? 'Planning'
                        : 'All hackathons'
                  )
                }
              >
                <ArrowDownUp size={15} />
                {filter}
                <ChevronDown size={14} />
              </button>
              <button className="view-button active">
                <Grid2X2 size={16} />
              </button>
              <button className="view-button">
                <MoreHorizontal size={17} />
              </button>
            </div>
          </div>
          <div className="hack-grid">
            {filtered.map((r) => (
              <article
                className={`hack-card ${r.id === active ? 'focused' : ''}`}
                key={r.id}
                onClick={() => setActive(r.id)}
              >
                <div className={`card-art ${r.color || 'lavender'}`}>
                  <span className="art-shape shape-one" />
                  <span className="art-shape shape-two" />
                  <span className="art-lines">
                    {r.color === 'peach'
                      ? '✳'
                      : r.color === 'mint'
                        ? '⌁'
                        : r.color === 'blue'
                          ? '◌'
                          : '✳'}
                  </span>
                  <span className="card-date">
                    <CalendarDays size={13} />
                    {prettyDate(r.date)}
                  </span>
                  <button
                    className="card-more"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActive(r.id);
                      setModal('actions');
                    }}
                  >
                    <MoreHorizontal size={18} />
                  </button>
                </div>
                <div className="card-body">
                  <div className="card-title-row">
                    <h3>{r.name}</h3>
                    <span
                      className={`status-dot ${r.status.toLowerCase().replace(' ', '-')}`}
                    />
                  </div>
                  <div className="card-location">
                    <span>{r.location || 'Location TBD'}</span>
                    <span>·</span>
                    <span
                      className={`status-label ${r.status.toLowerCase().replace(' ', '-')}`}
                    >
                      {r.status}
                    </span>
                  </div>
                  <div className="card-divider" />
                  <div className="card-footer">
                    <div className="team-avatars">
                      <span>{r.team?.[0] || 'T'}</span>
                      <span>{r.team?.[1] || 'M'}</span>
                    </div>
                    <span className="team-label">{r.team || 'Add a team'}</span>
                    <button
                      className="card-arrow"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActive(r.id);
                      }}
                    >
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
            <button className="add-card" onClick={startNew}>
              <span>
                <Plus size={19} />
              </span>
              <b>Add a hackathon</b>
              <small>Start planning your next one</small>
            </button>
          </div>
          <div className="detail-layout">
            <section className="detail-card">
              <div className="detail-head">
                <div>
                  <div className="eyebrow">CURRENT PROJECT</div>
                  <h2>{current?.name || 'Choose a hackathon'}</h2>
                </div>
                <button className="icon-button" onClick={() => setModal('actions')}>
                  <MoreHorizontal />
                </button>
              </div>
              {current && (
                <>
                  <div className="detail-tabs">
                    <button className="tab active">
                      <FileText size={15} />
                      Notes
                    </button>
                    <button className="tab" onClick={() => setModal('team')}>
                      <Users size={15} />
                      Team
                    </button>
                    <button className="tab" onClick={() => setModal('files')}>
                      <FolderOpen size={15} />
                      Links & files <span>{current.links?.length || 0}</span>
                    </button>
                  </div>
                  <div className="detail-info">
                    <div className="info-pair">
                      <CalendarDays size={16} />
                      <div>
                        <small>Event date</small>
                        <b>{prettyDate(current.date)}</b>
                      </div>
                    </div>
                    <div className="info-pair">
                      <Users size={16} />
                      <div>
                        <small>Team</small>
                        <b>{current.team || 'Add your team'}</b>
                      </div>
                    </div>
                    <div className="info-pair">
                      <Activity size={16} />
                      <div>
                        <small>Status</small>
                        <b>{current.status}</b>
                      </div>
                    </div>
                  </div>
                  <label className="field-label">IDEA / PROJECT</label>
                  <input
                    className="idea-input"
                    value={current.idea || ''}
                    onChange={(e) => update({ idea: e.target.value })}
                    placeholder="What are you building?"
                  />
                  <label className="field-label notes-label">YOUR NOTES</label>
                  <textarea
                    className="notes-input"
                    value={current.notes || ''}
                    onChange={(e) => update({ notes: e.target.value })}
                    placeholder="Capture ideas, tasks, links to explore..."
                  />
                  <div className="save-hint">
                    <span className="save-check">
                      <Check size={12} />
                    </span>{' '}
                    Saved to your workspace
                  </div>
                </>
              )}
            </section>
            <aside className="right-rail">
              <section className="rail-card">
                <div className="rail-heading">
                  <h3>Team members</h3>
                  <button onClick={() => setModal('team')}>
                    <Plus size={16} />
                  </button>
                </div>
                <div className="member">
                  <div className="member-avatar violet">
                    {userLabel[0]?.toUpperCase() || 'U'}
                  </div>
                  <div>
                    <b>{userLabel}</b>
                    <small>Organizer · You</small>
                  </div>
                  <span className="online" />
                </div>
                {(current?.members || []).map((m, i) => (
                  <div className="member" key={i}>
                    <div className="member-avatar peach-avatar">
                      {m.name?.[0]?.toUpperCase()}
                    </div>
                    <div>
                      <b>{m.name}</b>
                      <small>{m.role}</small>
                    </div>
                  </div>
                ))}
                <button className="invite-button" onClick={() => setModal('team')}>
                  <Plus size={15} /> Add a teammate
                </button>
              </section>
              <section className="rail-card resources">
                <div className="rail-heading">
                  <h3>Quick links</h3>
                  <button onClick={() => setModal('files')}>
                    <Plus size={16} />
                  </button>
                </div>
                {(current?.links || []).slice(0, 2).map((l, i) => (
                  <a
                    className="resource-link"
                    key={i}
                    href={l.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span className="resource-icon">
                      <FileText size={16} />
                    </span>
                    <span>
                      <b>{l.label}</b>
                      <small>Open resource</small>
                    </span>
                    <ExternalLink size={14} />
                  </a>
                ))}
                {!current?.links?.length && (
                  <div className="empty-resources">
                    Add your pitch deck, docs, and any links your team needs.
                  </div>
                )}
                <button className="add-link" onClick={() => setModal('files')}>
                  <Link2 size={15} /> Add a link or deck
                </button>
              </section>
            </aside>
          </div>
          <footer className="footer">
            <span>
              Made for people who make things <span>✳</span>
            </span>
            <span>Hackbase · 2026</span>
          </footer>
        </div>
      </main>
      {modal && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => e.target === e.currentTarget && setModal('')}
        >
          <div className="modal">
            <div className="modal-head">
              <div>
                <div className="eyebrow">
                  {modal === 'hackathon'
                    ? 'NEW PROJECT'
                    : modal === 'files'
                      ? 'YOUR RESOURCES'
                      : modal === 'team'
                        ? 'COLLABORATE'
                        : 'PROJECT OPTIONS'}
                </div>
                <h2>
                  {modal === 'hackathon'
                    ? 'Add a hackathon'
                    : modal === 'files'
                      ? 'Links & files'
                      : modal === 'team'
                        ? 'Your team'
                        : 'Hackathon options'}
                </h2>
              </div>
              <button className="icon-button" onClick={() => setModal('')}>
                <X size={18} />
              </button>
            </div>
            {modal === 'hackathon' && (
              <form className="modal-form" onSubmit={saveNew}>
                <label>
                  Hackathon name
                  <input
                    autoFocus
                    placeholder="e.g. Hack the North"
                    required
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </label>
                <div className="form-row">
                  <label>
                    Event date
                    <input
                      type="date"
                      value={draft.date}
                      onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                    />
                  </label>
                  <label>
                    Status
                    <select
                      value={draft.status}
                      onChange={(e) => setDraft({ ...draft, status: e.target.value })}
                    >
                      <option>Planning</option>
                      <option>In progress</option>
                      <option>Completed</option>
                    </select>
                  </label>
                </div>
                <label>
                  Location
                  <input
                    placeholder="Online or city name"
                    value={draft.location}
                    onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                  />
                </label>
                <label>
                  Team name
                  <input
                    placeholder="Your team"
                    value={draft.team}
                    onChange={(e) => setDraft({ ...draft, team: e.target.value })}
                  />
                </label>
                <button className="primary full">
                  Create hackathon <ArrowRight size={16} />
                </button>
              </form>
            )}
            {modal === 'files' && (
              <>
                <p className="modal-copy">
                  Keep pitch decks and project docs one click away. Paste a Google Drive,
                  Slides, or other share link.
                </p>
                {(current?.links || []).map((l, i) => (
                  <div className="file-row" key={i}>
                    <span className="resource-icon">
                      <FileText size={16} />
                    </span>
                    <b>{l.label}</b>
                    <a href={l.url} target="_blank" rel="noreferrer">
                      <ExternalLink size={14} />
                    </a>
                    <button
                      onClick={() =>
                        update({ links: current.links.filter((_, j) => j !== i) })
                      }
                    >
                      <X size={15} />
                    </button>
                  </div>
                ))}
                <form className="modal-form link-form" onSubmit={addLink}>
                  <label>
                    Link name
                    <input name="label" placeholder="Pitch deck" required />
                  </label>
                  <label>
                    Share link
                    <input
                      name="url"
                      type="url"
                      placeholder="https://drive.google.com/..."
                      required
                    />
                  </label>
                  <button className="primary full">
                    <Plus size={16} /> Add resource
                  </button>
                </form>
              </>
            )}
            {modal === 'team' && (
              <>
                <p className="modal-copy">
                  Add teammates to this hackathon. Share the same link or folder with them
                  from Google Drive.
                </p>
                <div className="team-list">
                  <div className="member">
                    <div className="member-avatar violet">
                      {userLabel[0]?.toUpperCase() || 'U'}
                    </div>
                    <div>
                      <b>{userLabel}</b>
                      <small>Organizer · You</small>
                    </div>
                  </div>
                  {(current?.members || []).map((m, i) => (
                    <div className="member" key={i}>
                      <div className="member-avatar peach-avatar">
                        {m.name?.[0]?.toUpperCase()}
                      </div>
                      <div>
                        <b>{m.name}</b>
                        <small>{m.role}</small>
                      </div>
                      <button
                        className="remove-member"
                        onClick={() =>
                          update({ members: current.members.filter((_, j) => j !== i) })
                        }
                      >
                        <X size={15} />
                      </button>
                    </div>
                  ))}
                </div>
                <form
                  className="modal-form link-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    const name = f.get('member');
                    const role = f.get('role');
                    update({ members: [...(current.members || []), { name, role }] });
                    e.currentTarget.reset();
                  }}
                >
                  <label>
                    Teammate name
                    <input name="member" placeholder="Name" required />
                  </label>
                  <label>
                    Role
                    <input name="role" placeholder="Builder, designer..." required />
                  </label>
                  <button className="primary full">
                    <Plus size={16} /> Add teammate
                  </button>
                </form>
                <div className="note-muted">
                  <Mail size={14} /> Team details save with this hackathon on this device or
                  workspace.
                </div>
              </>
            )}
            {modal === 'actions' && (
              <div className="action-list">
                <button
                  onClick={() => {
                    setModal('');
                    setModal('files');
                  }}
                >
                  <Link2 size={16} /> Manage links and pitch deck
                </button>
                <button
                  onClick={() => {
                    setModal('team');
                  }}
                >
                  <Users size={16} /> Manage team
                </button>
                <button className="danger" onClick={removeCurrent}>
                  <X size={16} /> Delete this hackathon
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {toast && (
        <div className="toast">
          <Check size={16} />
          {toast}
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
