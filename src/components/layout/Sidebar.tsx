"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { TextSize } from "./TextSize";
import { TrailTracker } from "./BackLink";

// Select-to-save-word and highlighting on every page; loaded after the page so it never slows it down.
const WordCapture = dynamic(() => import("@/components/training/WordCapture").then((m) => m.WordCapture), { ssr: false });
import { usePathname } from "next/navigation";
import {
  ChevronRight,
  BookOpen,
  LayoutDashboard,
  Library,
  Zap,
  Layers,
  Target,
  User,
  Flame,
  Gauge, BookA, TrendingUp,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/train", label: "Training Grounds", icon: Flame },
  { href: "/train/power", label: "Power Level", icon: Gauge },
  { href: "/train/levels", label: "Level Up", icon: TrendingUp },
  { href: "/train/words", label: "Word Bank", icon: BookA },
  { href: "/library", label: "Article Library", icon: Library },
  { href: "/books", label: "My Books", icon: BookOpen },
  { href: "/speed", label: "Speed Trainer", icon: Zap },
  { href: "/grammar", label: "Grammar", icon: Layers },
  { href: "/cars", label: "CARS Prep", icon: Target },
];

const COLLAPSE_KEY = "readforge:sidebar-collapsed";

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  // Collapse to an icon rail for more room (e.g. lecture slides). Remembered on this device.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    if (localStorage.getItem(COLLAPSE_KEY) === "1") setCollapsed(true); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);
  function toggle() {
    setCollapsed((c) => {
      localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1");
      return !c;
    });
  }

  async function signOut() {
    // Loaded on click so the Firebase SDK stays out of every page's bundle.
    const { signOut: firebaseSignOut } = await import("@/lib/firebase/auth-actions");
    await firebaseSignOut();
    router.push("/");
    router.refresh();
  }

  return (
    <aside
      className={cn(
        "shrink-0 border-r border-border bg-sidebar flex flex-col h-screen sticky top-0 transition-[width] duration-200",
        collapsed ? "w-16" : "w-56"
      )}
    >
      {/* Logo + collapse */}
      <div className={cn("h-14 flex items-center border-b border-border", collapsed ? "justify-center px-2" : "justify-between pl-5 pr-2")}>
        {!collapsed && (
          <Link href="/dashboard" className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-primary" />
            <span className="font-bold tracking-tight">ReadForge</span>
          </Link>
        )}
        <button
          onClick={toggle}
          aria-label={collapsed ? "Open the menu" : "Collapse the menu"}
          title={collapsed ? "Open the menu" : "Collapse the menu"}
          className="p-2 rounded-lg text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 py-4 px-3 space-y-0.5 overflow-y-auto">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const matches = (h: string) => pathname === h || pathname.startsWith(h + "/");
          // Highlight only the most specific match (/train vs /train/power).
          const active =
            matches(href) &&
            !NAV_ITEMS.some((o) => o.href.length > href.length && o.href.startsWith(href) && matches(o.href));
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              title={collapsed ? label : undefined}
              className={cn(
                collapsed && "justify-center px-0",
                // Brief: 8px radius, pale sage fill when active, small right chevron.
                "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150",
                active
                  ? "bg-sidebar-accent text-foreground"
                  : "text-sidebar-foreground hover:bg-[color-mix(in_oklab,var(--sage)_18%,transparent)] hover:text-foreground"
              )}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="flex-1">{label}</span>}
              {active && !collapsed && <ChevronRight className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />}
            </Link>
          );
        })}
      </nav>

      {/* Bottom */}
      <div className="border-t border-border p-3 space-y-0.5">
        <Link
          href="/profile"
          title={collapsed ? "Profile" : undefined}
          className={cn(
            collapsed && "justify-center px-0",
            "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
            pathname === "/profile"
              ? "bg-[color-mix(in_oklab,var(--sage)_28%,transparent)] text-primary"
              : "text-sidebar-foreground hover:bg-sidebar-accent"
          )}
        >
          <User className="w-4 h-4" />
          {!collapsed && "Profile"}
        </Link>
        {!collapsed && <TextSize />}
        <button
          onClick={signOut}
          title={collapsed ? "Sign out" : undefined}
          className={cn(collapsed && "justify-center px-0", "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-sidebar-foreground hover:bg-sidebar-accent hover:text-destructive transition-colors")}
        >
          <LogOut className="w-4 h-4" />
          {!collapsed && "Sign Out"}
        </button>
      </div>
      <WordCapture />
      <TrailTracker />
    </aside>
  );
}
