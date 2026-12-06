"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { routes, subRoutes } from "@/shared/config/routes";
import { cn } from "@/shared/lib/cn";
import { useCanAct } from "@/shared/stores/session-store";

type AcademyTab = "lessons" | "manage";

const HREF: Record<AcademyTab, string> = { lessons: routes.academy, manage: subRoutes.academyManage };

/**
 * «Darslar» va «Boshqaruv» (hujjat 184 §2). Boshqaruv faqat egasida — kuzatuvchida yorliqlar
 * umuman chizilmaydi (bitta bo'lim).
 */
export const AcademyTabs = ({ active }: { active: AcademyTab }) => {
  const t = useTranslations("academy.tabs");
  const canAct = useCanAct();
  if (!canAct) return null;

  return (
    <nav aria-label={t("label")} className="mb-4 flex flex-wrap gap-1.5">
      {(Object.keys(HREF) as AcademyTab[]).map((tab) => (
        <Link
          key={tab}
          href={HREF[tab]}
          aria-current={tab === active ? "page" : undefined}
          className={cn(
            "inline-flex h-9.5 items-center rounded-full border px-4 text-sm transition-colors",
            tab === active
              ? "border-accent/40 bg-accent-soft text-ink font-bold"
              : "text-ink-2 hover:text-ink hover:border-border-strong font-medium",
          )}
        >
          {t(tab)}
        </Link>
      ))}
    </nav>
  );
};
