-- Hackathon Manager: private records owned by the signed-in Supabase user.
create table if not exists public.hackathons (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  status text not null default 'Planning'
    check (status in ('Planning', 'In progress', 'Completed')),
  date date,
  location text not null default '',
  team text not null default '',
  idea text not null default '',
  notes text not null default '',
  links jsonb not null default '[]'::jsonb,
  members jsonb not null default '[]'::jsonb,
  color text not null default 'lavender',
  created_at timestamptz not null default now()
);

alter table public.hackathons enable row level security;

grant select, insert, update, delete on public.hackathons to authenticated;

drop policy if exists "Users can read their hackathons" on public.hackathons;
create policy "Users can read their hackathons"
  on public.hackathons for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their hackathons" on public.hackathons;
create policy "Users can create their hackathons"
  on public.hackathons for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their hackathons" on public.hackathons;
create policy "Users can update their hackathons"
  on public.hackathons for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their hackathons" on public.hackathons;
create policy "Users can delete their hackathons"
  on public.hackathons for delete to authenticated
  using ((select auth.uid()) = user_id);
