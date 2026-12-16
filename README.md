# Hackathon Manager

A small workspace for hackathons, teams, notes, and presentation links. It uses Supabase email magic-link authentication and stores records in Supabase with row-level security. The app does not load sample records or offer local-only sign-in.

## Start locally

```sh
npm install
cp .env.example .env.local
# Add your Supabase URL and publishable key to .env.local
npm run dev
```

On PowerShell, copy `.env.example` to `.env.local` with `Copy-Item .env.example .env.local`.

## Supabase setup

1. Restore the Supabase project if it is paused.
2. Copy its Project URL and publishable key from **Project Settings → API Keys** into `.env.local`:

   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

   The legacy anon key can be used as `VITE_SUPABASE_ANON_KEY` if needed. Never use a service role or secret key in the browser.
3. Run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor. It creates the hackathons table, grants the signed-in role access, and applies owner-only row-level security policies.
4. In **Authentication → URL Configuration**, add the local Vite URL (`http://localhost:5173`) and your deployed Vercel URL to the allowed redirect URLs.
5. Add the same `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` values in the Vercel project's environment variables, then redeploy.

The email sign-in form sends a Supabase magic link. Users only see and modify rows whose `user_id` matches their authenticated account. Team members and links are saved within each hackathon record.
