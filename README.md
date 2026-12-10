# Obsidian Media — Agency Task Management

An internal task-management Progressive Web App (PWA) for a creative agency. Owners and managers assign creative briefs, employees work on them and submit them for review, and managers approve the work or send it back with requested changes.

## Features

- **Three roles:** Owner, Manager and Employee, each with its own dashboard and permissions.
- **Task workflow:** Not started → In progress → Submitted for approval → Finished, or Changes requested → back to In progress.
- **Approvals queue** for managers and owners.
- **Team directory** with each person's active, in-review and overdue tasks.
- **Analytics:** completion rate and tasks by department and priority.
- **Notifications** when work is submitted, approved or sent back.
- **Comments and attachments** on every task.
- **Installable PWA** that works at phone width, with a bottom navigation bar on mobile.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, Vite 5, React Router 6, Tailwind CSS 3, Recharts, lucide-react, date-fns |
| Backend | Node.js, Express 4, jsonwebtoken (JWT), bcryptjs |
| Data | JSON file store (`backend/data.json`), seeded from `backend/src/models/seedData.js` |
| Tooling | `concurrently` runs the backend and frontend together |

## Prerequisites

- Node.js 18.11 or newer (tested on Node 24). The dev script uses `node --watch`.
- npm, which comes with Node.js.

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

5. Start both servers.

   ```bash
   npm run dev
   ```

6. Open http://localhost:3000 and sign in with one of the demo accounts below.

The frontend runs on port 3000 and forwards every `/api` request to the backend on port 5000. On the first start, the backend creates `backend/data.json` from the seed data.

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

## Configuration

All settings live in `backend/.env`. See `backend/.env.example` for the template.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `JWT_SECRET` | Yes | none | Signs login tokens. At least 32 characters; keep it secret. |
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

## Project structure

```text
.
├── backend/
│   ├── server.js              Express app, CORS and route mounting
│   ├── .env.example           Environment template
│   └── src/
│       ├── config/jwt.js      Token signing and verification
│       ├── middleware/        Auth, role checks, login rate limiting
│       ├── models/seedData.js Demo users and tasks
│       ├── routes/            auth, tasks, users, notifications, analytics
│       └── services/db.js     JSON file data store
├── frontend/
│   ├── public/                PWA manifest, service worker, icons
│   └── src/
│       ├── components/        Shared UI and task components
│       ├── context/           Auth and notification state
│       ├── pages/             One folder per screen
│       └── services/          API client
└── package.json               Root scripts
```

## API overview

Every route except login needs an `Authorization: Bearer <token>` header.

| Method | Path | Who can call it |
| --- | --- | --- |
| POST | `/api/auth/login` | Anyone (rate-limited) |
| GET | `/api/auth/me` | Signed-in users |
| POST | `/api/auth/reset-demo-data` | Owner only; resets all data to the seed |
| GET | `/api/tasks`, `/api/tasks/:id` | Signed-in users; each role sees only the tasks it is allowed to |
| POST | `/api/tasks` | Owner, Manager |
| PATCH, DELETE | `/api/tasks/:id` | Owner, or the task's manager |
| POST | `/api/tasks/:id/start`, `/api/tasks/:id/submit` | The assigned employee; managers and owners too |
| POST | `/api/tasks/:id/approve`, `/api/tasks/:id/request-changes` | Owner, or the task's manager |
| POST | `/api/tasks/:id/comments`, `/api/tasks/:id/attachments` | Anyone with access to the task |
| GET | `/api/users`, `/api/users/team`, `/api/users/:id` | Signed-in users; employees don't see other people's emails |
| GET, PATCH | `/api/notifications` | The signed-in user's own notifications |
| GET | `/api/analytics` | Signed-in users, scoped by role |
| GET | `/api/health` | Anyone |

## Data and resetting

All data is held in memory and saved to `backend/data.json` after every change. The file is ignored by git. To start fresh, either:

- sign in as an Owner and use **Reset Demo Seed** (in the Switch Role dialog) or **Reset Data** (on the Profile page), or
- stop the backend, delete `backend/data.json` and start it again.

## Production notes

- `npm run build` produces static files in `frontend/dist`. The backend does not serve them. Host them on any static host or reverse proxy that forwards `/api` to the backend.
- Set `CORS_ORIGIN` to the site's real address, and use a fresh `JWT_SECRET`.
- The JSON file store suits demos and small teams only. For real use, move to a database such as SQLite, PostgreSQL or MongoDB.
- Attachments store only a file name and a link; no file upload storage is set up.
