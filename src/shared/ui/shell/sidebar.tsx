"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";

import type { NavBadges } from "@/shared/config/nav";
import { routes, type PanelRouteKey } from "@/shared/config/routes";
import { useMediaQuery } from "@/shared/hooks/use-media-query";
import { cn } from "@/shared/lib/cn";
import { useUiStore } from "@/shared/stores/ui-store";

import { ScopeLink } from "../scope-link";
import { BrandMark } from "./brand";
import { SidebarNav } from "./sidebar-nav";
import { hiddenInRail } from "./sidebar-rail";
import { SidebarUser } from "./sidebar-user";

/** Tailwind `xl` (80rem = 1280px): shu kenglikdan yon panel to'liq ochila oladi (`xl:` klasslari bilan bir xil). */
const FULL_SIDEBAR_QUERY = "(min-width: 80rem)";

/** Matn kiritiladigan joylar — u yerda Ctrl+B o'z ishini qilsin (macOS da kursorni suradi). */
const TYPING_SELECTOR = "input, textarea, select, [contenteditable]";

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(TYPING_SELECTOR) !== null;

/** Kirill raskladkada o'sha tugma `key` da «и» beradi — shunda tugmaning joyiga (`code`) qaraladi. */
const isKeyB = (event: KeyboardEvent): boolean => {
  const key = event.key.toLowerCase();
  return key === "b" || (!/^[a-z]$/.test(key) && event.code === "KeyB");
};

/** Ctrl/⌘+B — yon panelni yig'adi yoki ochadi (faqat yig'ish tugmasi ko'rinadigan kenglikda). */
const useToggleShortcut = (isEnabled: boolean, onToggle: () => void) => {
  useEffect(() => {
    if (!isEnabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const hasModifier = (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey;
      if (!hasModifier || event.repeat || !isKeyB(event)) return;
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      onToggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isEnabled, onToggle]);
};

type SidebarToggleProps = { isCollapsed: boolean; onToggle: () => void };

/**
 * Yig'ish/ochish tugmasi — ikkala holatda ham bir joyda: panelning o'ng chegarasi ustida,
 * brend qatori balandligida. Faqat o'q yo'nalishi va yozuvi almashadi.
 */
const SidebarToggle = ({ isCollapsed, onToggle }: SidebarToggleProps) => {
  const t = useTranslations("nav");
  const label = t(isCollapsed ? "expandSidebar" : "collapseSidebar");
  const Icon = isCollapsed ? ChevronRight : ChevronLeft;

  return (
    <button
      type="button"
      aria-label={label}
      aria-keyshortcuts="Control+B Meta+B"
      title={label}
      onClick={onToggle}
      className={cn(
        // `before` — ko'rinmas maydon: 28px li tugmaning bosish nishoni 44px gacha kengayadi.
        "bg-surface-2 hover:bg-surface-3 absolute top-4 -right-3.5 z-10 grid size-7 place-items-center rounded-full border shadow-md transition-colors before:absolute before:-inset-2 max-xl:hidden",
        isCollapsed ? "border-accent text-accent" : "border-border-strong text-ink-2 hover:text-ink",
      )}
    >
      <Icon aria-hidden className="size-3.5" strokeWidth={2.5} />
    </button>
  );
};

type SidebarProps = {
  /** `me.sections`: bo'sh — barcha bo'limlar. */
  allowedSections: readonly string[];
  navBadges: NavBadges;
  activeRoute: PanelRouteKey;
  userName: string;
  userRole: string;
  onLogout: () => void;
};

/**
 * Yon panel: ≥1280px da to'liq (264px) yoki foydalanuvchi yig'sa — ikon-rels (68px);
 * 768–1279px da doim rels; telefonda yashirin (o'rniga pastki tab-bar).
 * Yig'ilgan holat va yopilgan guruhlar `ui-store` da saqlanadi.
 */
export const Sidebar = ({
  activeRoute,
  userName,
  userRole,
  allowedSections,
  navBadges,
  onLogout,
}: SidebarProps) => {
  const t = useTranslations("nav");
  const isCollapsed = useUiStore((state) => state.isSidebarCollapsed);
  const toggleCollapsed = useUiStore((state) => state.toggleSidebar);
  const isWide = useMediaQuery(FULL_SIDEBAR_QUERY);
  // Joylashuv CSS da (`isCollapsed` + `max-xl`); `isRail` faqat xatti-harakat uchun — maslahat, guruhlar, oyna tomoni.
  const isRail = isCollapsed || !isWide;
  useToggleShortcut(isWide, toggleCollapsed);

  return (
    <aside
      className={cn(
        "from-surface to-bg sticky top-0 z-30 flex h-dvh w-17 shrink-0 flex-col border-r bg-gradient-to-b max-md:hidden",
        !isCollapsed && "xl:w-66",
      )}
    >
      <ScopeLink
        href={routes.overview}
        aria-label={t("home")}
        className="flex h-15 shrink-0 items-center gap-2.5 px-4"
      >
        <BrandMark className="shadow-glow size-8.5 rounded-xl shadow-lg" />
        <span className={cn("min-w-0 leading-tight", hiddenInRail(isCollapsed))}>
          <span className="font-display block text-xl whitespace-nowrap">Doctor Ali</span>
          <span className="text-2xs text-ink-3 block font-medium">{t("product")}</span>
        </span>
      </ScopeLink>
      <SidebarToggle isCollapsed={isCollapsed} onToggle={toggleCollapsed} />

      <SidebarNav
        allowedSections={allowedSections}
        navBadges={navBadges}
        activeRoute={activeRoute}
        isCollapsed={isCollapsed}
        isRail={isRail}
      />

      <SidebarUser
        userName={userName}
        userRole={userRole}
        isCollapsed={isCollapsed}
        isRail={isRail}
        onLogout={onLogout}
      />
    </aside>
  );
};
