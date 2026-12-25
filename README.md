# Hackbase

Hackathon workspaces with freeform notes, custom folders, private file storage, and email collaboration. Dates are not part of a workspace. Upload documents, presentations, text files, photos, and other files into folders; the private bucket supports files up to 50 MB.

## Run locally

```powershell
npm install
npm run dev -- --host 127.0.0.1 --port 4175
```

Open [http://localhost:4175](http://localhost:4175). Supabase settings are in the ignored `.env.local`; `.env.example` is only a template.

## Supabase

- Email/password sign-in and account recovery use Supabase Auth.
- Workspace rows, folders, and collaborator roles are stored in Postgres with row-level security.
- Files live in the private `hackathon-files` bucket. File access follows workspace membership.
- Inviting a collaborator stores their email and sends a Supabase sign-in link to that address. Editors can edit notes and upload files; viewers can open and download files.
- Owners can revoke collaborator access from the Team panel.

The database schema and policies are kept in [`supabase/schema.sql`](supabase/schema.sql). Never put a service-role or secret key in the client environment.
