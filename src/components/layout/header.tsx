"use client";

import { Bell, ShieldCheck, Database, Menu } from "lucide-react";
import { useEffect, useState } from "react";

export function Header({ onOpenMobileMenu }: { onOpenMobileMenu?: () => void }) {
  const [healthStatus, setHealthStatus] = useState<string>("checking");

  useEffect(() => {
    const CACHE_KEY = "sb_health_cache_v1";
    const TTL_MS = 30_000;

    try {
      const cached = sessionStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as { status: string; expiresAt: number };
        if (Date.now() < parsed.expiresAt) {
          setHealthStatus(parsed.status);
          return;
        }
      }
    } catch {
      // Ignore storage errors
    }

    fetch("/api/health")
      .then((res) => res.json())
      .then((data) => {
        const nextStatus = data.status === "healthy" ? "healthy" : "degraded";
        setHealthStatus(nextStatus);
        try {
          sessionStorage.setItem(CACHE_KEY, JSON.stringify({ status: nextStatus, expiresAt: Date.now() + TTL_MS }));
        } catch {
          // Ignore storage errors
        }
      })
      .catch(() => {
        setHealthStatus("offline");
      });
  }, []);

  return (
    <header className="h-16 bg-white border-b border-surface-200 px-4 sm:px-8 flex items-center justify-between shrink-0">
      <div className="flex items-center gap-3">
        {onOpenMobileMenu && (
          <button
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="lg:hidden p-1.5 rounded-lg text-surface-600 hover:bg-surface-100 transition"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <span className="text-xs font-semibold uppercase tracking-wider text-surface-500 hidden sm:inline-block">
          Autonomous Digital Operations Team
        </span>
      </div>

      <div className="flex items-center gap-3">
        {/* Health status pill */}
        <div className="flex items-center gap-2 px-3 py-1 rounded-full text-xs border border-surface-200 bg-surface-50 text-surface-700">
          <Database className="w-3.5 h-3.5 text-brand-600" />
          <span className="hidden md:inline">Supabase pgvector:</span>
          <span
            className={`font-semibold capitalize ${
              healthStatus === "healthy"
                ? "text-emerald-600"
                : healthStatus === "degraded"
                ? "text-amber-600"
                : "text-rose-600"
            }`}
          >
            {healthStatus}
          </span>
        </div>

        {/* Human in the loop badge */}
        <div className="hidden md:flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Human-in-the-Loop Active</span>
        </div>

        {/* Notifications */}
        <button
          aria-label="Notifications"
          className="w-8 h-8 rounded-lg border border-surface-200 flex items-center justify-center text-surface-600 hover:bg-surface-50 transition"
        >
          <Bell className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
