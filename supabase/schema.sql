-- Hackathon Manager: workspaces, folders, private files, role-based collaboration, and activity log.
create table if not exists public.hackathons (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  status text not null default 'Planning'
    check (status in ('Planning', 'In progress', 'Completed')),
  location text not null default '',
  team text not null default '',
  idea text not null default '',
  notes text not null default '',
  links jsonb not null default '[]'::jsonb,
  color text not null default 'lavender',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.hackathons add column if not exists updated_at timestamptz not null default now();
alter table public.hackathons drop column if exists date;
alter table public.hackathons drop column if exists members;

create or replace function public.set_hackathons_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists hackathons_set_updated_at on public.hackathons;
create trigger hackathons_set_updated_at
  before update on public.hackathons
  for each row execute function public.set_hackathons_updated_at();

create table if not exists public.hackathon_members (
  hackathon_id text not null references public.hackathons(id) on delete cascade,
  email text not null,
  role text not null default 'editor' check (role in ('editor', 'viewer')),
  invited_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (hackathon_id, email),
  constraint hackathon_members_email_lower check (email = lower(email))
);

create index if not exists hackathon_members_email_idx
  on public.hackathon_members (email);

create table if not exists public.hackathon_folders (
  id uuid primary key default gen_random_uuid(),
  hackathon_id text not null references public.hackathons(id) on delete cascade,
  name text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create unique index if not exists hackathon_folders_name_unique
  on public.hackathon_folders (hackathon_id, lower(name));

create table if not exists public.hackathon_activity (
  id uuid primary key default gen_random_uuid(),
  hackathon_id text not null references public.hackathons(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  actor_email text not null default '',
  action text not null,
  summary text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists hackathon_activity_hackathon_created_idx
  on public.hackathon_activity (hackathon_id, created_at desc);

-- Non-recursive security-definer helpers for RLS checks across workspaces, members, folders, activity, and storage.
create or replace function public.is_hackathon_member(target_hackathon_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.hackathons h
    where h.id = target_hackathon_id
      and (
        h.user_id = (select auth.uid())
        or exists (
          select 1 from public.hackathon_members m
          where m.hackathon_id = h.id
            and m.email = lower(coalesce((select auth.jwt()->>'email'), ''))
        )
      )
  );
$$;

create or replace function public.can_edit_hackathon(target_hackathon_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.hackathons h
    where h.id = target_hackathon_id
      and (
        h.user_id = (select auth.uid())
        or exists (
          select 1 from public.hackathon_members m
          where m.hackathon_id = h.id
            and m.email = lower(coalesce((select auth.jwt()->>'email'), ''))
            and m.role = 'editor'
        )
      )
  );
$$;

create or replace function public.is_hackathon_owner(target_hackathon_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.hackathons h
    where h.id = target_hackathon_id
      and h.user_id = (select auth.uid())
  );
$$;

alter table public.hackathons enable row level security;
alter table public.hackathon_members enable row level security;
alter table public.hackathon_folders enable row level security;
alter table public.hackathon_activity enable row level security;

grant select, insert, update, delete on public.hackathons to authenticated;
grant select, insert, update, delete on public.hackathon_members to authenticated;
grant select, insert, delete on public.hackathon_folders to authenticated;
grant select, insert on public.hackathon_activity to authenticated;

drop policy if exists "Users can read their hackathons" on public.hackathons;
drop policy if exists "Users can create their hackathons" on public.hackathons;
drop policy if exists "Users can update their hackathons" on public.hackathons;
drop policy if exists "Users can delete their hackathons" on public.hackathons;

drop policy if exists "hackathons_select_owner_or_collaborator" on public.hackathons;
create policy "hackathons_select_owner_or_collaborator"
  on public.hackathons for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.hackathon_members m
      where m.hackathon_id = hackathons.id
        and m.email = lower(coalesce((select auth.jwt()->>'email'), ''))
    )
  );

drop policy if exists "hackathons_insert_owner" on public.hackathons;
create policy "hackathons_insert_owner"
  on public.hackathons for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "hackathons_update_owner_or_editor" on public.hackathons;
create policy "hackathons_update_owner_or_editor"
  on public.hackathons for update to authenticated
  using (public.can_edit_hackathon(id))
  with check (public.can_edit_hackathon(id));

drop policy if exists "hackathons_delete_owner" on public.hackathons;
create policy "hackathons_delete_owner"
  on public.hackathons for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "hackathon_members_select_inviter_or_invitee" on public.hackathon_members;
drop policy if exists "hackathon_members_select_member" on public.hackathon_members;
create policy "hackathon_members_select_member"
  on public.hackathon_members for select to authenticated
  using (
    email = lower(coalesce((select auth.jwt()->>'email'), ''))
    or invited_by = (select auth.uid())
    or public.is_hackathon_member(hackathon_id)
  );

drop policy if exists "hackathon_members_insert_owner" on public.hackathon_members;
create policy "hackathon_members_insert_owner"
  on public.hackathon_members for insert to authenticated
  with check (public.is_hackathon_owner(hackathon_id));

drop policy if exists "hackathon_members_update_owner" on public.hackathon_members;
create policy "hackathon_members_update_owner"
  on public.hackathon_members for update to authenticated
  using (public.is_hackathon_owner(hackathon_id))
  with check (public.is_hackathon_owner(hackathon_id));

drop policy if exists "hackathon_members_delete_owner" on public.hackathon_members;
create policy "hackathon_members_delete_owner"
  on public.hackathon_members for delete to authenticated
  using (public.is_hackathon_owner(hackathon_id));

drop policy if exists "hackathon_folders_select_collaborator" on public.hackathon_folders;
create policy "hackathon_folders_select_collaborator"
  on public.hackathon_folders for select to authenticated
  using (public.is_hackathon_member(hackathon_id));

drop policy if exists "hackathon_folders_insert_editor" on public.hackathon_folders;
create policy "hackathon_folders_insert_editor"
  on public.hackathon_folders for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and public.can_edit_hackathon(hackathon_id)
  );

drop policy if exists "hackathon_folders_delete_editor" on public.hackathon_folders;
create policy "hackathon_folders_delete_editor"
  on public.hackathon_folders for delete to authenticated
  using (public.can_edit_hackathon(hackathon_id));

drop policy if exists "hackathon_activity_select_member" on public.hackathon_activity;
create policy "hackathon_activity_select_member"
  on public.hackathon_activity for select to authenticated
  using (public.is_hackathon_member(hackathon_id));

drop policy if exists "hackathon_activity_insert_member" on public.hackathon_activity;
create policy "hackathon_activity_insert_member"
  on public.hackathon_activity for insert to authenticated
  with check (
    actor_id = (select auth.uid())
    and public.is_hackathon_member(hackathon_id)
  );

insert into storage.buckets (id, name, public, file_size_limit)
values ('hackathon-files', 'hackathon-files', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "hackathon_files_select_collaborator" on storage.objects;
create policy "hackathon_files_select_collaborator"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'hackathon-files'
    and public.is_hackathon_member((storage.foldername(name))[1])
  );

drop policy if exists "hackathon_files_insert_editor" on storage.objects;
create policy "hackathon_files_insert_editor"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'hackathon-files'
    and public.can_edit_hackathon((storage.foldername(name))[1])
  );

drop policy if exists "hackathon_files_update_editor" on storage.objects;
create policy "hackathon_files_update_editor"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'hackathon-files'
    and public.can_edit_hackathon((storage.foldername(name))[1])
  )
  with check (
    bucket_id = 'hackathon-files'
    and public.can_edit_hackathon((storage.foldername(name))[1])
  );

drop policy if exists "hackathon_files_delete_editor" on storage.objects;
create policy "hackathon_files_delete_editor"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'hackathon-files'
    and public.can_edit_hackathon((storage.foldername(name))[1])
  );

-- Backfill a default General folder for any existing workspace that has none.
insert into public.hackathon_folders (hackathon_id, name, created_by)
select h.id, 'General', h.user_id
from public.hackathons h
where not exists (
  select 1 from public.hackathon_folders f where f.hackathon_id = h.id
)
on conflict do nothing;


-- Collaborator display names, inviter email, and attributed team notes.
alter table public.hackathon_members add column if not exists name text not null default '';
alter table public.hackathon_members add column if not exists invited_by_email text not null default '';

create table if not exists public.hackathon_notes (
  id uuid primary key default gen_random_uuid(),
  hackathon_id text not null references public.hackathons(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  author_email text not null default '',
  updated_by_name text not null default '',
  updated_by_email text not null default '',
  content text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists hackathon_notes_hackathon_created_idx
  on public.hackathon_notes (hackathon_id, created_at desc);

create or replace function public.set_hackathon_notes_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists hackathon_notes_set_updated_at on public.hackathon_notes;
create trigger hackathon_notes_set_updated_at
  before update on public.hackathon_notes
  for each row execute function public.set_hackathon_notes_updated_at();

alter table public.hackathon_notes enable row level security;
grant select, insert, update, delete on public.hackathon_notes to authenticated;

drop policy if exists "hackathon_notes_select_member" on public.hackathon_notes;
create policy "hackathon_notes_select_member"
  on public.hackathon_notes for select to authenticated
  using (public.is_hackathon_member(hackathon_id));

drop policy if exists "hackathon_notes_insert_editor" on public.hackathon_notes;
create policy "hackathon_notes_insert_editor"
  on public.hackathon_notes for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and public.can_edit_hackathon(hackathon_id)
  );

drop policy if exists "hackathon_notes_update_editor" on public.hackathon_notes;
create policy "hackathon_notes_update_editor"
  on public.hackathon_notes for update to authenticated
  using (public.can_edit_hackathon(hackathon_id))
  with check (public.can_edit_hackathon(hackathon_id));

drop policy if exists "hackathon_notes_delete_editor" on public.hackathon_notes;
create policy "hackathon_notes_delete_editor"
  on public.hackathon_notes for delete to authenticated
  using (public.can_edit_hackathon(hackathon_id));

-- Backfill legacy single-string notes into attributed notes once.
insert into public.hackathon_notes (hackathon_id, author_id, author_name, author_email, content, created_at, updated_at)
select
  h.id,
  h.user_id,
  coalesce(
    nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(u.raw_user_meta_data->>'name'), ''),
    nullif(trim(u.raw_user_meta_data->>'user_name'), ''),
    split_part(coalesce(u.email, 'Owner'), '@', 1)
  ),
  coalesce(u.email, ''),
  h.notes,
  h.created_at,
  h.updated_at
from public.hackathons h
join auth.users u on u.id = h.user_id
where trim(coalesce(h.notes, '')) <> ''
  and not exists (
    select 1 from public.hackathon_notes n where n.hackathon_id = h.id
  );


-- Per-hackathon 4-step milestone checklist.
alter table public.hackathons
  add column if not exists milestones jsonb not null default '{"ps_done":false,"registration_done":false,"ppt_submitted":false,"result_announced":false}'::jsonb;

-- Single deadline date per hackathon.
alter table public.hackathons add column if not exists deadline date;

-- Hackathon join code & self-serve join-by-code RPC.
create or replace function public.generate_hackathon_join_code()
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  chars constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  candidate text;
  i integer;
  attempt integer;
begin
  for attempt in 1..30 loop
    candidate := 'HB-';
    for i in 1..6 loop
      candidate := candidate || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    if not exists (
      select 1 from public.hackathons h where upper(h.join_code) = candidate
    ) then
      return candidate;
    end if;
  end loop;
  raise exception 'Could not generate a unique hackathon join code.';
end;
$$;

alter table public.hackathons
  add column if not exists join_code text;

update public.hackathons
set join_code = public.generate_hackathon_join_code()
where join_code is null or trim(join_code) = '';

alter table public.hackathons
  alter column join_code set default public.generate_hackathon_join_code();

alter table public.hackathons
  alter column join_code set not null;

create unique index if not exists hackathons_join_code_unique
  on public.hackathons (upper(join_code));

create or replace function public.join_hackathon_by_code(invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_jwt jsonb := (select auth.jwt());
  v_email text;
  v_meta jsonb;
  v_name text;
  v_normalized text;
  v_hackathon record;
  v_existing_role text;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  v_email := lower(trim(coalesce(v_jwt->>'email', '')));
  if v_email = '' then
    raise exception 'Your account needs an email address to join a hackathon.';
  end if;

  v_meta := coalesce(v_jwt->'user_metadata', '{}'::jsonb);
  v_name := coalesce(
    nullif(trim(v_meta->>'full_name'), ''),
    nullif(trim(v_meta->>'name'), ''),
    nullif(trim(v_meta->>'user_name'), ''),
    split_part(v_email, '@', 1),
    'Member'
  );

  v_normalized := regexp_replace(upper(trim(coalesce(invite_code, ''))), '\s+', '', 'g');
  if v_normalized ~ '^[A-Z0-9]{6}$' then
    v_normalized := 'HB-' || v_normalized;
  end if;

  if v_normalized = '' then
    raise exception 'Please enter a hackathon code.';
  end if;

  select h.id, h.name, h.user_id
  into v_hackathon
  from public.hackathons h
  where upper(h.join_code) = v_normalized
  limit 1;

  if not found then
    raise exception 'Invalid hackathon code. Check the code and try again.';
  end if;

  if v_hackathon.user_id = v_uid then
    return jsonb_build_object(
      'hackathon_id', v_hackathon.id,
      'name', v_hackathon.name,
      'role', 'owner',
      'already_member', true
    );
  end if;

  select m.role
  into v_existing_role
  from public.hackathon_members m
  where m.hackathon_id = v_hackathon.id
    and m.email = v_email
  limit 1;

  if found then
    return jsonb_build_object(
      'hackathon_id', v_hackathon.id,
      'name', v_hackathon.name,
      'role', v_existing_role,
      'already_member', true
    );
  end if;

  insert into public.hackathon_members (
    hackathon_id,
    email,
    name,
    role,
    invited_by,
    invited_by_email
  )
  values (
    v_hackathon.id,
    v_email,
    v_name,
    'editor',
    v_hackathon.user_id,
    'join-code'
  )
  on conflict (hackathon_id, email) do nothing;

  insert into public.hackathon_activity (
    hackathon_id,
    actor_id,
    actor_email,
    action,
    summary
  )
  values (
    v_hackathon.id,
    v_uid,
    v_email,
    'member.joined_by_code',
    v_name || ' joined via hackathon code'
  );

  return jsonb_build_object(
    'hackathon_id', v_hackathon.id,
    'name', v_hackathon.name,
    'role', 'editor',
    'already_member', false
  );
end;
$$;

revoke all on function public.join_hackathon_by_code(text) from public, anon;
grant execute on function public.join_hackathon_by_code(text) to authenticated;

-- Teams: reusable team rosters with automatic invitations and multi-hackathon membership.
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_teams_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists teams_set_updated_at on public.teams;
create trigger teams_set_updated_at
  before update on public.teams
  for each row execute function public.set_teams_updated_at();

create table if not exists public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  email text not null,
  name text not null default '',
  role text not null default 'editor' check (role in ('editor', 'viewer')),
  invited_by uuid not null references auth.users(id) on delete cascade,
  invited_by_email text not null default '',
  created_at timestamptz not null default now(),
  primary key (team_id, email),
  constraint team_members_email_lower check (email = lower(email))
);

create index if not exists team_members_email_idx
  on public.team_members (email);

create table if not exists public.team_hackathons (
  team_id uuid not null references public.teams(id) on delete cascade,
  hackathon_id text not null references public.hackathons(id) on delete cascade,
  added_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (team_id, hackathon_id)
);

create index if not exists team_hackathons_hackathon_idx
  on public.team_hackathons (hackathon_id);

create or replace function public.is_team_owner(target_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.teams t
    where t.id = target_team_id
      and t.owner_id = (select auth.uid())
  );
$$;

create or replace function public.is_team_member(target_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.teams t
    where t.id = target_team_id
      and (
        t.owner_id = (select auth.uid())
        or exists (
          select 1 from public.team_members tm
          where tm.team_id = t.id
            and tm.email = lower(coalesce((select auth.jwt()->>'email'), ''))
        )
      )
  );
$$;

create or replace function public.can_edit_team(target_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.teams t
    where t.id = target_team_id
      and (
        t.owner_id = (select auth.uid())
        or exists (
          select 1 from public.team_members tm
          where tm.team_id = t.id
            and tm.email = lower(coalesce((select auth.jwt()->>'email'), ''))
            and tm.role = 'editor'
        )
      )
  );
$$;

-- Extend hackathon membership helpers so team members automatically access all team hackathons.
create or replace function public.is_hackathon_member(target_hackathon_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.hackathons h
    where h.id = target_hackathon_id
      and (
        h.user_id = (select auth.uid())
        or exists (
          select 1 from public.hackathon_members m
          where m.hackathon_id = h.id
            and m.email = lower(coalesce((select auth.jwt()->>'email'), ''))
        )
        or exists (
          select 1
          from public.team_hackathons th
          join public.team_members tm on tm.team_id = th.team_id
          where th.hackathon_id = h.id
            and tm.email = lower(coalesce((select auth.jwt()->>'email'), ''))
        )
      )
  );
$$;

create or replace function public.can_edit_hackathon(target_hackathon_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.hackathons h
    where h.id = target_hackathon_id
      and (
        h.user_id = (select auth.uid())
        or exists (
          select 1 from public.hackathon_members m
          where m.hackathon_id = h.id
            and m.email = lower(coalesce((select auth.jwt()->>'email'), ''))
            and m.role = 'editor'
        )
        or exists (
          select 1
          from public.team_hackathons th
          join public.team_members tm on tm.team_id = th.team_id
          where th.hackathon_id = h.id
            and tm.email = lower(coalesce((select auth.jwt()->>'email'), ''))
            and tm.role = 'editor'
        )
      )
  );
$$;

drop policy if exists "hackathons_select_owner_or_collaborator" on public.hackathons;
create policy "hackathons_select_owner_or_collaborator"
  on public.hackathons for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_hackathon_member(id)
  );

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_hackathons enable row level security;

grant select, insert, update, delete on public.teams to authenticated;
grant select, insert, update, delete on public.team_members to authenticated;
grant select, insert, delete on public.team_hackathons to authenticated;

drop policy if exists "teams_select_member" on public.teams;
create policy "teams_select_member"
  on public.teams for select to authenticated
  using (
    owner_id = (select auth.uid())
    or public.is_team_member(id)
  );

drop policy if exists "teams_insert_owner" on public.teams;
create policy "teams_insert_owner"
  on public.teams for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists "teams_update_owner" on public.teams;
create policy "teams_update_owner"
  on public.teams for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "teams_delete_owner" on public.teams;
create policy "teams_delete_owner"
  on public.teams for delete to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "team_members_select_member" on public.team_members;
create policy "team_members_select_member"
  on public.team_members for select to authenticated
  using (
    email = lower(coalesce((select auth.jwt()->>'email'), ''))
    or invited_by = (select auth.uid())
    or public.is_team_member(team_id)
  );

drop policy if exists "team_members_insert_owner" on public.team_members;
create policy "team_members_insert_owner"
  on public.team_members for insert to authenticated
  with check (public.is_team_owner(team_id));

drop policy if exists "team_members_update_owner" on public.team_members;
create policy "team_members_update_owner"
  on public.team_members for update to authenticated
  using (public.is_team_owner(team_id))
  with check (public.is_team_owner(team_id));

drop policy if exists "team_members_delete_owner" on public.team_members;
create policy "team_members_delete_owner"
  on public.team_members for delete to authenticated
  using (public.is_team_owner(team_id));

drop policy if exists "team_hackathons_select_member" on public.team_hackathons;
create policy "team_hackathons_select_member"
  on public.team_hackathons for select to authenticated
  using (
    public.is_team_member(team_id)
    or public.is_hackathon_member(hackathon_id)
  );

drop policy if exists "team_hackathons_insert_editor" on public.team_hackathons;
create policy "team_hackathons_insert_editor"
  on public.team_hackathons for insert to authenticated
  with check (
    added_by = (select auth.uid())
    and public.can_edit_team(team_id)
    and public.can_edit_hackathon(hackathon_id)
  );

drop policy if exists "team_hackathons_delete_editor" on public.team_hackathons;
create policy "team_hackathons_delete_editor"
  on public.team_hackathons for delete to authenticated
  using (public.can_edit_team(team_id));

-- Hackathon lifecycle status: Upcoming, Going on, Past.
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.hackathons'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.hackathons drop constraint if exists %I', c.conname);
  end loop;
end $$;

update public.hackathons
set status = case
  when status in ('Upcoming', 'Going on', 'Past') then status
  when status = 'In progress' then 'Going on'
  when status = 'Completed' then 'Past'
  else 'Upcoming'
end;

alter table public.hackathons
  alter column status set default 'Upcoming';

alter table public.hackathons
  add constraint hackathons_status_check
  check (status in ('Upcoming', 'Going on', 'Past'));

-- Code-only joining with admin approval (remove email invite requirement).
create or replace function public.generate_team_join_code()
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  chars constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  candidate text;
  i integer;
  attempt integer;
begin
  for attempt in 1..30 loop
    candidate := 'TM-';
    for i in 1..6 loop
      candidate := candidate || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    if not exists (
      select 1 from public.teams t where upper(t.join_code) = candidate
    ) then
      return candidate;
    end if;
  end loop;
  raise exception 'Could not generate a unique team join code.';
end;
$$;

alter table public.teams
  add column if not exists join_code text;

update public.teams
set join_code = public.generate_team_join_code()
where join_code is null or trim(join_code) = '';

alter table public.teams
  alter column join_code set default public.generate_team_join_code();

alter table public.teams
  alter column join_code set not null;

create unique index if not exists teams_join_code_unique
  on public.teams (upper(join_code));

alter table public.hackathon_members
  add column if not exists status text not null default 'approved';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.hackathon_members'::regclass
      and conname = 'hackathon_members_status_check'
  ) then
    alter table public.hackathon_members
      add constraint hackathon_members_status_check check (status in ('pending', 'approved'));
  end if;
end $$;

alter table public.team_members
  add column if not exists status text not null default 'approved';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.team_members'::regclass
      and conname = 'team_members_status_check'
  ) then
    alter table public.team_members
      add constraint team_members_status_check check (status in ('pending', 'approved'));
  end if;
end $$;

create or replace function public.is_team_member(target_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.teams t
    where t.id = target_team_id
      and (
        t.owner_id = (select auth.uid())
        or exists (
          select 1 from public.team_members tm
          where tm.team_id = t.id
            and tm.status = 'approved'
            and tm.email = lower(coalesce((select auth.jwt()->>'email'), ''))
        )
      )
  );
$$;

create or replace function public.can_edit_team(target_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.teams t
    where t.id = target_team_id
      and (
        t.owner_id = (select auth.uid())
        or exists (
          select 1 from public.team_members tm
          where tm.team_id = t.id
            and tm.status = 'approved'
            and tm.email = lower(coalesce((select auth.jwt()->>'email'), ''))
            and tm.role = 'editor'
        )
      )
  );
$$;

create or replace function public.is_hackathon_member(target_hackathon_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.hackathons h
    where h.id = target_hackathon_id
      and (
        h.user_id = (select auth.uid())
        or exists (
          select 1 from public.hackathon_members m
          where m.hackathon_id = h.id
            and m.status = 'approved'
            and m.email = lower(coalesce((select auth.jwt()->>'email'), ''))
        )
        or exists (
          select 1
          from public.team_hackathons th
          join public.team_members tm on tm.team_id = th.team_id
          where th.hackathon_id = h.id
            and tm.status = 'approved'
            and tm.email = lower(coalesce((select auth.jwt()->>'email'), ''))
        )
      )
  );
$$;

create or replace function public.can_edit_hackathon(target_hackathon_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.hackathons h
    where h.id = target_hackathon_id
      and (
        h.user_id = (select auth.uid())
        or exists (
          select 1 from public.hackathon_members m
          where m.hackathon_id = h.id
            and m.status = 'approved'
            and m.email = lower(coalesce((select auth.jwt()->>'email'), ''))
            and m.role = 'editor'
        )
        or exists (
          select 1
          from public.team_hackathons th
          join public.team_members tm on tm.team_id = th.team_id
          where th.hackathon_id = h.id
            and tm.status = 'approved'
            and tm.email = lower(coalesce((select auth.jwt()->>'email'), ''))
            and tm.role = 'editor'
        )
      )
  );
$$;

drop policy if exists "hackathon_members_select_member" on public.hackathon_members;
create policy "hackathon_members_select_member"
  on public.hackathon_members for select to authenticated
  using (
    public.is_hackathon_owner(hackathon_id)
    or (status = 'approved' and public.is_hackathon_member(hackathon_id))
  );

drop policy if exists "team_members_select_member" on public.team_members;
create policy "team_members_select_member"
  on public.team_members for select to authenticated
  using (
    public.is_team_owner(team_id)
    or (status = 'approved' and public.is_team_member(team_id))
  );

create or replace function public.join_hackathon_by_code(invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_jwt jsonb := (select auth.jwt());
  v_email text;
  v_meta jsonb;
  v_name text;
  v_normalized text;
  v_hackathon record;
  v_existing record;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  v_email := lower(trim(coalesce(v_jwt->>'email', '')));
  if v_email = '' then
    raise exception 'Your account needs an email address to join a hackathon.';
  end if;

  v_meta := coalesce(v_jwt->'user_metadata', '{}'::jsonb);
  v_name := coalesce(
    nullif(trim(v_meta->>'full_name'), ''),
    nullif(trim(v_meta->>'name'), ''),
    nullif(trim(v_meta->>'user_name'), ''),
    split_part(v_email, '@', 1),
    'Member'
  );

  v_normalized := regexp_replace(upper(trim(coalesce(invite_code, ''))), '\s+', '', 'g');
  if v_normalized ~ '^[A-Z0-9]{6}$' then
    v_normalized := 'HB-' || v_normalized;
  end if;

  if v_normalized = '' then
    raise exception 'Please enter a hackathon code.';
  end if;

  select h.id, h.name, h.user_id
  into v_hackathon
  from public.hackathons h
  where upper(h.join_code) = v_normalized
  limit 1;

  if not found then
    raise exception 'Invalid hackathon code. Check the code and try again.';
  end if;

  if v_hackathon.user_id = v_uid then
    return jsonb_build_object(
      'kind', 'hackathon',
      'hackathon_id', v_hackathon.id,
      'name', v_hackathon.name,
      'role', 'owner',
      'status', 'approved',
      'already_member', true
    );
  end if;

  select m.role, m.status
  into v_existing
  from public.hackathon_members m
  where m.hackathon_id = v_hackathon.id
    and m.email = v_email
  limit 1;

  if found then
    return jsonb_build_object(
      'kind', 'hackathon',
      'hackathon_id', v_hackathon.id,
      'name', v_hackathon.name,
      'role', v_existing.role,
      'status', v_existing.status,
      'already_member', true
    );
  end if;

  insert into public.hackathon_members (
    hackathon_id,
    email,
    name,
    role,
    status,
    invited_by,
    invited_by_email
  )
  values (
    v_hackathon.id,
    v_email,
    v_name,
    'editor',
    'pending',
    v_hackathon.user_id,
    'join-code'
  )
  on conflict (hackathon_id, email) do nothing;

  insert into public.hackathon_activity (
    hackathon_id,
    actor_id,
    actor_email,
    action,
    summary
  )
  values (
    v_hackathon.id,
    v_uid,
    v_email,
    'member.requested_join',
    v_name || ' requested to join via hackathon code'
  );

  return jsonb_build_object(
    'kind', 'hackathon',
    'hackathon_id', v_hackathon.id,
    'name', v_hackathon.name,
    'role', 'editor',
    'status', 'pending',
    'already_member', false
  );
end;
$$;

create or replace function public.join_team_by_code(invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_jwt jsonb := (select auth.jwt());
  v_email text;
  v_meta jsonb;
  v_name text;
  v_normalized text;
  v_team record;
  v_existing record;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  v_email := lower(trim(coalesce(v_jwt->>'email', '')));
  if v_email = '' then
    raise exception 'Your account needs an email address to join a team.';
  end if;

  v_meta := coalesce(v_jwt->'user_metadata', '{}'::jsonb);
  v_name := coalesce(
    nullif(trim(v_meta->>'full_name'), ''),
    nullif(trim(v_meta->>'name'), ''),
    nullif(trim(v_meta->>'user_name'), ''),
    split_part(v_email, '@', 1),
    'Member'
  );

  v_normalized := regexp_replace(upper(trim(coalesce(invite_code, ''))), '\s+', '', 'g');
  if v_normalized ~ '^[A-Z0-9]{6}$' then
    v_normalized := 'TM-' || v_normalized;
  end if;

  if v_normalized = '' then
    raise exception 'Please enter a team code.';
  end if;

  select t.id, t.name, t.owner_id
  into v_team
  from public.teams t
  where upper(t.join_code) = v_normalized
  limit 1;

  if not found then
    raise exception 'Invalid team code. Check the code and try again.';
  end if;

  if v_team.owner_id = v_uid then
    return jsonb_build_object(
      'kind', 'team',
      'team_id', v_team.id,
      'name', v_team.name,
      'role', 'owner',
      'status', 'approved',
      'already_member', true
    );
  end if;

  select tm.role, tm.status
  into v_existing
  from public.team_members tm
  where tm.team_id = v_team.id
    and tm.email = v_email
  limit 1;

  if found then
    return jsonb_build_object(
      'kind', 'team',
      'team_id', v_team.id,
      'name', v_team.name,
      'role', v_existing.role,
      'status', v_existing.status,
      'already_member', true
    );
  end if;

  insert into public.team_members (
    team_id,
    email,
    name,
    role,
    status,
    invited_by,
    invited_by_email
  )
  values (
    v_team.id,
    v_email,
    v_name,
    'editor',
    'pending',
    v_team.owner_id,
    'join-code'
  )
  on conflict (team_id, email) do nothing;

  return jsonb_build_object(
    'kind', 'team',
    'team_id', v_team.id,
    'name', v_team.name,
    'role', 'editor',
    'status', 'pending',
    'already_member', false
  );
end;
$$;

revoke all on function public.join_hackathon_by_code(text) from public, anon;
grant execute on function public.join_hackathon_by_code(text) to authenticated;
revoke all on function public.join_team_by_code(text) from public, anon;
grant execute on function public.join_team_by_code(text) to authenticated;
