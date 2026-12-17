"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ClipboardCheck,
  Users,
  CalendarDays,
  FileBarChart2,
  UserCheck,
  Settings,
  ScrollText,
  Menu,
  X,
  LogOut,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  Clock,
} from "lucide-react";
import { hasCarePermission } from "@/lib/care/rbac";
import { Badge } from "@/components/care/ui";
import type { CareStaffUser } from "@/lib/care/types";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/care", icon: LayoutDashboard, permission: "view_dashboard" },
  { label: "Daily Attendance", href: "/care/attendance", icon: ClipboardCheck, permission: "view_sessions" },
  { label: "Beneficiaries", href: "/care/beneficiaries", icon: Users, permission: "view_beneficiaries" },
  { label: "Calendar & History", href: "/care/calendar", icon: CalendarDays, permission: "view_sessions" },
  { label: "Staff & Volunteers", href: "/care/staff-attendance", icon: UserCheck, permission: "view_staff_attendance" },
  { label: "Reports & Exports", href: "/care/reports", icon: FileBarChart2, permission: "view_reports" },
  { label: "Settings", href: "/care/settings", icon: Settings, permission: "view_dashboard" },
  { label: "Audit History", href: "/care/audit", icon: ScrollText, permission: "view_audit_logs" },
];

export function CareShell({
  user,
  backendDriver,
  allowRealBeneficiaryEntry,
  children,
}: {
  user: CareStaffUser;
  backendDriver: "supabase" | "local_sqlite";
  allowRealBeneficiaryEntry: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => hasCarePermission(user.role, item.permission));

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-surface-muted flex">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/45 lg:hidden no-print"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        aria-label="BORN CARE Navigation"
        className={`no-print fixed inset-y-0 left-0 z-50 bg-forest-green text-white flex flex-col justify-between transition-all duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        } ${collapsed ? "lg:w-20" : "lg:w-64"} w-64 shrink-0`}
      >
        <div className="flex flex-col min-h-0 flex-1 overflow-y-auto">
          <div className="p-4 border-b border-white/10 flex items-center justify-between gap-2">
            <Link href="/care" className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-warm-gold text-main-text flex items-center justify-center font-bold shrink-0 text-sm">
                BC
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <span className="font-bold text-base block font-[family-name:var(--font-heading)] truncate">
                    BORN CARE
                  </span>
                  <span className="text-[10px] text-warm-gold-light tracking-wider uppercase block">
                    BORN FOUNDATION
                  </span>
                </div>
              )}
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="lg:hidden p-1 text-white/80 hover:text-white cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="hidden lg:inline-flex p-1.5 rounded-lg text-white/75 hover:bg-white/10 hover:text-white cursor-pointer"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>

          {!collapsed && (
            <div className="mx-3 my-3 p-3 rounded-xl bg-white/10 border border-white/10">
              <p className="text-xs font-semibold text-white truncate">{user.full_name}</p>
              <Badge variant="gold" className="mt-1 text-[10px] px-2 py-0 uppercase">
                {user.role.replace(/_/g, " ")}
              </Badge>
            </div>
          )}

          <nav className="px-2.5 py-2 space-y-1">
            {visibleItems.map((item) => {
              const active =
                item.href === "/care" ? pathname === "/care" : pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  title={collapsed ? item.label : undefined}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? "bg-white/20 text-white font-semibold"
                      : "text-white/85 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="p-3 border-t border-white/10">
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-red-100 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print h-14 bg-white border-b border-border px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-main-text hover:bg-surface-muted cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs text-secondary-text flex items-center gap-2 truncate">
              <span className="font-semibold text-forest-green">BORN CARE</span>
              <span>/</span>
              <span className="text-main-text font-medium capitalize truncate">
                {pathname === "/care"
                  ? "Dashboard"
                  : pathname.replace("/care/", "").replace(/-/g, " ")}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden md:inline-flex items-center gap-1 text-xs text-secondary-text bg-surface-muted px-2.5 py-1 rounded-full border border-border">
              <Clock className="w-3.5 h-3.5 text-forest-green" aria-hidden="true" />
              Asia/Kolkata (IST)
            </span>
            <span className="text-xs font-medium text-forest-green bg-soft-sage/60 px-2.5 py-1 rounded-full">
              {backendDriver === "supabase" ? "Supabase Live" : "Local SQLite DB"}
            </span>
          </div>
        </header>

        {!allowRealBeneficiaryEntry && (
          <div className="no-print bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2 text-xs text-amber-950 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            <span>
              <strong>Synthetic Test Mode Active:</strong> Real beneficiary data entry is blocked until
              production security and privacy sign-off is enabled in Settings.
            </span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
