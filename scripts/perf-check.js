#!/usr/bin/env node
/**
 * Second Brain Performance Benchmark Script (Node built-ins only)
 * Usage: node scripts/perf-check.js --url http://localhost:3000 --mode dev
 */
const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
function getArg(name, fallback) {
  const idx = args.indexOf(name);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
}

const BASE_URL = getArg("--url", "http://localhost:3000");
const MODE = getArg("--mode", "dev");
const SKIP_100 = args.includes("--skip-100");

const PAGES = [
  "/dashboard",
  "/agents",
  "/inbox",
  "/knowledge",
  "/planning",
  "/sponsors",
  "/activity",
  "/integrations",
];

const API_ROUTES = [
  "/api/health",
  "/api/dashboard",
  "/api/agents",
  "/api/inbox",
  "/api/knowledge",
  "/api/planning",
  "/api/sponsors",
  "/api/activity",
  "/api/integrations",
  "/api/settings",
];

function median(arr) {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

async function timedFetch(url) {
  const t0 = performance.now();
  const res = await fetch(url, { cache: "no-store" });
  const buf = await res.arrayBuffer();
  const durationMs = performance.now() - t0;
  return {
    status: res.status,
    durationMs: Number(durationMs.toFixed(1)),
    bytes: buf.byteLength,
    serverTiming: res.headers.get("x-response-time") || null,
  };
}

async function getMemory() {
  try {
    const res = await fetch(`${BASE_URL}/api/perf-debug`, { cache: "no-store" });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function run() {
  console.log(`\n=== SECOND BRAIN PERF CHECK (${MODE.toUpperCase()}) @ ${BASE_URL} ===\n`);

  const pageResults = [];
  for (const page of PAGES) {
    const runs = [];
    for (let i = 0; i < 5; i++) {
      const r = await timedFetch(`${BASE_URL}${page}`);
      runs.push(r);
    }
    const coldMs = runs[0].durationMs;
    const warmRuns = runs.slice(1).map((r) => r.durationMs);
    const warmMedianMs = Number(median(warmRuns).toFixed(1));
    const worstMs = Number(Math.max(...runs.map((r) => r.durationMs)).toFixed(1));
    pageResults.push({
      route: page,
      status: runs[0].status,
      bytes: runs[0].bytes,
      coldMs,
      warmMedianMs,
      worstMs,
      allMs: runs.map((r) => r.durationMs),
    });
    console.log(
      `PAGE ${page.padEnd(16)} | status=${runs[0].status} | cold=${coldMs}ms | warm_med=${warmMedianMs}ms | worst=${worstMs}ms | size=${(runs[0].bytes / 1024).toFixed(1)}KB`
    );
  }

  console.log("");
  const apiResults = [];
  for (const api of API_ROUTES) {
    const runs = [];
    for (let i = 0; i < 5; i++) {
      const r = await timedFetch(`${BASE_URL}${api}`);
      runs.push(r);
    }
    const coldMs = runs[0].durationMs;
    const warmRuns = runs.slice(1).map((r) => r.durationMs);
    const warmMedianMs = Number(median(warmRuns).toFixed(1));
    const worstMs = Number(Math.max(...runs.map((r) => r.durationMs)).toFixed(1));
    apiResults.push({
      route: api,
      status: runs[0].status,
      bytes: runs[0].bytes,
      coldMs,
      warmMedianMs,
      worstMs,
      allMs: runs.map((r) => r.durationMs),
      serverTiming: runs[4].serverTiming,
    });
    console.log(
      `API  ${api.padEnd(20)} | status=${runs[0].status} | cold=${coldMs}ms | warm_med=${warmMedianMs}ms | worst=${worstMs}ms | size=${(runs[0].bytes / 1024).toFixed(1)}KB`
    );
  }

  let degradation = null;
  if (!SKIP_100) {
    console.log("\nRunning 100-load degradation & memory leak check...");
    const loadTimes = [];
    const memorySnapshots = {};
    const checkpoints = new Set([1, 10, 25, 50, 100]);

    for (let i = 1; i <= 100; i++) {
      const page = PAGES[(i - 1) % PAGES.length];
      const r = await timedFetch(`${BASE_URL}${page}`);
      loadTimes.push(r.durationMs);
      if (checkpoints.has(i)) {
        const mem = await getMemory();
        memorySnapshots[i] = mem;
        console.log(
          `  Load ${String(i).padStart(3)}: ${page.padEnd(14)} ${r.durationMs}ms | RSS=${mem ? mem.rssMB + "MB" : "N/A"} | Heap=${mem ? mem.heapUsedMB + "MB" : "N/A"}`
        );
      }
    }

    const first10Median = Number(median(loadTimes.slice(0, 10)).toFixed(1));
    const last10Median = Number(median(loadTimes.slice(90, 100)).toFixed(1));
    const speedDeltaPct = Number((((last10Median - first10Median) / first10Median) * 100).toFixed(1));
    const rss10 = memorySnapshots[10]?.rssMB || memorySnapshots[1]?.rssMB || 0;
    const rss100 = memorySnapshots[100]?.rssMB || 0;
    const rssGrowthPct = rss10 > 0 ? Number((((rss100 - rss10) / rss10) * 100).toFixed(1)) : null;

    degradation = {
      first10MedianMs: first10Median,
      last10MedianMs: last10Median,
      speedDeltaPct,
      rssAtLoad10MB: rss10,
      rssAtLoad100MB: rss100,
      rssGrowthPct,
      memorySnapshots,
    };
    console.log(
      `\nDegradation Summary: first10_med=${first10Median}ms -> last10_med=${last10Median}ms (${speedDeltaPct >= 0 ? "+" : ""}${speedDeltaPct}%) | RSS: ${rss10}MB -> ${rss100}MB (${rssGrowthPct !== null ? (rssGrowthPct >= 0 ? "+" : "") + rssGrowthPct + "%" : "N/A"})`
    );
  }

  const outPath = path.join(__dirname, `perf-results-${MODE}.json`);
  const payload = {
    mode: MODE,
    baseUrl: BASE_URL,
    timestamp: new Date().toISOString(),
    pages: pageResults,
    apis: apiResults,
    degradation,
  };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
  console.log(`\nSaved results to ${outPath}\n`);
}

run().catch((err) => {
  console.error("perf-check failed:", err);
  process.exit(1);
});
