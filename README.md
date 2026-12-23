# Velnox — Agency Task Management

An internal task-management Progressive Web App (PWA) for a creative agency. Owners and managers assign creative briefs, employees work on them and submit them for review, and managers approve the work or send it back with requested changes.

## Features

- **Three roles:** Owner, Manager and Employee, each with its own dashboard and permissions.
- **Task workflow:** Not started → In progress → Submitted for approval → Finished, or Changes requested → back to In progress.
- **Approvals queue** for managers and owners.
- **Team directory** with each person's active, in-review and overdue tasks.
- **Analytics:** completion rate and tasks by department and priority.
- **Notifications** when work is submitted, approved or sent back.
- **Comments and attachments** on every task.
- **Client video review:** upload drafts, share a link, and the client comments on exact frames, draws on the picture and approves or asks for changes.
- **File library** for scripts, brand assets and footage links, filed by client.
- **Installable PWA** that works at phone width, with a bottom navigation bar on mobile.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite 5, React Router 6, Tailwind CSS 4, Aceternity UI, Motion, Recharts, lucide-react, date-fns |
| Backend | Node.js, Express 4, jsonwebtoken (JWT), bcryptjs |
| Database | PostgreSQL on [Neon](https://neon.tech) (serverless Postgres), accessed with `pg` |
| Tooling | `concurrently` runs the backend and frontend together |

## Prerequisites

- Node.js 18.11 or newer (tested on Node 24). The dev script uses `node --watch`.
- npm, which comes with Node.js.
- A PostgreSQL database. The free plan on [Neon](https://neon.tech) works; you can create one from Vercel's dashboard under **Storage → Create Database → Neon**, or directly on neon.tech.

## Getting started

1. Clone the repository and go into it.

   ```bash
   git clone https://github.com/TheYash08/Digital-media-management.git
   cd Digital-media-management
   ```

2. Install dependencies. The root, the backend and the frontend each have their own `package.json`.

   ```bash
   npm install
   npm install --prefix backend
   npm install --prefix frontend
   ```

3. Create the backend's environment file from the template.

   ```bash
   cp backend/.env.example backend/.env
   ```

   On Windows PowerShell, use `Copy-Item backend/.env.example backend/.env`.

4. Generate a secret for signing login tokens.

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

   Paste the output after `JWT_SECRET=` in `backend/.env`. The backend refuses to start without a `JWT_SECRET` of at least 32 characters.

5. Add your database connection string. In Neon, open the database and copy its `DATABASE_URL` (the pooled host, ending in `-pooler...neon.tech`). Paste it after `DATABASE_URL=` in `backend/.env`.

6. Create the tables and load the demo data.

   ```bash
   npm run db:setup --prefix backend
   ```

   This replaces everything in the database, so only run it on a new database or when you want a clean start.

7. Start both servers.

   ```bash
   npm run dev
   ```

8. Open http://localhost:3000 and sign in with one of the demo accounts below.

The frontend runs on port 3000 and forwards every `/api` request to the backend on port 5000.

## Demo accounts

Every demo account uses the password **`password123`**. The login page also has one-click buttons for the first three accounts, and once you're signed in, **Switch Role** in the header changes account.

| Role | User ID | Email | Name |
| --- | --- | --- | --- |
| Owner | `owner123` | owner123@obsidianmedia.test | Aryan Sharma (Owner Demo) |
| Manager | `mgr123` | mgr123@obsidianmedia.test | Amit Verma (Manager Demo) |
| Employee | `emp123` | emp123@obsidianmedia.test | Rahul Patel (Employee Demo) |
| Manager | `user_mgr_02` | neha.manager@obsidianmedia.test | Neha Kapoor |
| Employee | `user_emp_03` | priya.designer@obsidianmedia.test | Priya Shah |
| Employee | `user_emp_05` | jay.motion@obsidianmedia.test | Jay Mehta |

You can sign in with either the user ID or the email. The other seeded people are listed in `backend/src/models/seedData.js`.

These are demo credentials only. Change or remove them before using the app with real people.

## New accounts

- **Sign up:** on the sign-in page, choose **Create an account**. Anyone can join as a Manager or an Employee in one of the three departments and is signed in straight away. Owner accounts can't be created this way. Employees are placed under a manager of their department automatically. Each network can create up to 5 accounts an hour.
- **Owner adds a member:** on the **Team** page, the Owner sees **Add Member** next to the team count. Enter a name, email, role, department, optional title and manager, and a temporary password to share with the person.
- **Owner removes a member:** the **Remove** button on a manager's or employee's row signs that person out and blocks future sign-ins. Their tasks and history stay. Adding the same email again brings the account back with the new details.

Resetting the demo data (see Database) also deletes every account created this way.

## Configuration

All settings live in `backend/.env`. See `backend/.env.example` for the template.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | none | Postgres connection string (Neon pooled URL with `sslmode=require`). Contains the database password; keep it secret. |
| `JWT_SECRET` | Yes | none | Signs login tokens. At least 32 characters; keep it secret. |
| `PG_POOL_MAX` | No | `5` | Maximum database connections per server instance. |
| `JWT_EXPIRES_IN` | No | `7d` | How long a login stays valid. |
| `PORT` | No | `5000` | Backend port. If you change it, also change the proxy target in `frontend/vite.config.js`. |
| `CORS_ORIGIN` | No | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated browser origins allowed to call the API. |

`backend/.env` is listed in `.gitignore`. Never commit it.

## Scripts

Run these from the repository root.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the backend (with auto-restart) and the Vite dev server together |
| `npm run dev:backend` | Starts only the backend |
| `npm run dev:frontend` | Starts only the frontend |
| `npm run build` | Builds the frontend into `frontend/dist` |
| `npm start` | Starts the backend without auto-restart |
| `npm run db:setup --prefix backend` | Creates the tables and loads the demo data (replaces all data) |
| `npm run db:setup --prefix backend -- --schema-only` | Creates any missing tables, keeps existing data |
| `npm run db:setup --prefix backend -- --from <file.json>` | Creates the tables and imports an old `data.json` export |

## Project structure

```text
.
├── backend/
│   ├── app.js                 Express app, CORS and route mounting
│   ├── server.js              Starts the app on a port (local use)
│   ├── .env.example           Environment template
│   ├── scripts/db-setup.js    Creates tables and loads data
│   └── src/
│       ├── config/jwt.js      Token signing and verification
│       ├── db/pool.js         Database connection
│       ├── db/pool.js         Postgres connection pool and transactions
│       ├── middleware/        Auth, role checks, login rate limiting
│       ├── models/seedData.js Demo users and tasks
│       ├── routes/            auth, tasks, users, notifications, analytics
│       ├── services/db.js     Data access layer (all SQL lives here)
│       └── utils/             Async-safe Express router
├── api/index.js               Vercel function entry (wraps backend/app.js)
├── frontend/
│   ├── public/                PWA manifest, service worker, icons
│   └── src/
│       ├── components/        Shared UI and task components
│       ├── context/           Auth and notification state
│       ├── pages/             One folder per screen
│       └── services/          API client
├── package.json               Root scripts
└── vercel.json                Vercel build and routing
```

## API overview

Every route except login needs an `Authorization: Bearer <token>` header.

| Method | Path | Who can call it |
| --- | --- | --- |
| POST | `/api/auth/login` | Anyone (rate-limited) |
| POST | `/api/auth/signup` | Anyone (rate-limited); creates a Manager or Employee account |
| GET | `/api/auth/me` | Signed-in users |
| GET | `/api/tasks`, `/api/tasks/:id` | Signed-in users; each role sees only the tasks it is allowed to |
| POST | `/api/tasks` | Owner, Manager |
| PATCH, DELETE | `/api/tasks/:id` | Owner, or the task's manager |
| POST | `/api/tasks/:id/start`, `/api/tasks/:id/submit` | The assigned employee; managers and owners too |
| POST | `/api/tasks/:id/approve`, `/api/tasks/:id/request-changes` | Owner, or the task's manager |
| POST | `/api/tasks/:id/comments`, `/api/tasks/:id/attachments` | Anyone with access to the task |
| GET | `/api/users`, `/api/users/team`, `/api/users/:id` | Signed-in users; employees don't see other people's emails |
| POST | `/api/users` | Owner only; adds a manager or employee |
| DELETE | `/api/users/:id` | Owner only; removes (deactivates) a manager or employee |
| GET, PATCH | `/api/notifications` | The signed-in user's own notifications |
| GET | `/api/analytics` | Signed-in users, scoped by role |
| GET | `/api/health` | Anyone |

## Database

Data lives in six PostgreSQL tables, defined by the migrations in `backend/migrations/`:

| Table | Holds |
| --- | --- |
| `users` | People, their role, department and manager |
| `tasks` | Briefs, who they're assigned to, status, urgency and workflow timestamps |
| `task_comments` | Comments and change requests on a task |
| `task_attachments` | Attachment names and links |
| `task_activity` | The audit log of everything that happened to a task |
| `notifications` | Per-user notifications |

Deleting a task also deletes its comments, attachments and activity; its notifications are kept. Changes that touch several tables, such as creating a task along with its activity entry and notification, run in a single transaction.

To start fresh, either:

- sign in as an Owner and use **Reset Demo Seed** (in the Switch Role dialog) or **Reset Data** (on the Profile page), or
- run `npm run db:setup --prefix backend`.

## Client video review (Cloudflare R2)

**Reviews** in the sidebar is a Frame.io-style workspace, separate from tasks:

- **Projects → folders (any depth) → videos.** Each video keeps a stack of
  versions (v1, v2, …). Drop files anywhere on a folder to upload them, drop a
  file on a video to add its next version, and drag videos onto folders to move
  them. Thumbnails scrub through the video on hover.
- **Share** one video, a folder or a whole project. The client opens the link
  (optional password and expiry), comments on exact frames, draws on the picture
  and approves or requests changes. No account is needed on the client's side.
- **Status labels** (Needs review, In progress, Approved) follow uploads and
  client decisions, and can be set by hand.
- **Linking a task is optional.** If a video is linked, the client's decision
  also moves the task.
- **Revisions:** on a client, set *Free revisions per video* and the fee for
  each extra one. Every "Request changes" counts as one revision; the client is
  warned before their last free one and before a billable one, and the team sees
  billable revisions on the video.
- **Compare** two versions side by side or with a wipe, in sync, frame by frame.
- **@mentions** in comments suggest team members and notify them.
- **Live updates:** comments, uploads and decisions appear on open pages
  straight away (see "Live updates" below).
- **Downloads in 1080p / 720p / 540p** and poster thumbnails, made by the
  transcode worker (see "Transcode worker" below).

- **On your computer** drafts are stored in `backend/uploads/review`, so it
  works with no setup.
- **On Vercel** it needs a Cloudflare R2 bucket. The browser uploads straight
  to R2 in 10 MB parts and plays from R2 through signed links, so large files
  never pass through Vercel. R2 has no download fees.

To switch it on:

1. In Cloudflare, open **R2**, turn it on, and create a bucket (for example `velnox-review`).
2. Under **R2 > Manage API tokens**, create a token with *Object Read & Write* on that bucket.
3. In the bucket's **Settings > CORS policy**, allow the site to upload and play:

   ```json
   [
     {
       "AllowedOrigins": ["https://digital-media-mngmnt.vercel.app", "http://localhost:3000"],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["*"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
4. Optional: add a lifecycle rule to abort incomplete multipart uploads after 1 day.
5. In Vercel, add `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and
   `R2_BUCKET` to the project's environment variables, then redeploy.

### Transcode worker (smaller copies and posters)

After each upload the API queues smaller copies (only sizes below the
original) and a poster frame. A worker with FFmpeg makes them:

- **On your computer** `npm run dev` runs the worker in the background when
  FFmpeg is installed (`REVIEW_WORKER=off` turns it off).
- **In production** Vercel can't run FFmpeg. Run `npm run worker` (in
  `backend/`) on any always-on machine with FFmpeg and the same `DATABASE_URL`,
  and `R2_*` settings, or deploy the `Dockerfile` to
  Railway, Render, Fly.io or a small VPS. It needs no open port.
  On **Railway**: new service from this GitHub repo (Root Directory can be
  empty or `backend`: both have a Dockerfile that builds the worker with
  FFmpeg; leave Start Command empty), and add `DATABASE_URL`, the
  four `R2_*` values and `ABLY_API_KEY` as variables. The log should say
  `Transcode worker started (storage: r2…)`; if a setting is missing it says
  which one. A worker only
  takes jobs for the storage it can reach (R2 or local disk).

Until a worker has run, videos still play and download in their original size.

### Live updates

Pages update the moment someone comments, uploads or decides:

- **Locally** the API streams the updates itself.
- **On Vercel** add `ABLY_API_KEY` (a free Ably account is plenty; use a key
  with *publish* and *subscribe* rights) and redeploy. Without it, pages
  refresh every few seconds instead.

### Videos uploaded on a computer without R2

Local and live share one database. If a computer has no `R2_*` keys in
`backend/.env`, its uploads stay on that computer's disk: the live site lists
them but says they can't be played there. To fix it, add the R2 keys to that
computer's `backend/.env`, then run `npm run videos:to-r2` in `backend/` to copy
those videos (and their smaller copies) into the bucket.

Drafts should be browser-playable (H.264 MP4 is safest). ProRes and some HEVC
files can't be played in Chrome; the upload dialog checks this before uploading.

## Database changes, tests and error tracking

- **Migrations** live in `backend/migrations/`. The first one is the baseline
  (the whole schema as it was). Add a change with `npm run migrate:new -- name`,
  check it with `npm run migrate` (a dry run) and apply it with
  `npm run migrate -- --apply`. Apply to the **staging** branch first; the live
  database only after that works.
- `npm run db:setup` is for local demo databases only. It refuses to run in
  production, and needs `--wipe-remote` before it will replace data in a
  database that isn't on your computer.
- **Tests:** `npm test` in `backend/` starts a private Postgres just for the run
  (no Docker, no Neon), applies the migrations, loads the demo data and checks
  login, tasks and permissions. It can't touch the live or staging database.
- **Sentry:** set `SENTRY_DSN` (API and worker) and `VITE_SENTRY_DSN` (browser).
  With them empty nothing is sent. `npm run sentry:test` sends one test error.

## Deploying to Vercel

The repository is ready for Vercel's free Hobby plan. `vercel.json` builds the frontend into static files, and `api/index.js` runs the same Express app as a serverless function for every `/api` request. Both are served from one address, so no CORS setup is needed.

1. Push the repository to GitHub.
2. On [vercel.com](https://vercel.com), choose **Add New → Project** and import the repository. Leave the build settings as they are; `vercel.json` supplies them.
3. Before deploying, open **Environment Variables** and add `JWT_SECRET` (a new random value, generated as in Getting started).
4. Deploy. The site loads, but signing in fails until the database is connected in the next step; that's expected.
5. In the project, open **Storage**, choose your Neon database and **Connect**. This adds `DATABASE_URL` to the project.
6. Redeploy (**Deployments → ⋯ → Redeploy**) so the function picks up `DATABASE_URL`.
7. If the database is empty, run `npm run db:setup --prefix backend` once from your computer with the same `DATABASE_URL`.

The function runs in Singapore (`sin1` in `vercel.json`), next to the Neon database's region. If your database is in a different region, change `regions` to the nearest [Vercel region](https://vercel.com/docs/edge-network/regions).

## Production notes

- Locally, `npm start` runs `backend/server.js`, which serves only the API. On other hosts, serve `frontend/dist` as static files and forward `/api` to the backend.
- Set `DATABASE_URL` and `JWT_SECRET` on the host. Use a fresh `JWT_SECRET`. Set `CORS_ORIGIN` only if the frontend is served from a different address than the API.
- The login rate limiter keeps its counts in memory, so on Vercel each function instance counts separately. It still slows down password guessing, but it isn't a hard limit.
- Files in the library go to the same Cloudflare R2 bucket as review videos, up to 100 MB each (`MAX_FILE` in `backend/src/routes/files.routes.js`).
