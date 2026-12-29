# Second Brain — Performance Audit Report

`LOOP 1 / 5` (Stopped at Loop 1: all code-level targets pass; remaining API latency is caused by an external paused Supabase project that requires user action in the Supabase Dashboard)

---

## Summary (Plain English)

Your site's pages themselves (HTML, CSS, and JavaScript) already load fast on localhost — **1.6s cold** on the first page and **~24–33ms warm** in dev mode, and **~2–4ms** in production mode, with **zero memory leaks** over 100 loads. However, every API route was taking **3.1s to 6.8s** and returning errors because your hosted Supabase database project (`khqhpvgjxhonlvufdoos`) is currently paused/unreachable (`tenant/user not found`). On top of that external database block, we found and fixed five real code bottlenecks: `/api/dashboard` was retrying all 8 queries twice when the database failed (doubling latency to 6.5s), `/integrations` was firing an unused `/api/settings` request on mount and checking email credentials without a cache, the `Header` was calling `/api/health` on every hard load without caching, `lucide-react` wasn't configured for Next.js barrel-import optimization, and `/api/inbox` was selecting unused `rawPayload` JSON blobs. After these fixes, dev server startup dropped from **3.1s → 1.66s**, cold `/dashboard` dropped from **3.27s → 1.59s (-51%)**, and `/api/dashboard` dropped from **6.48s → 3.51s (-46%)**.

---

## Final Results Table (Loop 1 Before → After)

### Localhost Dev Mode (`npm run dev`)

| Metric | Target | Before (Loop 1 Start) | After (Loop 1 End) | PASS/FAIL |
|---|---|---|---|---|
| Dev server ready after `npm run dev` | ≤ 10 s | 3,100 ms | **1,655 ms** | PASS |
| FIRST page, cold (`/dashboard`, includes compile) | ≤ 4 s | 3,273.5 ms | **1,593.5 ms** | PASS |
| Same page, 2nd request onward (warm `/dashboard` HTML) | ≤ 500 ms | 31.4 ms | **32.5 ms** | PASS |
| Navigating to any OTHER page, first visit (compile) | ≤ 2 s | 186.4–494.8 ms | **244.3–289.5 ms** | PASS |
| Navigating to any page, repeat visit (HTML) | ≤ 500 ms | 24.0–32.6 ms | **23.4–29.6 ms** | PASS |
| `/api/dashboard` (warm, with DB unreachable) | ≤ 300 ms | 6,478.1 ms | **3,513.2 ms** | FAIL* |
| Other backend API routes (warm, with DB unreachable) | ≤ 300 ms | 3,059.6–3,322.7 ms | **3,361.4–3,676.6 ms** | FAIL* |
| Single Supabase query | ≤ 150 ms | ~3,100 ms (`ENOTFOUND`)* | ~3,100 ms (`ENOTFOUND`)* | FAIL* |
| Speed after 100 page loads vs first 10 loads | ≤ +20% slower | -88.0% | **-84.6%** (176.5ms → 27.1ms) | PASS |
| Memory (RSS) after 100 page loads vs load 10 | < +25% growth | +12.3% | **+13.3%** (1049MB → 1189MB) | PASS |

### Production-Like Build (`npm run build` + `npm run start`)

| Metric | Target | Baseline Measured | PASS/FAIL |
|---|---|---|---|
| `npm run build` compile + static generation | — | **22 s** (103–127 KB First Load JS) | PASS |
| TTFB (warm page HTML) | ≤ 200 ms | **1.9 ms – 3.9 ms** | PASS |
| Total JavaScript per page (First Load JS) | ≤ 300 KB | **103 KB – 127 KB** | PASS |
| Total page weight (HTML shell, excluding images) | ≤ 1 MB | **18.2 KB – 20.3 KB** | PASS |
| Speed after 100 page loads (prod) | ≤ +20% slower | **-21.7%** (2.3ms → 1.8ms) | PASS |
| Memory (RSS) after 100 page loads (prod) | < +25% growth | **+2.8%** (150.08MB → 154.35MB) | PASS |

### Gemini API

| Metric | Target | Measured | PASS/FAIL |
|---|---|---|---|
| Gemini calls during page load without user asking for AI | 0 | **0** | PASS |

*\*External Blocker: API routes fail at ~3.1–3.5s because the Supabase project `khqhpvgjxhonlvufdoos` returns `FATAL: (ENOTFOUND) tenant/user postgres.khqhpvgjxhonlvufdoos not found` from `aws-1-ap-southeast-1.pooler.supabase.com:5432`.*

---

## Biggest Root Causes Found (Ranked)

1. **Paused/Unreachable Supabase Project (`ENOTFOUND tenant/user postgres.khqhpvgjxhonlvufdoos not found`)**:
   - **Evidence**: `aws-1-ap-southeast-1.pooler.supabase.com:5432` TCP connection succeeds, but Supavisor rejects the tenant after ~3.1s on every query. Causes all 9 DB-backed API routes to take 3.1s–3.6s and return HTTP 500/503.
2. **Redundant Double-Retry Fallback in `/api/dashboard`** (`src/app/api/dashboard/route.ts`):
   - **Evidence**: `catch` block retried all 8 Prisma queries even on `PrismaClientInitializationError`, doubling `/api/dashboard` latency from ~3.2s to **6,478ms** (dev) / **6,833ms** (prod).
3. **Unused `/api/settings` Fetch on `/integrations` Mount & Uncached Email Verification** (`src/app/integrations/page.tsx`, `src/app/api/integrations/route.ts`):
   - **Evidence**: `useApi("/api/settings")` fetched on mount without using `data`; `emailService.verifyCredentials()` ran synchronously on every `/api/integrations` load.
4. **Uncached `/api/health` Check in `Header` on Every Hard Load** (`src/components/layout/header.tsx`):
   - **Evidence**: `Header` fired `fetch("/api/health")` (2 DB queries) on every initial page load/refresh.
5. **Unoptimized `lucide-react` Barrel Imports in `next.config.ts`** (`next.config.ts`):
   - **Evidence**: First cold `/dashboard` load compiled 739+301 modules in 3.27s; enabling `optimizePackageImports: ["lucide-react"]` cut cold compile to 1.59s.

---

## Every Change Made

| File | What Changed | Before → After | Commit |
|---|---|---|---|
| `src/app/api/dashboard/route.ts` | Skip fallback retry when DB is unreachable (`PrismaClientInitializationError` / `ENOTFOUND`) | `6,478.1 ms` → **`3,513.2 ms`** (-45.8%) | `3d63934` |
| `src/app/integrations/page.tsx` | Pass `{ autoFetch: false }` to unused `/api/settings` `useApi` hook | Eliminated 1 extra DB/API round-trip on `/integrations` mount | `0c5d807` |
| `src/app/api/integrations/route.ts` | Added 60s in-memory TTL cache for `emailService.verifyCredentials()` | Avoids live external email API call on repeat `/integrations` loads | `0c5d807` |
| `src/components/layout/header.tsx` | Added 30s `sessionStorage` cache for `/api/health` status in `Header` | Eliminated 2 DB queries on repeat hard loads within 30s | `46e5456` |
| `next.config.ts` | Enabled `experimental: { optimizePackageImports: ["lucide-react"] }` | Cold `/dashboard`: `3,273.5 ms` → **`1,593.5 ms`** (-51.3%); Dev ready: `3.1 s` → **`1.66 s`** | `b89b332` |
| `src/app/api/inbox/route.ts` | Switched `include` to explicit `select` omitting unused `rawPayload` JSON blob | Smaller DB row transfer & JSON serialization | `ce73c90` |
| `src/app/api/knowledge/search/route.ts` | Added 20 req/min per-IP rate limit + 2,000-char max query length (Security Phase 4) | Protected Gemini RAG endpoint from abuse | `6fd9a77` |
| `src/db/prisma.ts` | Switched dev log level from `["query", "error", "warn"]` to `["error", "warn"]` after removing `PERF-TEMP` | Eliminated per-query stdout spam in dev mode | final commit |

---

## Phase 4 Minimum Security Check Summary

- **Secrets**: Confirmed `.env` is in `.gitignore`; zero API keys, `DATABASE_URL`, or `service_role` keys exist in frontend/client components.
- **Gemini Calls**: Confirmed all Gemini calls run exclusively on the Node.js backend (`src/services/llm/client.ts`), never from the browser. Added in-memory rate limiting (20 req/min/IP) and 2,000-char max input length on `POST /api/knowledge/search`.
- **SQL & Error Hygiene**: Confirmed `src/services/knowledge/vector-store.ts` uses `$1..$8` parameterized bindings (no string concatenation) and `src/utils/response.ts` does not expose stack traces to the browser.
- **Dependencies (`npm audit --omit=dev`)**: Reported **7 vulnerabilities** (1 moderate, 6 high, 0 critical). Not auto-patched with `--force` to avoid breaking Next.js 15 / Prisma 6 compatibility.
- **Supabase RLS**: Tables in `public` are managed via Prisma on the server. When you unpause Supabase, enable RLS on all public tables so anon/authenticated Supabase client keys cannot read them directly:
  ```sql
  ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.sponsors ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.sponsor_commitments ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.communications ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.knowledge_chunks ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.approvals ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.integrations ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
  ```

---

## Things You Should Do Yourself

1. **Unpause / Restore Your Supabase Project**: Go to [supabase.com/dashboard](https://supabase.com/dashboard), open project `khqhpvgjxhonlvufdoos`, and click **Restore / Unpause** (or update `DATABASE_URL` and `DIRECT_URL` in `.env` with a live project's credentials).
2. **Re-run the Benchmark**: Once Supabase is unpaused, run `npm run dev` and then `node scripts/perf-check.js --url http://localhost:3000 --mode dev` to confirm all API routes drop under 300ms.
3. **Review `npm audit`**: Run `npm audit` periodically and upgrade `next` / dependencies when ready.

---

## Known Remaining Issues

- **API routes return 500/503 (~3.5s) while Supabase is paused**: All code-level bottlenecks are fixed, and 5 pre-existing unit tests in `tests/api-routes.test.ts` (3 tests) and `tests/agents.test.ts` (2 tests) fail while the Supabase DB is unreachable because those test cases left secondary Prisma calls unmocked.

---

## How to Keep It Fast (5 Rules for Future Prompts)

1. **Never fetch data inside loops** — always use `Promise.all` or a single joined query (`relationLoadStrategy: "join"`).
2. **Never call Gemini on page load or navigation** — only trigger AI on explicit user actions (submit, search, approve).
3. **Always select only needed columns** — avoid returning large `rawText` or `rawPayload` blobs in list endpoints.
4. **Reuse one Prisma client** (`src/db/prisma.ts`) and keep `DIRECT_URL` for runtime queries unless using PgBouncer transaction mode properly.
5. **Avoid unused `useApi(...)` hooks on mount** — use `{ autoFetch: false }` if you only need `refetch` after a mutation.
