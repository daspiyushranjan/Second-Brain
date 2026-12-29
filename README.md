# Second Brain 🧠

**Second Brain** is an AI-powered autonomous event operations management platform. It acts as an intelligent digital operations team for event organizers, bringing emails, sponsors, deadlines, documents, plans, tasks, and follow-ups into **ONE unified platform**.

Second Brain is a complete, production-ready full-stack software application built with Next.js 15, TypeScript, Tailwind CSS, Supabase PostgreSQL, Prisma ORM, and six specialized AI agents collaborating in coordinated workflows.

---

## 🏗️ The Six Autonomous AI Agents

Second Brain does not employ disconnected chatbots. It runs six specialized, collaborating agents coordinated through a central brain with strict human-in-the-loop oversight:

1. **Coordinator Agent** (`src/agents/coordinator`): Central brain. Analyzes incoming signals, delegates tasks to specialized agents, orchestrates multi-agent pipelines, pauses workflows for human authorization, and resumes execution upon approval.
2. **Communication Agent** (`src/agents/communication`): Analyzes incoming messages and emails, extracts commitments, sponsor mentions, deadlines, and action items, and drafts suggested replies. **CRITICAL RULE:** It must *never* send external communications without organizer approval.
3. **Knowledge Agent** (`src/agents/knowledge`): The system's memory. Ingests event documents, indexes semantic chunks with Supabase `pgvector`, and performs Retrieval-Augmented Generation (RAG) so answers strictly cite verified source documents.
4. **Planning Agent** (`src/agents/planning`): Transforms unstructured event requirements into structured execution plans, breaking down tasks, assigning priorities, detecting deadline conflicts, and tracking dependencies.
5. **Execution Agent** (`src/agents/execution`): Carries out approved actions against the database and external integrations (Resend, Google Calendar). **CRITICAL RULE:** Strictly requires a cryptographically valid `humanApprovalToken` before mutating records or dispatching communications.
6. **Verification Agent** (`src/agents/verification`): Independent truth verifier. Never trusts execution self-reports; queries live ground truth from Supabase and external APIs, compares actual state against expected fields, records immutable evidentiary logs, and detects discrepancies with actionable recovery suggestions.

---

## 🖥️ Eight Unified Functional Areas

All eight functional areas operate within one cohesive Next.js web application:

| Functional Area | Route | Description |
| :--- | :--- | :--- |
| **Event Overview Dashboard** | `/dashboard` | Real-time operations metrics, upcoming milestones, recent active events, and rapid event creation. |
| **Agent Workspace** | `/agents` | Live agent activity monitoring, execution logs, and the **Pending Human Approvals Queue** for 1-click authorization. |
| **Communications Inbox** | `/inbox` | Unified inbound message feed, multi-agent triage triggers, suggested replies, and channel filtering. |
| **Centralized Knowledge Base** | `/knowledge` | Document uploader, automatic chunking, pgvector indexing, and natural language semantic search. |
| **Planning & Run-of-Show** | `/planning` | Task board grouped by status/priority, dependency graphing, conflict alerts, and run-of-show scheduling. |
| **Sponsors & Commitments** | `/sponsors` | Sponsor directory, tier tracking, contracted commitment amounts, and audit histories. |
| **Activity & Audit Trail** | `/activity` | System-wide operational logs and independent evidentiary records from the Verification Agent. |
| **Integrations & Settings** | `/integrations` | Real-time connection statuses for Supabase, LLMs, Resend Email, and Google Calendar OAuth. |

---

## 🚀 Tech Stack

- **Framework**: Next.js 15 (App Router) + React 19 + TypeScript (Strict Mode)
- **Styling**: Tailwind CSS + Lucide Icons
- **Database & Vectors**: Hosted Supabase PostgreSQL with `pgvector`
- **ORM & Migrations**: Prisma 6
- **Config & Validation**: Zod runtime schema validation
- **Testing**: Vitest (76 passing automated tests across 8 test suites)
- **Production Build**: 100% clean compilation (`next build`) with 0 lint warnings and 0 type errors

---

## 🛠️ Quick Start Guide

### 1. Prerequisites
- Node.js 18+ (tested on Node.js v26.13)
- npm or yarn
- A free [Supabase](https://supabase.com) account (or existing Supabase PostgreSQL project with pgvector)

### 2. Installation
```bash
git clone https://github.com/your-username/second-brain.git
cd "Second brain"
npm install
```

### 3. Environment Configuration
Copy the template environment file:
```bash
cp .env.example .env
```

Open `.env` and configure your credentials:
```env
# Required: Supabase PostgreSQL Database URLs
DATABASE_URL="postgresql://postgres.[PROJECT-REF]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres.[PROJECT-REF]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:5432/postgres"

# Application Base URL
NEXT_PUBLIC_APP_URL="http://localhost:3000"

# AI Provider Configuration (Default: Gemini with automatic local deterministic fallback)
LLM_PROVIDER="gemini"
LLM_API_KEY="your_gemini_api_key"
EMBEDDING_PROVIDER="gemini"
EMBEDDING_API_KEY="your_gemini_api_key"

# Integrations Configuration (Default: "mock" for zero-configuration simulation mode)
EMAIL_INTEGRATION_PROVIDER="mock"
CALENDAR_INTEGRATION_PROVIDER="mock"
```

> **Simulation Mode vs Real Mode**: By default, `EMAIL_INTEGRATION_PROVIDER="mock"` and `CALENDAR_INTEGRATION_PROVIDER="mock"`. The entire system runs out-of-the-box without requiring Resend or Google Cloud accounts. When you are ready for real external email dispatch and Google Calendar synchronization, follow [MANUAL_ACTIONS.md](./MANUAL_ACTIONS.md).

### 4. Database Setup & Migrations
Synchronize your Supabase database schema with Prisma:
```bash
npx prisma generate
npx prisma db push
```

### 5. Running the Application
Start the development server:
```bash
npm run dev
```
Open your browser at [http://localhost:3000](http://localhost:3000).

---

## 🧪 Testing & Verification

Second Brain comes with an exhaustive test suite covering all units, API routes, multi-agent pipelines, and edge cases:

```bash
# Run all 76 automated Vitest tests
npm run test

# Run TypeScript strict type-checking
npm run type-check

# Run ESLint validation
npm run lint

# Build production bundle
npm run build
```

### Live Verification Scripts
To test against a running local instance (`http://localhost:3000`):

```bash
# 1. Exercise all 8 functional areas via live HTTP endpoints
node scripts/exercise-all-areas.mjs

# 2. Verify sponsor identity resolution and amount replacement end-to-end
node scripts/verify-sponsor-fixes.mjs

# 3. Stress-test the Verification Agent with deliberate discrepancies
node scripts/stress-test-verification.mjs
```

---

## 🔒 Security & Human Approval Architecture

Autonomous AI agents in Second Brain are strictly constrained by the **Human-in-the-Loop Approval Gate**:
1. When an incoming email or request suggests modifying a commitment, creating a public calendar event, or sending an external email, the **Communication & Planning Agents** draft the proposed change and generate an `Approval` record with status `PENDING`.
2. The **Coordinator Agent** halts the workflow at the approval gate.
3. The human organizer inspects the exact action payload, reason, and context in the **Agent Workspace** (`/agents`) or **Dashboard** (`/dashboard`).
4. Only upon explicit human click ("Approve & Authorize") does the system generate an authenticated token that permits the **Execution Agent** to mutate the database or trigger external APIs.
5. Immediately after execution, the **Verification Agent** independently verifies the action against ground truth data, ensuring total auditability and zero silent failures.

---

## 📄 License
MIT
