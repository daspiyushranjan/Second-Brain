# 🧠 Second Brain

**AI-powered autonomous event operations, with a human in the loop.**

Second Brain pulls emails, sponsors, deadlines, documents, plans, tasks and follow-ups into one web app. Six collaborating AI agents triage, plan, execute and verify the work, and nothing consequential happens until an organizer approves it.

![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-3-06B6D4?logo=tailwindcss&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20pgvector-3ECF8E?logo=supabase&logoColor=white)

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [The Six Agents](#the-six-agents)
- [Tech Stack](#tech-stack)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Available Scripts](#available-scripts)
- [Project Structure](#project-structure)
- [Pages and API Routes](#pages-and-api-routes)
- [Data Model](#data-model)
- [Integrations](#integrations)
- [Known Limitations](#known-limitations)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

---

## Overview

Running an event means juggling sponsor emails, commitments, documents, deadlines and a long list of follow-ups. Second Brain is built for event organizers and operations teams who want that work in one place.

- Incoming messages are triaged by a **Coordinator** agent, which routes them to specialist agents.
- Documents are chunked and embedded into **PostgreSQL + pgvector**, so the team can search them in natural language (RAG).
- Every action that changes something (sending an email, updating a record, creating a calendar event) goes through an **approval queue**. A human approves or rejects it first.
- An independent **Verification** agent checks the result against ground truth after execution and records any discrepancy.

## Features

| Area | What it does |
| --- | --- |
| **Event Dashboard** (`/dashboard`) | Live summary metrics, recent events, create/delete events, event detail drawer |
| **Agents Workspace** (`/agents`) | Status of all six agents, recent run logs, and a **Pending Human Approvals** queue to approve or reject agent actions |
| **Communications Inbox** (`/inbox`) | Inbound/outbound messages linked to sponsors and events, compose/ingest modal that triggers the multi-agent triage pipeline, extracted entities and suggested replies |
| **Knowledge Base** (`/knowledge`) | Upload documents, automatic chunking and embedding, natural-language semantic search (rate-limited) |
| **Planning & Tasks** (`/planning`) | List and board views (TODO, IN_PROGRESS, WAITING_APPROVAL, DONE), priorities, deadlines, plans, task dependencies |
| **Sponsors & Commitments** (`/sponsors`) | Searchable sponsor directory, commitment tracking, per-sponsor audit history |
| **Activity & Verification** (`/activity`) | Verification Agent records (evidence, discrepancies, recovery suggestions) and a chronological system activity log |
| **Integrations & Settings** (`/integrations`) | Live status of database, LLM, embeddings, email and Google Calendar, plus connect/disconnect/sync, inbound email webhook and a test email modal |
| **Health Check** (`/api/health`) | Database connectivity and pgvector extension check |

## The Six Agents

| Agent | Role |
| --- | --- |
| **Coordinator** | Central orchestration. Receives events and messages, resolves sponsors, and delegates to the other agents |
| **Communication** | Extracts entities from emails and messages and drafts replies |
| **Knowledge** | RAG retrieval and synthesis over the document knowledge base |
| **Planning** | Breaks goals into tasks and plans, and detects conflicts |
| **Execution** | Carries out **human-approved** actions against the database, email and calendar |
| **Verification** | Independently checks that executed actions actually produced the intended result |

## Tech Stack

- **Framework:** Next.js 15 (App Router) with React 19
- **Language:** TypeScript (strict mode)
- **Styling:** Tailwind CSS 3, custom design tokens, [lucide-react](https://lucide.dev) icons
- **Backend:** Next.js API routes (Node.js)
- **Database:** Supabase-hosted PostgreSQL with the `pgvector` extension
- **ORM:** Prisma 6
- **Validation:** Zod (environment variables and API/form input)
- **Testing:** Vitest
- **Linting:** ESLint 9 with `eslint-config-next`

State management is plain React state plus a small `useApi` hook. There is no Redux or Zustand.

## Getting Started

### Prerequisites

- Node.js 18.18 or later (required by Next.js 15)
- npm
- A [Supabase](https://supabase.com) project (or any PostgreSQL database) with the **pgvector** extension enabled

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/<your-username>/<your-repo-name>.git
cd <your-repo-name>

# 2. Install dependencies
npm install

# 3. Create your environment file
cp .env.example .env
# then open .env and fill in your values (see the table below)

# 4. Generate the Prisma client and create the database tables
npx prisma generate
npx prisma db push

# 5. Start the development server
npm run dev
```

Open **http://localhost:3000**. The root route redirects to `/dashboard`.

> **Tip:** Visit `/api/health` to confirm the database connection and pgvector extension are working.

## Environment Variables

Copy `.env.example` to `.env`. Never commit `.env`; it is already in `.gitignore`.

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (pooled) |
| `DIRECT_URL` | Direct PostgreSQL connection string. Used at runtime to avoid PgBouncer overhead, and for migrations |
| `NODE_ENV` | `development` or `production` |
| `NEXT_PUBLIC_APP_URL` | Public base URL of the app (e.g. `http://localhost:3000`) |
| `APP_SECRET` | Application secret |
| `LLM_PROVIDER` | LLM provider to use |
| `LLM_API_KEY` | API key for the LLM provider |
| `LLM_MODEL` | Model name |
| `LLM_BASE_URL` | Base URL for the LLM API |
| `EMBEDDING_PROVIDER` | Embedding provider |
| `EMBEDDING_API_KEY` | API key for the embedding provider |
| `EMBEDDING_MODEL` | Embedding model name |
| `EMBEDDING_DIMENSION` | Embedding vector size (the schema uses `vector(1536)`) |
| `EMAIL_INTEGRATION_PROVIDER` | `resend`, `sendgrid` or mock mode |
| `EMAIL_API_KEY` | Email provider API key |
| `EMAIL_FROM` | Sender address |
| `EMAIL_WEBHOOK_SECRET` | Secret expected in the `x-webhook-secret` header for inbound email |
| `CALENDAR_INTEGRATION_PROVIDER` | Calendar provider (Google Calendar) |
| `CALENDAR_CLIENT_ID` | Google OAuth client ID |
| `CALENDAR_CLIENT_SECRET` | Google OAuth client secret |
| `CALENDAR_REDIRECT_URI` | OAuth redirect URI |

Email and calendar default to a **mock simulation mode** unless real credentials are provided, so you can explore the app without any third-party accounts. See [`MANUAL_ACTIONS.md`](./MANUAL_ACTIONS.md) for the Resend and Google Calendar setup steps.

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the dev server at `http://localhost:3000` |
| `npm run build` | Create a production build |
| `npm run start` | Run the production server |
| `npm run lint` | Run ESLint |
| `npm run type-check` | Run the TypeScript compiler without emitting files |
| `npm run test` | Run the Vitest suite |
| `npm run prisma:generate` | Generate the Prisma client |
| `npm run prisma:migrate` | Run Prisma migrations |

## Project Structure

```text
.
├── prisma/
│   └── schema.prisma          # Prisma schema (18 models + pgvector)
├── scripts/                   # Verification and performance-check utilities
├── src/
│   ├── agents/                # The six AI agents + shared types/contracts
│   │   ├── communication/
│   │   ├── coordinator/
│   │   ├── execution/
│   │   ├── knowledge/
│   │   ├── planning/
│   │   └── verification/
│   ├── app/                   # Next.js App Router pages and API routes
│   │   ├── api/               # REST API routes
│   │   ├── dashboard/  agents/  inbox/  knowledge/
│   │   ├── planning/   sponsors/  activity/  integrations/
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx           # Redirects / to /dashboard
│   ├── components/
│   │   ├── layout/            # AppShell, Header, Sidebar
│   │   └── ui/                # Reusable UI components (Button, Card, Modal, Drawer, ...)
│   ├── config/                # Zod-validated environment loader
│   ├── db/                    # Singleton Prisma client
│   ├── hooks/                 # Shared data-fetching hook (use-api.ts)
│   ├── services/              # Swappable LLM, embedding, email, calendar, vector store
│   ├── types/                 # Shared Zod schemas
│   └── utils/                 # Logger, errors, API helpers, activity/run recorders
├── tests/                     # Vitest unit, component, API and workflow tests
├── .env.example
├── next.config.ts
├── tailwind.config.ts
├── tsconfig.json
└── vitest.config.ts
```

The services layer (`src/services`) puts LLM, embedding, email, calendar and vector-store providers behind swappable interfaces, so you can change providers without touching agent code.

## Pages and API Routes

### Pages

| Path | Page | Purpose |
| --- | --- | --- |
| `/` | Redirect | Redirects to `/dashboard` |
| `/dashboard` | Event Overview | Metrics, recent events, create/delete events |
| `/agents` | Agents Workspace | Agent status, run logs, pending approvals |
| `/inbox` | Communications Inbox | View/compose messages, extracted data, approve replies |
| `/knowledge` | Knowledge Base | Upload documents, view chunks, semantic search |
| `/planning` | Planning & Tasks | List/board views, tasks and plans |
| `/sponsors` | Sponsors & Commitments | Sponsor directory, commitments, audit history |
| `/activity` | Activity & Verification | Verification records and system activity log |
| `/integrations` | Integrations & Settings | Integration status, Google Calendar OAuth, webhook URL |

### API Routes

<details>
<summary>Show all endpoints</summary>

```text
GET        /api/health
GET/POST   /api/dashboard                       GET/DELETE       /api/dashboard/[id]
GET        /api/agents                          GET              /api/agents/[id]
POST       /api/approvals/[id]/decide
GET/POST   /api/inbox                           GET/PATCH/DELETE /api/inbox/[id]
GET/POST   /api/knowledge                       GET/DELETE       /api/knowledge/[id]
GET/POST   /api/knowledge/search
GET/POST   /api/planning                        POST             /api/planning/dependencies
PATCH/DELETE /api/planning/tasks/[id]
GET/POST   /api/sponsors                        GET/PATCH/DELETE /api/sponsors/[id]
GET/POST   /api/sponsors/commitments            PATCH/DELETE     /api/sponsors/commitments/[id]
GET        /api/activity                        GET/POST         /api/activity/verification
GET        /api/integrations
GET        /api/integrations/calendar/auth      GET              /api/integrations/calendar/callback
POST       /api/integrations/calendar/disconnect
POST       /api/integrations/calendar/sync
POST       /api/integrations/email/webhook
POST       /api/webhooks/email
GET/POST   /api/settings
```

</details>

## Data Model

Defined in [`prisma/schema.prisma`](./prisma/schema.prisma):

- **People & events:** `User`, `Event`, `EventOrganizer`
- **Sponsorship:** `Sponsor`, `SponsorCommitment`
- **Communication:** `Communication`
- **Knowledge:** `Document`, `KnowledgeChunk` (with a `vector(1536)` embedding column)
- **Planning:** `Plan`, `Task`, `TaskDependency`
- **Agent orchestration:** `AgentRun`, `Workflow`, `WorkflowStep`, `Approval`
- **Auditing:** `VerificationRecord`, `ActivityLog`
- **Configuration:** `Integration`, `Setting`

## Integrations

| Integration | Status |
| --- | --- |
| **Supabase PostgreSQL + pgvector** | Required |
| **LLM provider** | Configurable via `LLM_*` variables |
| **Embedding provider** | Configurable via `EMBEDDING_*` variables |
| **Resend / SendGrid** (email) | Real provider code included. Runs in mock mode without credentials |
| **Google Calendar** (OAuth) | Real provider code included. Runs in mock mode without credentials |
| **Inbound email webhook** | `POST /api/webhooks/email`, protected by `EMAIL_WEBHOOK_SECRET` |

## Known Limitations

- **No authentication yet.** There is no login or session protection, and the `User` model exists in the schema only. Do not deploy this publicly with real data until auth is added.
- The header notification bell is UI-only.
- Some tests in `tests/api-routes.test.ts` and `tests/agents.test.ts` leave secondary Prisma calls unmocked, so they fail when the database is unreachable.
- No deployment configuration or CI workflow is included yet.
- `next lint` is deprecated in newer Next.js versions. A migration to the ESLint CLI is planned.

## Roadmap

- [ ] Authentication (e.g. Supabase Auth) with Row Level Security on all tables
- [ ] Show the pending-approvals count on the notification bell
- [ ] Fully mock Prisma in tests so the suite passes offline
- [ ] Deployment config (e.g. Vercel) and GitHub Actions CI for type-check, lint, test and build
- [ ] Migrate from `next lint` to the ESLint CLI

## Contributing

Contributions are welcome.

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/your-feature`
3. Make your changes, then run `npm run type-check`, `npm run lint` and `npm run test`
4. Commit and push: `git commit -m "Add your feature"` then `git push origin feature/your-feature`
5. Open a Pull Request

## License

Distributed under the MIT License. See [`LICENSE`](./LICENSE) for details.

---

<p align="center">Built by <a href="https://github.com/<your-username>">&lt;Piyush Ranjan Das&gt;</a></p>
