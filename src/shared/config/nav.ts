import {
  BookOpen,
  Building2,
  ChartColumnBig,
  LayoutDashboard,
  MapPinned,
  MessagesSquare,
  SlidersHorizontal,
  Smartphone,
  Star,
  Trophy,
  Wallet,
} from "lucide-react";

import { AiIcon, WarehouseIcon, type IconComponent } from "@/shared/ui/icons/brand-icons";

import type { PanelRouteKey } from "./routes";

export type NavGroupKey = "main" | "control";

export type NavItem = {
  route: PanelRouteKey;
  /** lucide yoki brend ikonkasi — ikkalasi bir xil API da. */
  icon: IconComponent;
  group: NavGroupKey;
  /**
   * Backend bo'lim nomlari (`me.sections`), agar yo'l nomidan farq qilsa: «Reytinglar» yorliqlari
   * `logistics`/`sales` ostida, «Tumanlar tarixi» — `logistics` ostida, «Chatlar» — `structure`
   * ostida (TZ 32 §A-3a, §C-1).
   */
  sections?: readonly string[];
};

/**
 * Tuzilma v2 (`mehrigiyo_platform_tz/21` §12): boshqaruv va nazorat — 9 bo'lim (8 + «Ilova», egasi talabi) + «Reytinglar» va «Chatlar» (TZ 32 §A, §C).
 * Yorliqlar `nav` tarjima nomlar fazosidan olinadi: `nav.items.<route>`, `nav.groups.<group>`.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { route: "overview", icon: LayoutDashboard, group: "main" },
  { route: "filials", icon: Building2, group: "main" },
  { route: "finance", icon: Wallet, group: "main" },
  { route: "analytics", icon: ChartColumnBig, group: "main" },
  { route: "app", icon: Smartphone, group: "main" },
  { route: "staff", icon: Trophy, group: "main" },
  { route: "ratings", icon: Star, group: "main", sections: ["logistics", "sales"] },
  { route: "warehouse", icon: WarehouseIcon, group: "main" },
  { route: "districts", icon: MapPinned, group: "main", sections: ["logistics"] },
  { route: "chats", icon: MessagesSquare, group: "control", sections: ["structure"] },
  { route: "ai", icon: AiIcon, group: "control" },
  // hujjat 184 §2: «Yordamchi» guruhida «Sozlamalar» dan oldin; `me.sections` kaliti ham `academy`
  { route: "academy", icon: BookOpen, group: "control" },
  { route: "settings", icon: SlidersHorizontal, group: "control" },
];

export const NAV_GROUPS: readonly NavGroupKey[] = ["main", "control"];

/** Menyu bandidagi son (server bergan, 0 — chizilmaydi). */
export type NavBadges = Partial<Record<PanelRouteKey, number>>;

/** Telefonda pastki tab-bar; qolganlari "Yana" varag'ida. */
export const TAB_ROUTES: readonly PanelRouteKey[] = ["overview", "filials", "finance", "warehouse"];

/**
 * Foydalanuvchiga ko'rinadigan bo'limlar. `allowed` — `me.sections`: **bo'sh = hammasi
 * ochiq** (biznes egasi), to'lgan bo'lsa faqat sanalganlari (`API_QOLLANMA` §2.2).
 */
const isItemAllowed = (item: Pick<NavItem, "route" | "sections">, allowed: readonly string[]): boolean =>
  allowed.length === 0 ||
  allowed.includes(item.route) ||
  (item.sections ?? []).some((section) => allowed.includes(section));

export const visibleNavItems = (allowed: readonly string[]): NavItem[] =>
  NAV_ITEMS.filter((item) => isItemAllowed(item, allowed));

export const isRouteAllowed = (route: PanelRouteKey, allowed: readonly string[]): boolean =>
  isItemAllowed(NAV_ITEMS.find((item) => item.route === route) ?? { route }, allowed);
