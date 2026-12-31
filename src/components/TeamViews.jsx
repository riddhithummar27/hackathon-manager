import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Copy,
  KeyRound,
  Layers,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

const STATUS_OPTIONS = ['Upcoming', 'Going on', 'Past'];

function getStatusClass(status) {
  if (status === 'Going on') return 'is-going-on';
  if (status === 'Past') return 'is-past';
  return 'is-upcoming';
}

function getTone(name) {
  const tones = ['tone-sage', 'tone-lilac', 'tone-peach', 'tone-sky', 'tone-rose'];
  const text = String(name || 'M').toLowerCase();
  let sum = 0;
  for (let i = 0; i < text.length; i += 1) {
    sum += text.charCodeAt(i);
  }
  return tones[sum % tones.length];
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const parsed = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function TeamsOverviewView({ teams, onOpenCreateTeam, onOpenJoinCode, onOpenTeam }) {
  return (
    <div className="overview-page">
      <div className="overview-header">
        <div>
          <span className="small-kicker">TEAM WORKSPACES</span>
          <h1>
            All teams <span className="overview-count">{teams.length}</span>
          </h1>
          <p>
            Create a team to generate a join code, approve teammate requests as admin, and enter
            multiple hackathons together.
          </p>
        </div>
        <div className="overview-actions">
          <button type="button" className="quiet-button" onClick={onOpenJoinCode}>
            <KeyRound size={15} /> Join with code
          </button>
          <button type="button" className="main-button" onClick={onOpenCreateTeam}>
            <UserPlus size={16} /> Create team
          </button>
        </div>
      </div>

      {!teams.length ? (
        <div className="welcome-card">
          <span className="small-kicker">TEAMS</span>
          <h1>Create a team or join with a code.</h1>
          <p>
            Each team gets its own join code (<code>TM-...</code>). Share it with teammates, accept
            their join requests, and enter multiple hackathons together.
          </p>
          <div className="welcome-actions">
            <button type="button" className="main-button" onClick={onOpenCreateTeam}>
              <UserPlus size={16} /> Create your first team
            </button>
            <button type="button" className="quiet-button" onClick={onOpenJoinCode}>
              <KeyRound size={16} /> Join with code
            </button>
          </div>
        </div>
      ) : (
        <div className="overview-grid">
          {teams.map((team) => {
            const approvedMembers = (team.members || []).filter((m) => m.status !== 'pending');
            const pendingCount = (team.members || []).filter((m) => m.status === 'pending').length;
            const membersCount = approvedMembers.length + 1;
            const hacksCount = team.hackathons?.length || 0;
            return (
              <article
                key={team.id}
                className="overview-card"
                role="button"
                tabIndex={0}
                onClick={() => onOpenTeam(team.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenTeam(team.id);
                  }
                }}
              >
                <div className="overview-card-top">
                  <div className="overview-card-badges">
                    <span className="role-pill">
                      {team.access_role === 'owner' ? 'Admin' : team.access_role || 'Member'}
                    </span>
                    {team.join_code && (
                      <span className="overview-code-chip" title="Team join code">
                        {team.join_code}
                      </span>
                    )}
                    {pendingCount > 0 && (
                      <span className="pending-count-chip">{pendingCount} pending</span>
                    )}
                  </div>
                  <span className="overview-no-deadline">
                    {membersCount} member{membersCount === 1 ? '' : 's'}
                  </span>
                </div>

                <h2 className="overview-card-title">{team.name}</h2>

                <div className="team-card-section">
                  <small className="team-card-label">
                    <Users size={12} /> Approved members
                  </small>
                  <div className="overview-chips">
                    {approvedMembers.length ? (
                      approvedMembers.slice(0, 4).map((m) => (
                        <span key={m.email} className="overview-chip">
                          {m.name || m.email.split('@')[0]}
                        </span>
                      ))
                    ) : (
                      <span className="overview-no-deadline">Only you so far</span>
                    )}
                    {approvedMembers.length > 4 && (
                      <span className="overview-chip">+{approvedMembers.length - 4} more</span>
                    )}
                  </div>
                </div>

                <div className="overview-card-foot">
                  <small>
                    <Layers size={12} /> {hacksCount} hackathon{hacksCount === 1 ? '' : 's'} entered
                  </small>
                  <span className="overview-open">
                    Open team <ArrowRight size={14} />
                  </span>
                </div>
              </article>
            );
          })}

          <button type="button" className="overview-add-card" onClick={onOpenCreateTeam}>
            <span className="overview-add-icon">
              <UserPlus size={20} />
            </span>
            <b>Create team</b>
            <small>Generate code &amp; enter hackathons</small>
          </button>
        </div>
      )}
    </div>
  );
}

export function TeamDetailView({
  team,
  session,
  currentUserName,
  allHackathons,
  onCopyText,
  onRotateTeamCode,
  onBackToTeams,
  onRenameTeam,
  onDeleteTeam,
  onApproveMember,
  onChangeMemberRole,
  onRemoveMember,
  onEnterHackathons,
  onRemoveHackathonFromTeam,
  onOpenHackathon,
}) {
  const [nameDraft, setNameDraft] = useState(team.name);
  const [codeRotating, setCodeRotating] = useState(false);
  const [requestRoles, setRequestRoles] = useState({});
  const [enterOpen, setEnterOpen] = useState(false);
  const [newHackRows, setNewHackRows] = useState([{ name: '', deadline: '', status: 'Upcoming' }]);
  const [selectedExistingIds, setSelectedExistingIds] = useState([]);
  const [enterBusy, setEnterBusy] = useState(false);

  useEffect(() => {
    setNameDraft(team.name);
    setEnterOpen(false);
    setNewHackRows([{ name: '', deadline: '', status: 'Upcoming' }]);
    setSelectedExistingIds([]);
  }, [team.id, team.name]);

  const isOwner = team.owner_id === session?.user?.id;
  const canEditTeam = isOwner || team.access_role === 'editor';
  const pendingMembers = (team.members || []).filter((m) => m.status === 'pending');
  const approvedMembers = (team.members || []).filter((m) => m.status !== 'pending');
  const linkedIds = new Set((team.hackathons || []).map((h) => h.id));
  const linkableHackathons = (allHackathons || []).filter(
    (h) => !linkedIds.has(h.id) && (h.user_id === session?.user?.id || h.access_role === 'editor')
  );

  async function handleRotate() {
    if (!isOwner || codeRotating) return;
    setCodeRotating(true);
    await onRotateTeamCode(team.id);
    setCodeRotating(false);
  }

  function toggleExistingSelection(id) {
    setSelectedExistingIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function submitEnterHackathons(e) {
    e.preventDefault();
    const cleanedNew = newHackRows
      .filter((r) => r.name.trim())
      .map((r) => ({
        name: r.name.trim(),
        deadline: r.deadline || null,
        status: r.status || 'Upcoming',
      }));
    if (!cleanedNew.length && !selectedExistingIds.length) return;
    setEnterBusy(true);
    const ok = await onEnterHackathons(team.id, {
      newHackathons: cleanedNew,
      existingHackathonIds: selectedExistingIds,
    });
    setEnterBusy(false);
    if (ok) {
      setNewHackRows([{ name: '', deadline: '', status: 'Upcoming' }]);
      setSelectedExistingIds([]);
      setEnterOpen(false);
    }
  }

  return (
    <div className="team-detail-page">
      <div className="detail-crumb-row">
        <button type="button" className="back-to-all" onClick={onBackToTeams}>
          <ArrowLeft size={14} /> All teams
        </button>
      </div>

      <div className="workspace-header">
        <div className="workspace-title-block">
          <span className="small-kicker">TEAM WORKSPACE</span>
          <div className="workspace-title-row">
            <input
              className="workspace-title"
              aria-label="Team name"
              value={nameDraft}
              disabled={!isOwner}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={() => {
                if (isOwner && nameDraft.trim() && nameDraft.trim() !== team.name) {
                  onRenameTeam(team.id, nameDraft.trim());
                } else {
                  setNameDraft(team.name);
                }
              }}
            />
            <span className="role-pill">{isOwner ? 'Admin' : team.access_role || 'Member'}</span>
            {team.join_code && (
              <div className="join-code-pill">
                <KeyRound size={13} />
                <span className="join-code-label">Team code</span>
                <code className="join-code-value">{team.join_code}</code>
                <button
                  type="button"
                  className="code-mini-btn"
                  title="Copy team code"
                  aria-label="Copy team code"
                  onClick={() => onCopyText(team.join_code, `Copied code ${team.join_code}`)}
                >
                  <Copy size={12} />
                </button>
                {isOwner && (
                  <button
                    type="button"
                    className="code-mini-btn"
                    title="Generate new team code"
                    aria-label="Generate new team code"
                    disabled={codeRotating}
                    onClick={handleRotate}
                  >
                    <RefreshCw size={12} />
                  </button>
                )}
              </div>
            )}
          </div>
          <p>
            Share the team code so teammates can request access, accept them as admin, and enter
            multiple hackathons together.
          </p>
        </div>
        <div className="header-buttons">
          {canEditTeam && (
            <button
              type="button"
              className="main-button"
              onClick={() => setEnterOpen((v) => !v)}
            >
              <Plus size={16} /> Enter hackathons
            </button>
          )}
          {isOwner && (
            <button
              type="button"
              className="icon-button danger-icon"
              title="Delete team"
              onClick={() => onDeleteTeam(team)}
            >
              <Trash2 size={17} />
            </button>
          )}
        </div>
      </div>

      {isOwner && pendingMembers.length > 0 && (
        <section className="pending-requests-panel" aria-label="Pending team join requests">
          <div className="pending-panel-head">
            <div className="pending-title-wrap">
              <UserCheck size={16} />
              <div>
                <b>
                  {pendingMembers.length} pending join request
                  {pendingMembers.length === 1 ? '' : 's'}
                </b>
                <small>Accept requests from teammates who entered code {team.join_code}.</small>
              </div>
            </div>
          </div>
          <div className="pending-list">
            {pendingMembers.map((req) => {
              const label = req.name || req.email.split('@')[0];
              const chosenRole = requestRoles[req.email] || 'editor';
              return (
                <div className="pending-row" key={req.email}>
                  <span className={`member-avatar ${getTone(label)}`}>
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
                      setRequestRoles((prev) => ({ ...prev, [req.email]: e.target.value }))
                    }
                  >
                    <option value="editor">editor</option>
                    <option value="viewer">viewer</option>
                  </select>
                  <button
                    type="button"
                    className="main-button note-btn"
                    onClick={() => onApproveMember(team.id, req.email, chosenRole)}
                  >
                    <Check size={14} /> Accept
                  </button>
                  <button
                    type="button"
                    className="quiet-button note-btn danger-btn"
                    onClick={() => onRemoveMember(team.id, req.email)}
                  >
                    <X size={14} /> Decline
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {enterOpen && canEditTeam && (
        <section className="team-enter-panel" aria-label="Enter multiple hackathons">
          <div className="panel-heading">
            <div>
              <span className="small-kicker">ENTER MULTIPLE HACKATHONS</span>
              <h2>Add hackathons for {team.name}</h2>
            </div>
            <button
              type="button"
              className="icon-button"
              aria-label="Close enter hackathons panel"
              onClick={() => setEnterOpen(false)}
            >
              <X size={17} />
            </button>
          </div>
          <form className="team-enter-form" onSubmit={submitEnterHackathons}>
            <div className="team-subblock">
              <div className="team-subblock-head">
                <b>Create new hackathons for this team</b>
                <button
                  type="button"
                  className="quiet-button note-btn"
                  onClick={() =>
                    setNewHackRows((rows) => [
                      ...rows,
                      { name: '', deadline: '', status: 'Upcoming' },
                    ])
                  }
                >
                  <Plus size={13} /> Add another hackathon
                </button>
              </div>
              <div className="dynamic-rows">
                {newHackRows.map((row, idx) => (
                  <div className="dynamic-row dynamic-row-hack" key={idx}>
                    <input
                      type="text"
                      aria-label={`New hackathon ${idx + 1} name`}
                      placeholder={`Hackathon ${idx + 1} name (e.g. HackMIT)`}
                      value={row.name}
                      onChange={(e) =>
                        setNewHackRows((rows) =>
                          rows.map((item, i) =>
                            i === idx ? { ...item, name: e.target.value } : item
                          )
                        )
                      }
                    />
                    <select
                      aria-label={`New hackathon ${idx + 1} status`}
                      value={row.status || 'Upcoming'}
                      onChange={(e) =>
                        setNewHackRows((rows) =>
                          rows.map((item, i) =>
                            i === idx ? { ...item, status: e.target.value } : item
                          )
                        )
                      }
                    >
                      {STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      aria-label={`New hackathon ${idx + 1} deadline`}
                      value={row.deadline}
                      onChange={(e) =>
                        setNewHackRows((rows) =>
                          rows.map((item, i) =>
                            i === idx ? { ...item, deadline: e.target.value } : item
                          )
                        )
                      }
                    />
                    {newHackRows.length > 1 && (
                      <button
                        type="button"
                        className="icon-button danger-icon"
                        aria-label={`Remove hackathon row ${idx + 1}`}
                        onClick={() =>
                          setNewHackRows((rows) => rows.filter((_, i) => i !== idx))
                        }
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {linkableHackathons.length > 0 && (
              <div className="team-subblock">
                <b>Or select existing hackathons</b>
                <div className="existing-hack-checks">
                  {linkableHackathons.map((h) => (
                    <label className="existing-hack-option" key={h.id}>
                      <input
                        type="checkbox"
                        checked={selectedExistingIds.includes(h.id)}
                        onChange={() => toggleExistingSelection(h.id)}
                      />
                      <span>{h.name}</span>
                      {h.deadline && <small>{formatDate(h.deadline)}</small>}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="confirm-actions">
              <button
                type="button"
                className="quiet-button"
                disabled={enterBusy}
                onClick={() => setEnterOpen(false)}
              >
                Cancel
              </button>
              <button
                className="main-button"
                disabled={
                  enterBusy ||
                  (!newHackRows.some((r) => r.name.trim()) && !selectedExistingIds.length)
                }
              >
                <Layers size={15} />{' '}
                {enterBusy ? 'Entering hackathons…' : 'Enter selected hackathons'}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="content-grid">
        <section className="notes-panel">
          <div className="panel-heading">
            <div>
              <span className="small-kicker">TEAM ROSTER</span>
              <h2>Approved members ({approvedMembers.length + 1})</h2>
            </div>
          </div>

          {team.join_code && (
            <div className="share-code-box">
              <div>
                <span className="small-kicker">TEAM JOIN CODE</span>
                <div className="share-code-row">
                  <code className="share-code-value">{team.join_code}</code>
                  <button
                    type="button"
                    className="quiet-button note-btn"
                    onClick={() => onCopyText(team.join_code, `Copied code ${team.join_code}`)}
                  >
                    <Copy size={13} /> Copy code
                  </button>
                  {isOwner && (
                    <button
                      type="button"
                      className="quiet-button note-btn"
                      disabled={codeRotating}
                      onClick={handleRotate}
                    >
                      <RefreshCw size={13} /> {codeRotating ? 'Rotating…' : 'New code'}
                    </button>
                  )}
                </div>
                <small className="share-code-hint">
                  Teammates enter this code under Join with code, then wait for the team admin to
                  accept their request.
                </small>
              </div>
            </div>
          )}

          <div className="member-list">
            <div className="member-row">
              <span className={`member-avatar ${getTone(isOwner ? currentUserName : team.name)}`}>
                {(isOwner ? currentUserName : team.name || 'T').slice(0, 1).toUpperCase()}
              </span>
              <div>
                <b>{isOwner ? `${currentUserName} (Admin)` : 'Team admin'}</b>
                <small>{isOwner ? session.user.email : team.owner_id}</small>
              </div>
              <span className="role-pill">Admin</span>
            </div>

            {approvedMembers.map((member) => {
              const label = member.name || member.email.split('@')[0];
              return (
                <div className="member-row" key={member.email}>
                  <span className={`member-avatar ${getTone(label)}`}>
                    {label.slice(0, 1).toUpperCase()}
                  </span>
                  <div>
                    <b>
                      {label} <span className="member-email-inline">({member.email})</span>
                    </b>
                    <small>
                      {member.role === 'editor'
                        ? 'Approved · edits notes & files across all team hackathons'
                        : 'Approved · viewer across all team hackathons'}
                    </small>
                  </div>
                  {isOwner ? (
                    <select
                      className="role-select"
                      aria-label={`Role for ${member.email}`}
                      value={member.role}
                      onChange={(e) => onChangeMemberRole(team.id, member.email, e.target.value)}
                    >
                      <option value="editor">editor</option>
                      <option value="viewer">viewer</option>
                    </select>
                  ) : (
                    <span className="role-pill">{member.role}</span>
                  )}
                  {isOwner && (
                    <button
                      type="button"
                      className="icon-button danger-icon"
                      title="Remove member"
                      onClick={() => onRemoveMember(team.id, member.email)}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              );
            })}
            {!approvedMembers.length && (
              <p className="no-members">
                No accepted teammates yet. Share code <code>{team.join_code}</code> to let teammates
                request access.
              </p>
            )}
          </div>
        </section>

        <section className="files-panel">
          <div className="panel-heading">
            <div>
              <span className="small-kicker">MULTI-HACKATHON ACCESS</span>
              <h2>Hackathons entered ({team.hackathons?.length || 0})</h2>
            </div>
            {canEditTeam && !enterOpen && (
              <button
                type="button"
                className="quiet-button note-btn"
                onClick={() => setEnterOpen(true)}
              >
                <Plus size={14} /> Add hackathons
              </button>
            )}
          </div>

          {!team.hackathons?.length ? (
            <div className="empty-notes">
              This team hasn&apos;t entered any hackathons yet. Click <b>Enter hackathons</b> to
              create or link multiple hackathons for your team.
            </div>
          ) : (
            <div className="team-hackathons-list">
              {team.hackathons.map((hack) => (
                <article className="team-hack-row" key={hack.id}>
                  <button
                    type="button"
                    className="team-hack-main"
                    onClick={() => onOpenHackathon(hack.id)}
                  >
                    <div>
                      <b>
                        {hack.name}{' '}
                        <span className={`status-badge ${getStatusClass(hack.status)}`}>
                          {hack.status || 'Upcoming'}
                        </span>
                      </b>
                      <small>
                        {hack.deadline ? (
                          <>
                            <CalendarDays size={12} /> {formatDate(hack.deadline)}
                          </>
                        ) : (
                          'No deadline'
                        )}
                        {hack.join_code ? ` · Code ${hack.join_code}` : ''}
                      </small>
                    </div>
                    <span className="overview-open">
                      Open <ArrowRight size={14} />
                    </span>
                  </button>
                  {canEditTeam && (
                    <button
                      type="button"
                      className="icon-button danger-icon"
                      title={`Remove ${hack.name} from team`}
                      aria-label={`Remove ${hack.name} from team`}
                      onClick={() => onRemoveHackathonFromTeam(team.id, hack.id)}
                    >
                      <X size={15} />
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function CreateTeamModal({
  open,
  error,
  saving,
  onClose,
  onSubmit,
}) {
  const [teamName, setTeamName] = useState('');
  const [newHackRows, setNewHackRows] = useState([{ name: '', deadline: '', status: 'Upcoming' }]);

  useEffect(() => {
    if (open) {
      setTeamName('');
      setNewHackRows([{ name: '', deadline: '', status: 'Upcoming' }]);
    }
  }, [open]);

  if (!open) return null;

  function handleFormSubmit(e) {
    e.preventDefault();
    if (!teamName.trim()) return;
    onSubmit({
      name: teamName.trim(),
      newHackathons: newHackRows
        .filter((r) => r.name.trim())
        .map((r) => ({
          name: r.name.trim(),
          deadline: r.deadline || null,
          status: r.status || 'Upcoming',
        })),
    });
  }

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <section
        className="confirm-dialog create-team-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-team-heading"
      >
        <div className="dialog-head">
          <div>
            <span className="small-kicker">CREATE TEAM &amp; CODE</span>
            <h2 id="create-team-heading">Create a team</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={19} />
          </button>
        </div>

        {error && (
          <p className="modal-inline-error" role="alert">
            {error}
          </p>
        )}

        <form className="new-hackathon-form" onSubmit={handleFormSubmit}>
          <label>
            1. Team name
            <input
              autoFocus
              type="text"
              required
              placeholder="e.g. ByteBuilders"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
            />
          </label>

          <div className="team-subblock">
            <div className="team-subblock-head">
              <b>2. Enter hackathons (optional — can add multiple)</b>
              <button
                type="button"
                className="quiet-button note-btn"
                onClick={() =>
                  setNewHackRows((rows) => [
                    ...rows,
                    { name: '', deadline: '', status: 'Upcoming' },
                  ])
                }
              >
                <Plus size={13} /> Add hackathon
              </button>
            </div>
            <div className="dynamic-rows">
              {newHackRows.map((row, idx) => (
                <div className="dynamic-row dynamic-row-hack" key={idx}>
                  <input
                    type="text"
                    aria-label={`Team hackathon ${idx + 1} name`}
                    placeholder={`Hackathon ${idx + 1} name (optional)`}
                    value={row.name}
                    onChange={(e) =>
                      setNewHackRows((rows) =>
                        rows.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                      )
                    }
                  />
                  <select
                    aria-label={`Team hackathon ${idx + 1} status`}
                    value={row.status || 'Upcoming'}
                    onChange={(e) =>
                      setNewHackRows((rows) =>
                        rows.map((item, i) =>
                          i === idx ? { ...item, status: e.target.value } : item
                        )
                      )
                    }
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    aria-label={`Team hackathon ${idx + 1} deadline`}
                    value={row.deadline}
                    onChange={(e) =>
                      setNewHackRows((rows) =>
                        rows.map((item, i) =>
                          i === idx ? { ...item, deadline: e.target.value } : item
                        )
                      )
                    }
                  />
                  {newHackRows.length > 1 && (
                    <button
                      type="button"
                      className="icon-button danger-icon"
                      aria-label={`Remove team hackathon ${idx + 1}`}
                      onClick={() =>
                        setNewHackRows((rows) => rows.filter((_, i) => i !== idx))
                      }
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="invite-from-banner">
            <KeyRound size={14} />
            <span>
              A unique team code (<code>TM-XXXXXX</code>) will be generated automatically. Teammates
              join with that code, and you accept them as admin.
            </span>
          </div>

          <div className="confirm-actions">
            <button
              type="button"
              className="quiet-button"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </button>
            <button className="main-button" disabled={saving || !teamName.trim()}>
              <Plus size={15} /> {saving ? 'Creating team…' : 'Create team & code'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export function AdminRequestsView({
  requests,
  refreshing,
  onRefresh,
  onAccept,
  onDecline,
  onOpenTeam,
  onOpenHackathon,
}) {
  const [rolesByKey, setRolesByKey] = useState({});
  const [busyKey, setBusyKey] = useState('');

  async function handleAccept(req) {
    setBusyKey(req.key);
    await onAccept(req, rolesByKey[req.key] || req.role || 'editor');
    setBusyKey('');
  }

  async function handleDecline(req) {
    setBusyKey(req.key);
    await onDecline(req);
    setBusyKey('');
  }

  return (
    <div className="overview-page">
      <div className="overview-header">
        <div>
          <span className="small-kicker">ADMIN APPROVALS</span>
          <h1>
            Join requests <span className="overview-count">{requests.length}</span>
          </h1>
          <p>
            Review every teammate requesting access with your hackathon or team code, see which
            team and hackathon they belong to, and accept or decline here.
          </p>
        </div>
        <div className="overview-actions">
          <button
            type="button"
            className="quiet-button"
            disabled={refreshing}
            onClick={onRefresh}
          >
            <RefreshCw size={15} /> {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {!requests.length ? (
        <div className="welcome-card">
          <span className="small-kicker">NO PENDING REQUESTS</span>
          <h1>All caught up.</h1>
          <p>
            When a teammate enters one of your hackathon (<code>HB-...</code>) or team (
            <code>TM-...</code>) codes under Join with code, their request will show up here for
            approval.
          </p>
        </div>
      ) : (
        <div className="requests-inbox-list">
          {requests.map((req) => {
            const label = req.requesterName || req.requesterEmail.split('@')[0];
            const selectedRole = rolesByKey[req.key] || req.role || 'editor';
            const isBusy = busyKey === req.key;
            return (
              <article className="request-inbox-card" key={req.key}>
                <div className="request-inbox-main">
                  <div className="request-requester-row">
                    <span className={`member-avatar ${getTone(label)}`}>
                      {label.slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <b>
                        {label}{' '}
                        <span className="member-email-inline">({req.requesterEmail})</span>
                      </b>
                      <small>
                        Requested{' '}
                        {req.createdAt
                          ? new Date(req.createdAt).toLocaleString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              hour: 'numeric',
                              minute: '2-digit',
                            })
                          : 'recently'}
                      </small>
                    </div>
                    <span className="role-pill">
                      {req.kind === 'team' ? 'Team request' : 'Hackathon request'}
                    </span>
                    {req.joinCode && <span className="overview-code-chip">{req.joinCode}</span>}
                  </div>

                  <div className="request-meta-grid">
                    <div className="request-meta-item">
                      <span className="request-meta-label">Team name</span>
                      {req.teamId && req.teamName ? (
                        <button
                          type="button"
                          className="request-meta-link"
                          onClick={() => onOpenTeam(req.teamId)}
                        >
                          <Users size={13} /> {req.teamName}
                        </button>
                      ) : (
                        <span className="request-meta-muted">No team linked</span>
                      )}
                    </div>
                    <div className="request-meta-item">
                      <span className="request-meta-label">Hackathon name</span>
                      {req.hackathonId && req.hackathonName ? (
                        <button
                          type="button"
                          className="request-meta-link"
                          onClick={() => onOpenHackathon(req.hackathonId)}
                        >
                          <Layers size={13} /> {req.hackathonName}
                        </button>
                      ) : (
                        <span className="request-meta-muted">No hackathons yet</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="request-inbox-actions">
                  <select
                    className="role-select"
                    aria-label={`Role for ${req.requesterEmail}`}
                    value={selectedRole}
                    disabled={isBusy}
                    onChange={(e) =>
                      setRolesByKey((prev) => ({ ...prev, [req.key]: e.target.value }))
                    }
                  >
                    <option value="editor">editor</option>
                    <option value="viewer">viewer</option>
                  </select>
                  <button
                    type="button"
                    className="main-button note-btn"
                    disabled={isBusy}
                    onClick={() => handleAccept(req)}
                  >
                    <Check size={14} /> Accept
                  </button>
                  <button
                    type="button"
                    className="quiet-button note-btn danger-btn"
                    disabled={isBusy}
                    onClick={() => handleDecline(req)}
                  >
                    <X size={14} /> Decline
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
