"use client";

import { ChevronsUpDown, LogOut } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/shared/lib/cn";
import { initialsOf } from "@/shared/lib/format";

import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "../popover";
import { RAIL_FLYOUT_OFFSET, hiddenInRail, srOnlyInRail } from "./sidebar-rail";

type SidebarUserProps = {
  userName: string;
  userRole: string;
  /** Foydalanuvchi yon panelni yig'gan (CSS: ≥1280px da ham rels). */
  isCollapsed: boolean;
  /** Ekranda hozir rels turibdi — oyna yon tomonga ochiladi. */
  isRail: boolean;
  onLogout: () => void;
};

/**
 * Yon panel pastidagi foydalanuvchi kartasi: bosilsa akkaunt oynasi (to'liq ism, rol,
 * chiqish) ochiladi. Relsda faqat avatar qoladi, ism va rol ekran o'quvchisi uchun saqlanadi.
 */
export const SidebarUser = ({ userName, userRole, isCollapsed, isRail, onLogout }: SidebarUserProps) => {
  const t = useTranslations("nav");

  return (
    <div className="shrink-0 border-t p-2">
      <Popover>
        <PopoverTrigger
          className={cn(
            "hover:bg-surface-3 flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition-colors",
            !isCollapsed && "xl:bg-surface-2",
          )}
        >
          <span
            aria-hidden
            className="from-gold to-gold/50 text-accent-ink font-strong grid size-8.5 shrink-0 place-items-center rounded-full bg-gradient-to-br text-xs"
          >
            {initialsOf(userName)}
          </span>
          <span className={cn("min-w-0 flex-1 leading-tight", srOnlyInRail(isCollapsed))}>
            <span className="block truncate text-sm font-semibold">{userName}</span>
            <span className="text-ink-3 block truncate text-xs">{userRole}</span>
          </span>
          <ChevronsUpDown
            aria-hidden
            className={cn("text-ink-3 size-4 shrink-0", hiddenInRail(isCollapsed))}
          />
        </PopoverTrigger>
        <PopoverContent
          aria-label={t("account")}
          side={isRail ? "right" : "top"}
          align={isRail ? "end" : "start"}
          sideOffset={isRail ? RAIL_FLYOUT_OFFSET : undefined}
          className="max-w-72"
        >
          <div className="mb-1.5 border-b px-2.5 pt-1.5 pb-2.5 leading-tight">
            <div className="text-sm font-semibold break-words">{userName}</div>
            <div className="text-ink-3 text-xs">{userRole}</div>
          </div>
          <PopoverClose asChild>
            <button
              type="button"
              onClick={onLogout}
              className="text-ink-2 hover:bg-surface-3 hover:text-ink flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm font-medium transition-colors"
            >
              <LogOut aria-hidden className="size-4 shrink-0" strokeWidth={1.75} />
              {t("logout")}
            </button>
          </PopoverClose>
        </PopoverContent>
      </Popover>
    </div>
  );
};
