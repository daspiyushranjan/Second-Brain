# SECOND BRAIN - PROJECT CONTEXT & GLOBAL RULES

## 1. Product Context
**Second Brain** is an AI-powered autonomous event operations management platform. It acts as an intelligent digital operations team for event organizers, bringing emails, sponsors, deadlines, documents, plans, tasks, and follow-ups into **ONE unified platform**. It is a fully functional product, not an informational website, a simple chatbot, or an ordinary task manager.

It operates via six specialized AI agents collaborating in a coordinated workflow (not six independent chatbots):
1. **Coordinator Agent**: Central brain. Receives inputs, decides which agents handle what, delegates, coordinates between agents, tracks overall workflow, pauses for human oversight, and collects results.
2. **Communication Agent**: Processes incoming emails/messages, extracts deadlines, requests, names, commitments, and action items, and prepares suggested replies. **CRITICAL:** It must NEVER send important external communication without human approval.
3. **Knowledge Agent**: The system's memory. Stores and processes event information, documents, and emails; retrieves relevant information; connects related information. Backed by Supabase PostgreSQL `pgvector` extension and RAG so answers come strictly from stored data, not only general model knowledge.
4. **Planning Agent**: Turns information into actionable plans: tasks, priorities, deadlines, dependencies, suggested assignments, missing information, and conflicts.
5. **Execution Agent**: Carries out ONLY human-approved tasks, interacts with connected external tools (Resend, Google Calendar), creates/updates records, and reports results. **CRITICAL:** It must never merely claim an action succeeded without verification.
6. **Verification Agent**: Independently checks whether actions truly succeeded by reading real data from the database or external services, records evidence, reports failures, and suggests recovery actions.

### Example Workflow
A sponsor emails to change their commitment -> Communication Agent extracts details -> Coordinator delegates -> Knowledge Agent retrieves existing agreement and history -> Planning Agent proposes an action plan -> Organizer reviews and approves -> Execution Agent performs the update -> Verification Agent confirms it was recorded. The result is visible in the app with an independently verified evidentiary record.

### Application Functional Areas (All parts of ONE single app)
1. **Event Overview Dashboard** (`/dashboard`)
2. **Workspace for the Six Agents** (`/agents`)
3. **Communication Inbox** (`/inbox`)
4. **Centralized Knowledge Base** (`/knowledge`)
5. **Planning and Task Management** (`/planning`)
6. **Sponsor and Commitment Management** (`/sponsors`)
7. **Activity and Verification History** (`/activity`)
8. **Integrations and Settings** (`/integrations`)

---

## 2. Global Rules (Enforced Throughout Development)
- **NO hardcoded data, values or content anywhere.** All data comes from the database or APIs. All configuration (keys, URLs, model names, settings) comes from environment variables. No fake or sample data baked into the code.
- **Do NOT invent features beyond what is described.** The core focus remains autonomous event operations and agentic coordination.
- **Do NOT put real secrets in code.** Never commit `.env` files.
- **Write clean, well-organized, commented code** that a beginner can follow.
- **Work in the cycle:** UNDERSTAND -> PLAN -> BUILD -> TEST -> INTEGRATE -> VERIFY -> FIX -> RETEST. Finish each item fully before moving on. No half-work, no TODO stubs that pretend to be finished.
- **Database & Infrastructure:** No Docker or local database. Hosted Supabase PostgreSQL with `pgvector` is used exclusively.

---

## 3. Current Implementation Status (Completed & Production Ready)
- **Loops 1-5**: Foundation, UI, Database Logic, AI Intelligence, and Real Integrations completed.
- **Loop 6 (Final Stabilization)**:
  - Systematic Bug Fixing across all 8 functional areas completed.
  - End-to-End Automated Testing: 76 automated tests across 8 suites passing in Vitest with 100% success rate.
  - Verification Agent Stress Testing: Discrepancy detection, ground-truth auditing, and zero false positives verified.
  - Production Build Optimization: `npm run build` generates optimized Next.js 15 production bundles with 0 type errors and 0 lint warnings.
