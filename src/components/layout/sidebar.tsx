"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Bot,
  Mail,
  BookOpen,
  CalendarCheck,
  Building2,
  History,
  Settings2,
  Sparkles,
} from "lucide-react";

export const navigationItems = [
  {
    name: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    badge: null,
  },
  {
    name: "Agents Workspace",
    href: "/agents",
    icon: Bot,
    badge: "6 Active",
  },
  {
    name: "Communications Inbox",
    href: "/inbox",
    icon: Mail,
    badge: null,
  },
  {
    name: "Knowledge Base",
    href: "/knowledge",
    icon: BookOpen,
    badge: "RAG",
  },
  {
    name: "Planning & Tasks",
    href: "/planning",
    icon: CalendarCheck,
    badge: null,
  },
  {
    name: "Sponsors & Commitments",
    href: "/sponsors",
    icon: Building2,
    badge: null,
  },
  {
    name: "Activity & Verification",
    href: "/activity",
    icon: History,
    badge: null,
  },
  {
    name: "Integrations & Settings",
    href: "/integrations",
    icon: Settings2,
    badge: null,
  },
];

export function Sidebar({ mobileOpen = false, onCloseMobile }: { mobileOpen?: boolean; onCloseMobile?: () => void }) {
  const pathname = usePathname();

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-surface-950/50 z-40 lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 bg-surface-900 text-surface-200 flex flex-col shrink-0 border-r border-surface-800 transition-transform duration-200 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        {/* Brand Header */}
        <div className="h-16 flex items-center px-6 border-b border-surface-800 gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-brand-600 to-indigo-500 flex items-center justify-center text-white shadow-sm">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-white tracking-tight">Second Brain</h1>
            <p className="text-[11px] text-surface-400 font-medium">Event Operations AI</p>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-surface-400">
            Core Operations
          </div>
          {navigationItems.map((item) => {
            const isActive = pathname === item.href || (item.href === "/dashboard" && pathname === "/");
            const Icon = item.icon;

            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onClick={onCloseMobile}
                className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  isActive
                    ? "bg-brand-600 text-white shadow-sm"
                    : "text-surface-300 hover:bg-surface-800 hover:text-white"
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 ${isActive ? "text-white" : "text-surface-400"}`} />
                  <span>{item.name}</span>
                </div>
                {item.badge && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded ${
                      isActive
                        ? "bg-brand-500 text-white"
                        : "bg-surface-800 text-surface-300"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Footer System Status */}
        <div className="p-4 border-t border-surface-800 text-xs">
          <div className="flex items-center gap-2 text-surface-400">
            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[11px] font-medium">System Online (Loop 2)</span>
          </div>
        </div>
      </aside>
    </>
  );
}
