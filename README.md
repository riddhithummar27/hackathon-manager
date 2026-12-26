# Hackbase

Hackathon workspaces with freeform notes, custom folders, private file storage, role-based collaboration, and activity tracking.

## Architecture

- **Frontend (`src/`):** React + Vite workspace UI and authentication page (`src/pages/AuthPage.jsx`).
- **Backend API (`api/`):** Vercel Serverless Functions (and local Vite dev middleware in `vite.config.js`) exposing authenticated `/api/*` endpoints:
  - `GET /api/health`
  - `GET, POST /api/hackathons`
  - `GET, PATCH, DELETE /api/hackathons/:id`
  - `GET, POST, DELETE /api/hackathons/:id/folders`
  - `GET, POST, DELETE /api/hackathons/:id/files`
  - `GET, POST, PATCH, DELETE /api/hackathons/:id/members`
  - `GET /api/hackathons/:id/activity`
- **Database & Storage (`supabase/schema.sql`):** Postgres tables (`hackathons`, `hackathon_members`, `hackathon_folders`, `hackathon_activity`) with non-recursive Row-Level Security helpers and a private 50 MB `hackathon-files` Storage bucket.

## Run locally

```powershell
npm install
npm run dev -- --port 5173
```

Open [http://localhost:5173](http://localhost:5173). Supabase settings are in `.env.local` (gitignored); `.env.example` is only a template. Never put a service-role or secret key in `VITE_*` client variables.

## Database setup

Run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor to apply the tables, `updated_at` trigger, `hackathon_activity` table, non-recursive RLS helper functions, and storage policies.
