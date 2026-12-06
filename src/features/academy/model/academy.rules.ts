import type { AppError } from "@/shared/lib/app-error";
import type { PillIntent } from "@/shared/ui/pill";

/**
 * «Qo'llanma» — toza qoidalar (React yo'q): matn tanlash, vaqt va hajm yozuvi, fayl nomidan
 * dars kodi, xato kodlarini tarjima kalitiga aylantirish. Hech qaysi son bu yerda hisoblanmaydi —
 * foiz, tartib va ko'rinish serverdan (183 B.2–B.3).
 */

/** Ruscha interfeysda `*_ru` (bo'sh bo'lsa — o'zbekchasi), aks holda o'zbekcha (183 B.3). */
export const pickText = (locale: string, uz: string, ru: string | null): string =>
  locale === "ru" && ru ? ru : uz;

/** Soniya → `3:16` yoki `1:02:05`. Yo'q qiymat — `—`. */
export const formatClock = (seconds: number | null | undefined): string => {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
};

/** `1:23` / `83` / `1:02:05` → soniya; o'qib bo'lmasa `null` (bob vaqti maydoni). */
export const parseClock = (text: string): number | null => {
  const value = text.trim();
  if (!/^\d+(:\d{1,2}){0,2}$/.test(value)) return null;
  const parts = value.split(":").map(Number);
  if (parts.slice(1).some((part) => part > 59)) return null;
  return parts.reduce((sum, part) => sum * 60 + part, 0);
};

const BYTE_UNITS = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte"] as const;

/** Bayt → «12,4 MB» (joriy til yozuvida). */
export const formatBytes = (bytes: number | null | undefined, locale: string): string => {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return "—";
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return new Intl.NumberFormat(locale === "ru" ? "ru-RU" : "uz-UZ", {
    style: "unit",
    unit: BYTE_UNITS[unit],
    unitDisplay: "short",
    maximumFractionDigits: unit < 2 ? 0 : 1,
  }).format(value);
};

/** Video fayl turlari (194 §7.1): `.mp4`, `.mov`, `.m4v`. */
export const VIDEO_ACCEPT = ".mp4,.mov,.m4v,video/mp4,video/quicktime,video/x-m4v";
const VIDEO_EXTENSION = /\.(mp4|mov|m4v)$/i;

export const isVideoFileName = (name: string): boolean => VIDEO_EXTENSION.test(name);

const LESSON_CODE = /^[A-Z]{2,6}-\d{2}-\d{2}$/;

/**
 * Fayl nomidan dars kodi (183 B.5, 194 §7): `KUR-02-03_uz.mp4` → `KUR-02-03`. Til qo'shimchasi
 * (`_uz`) va kengaytma tashlanadi; kod shakliga mos kelmasa — `null` (mos kelmaganlar ro'yxati).
 */
export const lessonCodeFromFileName = (name: string): string | null => {
  const base = name.split(/[\\/]/).pop() ?? "";
  if (!isVideoFileName(base)) return null;
  const code = base
    .replace(VIDEO_EXTENSION, "")
    .replace(/_[a-z]{2}$/i, "")
    .trim()
    .toUpperCase();
  return LESSON_CODE.test(code) ? code : null;
};

/** Vergul yoki yangi qator bilan ajratilgan ro'yxat → tozalangan massiv (teglar, kontekstlar). */
export const splitList = (text: string): string[] =>
  text
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter((item) => item !== "");

/**
 * Video xato sababi (194 §9) → tarjima kaliti; notanish — `unknown`. `out_of_memory` (197 §8) —
 * `failed` bilan keladi, manba saqlanadi: «Qayta o'girish» tugmasi darhol qayta navbatga qo'yadi.
 */
export const MEDIA_ERROR_CODES = [
  "too_long",
  "bad_aspect",
  "resolution_too_low",
  "no_audio",
  "unsupported_codec",
  "transcode_error",
  "disk_full",
  "out_of_memory",
] as const;
export type MediaErrorKey = (typeof MEDIA_ERROR_CODES)[number] | "unknown";

export const mediaErrorKey = (code: string | null): MediaErrorKey =>
  (MEDIA_ERROR_CODES as readonly string[]).includes(code ?? "") ? (code as MediaErrorKey) : "unknown";

/** Ommaviy amalda o'tkazib yuborilgan dars sababi (194 §7). */
export const SKIP_REASONS = ["lesson_not_ready", "lesson_incomplete", "not_found"] as const;
export type SkipReasonKey = (typeof SKIP_REASONS)[number] | "unknown";

export const skipReasonKey = (code: string): SkipReasonKey =>
  (SKIP_REASONS as readonly string[]).includes(code) ? (code as SkipReasonKey) : "unknown";

/** Boshqaruv xatolari (194 §9) → tarjima kaliti; qolganlari xato turiga qarab. */
export const API_ERROR_CODES = [
  "code_exists",
  "section_not_empty",
  "upload_offset_mismatch",
  "upload_incomplete",
  "media_busy",
  "media_active",
  "media_source_missing",
  "upload_expired",
  "file_too_large",
  "upload_checksum_mismatch",
  "throttled",
  "disk_full",
  "permission_denied",
  "not_found",
  "validation_error",
] as const;
export type ApiErrorKey = (typeof API_ERROR_CODES)[number] | "offline" | "unknown";

export const apiErrorKey = (error: Pick<AppError, "kind" | "code">): ApiErrorKey => {
  if (error.code && (API_ERROR_CODES as readonly string[]).includes(error.code))
    return error.code as ApiErrorKey;
  if (error.kind === "offline") return "offline";
  if (error.kind === "forbidden") return "permission_denied";
  if (error.kind === "validation") return "validation_error";
  if (error.kind === "rate-limited") return "throttled";
  return "unknown";
};

/** Dars holati belgisi — rang yolg'iz emas, yonida doim matn. */
export const lessonStatusIntent = (status: string): PillIntent => {
  if (status === "published") return "good";
  if (status === "archived") return "neutral";
  return "warn";
};

export const mediaStatusIntent = (status: string): PillIntent => {
  if (status === "ready") return "good";
  if (status === "failed") return "crit";
  if (status === "processing" || status === "uploaded") return "info";
  return "neutral";
};
