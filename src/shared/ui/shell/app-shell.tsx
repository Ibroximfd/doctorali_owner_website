"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { ROUTES_PERIOD_ONLY, ROUTES_WITHOUT_SCOPE, routeKeyOf } from "@/shared/config/routes";
import type { NavBadges } from "@/shared/config/nav";
import { useUiStore } from "@/shared/stores/ui-store";

import { AmbientBackground } from "../ambient-background";
import { MobileScope, ScopeBar } from "../scope/scope-bar";
import { OfflineBanner } from "../states";
import { CommandPalette } from "./command-palette";
import { Sidebar } from "./sidebar";
import { Tabbar } from "./tabbar";
import { Topbar } from "./topbar";

type AppShellProps = {
  userName: string;
  userRole: string;
  onLogout: () => void;
  /** `me.sections` — bo'sh yoki berilmagan: barcha bo'limlar ochiq. */
  allowedSections?: readonly string[];
  /** Menyudagi sonlar (masalan, «Qo'llanma» — yangi darslar); `app` qatlami beradi. */
  navBadges?: NavBadges;
  children: ReactNode;
};

/**
 * Panel qobig'i: yon panel + yuqori panel + filtr qatori + kontent. Telefonda
 * yon panel o'rniga pastki tab-bar. Ma'lumotni o'zi yuklamaydi —
 * foydalanuvchi `app` qatlamidan beriladi.
 */
export const AppShell = ({
  userName,
  userRole,
  onLogout,
  allowedSections = [],
  navBadges = {},
  children,
}: AppShellProps) => {
  const activeRoute = routeKeyOf(usePathname());
  const [isSearchOpen, setSearchOpen] = useState(false);
  const hasScope = !ROUTES_WITHOUT_SCOPE.includes(activeRoute);
  const periodOnly = ROUTES_PERIOD_ONLY.includes(activeRoute);

  useEffect(() => {
    void useUiStore.persist.rehydrate();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="flex min-h-dvh">
      <AmbientBackground />
      <Sidebar
        activeRoute={activeRoute}
        userName={userName}
        userRole={userRole}
        allowedSections={allowedSections}
        navBadges={navBadges}
        onLogout={onLogout}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar activeRoute={activeRoute} onOpenSearch={() => setSearchOpen(true)} onLogout={onLogout} />
        <OfflineBanner className="px-4 pt-3 md:px-6" />
        {hasScope ? (
          <>
            <ScopeBar periodOnly={periodOnly} />
            <MobileScope periodOnly={periodOnly} />
          </>
        ) : null}
        <main className="mx-auto w-full max-w-400 px-4 pt-3.5 pb-24 md:px-6 md:pt-4.5 md:pb-10">
          {children}
        </main>
      </div>
      <Tabbar activeRoute={activeRoute} allowedSections={allowedSections} />
      <CommandPalette open={isSearchOpen} onOpenChange={setSearchOpen} allowedSections={allowedSections} />
    </div>
  );
};
