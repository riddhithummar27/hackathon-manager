-- Hackathon Manager: date-free workspaces, folders, private files, and email collaboration.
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
  created_at timestamptz not null default now()
);

-- The initial app schema included these fields. The new workspace has no date column
-- and keeps membership in its own policy-protected table.
alter table public.hackathons drop column if exists date;
alter table public.hackathons drop column if exists members;

create table if not exists public.hackathon_members (
  hackathon_id text not null references public.hackathons(id) on delete cascade,
  email text not null,
  role text not null default 'editor' check (role in ('editor', 'viewer')),
  invited_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (hackathon_id, email),
  constraint hackathon_members_email_lower check (email = lower(email))
);

create table if not exists public.hackathon_folders (
  id uuid primary key default gen_random_uuid(),
  hackathon_id text not null references public.hackathons(id) on delete cascade,
  name text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create unique index if not exists hackathon_folders_name_unique
  on public.hackathon_folders (hackathon_id, lower(name));

alter table public.hackathons enable row level security;
alter table public.hackathon_members enable row level security;
alter table public.hackathon_folders enable row level security;

grant select, insert, update, delete on public.hackathons to authenticated;
grant select, insert, delete on public.hackathon_members to authenticated;
grant select, insert, delete on public.hackathon_folders to authenticated;

drop policy if exists "Users can read their hackathons" on public.hackathons;
drop policy if exists "Users can create their hackathons" on public.hackathons;
drop policy if exists "Users can update their hackathons" on public.hackathons;
drop policy if exists "Users can delete their hackathons" on public.hackathons;

drop policy if exists "hackathons_select_owner_or_collaborator" on public.hackathons;
create policy "hackathons_select_owner_or_collaborator"
  on public.hackathons for select to authenticated
  using (
    user_id = (select auth.uid()) or exists (
      select 1 from public.hackathon_members m
      where m.hackathon_id = hackathons.id
        and m.email = lower((select auth.jwt()->>'email'))
    )
  );

drop policy if exists "hackathons_insert_owner" on public.hackathons;
create policy "hackathons_insert_owner"
  on public.hackathons for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "hackathons_update_owner_or_editor" on public.hackathons;
create policy "hackathons_update_owner_or_editor"
  on public.hackathons for update to authenticated
  using (
    user_id = (select auth.uid()) or exists (
      select 1 from public.hackathon_members m
      where m.hackathon_id = hackathons.id
        and m.email = lower((select auth.jwt()->>'email'))
        and m.role = 'editor'
    )
  )
  with check (
    user_id = (select auth.uid()) or exists (
      select 1 from public.hackathon_members m
      where m.hackathon_id = hackathons.id
        and m.email = lower((select auth.jwt()->>'email'))
        and m.role = 'editor'
    )
  );

drop policy if exists "hackathons_delete_owner" on public.hackathons;
create policy "hackathons_delete_owner"
  on public.hackathons for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "hackathon_members_select_inviter_or_invitee" on public.hackathon_members;
create policy "hackathon_members_select_inviter_or_invitee"
  on public.hackathon_members for select to authenticated
  using (email = lower((select auth.jwt()->>'email')) or invited_by = (select auth.uid()));

drop policy if exists "hackathon_members_insert_owner" on public.hackathon_members;
create policy "hackathon_members_insert_owner"
  on public.hackathon_members for insert to authenticated
  with check (exists (
    select 1 from public.hackathons h
    where h.id = hackathon_members.hackathon_id and h.user_id = (select auth.uid())
  ));

drop policy if exists "hackathon_members_delete_owner" on public.hackathon_members;
create policy "hackathon_members_delete_owner"
  on public.hackathon_members for delete to authenticated
  using (exists (
    select 1 from public.hackathons h
    where h.id = hackathon_members.hackathon_id and h.user_id = (select auth.uid())
  ));

drop policy if exists "hackathon_folders_select_collaborator" on public.hackathon_folders;
create policy "hackathon_folders_select_collaborator"
  on public.hackathon_folders for select to authenticated
  using (exists (
    select 1 from public.hackathons h
    where h.id = hackathon_folders.hackathon_id
  ));

drop policy if exists "hackathon_folders_insert_editor" on public.hackathon_folders;
create policy "hackathon_folders_insert_editor"
  on public.hackathon_folders for insert to authenticated
  with check (
    created_by = (select auth.uid()) and exists (
      select 1 from public.hackathons h
      where h.id = hackathon_folders.hackathon_id
        and (h.user_id = (select auth.uid()) or exists (
          select 1 from public.hackathon_members m
          where m.hackathon_id = h.id
            and m.email = lower((select auth.jwt()->>'email'))
            and m.role = 'editor'
        ))
    )
  );

drop policy if exists "hackathon_folders_delete_editor" on public.hackathon_folders;
create policy "hackathon_folders_delete_editor"
  on public.hackathon_folders for delete to authenticated
  using (exists (
    select 1 from public.hackathons h
    where h.id = hackathon_folders.hackathon_id
      and (h.user_id = (select auth.uid()) or exists (
        select 1 from public.hackathon_members m
        where m.hackathon_id = h.id
          and m.email = lower((select auth.jwt()->>'email'))
          and m.role = 'editor'
      ))
  ));

insert into storage.buckets (id, name, public, file_size_limit)
values ('hackathon-files', 'hackathon-files', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "hackathon_files_select_collaborator" on storage.objects;
create policy "hackathon_files_select_collaborator"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'hackathon-files' and exists (
      select 1 from public.hackathons h
      where h.id = (storage.foldername(name))[1]
    )
  );

drop policy if exists "hackathon_files_insert_editor" on storage.objects;
create policy "hackathon_files_insert_editor"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'hackathon-files' and exists (
      select 1 from public.hackathons h
      where h.id = (storage.foldername(name))[1]
        and (h.user_id = (select auth.uid()) or exists (
          select 1 from public.hackathon_members m
          where m.hackathon_id = h.id
            and m.email = lower((select auth.jwt()->>'email'))
            and m.role = 'editor'
        ))
    )
  );

drop policy if exists "hackathon_files_update_editor" on storage.objects;
create policy "hackathon_files_update_editor"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'hackathon-files' and exists (
      select 1 from public.hackathons h
      where h.id = (storage.foldername(name))[1]
        and (h.user_id = (select auth.uid()) or exists (
          select 1 from public.hackathon_members m
          where m.hackathon_id = h.id
            and m.email = lower((select auth.jwt()->>'email'))
            and m.role = 'editor'
        ))
    )
  )
  with check (
    bucket_id = 'hackathon-files' and exists (
      select 1 from public.hackathons h
      where h.id = (storage.foldername(name))[1]
        and (h.user_id = (select auth.uid()) or exists (
          select 1 from public.hackathon_members m
          where m.hackathon_id = h.id
            and m.email = lower((select auth.jwt()->>'email'))
            and m.role = 'editor'
        ))
    )
  );

drop policy if exists "hackathon_files_delete_editor" on storage.objects;
create policy "hackathon_files_delete_editor"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'hackathon-files' and exists (
      select 1 from public.hackathons h
      where h.id = (storage.foldername(name))[1]
        and (h.user_id = (select auth.uid()) or exists (
          select 1 from public.hackathon_members m
          where m.hackathon_id = h.id
            and m.email = lower((select auth.jwt()->>'email'))
            and m.role = 'editor'
        ))
    )
  );
