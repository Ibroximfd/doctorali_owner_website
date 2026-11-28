"use client";

import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { toAppError } from "@/shared/lib/app-error";

import { productToastCode } from "../model/products.rules";

/** Server matni maydonga shu tur bilan yoziladi — tarjima qilinmaydi, o'zicha ko'rsatiladi. */
export const SERVER_ERROR = "server";

/**
 * Mahsulot nazorati xatolari (hujjat 142 §2.2–§2.4) o'qiladigan matnga. Maydonga bog'liqlari forma
 * ichida (`fieldText`), qolgani — toast. Kodsiz `403` ham «bo'lim ochilmagan» deb aytiladi.
 */
export const useProductErrors = () => {
  const t = useTranslations("warehouse.products.errors");

  const toastError = (error: unknown) => {
    const appError = toAppError(error);
    const code =
      productToastCode(appError.code) ?? (appError.kind === "forbidden" ? "section_forbidden" : null);
    if (code) toast.error(t(code));
    else toast.error(t("failed"), { description: appError.code ? appError.message : undefined });
  };

  /** Forma sxemasi kalit beradi (`filialRequired`), server — tayyor matn. Maydon va `root` xatosi uchun. */
  const fieldText = (error: { type?: string | number; message?: string } | undefined): string | undefined => {
    if (!error?.message) return undefined;
    return error.type === SERVER_ERROR ? error.message : t(error.message);
  };

  return { toastError, fieldText };
};
