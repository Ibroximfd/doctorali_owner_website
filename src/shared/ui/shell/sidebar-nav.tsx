"use client";

import { ChevronDown } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useTranslations } from "next-intl";
import { useId } from "react";

import { NAV_GROUPS, visibleNavItems, type NavBadges, type NavGroupKey, type NavItem } from "@/shared/config/nav";
import { routes, type PanelRouteKey } from "@/shared/config/routes";
import { cn } from "@/shared/lib/cn";
import { useUiStore } from "@/shared/stores/ui-store";

import { ScopeLink } from "../scope-link";
import { RailTip, cornerInRail, hiddenInRail, srOnlyInRail } from "./sidebar-rail";

/** Faol belgi bo'limlar orasida «oqib» o'tadi; harakat kamaytirilgan bo'lsa — darhol. */
const ACTIVE_SPRING = { type: "spring", stiffness: 420, damping: 34 } as const;
const INSTANT = { duration: 0 } as const;

type RailState = {
  /** Foydalanuvchi yon panelni yig'gan (CSS: ≥1280px da ham rels). */
  isCollapsed: boolean;
  /** Ekranda hozir rels turibdi: yig'ilgan yoki ekran 1280px dan tor. */
  isRail: boolean;
};

type SidebarNavProps = RailState & {
  /** `me.sections`: bo'sh — barcha bo'limlar. */
  allowedSections: readonly string[];
  activeRoute: PanelRouteKey;
  navBadges: NavBadges;
};

/** Yon paneldagi bo'limlar ro'yxati: guruhlar sarlavhasi bilan, relsda — faqat ikonlar. */
export const SidebarNav = ({ allowedSections, activeRoute, navBadges, isCollapsed, isRail }: SidebarNavProps) => {
  const t = useTranslations("nav");
  const items = visibleNavItems(allowedSections);
  const groups = NAV_GROUPS.map((group) => ({
    group,
    items: items.filter((item) => item.group === group),
  })).filter((entry) => entry.items.length > 0);

  return (
    <nav
      aria-label={t("label")}
      className="flex flex-1 flex-col gap-2 overflow-x-hidden overflow-y-auto px-3 pt-1 pb-3"
    >
      {groups.map((entry, index) => (
        <NavGroup
          key={entry.group}
          group={entry.group}
          items={entry.items}
          activeRoute={activeRoute}
          navBadges={navBadges}
          isCollapsed={isCollapsed}
          isRail={isRail}
          hasDivider={index > 0}
        />
      ))}
    </nav>
  );
};

type NavGroupProps = RailState & {
  group: NavGroupKey;
  items: readonly NavItem[];
  activeRoute: PanelRouteKey;
  navBadges: NavBadges;
  /** Birinchisidan keyingi guruh relsda ingichka chiziq bilan ajraladi (sarlavha o'rniga). */
  hasDivider: boolean;
};

const NavGroup = ({ group, items, activeRoute, navBadges, isCollapsed, isRail, hasDivider }: NavGroupProps) => {
  const t = useTranslations("nav");
  const listId = useId();
  const isClosed = useUiStore((state) => state.collapsedNavGroups.includes(group));
  const toggleGroup = useUiStore((state) => state.toggleNavGroup);
  // Relsda sarlavha ko'rinmaydi — yopiq guruhni ochib bo'lmasdi, shuning uchun u yerda hamma bo'lim chiqadi.
  const isOpen = isRail || !isClosed;

  return (
    <div
      className={cn(
        "flex flex-col gap-0.5",
        hasDivider && (isCollapsed ? "border-t pt-2" : "max-xl:border-t max-xl:pt-2"),
      )}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={() => toggleGroup(group)}
        className={cn(
          "text-2xs text-ink-3 hover:text-ink-2 flex h-7 items-center gap-1.5 rounded-md px-3 font-semibold tracking-wider uppercase transition-colors",
          hiddenInRail(isCollapsed),
        )}
      >
        <span className="min-w-0 flex-1 truncate text-left">{t(`groups.${group}`)}</span>
        <ChevronDown
          aria-hidden
          className={cn("size-3.5 shrink-0 transition-transform", !isOpen && "-rotate-90")}
        />
      </button>
      <div id={listId} className="flex flex-col gap-0.5">
        {isOpen
          ? items.map((item) => (
              <NavLink
                key={item.route}
                item={item}
                isActive={item.route === activeRoute}
                badge={navBadges[item.route] ?? 0}
                isCollapsed={isCollapsed}
                isRail={isRail}
              />
            ))
          : null}
      </div>
    </div>
  );
};

type NavLinkProps = RailState & { item: NavItem; isActive: boolean; badge: number };

/**
 * Bitta bo'lim havolasi. Ikon ikkala holatda ham bir joyda turadi (chetdan bir xil masofa) —
 * yig'ish/ochishda sakramaydi; relsda yorliq ko'zdan yashirinadi va maslahatda chiqadi.
 */
const NavLink = ({ item, isActive, badge, isCollapsed, isRail }: NavLinkProps) => {
  const t = useTranslations("nav");
  const reduce = useReducedMotion();
  const label = t(`items.${item.route}`);
  const badgeLabel = badge > 0 ? t("newLessons", { count: badge }) : null;

  return (
    <RailTip label={label} isEnabled={isRail}>
      <ScopeLink
        href={routes[item.route]}
        aria-current={isActive ? "page" : undefined}
        className={cn(
          "relative isolate flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors",
          isActive ? "text-ink font-semibold" : "text-ink-2 hover:bg-surface-3/60 hover:text-ink font-medium",
        )}
      >
        {isActive ? (
          <motion.span
            aria-hidden
            layoutId="nav-active"
            transition={reduce ? INSTANT : ACTIVE_SPRING}
            className="bg-accent-soft absolute inset-0 -z-10 rounded-lg"
          />
        ) : null}
        <item.icon
          aria-hidden
          className={cn("size-4.5 shrink-0", isActive && "text-accent")}
          strokeWidth={1.75}
        />
        <span className={cn("min-w-0 flex-1 truncate", srOnlyInRail(isCollapsed))}>{label}</span>
        {badgeLabel ? (
          <span
            title={badgeLabel}
            className={cn(
              "bg-accent text-accent-ink text-2xs inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 font-semibold tabular-nums",
              cornerInRail(isCollapsed),
            )}
          >
            <span aria-hidden>{badge}</span>
            <span className="sr-only">{badgeLabel}</span>
          </span>
        ) : null}
      </ScopeLink>
    </RailTip>
  );
};
