import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Copy,
  Layers,
  Mail,
  Plus,
  Send,
  Trash2,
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

function TeamInviteDeliveryBanner({
  summary,
  onCopy,
  onSendLoginLink,
  onDismiss,
}) {
  if (!summary || !summary.emailDeliveries?.length) return null;
  const sentCount = summary.emailDeliveries.filter((d) => d.sent).length;
  const totalCount = summary.emailDeliveries.length;

  return (
    <section className={`team-delivery-panel ${sentCount === totalCount ? 'is-sent' : ''}`}>
      <div className="team-delivery-head">
        <div className="delivery-status">
          {sentCount === totalCount ? <Check size={16} /> : <Mail size={16} />}
          <div>
            <b>
              {sentCount === totalCount
                ? `Automatically emailed invitations to all ${totalCount} member${totalCount === 1 ? '' : 's'}`
                : `${totalCount} team invitation${totalCount === 1 ? '' : 's'} prepared for ${summary.teamName}`}
            </b>
            <small>
              {sentCount === totalCount
                ? 'Teammates can click the link in their email to sign in and open the team and its hackathons.'
                : 'Automatic server email (SMTP/Resend) is not configured yet — send in 1 click via Gmail or copy the invite below.'}
            </small>
          </div>
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label="Dismiss invitation summary"
          onClick={onDismiss}
        >
          <X size={16} />
        </button>
      </div>

      {sentCount < totalCount && (
        <div className="delivery-actions">
          {summary.batchGmailUrl && (
            <a
              className="main-button note-btn"
              href={summary.batchGmailUrl}
              target="_blank"
              rel="noreferrer"
            >
              <Mail size={14} /> Send all via Gmail
            </a>
          )}
          {summary.batchMailtoUrl && (
            <a className="quiet-button note-btn" href={summary.batchMailtoUrl}>
              <Mail size={14} /> Open Mail App
            </a>
          )}
          {summary.batchInviteText && (
            <button
              type="button"
              className="quiet-button note-btn"
              onClick={() => onCopy(summary.batchInviteText)}
            >
              <Copy size={14} /> Copy invite
            </button>
          )}
        </div>
      )}

      <div className="team-delivery-list">
        {summary.emailDeliveries.map((d) => (
          <div className="team-delivery-row" key={d.toEmail}>
            <span className="team-delivery-recipient">
              <b>{d.teammateName || d.toEmail}</b>
              <small>{d.toEmail}</small>
            </span>
            <span className={`team-delivery-pill ${d.sent ? 'is-sent' : ''}`}>
              {d.sent ? `Sent via ${d.provider}` : 'Ready to send'}
            </span>
            {!d.sent && (
              <div className="team-delivery-row-actions">
                <a
                  className="quiet-button note-btn"
                  href={d.gmailComposeUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Mail size={12} /> Gmail
                </a>
                <button
                  type="button"
                  className="quiet-button note-btn"
                  onClick={() => onSendLoginLink(d.toEmail)}
                >
                  <Send size={12} /> Login link
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export function TeamsOverviewView({ teams, onOpenCreateTeam, onOpenTeam }) {
  return (
    <div className="overview-page">
      <div className="overview-header">
        <div>
          <span className="small-kicker">TEAM COLLABORATION</span>
          <h1>
            All teams <span className="overview-count">{teams.length}</span>
          </h1>
          <p>
            Create a team with member names & email IDs, send invitations automatically, and enter
            multiple hackathons together.
          </p>
        </div>
        <div className="overview-actions">
          <button type="button" className="main-button" onClick={onOpenCreateTeam}>
            <UserPlus size={16} /> Create team
          </button>
        </div>
      </div>

      {!teams.length ? (
        <div className="welcome-card">
          <span className="small-kicker">TEAMS</span>
          <h1>Build your hackathon team once.</h1>
          <p>
            Add your teammates&apos; names and email addresses, send automatic invitations, and
            enter multiple hackathons together with shared notes and files.
          </p>
          <button type="button" className="main-button" onClick={onOpenCreateTeam}>
            <UserPlus size={16} /> Create your first team
          </button>
        </div>
      ) : (
        <div className="overview-grid">
          {teams.map((team) => {
            const membersCount = (team.members?.length || 0) + 1;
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
                  <span className="role-pill">
                    {team.access_role === 'owner' ? 'Owner' : team.access_role || 'Member'}
                  </span>
                  <span className="overview-no-deadline">
                    {membersCount} member{membersCount === 1 ? '' : 's'}
                  </span>
                </div>

                <h2 className="overview-card-title">{team.name}</h2>

                <div className="team-card-section">
                  <small className="team-card-label">
                    <Users size={12} /> Teammates
                  </small>
                  <div className="overview-chips">
                    {team.members?.length ? (
                      team.members.slice(0, 4).map((m) => (
                        <span key={m.email} className="overview-chip">
                          {m.name || m.email.split('@')[0]}
                        </span>
                      ))
                    ) : (
                      <span className="overview-no-deadline">Only you so far</span>
                    )}
                    {(team.members?.length || 0) > 4 && (
                      <span className="overview-chip">+{team.members.length - 4} more</span>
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
            <small>Invite members & enter hackathons</small>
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
  inviteSummary,
  onDismissInviteSummary,
  onCopyText,
  onSendLoginLink,
  onBackToTeams,
  onRenameTeam,
  onDeleteTeam,
  onAddMember,
  onChangeMemberRole,
  onRemoveMember,
  onEnterHackathons,
  onRemoveHackathonFromTeam,
  onOpenHackathon,
}) {
  const [nameDraft, setNameDraft] = useState(team.name);
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState('editor');
  const [memberBusy, setMemberBusy] = useState(false);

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
  const linkedIds = new Set((team.hackathons || []).map((h) => h.id));
  const linkableHackathons = (allHackathons || []).filter(
    (h) => !linkedIds.has(h.id) && (h.user_id === session?.user?.id || h.access_role === 'editor')
  );

  async function submitMember(e) {
    e.preventDefault();
    if (!memberEmail.trim()) return;
    setMemberBusy(true);
    const ok = await onAddMember(team.id, {
      name: memberName.trim(),
      email: memberEmail.trim(),
      role: memberRole,
    });
    setMemberBusy(false);
    if (ok) {
      setMemberName('');
      setMemberEmail('');
    }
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
            <span className="role-pill">{isOwner ? 'Owner' : team.access_role || 'Member'}</span>
          </div>
          <p>
            Members automatically collaborate across every hackathon entered by this team.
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

      <TeamInviteDeliveryBanner
        summary={inviteSummary}
        onCopy={onCopyText}
        onSendLoginLink={onSendLoginLink}
        onDismiss={onDismissInviteSummary}
      />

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
              <h2>Members ({(team.members?.length || 0) + 1})</h2>
            </div>
          </div>

          <div className="member-list">
            <div className="member-row">
              <span className={`member-avatar ${getTone(isOwner ? currentUserName : team.name)}`}>
                {(isOwner ? currentUserName : team.name || 'T').slice(0, 1).toUpperCase()}
              </span>
              <div>
                <b>{isOwner ? `${currentUserName} (Owner)` : 'Team owner'}</b>
                <small>{isOwner ? session.user.email : team.owner_id}</small>
              </div>
              <span className="role-pill">Owner</span>
            </div>

            {(team.members || []).map((member) => {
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
                        ? 'Auto-access to edit notes & files in all team hackathons'
                        : 'Viewer across all team hackathons'}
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
          </div>

          {isOwner && (
            <form className="invite-form" onSubmit={submitMember}>
              <div className="invite-from-banner">
                <Mail size={14} />
                <span>
                  Add a member &amp; send automatic invite from <b>{session.user.email}</b>
                </span>
              </div>
              <div className="invite-grid-two">
                <label>
                  Member name
                  <input
                    type="text"
                    placeholder="e.g. Misari"
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                  />
                </label>
                <label>
                  Role
                  <select
                    value={memberRole}
                    onChange={(e) => setMemberRole(e.target.value)}
                  >
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                </label>
              </div>
              <label>
                Member email ID
                <input
                  type="email"
                  required
                  placeholder="teammate@example.com"
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                />
              </label>
              <button className="main-button" disabled={memberBusy || !memberEmail.trim()}>
                <UserPlus size={15} />{' '}
                {memberBusy ? 'Adding & inviting…' : 'Add member & send invite'}
              </button>
            </form>
          )}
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
  sessionEmail,
  existingHackathons,
  saving,
  onClose,
  onSubmit,
}) {
  const [teamName, setTeamName] = useState('');
  const [memberRows, setMemberRows] = useState([{ name: '', email: '' }]);
  const [newHackRows, setNewHackRows] = useState([{ name: '', deadline: '', status: 'Upcoming' }]);
  const [selectedExistingIds, setSelectedExistingIds] = useState([]);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (open) {
      setTeamName('');
      setMemberRows([{ name: '', email: '' }]);
      setNewHackRows([{ name: '', deadline: '', status: 'Upcoming' }]);
      setSelectedExistingIds([]);
      setNote('');
    }
  }, [open]);

  if (!open) return null;

  const editableExisting = (existingHackathons || []).filter(
    (h) => h.access_role === 'owner' || h.access_role === 'editor'
  );

  function toggleExisting(id) {
    setSelectedExistingIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    if (!teamName.trim()) return;
    onSubmit({
      name: teamName.trim(),
      members: memberRows
        .filter((r) => r.email.trim() || r.name.trim())
        .map((r) => ({
          name: r.name.trim(),
          email: r.email.trim(),
          role: 'editor',
        })),
      newHackathons: newHackRows
        .filter((r) => r.name.trim())
        .map((r) => ({
          name: r.name.trim(),
          deadline: r.deadline || null,
          status: r.status || 'Upcoming',
        })),
      existingHackathonIds: selectedExistingIds,
      sendEmail: true,
      message: note.trim(),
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
            <span className="small-kicker">CREATE TEAM</span>
            <h2 id="create-team-heading">Create a team &amp; send invitations</h2>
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
              <b>2. Team members &amp; email IDs</b>
              <button
                type="button"
                className="quiet-button note-btn"
                onClick={() => setMemberRows((rows) => [...rows, { name: '', email: '' }])}
              >
                <Plus size={13} /> Add member
              </button>
            </div>
            <div className="dynamic-rows">
              {memberRows.map((row, idx) => (
                <div className="dynamic-row" key={idx}>
                  <input
                    type="text"
                    aria-label={`Member ${idx + 1} name`}
                    placeholder={`Member ${idx + 1} name (e.g. Riddhi)`}
                    value={row.name}
                    onChange={(e) =>
                      setMemberRows((rows) =>
                        rows.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                      )
                    }
                  />
                  <input
                    type="email"
                    required={idx === 0 || Boolean(row.name.trim())}
                    aria-label={`Member ${idx + 1} email`}
                    placeholder="Email ID (e.g. teammate@gmail.com)"
                    value={row.email}
                    onChange={(e) =>
                      setMemberRows((rows) =>
                        rows.map((item, i) =>
                          i === idx ? { ...item, email: e.target.value } : item
                        )
                      )
                    }
                  />
                  {memberRows.length > 1 && (
                    <button
                      type="button"
                      className="icon-button danger-icon"
                      aria-label={`Remove member ${idx + 1}`}
                      onClick={() =>
                        setMemberRows((rows) => rows.filter((_, i) => i !== idx))
                      }
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="team-subblock">
              <div className="team-subblock-head">
                <b>3. Enter hackathons (optional — can add multiple)</b>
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

            {editableExisting.length > 0 && (
              <div className="existing-hack-checks">
                {editableExisting.map((h) => (
                  <label className="existing-hack-option" key={h.id}>
                    <input
                      type="checkbox"
                      checked={selectedExistingIds.includes(h.id)}
                      onChange={() => toggleExisting(h.id)}
                    />
                    <span>{h.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <label>
            Welcome message (optional)
            <input
              type="text"
              placeholder="Let's build together!"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>

          <div className="invite-from-banner">
            <Mail size={14} />
            <span>
              Invitations are sent automatically once the team is created (from <b>{sessionEmail}</b>).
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
              <Send size={15} /> {saving ? 'Creating team…' : 'Create team & send invites'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
