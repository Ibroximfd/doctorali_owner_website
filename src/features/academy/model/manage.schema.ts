import { z } from "zod";

import type { Camelized } from "@/shared/lib/camelize";
import { aliases, list, num, optNum, optStr, str } from "@/shared/lib/lenient";

import { aspectSchema } from "./academy.schema";

/**
 * «Qo'llanma» boshqaruvi — `/api/owner/academy/…` (hujjat 194 §7), faqat egasi. Shakllar
 * chidamli o'qiladi: ro'yxat `{count, results}` yoki yalang' massiv, bo'lim `id` yoki obyekt.
 */

const flag = z.preprocess((raw) => raw === true, z.boolean());

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** `[…]` yoki `{results: […]}` → massiv. */
const listOf = <Item extends z.ZodTypeAny>(item: Item) =>
  z.preprocess((raw) => (isRecord(raw) && Array.isArray(raw.results) ? raw.results : raw), list(item));

export const LESSON_STATUSES = ["draft", "published", "archived"] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];

/** Video holati (194 §6): `uploaded → processing → ready | failed`. */
export const MEDIA_STATUSES = ["uploaded", "processing", "ready", "failed"] as const;
export type MediaStatus = (typeof MEDIA_STATUSES)[number];

/** O'girilmoqda — holatni kuzatish kerak (WS yoki 3 s so'rov). */
export const isMediaBusy = (status: string): boolean => status === "uploaded" || status === "processing";

export const mediaSchema = aliases(
  { lesson_id: ["lesson"] },
  z.object({
    id: num,
    lesson_id: optNum,
    status: str,
    progress: num,
    error_code: optStr,
    duration_sec: optNum,
    width: optNum,
    height: optNum,
    size_bytes: optNum,
    is_active: flag,
    hls_url: optStr,
    mp4_url: optStr,
    created_at: optStr,
  }),
);
export type Media = Camelized<z.infer<typeof mediaSchema>>;

export const mediaListSchema = listOf(mediaSchema);

/** `202 {media}`, `by-code/` → `{lesson_id, lesson_code, media}` yoki yalang' video. */
export const attachedMediaSchema = z.preprocess(
  (raw) => (isRecord(raw) && isRecord(raw.media) ? raw.media : raw),
  mediaSchema,
);

const chapterSchema = z.object({ t: num, title: str });

/** Bo'lim `id` yoki `{id, track}` bo'lib kelishi mumkin — tekis `section_id` ga keltiriladi. */
const withSectionId = <Shape extends z.ZodTypeAny>(schema: Shape) =>
  z.preprocess((raw) => {
    if (!isRecord(raw)) return raw;
    const section = raw.section;
    if (isRecord(section))
      return {
        ...raw,
        section_id: raw.section_id ?? section.id,
        track: raw.track ?? section.track,
      };
    return { ...raw, section_id: raw.section_id ?? section };
  }, schema);

export const manageLessonSchema = withSectionId(
  z.object({
    id: num,
    code: str,
    section_id: optNum,
    track: str,
    order: num,
    title: str,
    title_ru: optStr,
    summary: str,
    summary_ru: optStr,
    aspect: aspectSchema,
    status: str,
    published_at: optStr,
    revision: num,
    is_outdated: flag,
    is_public: flag,
    recorded_for: optStr,
    min_build: optNum,
    max_build: optNum,
    contexts: list(z.string()),
    tags: list(z.string()),
    requires: z.preprocess(
      (raw) => (isRecord(raw) ? raw : {}),
      z.object({ permissions: list(z.string()), sections: list(z.string()) }),
    ),
    chapters: list(chapterSchema),
    duration_sec: optNum,
    media: list(mediaSchema),
  }),
);
export type ManageLesson = Camelized<z.infer<typeof manageLessonSchema>>;

export const manageLessonListSchema = listOf(manageLessonSchema);

export const manageSectionSchema = aliases(
  { lessons_total: ["lessons_count"] },
  z.object({
    id: num,
    track: str,
    title: str,
    title_ru: optStr,
    description: optStr,
    description_ru: optStr,
    order: num,
    lessons_total: optNum,
  }),
);
export type ManageSection = Camelized<z.infer<typeof manageSectionSchema>>;

export const manageSectionListSchema = listOf(manageSectionSchema);

/** Ommaviy amal: `{done: [id], skipped: [{id, code, lesson_code}]}` (194 §7). */
export const bulkResultSchema = z.object({
  done: list(num),
  skipped: list(z.object({ id: optNum, code: str, lesson_code: optStr })),
});
export type BulkResult = Camelized<z.infer<typeof bulkResultSchema>>;

/** Son yoki ro'yxat → son. */
const countOf = z.preprocess((raw) => (Array.isArray(raw) ? raw.length : raw), num);

export const importResultSchema = z.object({
  sections: z.preprocess(
    (raw) => (isRecord(raw) ? raw : {}),
    z.object({ created: countOf, updated: countOf, skipped: countOf }),
  ),
  lessons: z.preprocess(
    (raw) => (isRecord(raw) ? raw : {}),
    z.object({
      created: countOf,
      updated: countOf,
      skipped: list(z.object({ code: str, reason: str })),
    }),
  ),
});
export type ImportResult = Camelized<z.infer<typeof importResultSchema>>;

/** Hisobot faqat dars kesimida — odamlar ro'yxati yo'q (183 G-6). */
export const reportSchema = z.object({
  lessons: list(
    z.object({
      id: num,
      code: str,
      title: str,
      title_ru: optStr,
      viewers: num,
      completed: num,
      avg_watched_percent: optNum,
      helpful_yes: num,
      helpful_no: num,
    }),
  ),
});
export type AcademyReport = Camelized<z.infer<typeof reportSchema>>;
export type ReportRow = AcademyReport["lessons"][number];

export const storageSchema = z.object({
  used_bytes: num,
  sources_bytes: num,
  lessons_with_media: num,
  media_processing: num,
  free_bytes_on_disk: optNum,
  min_free_gb: optNum,
  /** `false` — disk to'lgan, yangi yuklash rad etiladi (`507 disk_full`). */
  accepting_uploads: z.preprocess((raw) => raw !== false, z.boolean()),
  estimate_bytes_per_minute: optNum,
  storage_backend: optStr,
});
export type AcademyStorage = Camelized<z.infer<typeof storageSchema>>;

/** Bo'lakli yuklash (194 §7.1). `upload_id` — satr (UUID yoki son). */
export const uploadCreatedSchema = z.object({
  upload_id: z.preprocess((raw) => (raw === null || raw === undefined ? "" : String(raw)), z.string().min(1)),
  chunk_size: num,
  received: num,
  expires_at: optStr,
});
export const uploadStatusSchema = z.object({ received: num, size: num, status: str });
export const chunkResultSchema = z.object({ received: num });

/** Darsni yaratish / tahrirlash tanasi (snake_case — simdagi shakl). */
export type LessonPayload = {
  code?: string;
  section: number;
  title: string;
  title_ru: string;
  summary: string;
  summary_ru: string;
  aspect: "16:9" | "9:16";
  recorded_for: string;
  tags: string[];
  contexts: string[];
  is_public: boolean;
  is_outdated: boolean;
  requires: { permissions: string[]; sections: string[] };
  min_build: number | null;
  max_build: number | null;
  chapters: { t: number; title: string }[];
};

export type SectionPayload = {
  track: string;
  title: string;
  title_ru: string;
  description: string;
};

/** Video almashtirish turi: `fix` — mazmun o'sha; `new_revision` — ko'rganlarga «Yangilandi». */
export const MEDIA_CHANGES = ["fix", "new_revision"] as const;
export type MediaChange = (typeof MEDIA_CHANGES)[number];

export const BULK_ACTIONS = ["publish", "unpublish", "archive"] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];
