# Hackbase

A small workspace for tracking hackathons, team details, project notes, and presentation links.

## Run locally

```sh
npm install
npm run dev
```

Without Supabase credentials, the app opens in local mode. It saves hackathon notes in this browser's local storage and uses sample content so you can explore the interface. Local mode does not sync between devices or team members.

## Enable email sign-in and cloud sync

1. Create a Supabase project and enable **Authentication → Providers → Email** with email OTP / magic links.
2. In the Supabase SQL editor, run:

```sql
create table public.hackathons (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  status text not null default 'Planning',
  date date,
  location text default '',
  team text default '',
  idea text default '',
  notes text default '',
  links jsonb not null default '[]'::jsonb,
  color text default 'lavender'
);
alter table public.hackathons enable row level security;
create policy "Users can read their hackathons" on public.hackathons for select using (auth.uid() = user_id);
create policy "Users can create their hackathons" on public.hackathons for insert with check (auth.uid() = user_id);
create policy "Users can update their hackathons" on public.hackathons for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete their hackathons" on public.hackathons for delete using (auth.uid() = user_id);
```

3. Copy `.env.example` to `.env.local` and add the Supabase project URL and anon key.
4. Add the same values as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel project settings.

The anon key is designed to be public in a browser app; never put a Supabase service role key in frontend code. Presentation links can be Google Drive / Slides share links. Set sharing in Drive so your intended collaborators can open them.

## Deploy

Import this repository in Vercel, set the environment variables above, and deploy with the default Vite settings.
