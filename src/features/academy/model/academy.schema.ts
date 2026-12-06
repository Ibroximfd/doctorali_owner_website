import { z } from "zod";

import type { Camelized } from "@/shared/lib/camelize";
import { list, num, optNum, optStr, str } from "@/shared/lib/lenient";

/**
 * «Qo'llanma» — o'qish yo'llari (`/api/academy/…`, hujjat 183 B.3, javob 194 §3). Hamma son,
 * tartib va kim nimani ko'rishi — serverdan: panel hech narsani hisoblamaydi, saralamaydi va
 * yashirmaydi. Yo'q blok `null` keladi — ekran o'sha qismni chizmaydi.
 */

/** Yo'nalishlar — qat'iy ro'yxat (183 B.1); egasi sakkizalasini ko'radi. */
export const ACADEMY_TRACKS = [
  "courier",
  "logist",
  "chief_logist",
  "seller",
  "department_admin",
  "crm_head",
  "chief_courier",
  "owner",
] as const;
export type AcademyTrack = (typeof ACADEMY_TRACKS)[number];

export const isAcademyTrack = (value: string): value is AcademyTrack =>
  (ACADEMY_TRACKS as readonly string[]).includes(value);

/** Faqat aniq `true` — yo'q yoki boshqa qiymat `false`. */
const flag = z.preprocess((raw) => raw === true, z.boolean());

/** Notanish nisbat ham yiqitmaydi — saytlar 16:9 da chizadi (184 §10). */
export const aspectSchema = z.preprocess((raw) => (raw === "9:16" ? "9:16" : "16:9"), z.enum(["16:9", "9:16"]));
export type Aspect = z.infer<typeof aspectSchema>;

const objectOrEmpty = <Shape extends z.ZodTypeAny>(schema: Shape) =>
  z.preprocess((raw) => (typeof raw === "object" && raw !== null ? raw : {}), schema);

const countsShape = {
  lessons_total: num,
  lessons_completed: num,
  percent: num,
  duration_sec_total: num,
};

const sectionSummarySchema = z.object({
  id: num,
  title: str,
  title_ru: optStr,
  order: num,
  ...countsShape,
  has_new: flag,
});

const trackSchema = z.object({
  key: str,
  title: str,
  title_ru: optStr,
  is_own: flag,
  /** Yo'nalishdan faqat dopusk ochgan darslar keldi (183 B.2-9) — «Sizga ochilgan qo'shimcha darslar». */
  partial: flag,
  aspect: aspectSchema,
  ...countsShape,
  sections: list(sectionSummarySchema),
});

const continueSchema = z.object({
  lesson_id: num,
  code: str,
  title: str,
  title_ru: optStr,
  position_sec: num,
  duration_sec: num,
  poster_small_url: optStr,
  aspect: aspectSchema,
});

/** `GET /api/academy/` — bosh sahifa bitta so'rovda (183 B.3-1). */
export const academyHomeSchema = z.object({
  title: str,
  title_ru: optStr,
  unseen_count: num,
  totals: objectOrEmpty(z.object(countsShape)),
  continue: continueSchema.nullable().catch(null),
  tracks: list(trackSchema),
});
export type AcademyHome = Camelized<z.infer<typeof academyHomeSchema>>;
export type AcademyTrackSummary = AcademyHome["tracks"][number];
export type AcademySectionSummary = AcademyTrackSummary["sections"][number];
export type ContinueLesson = NonNullable<AcademyHome["continue"]>;

const progressSchema = objectOrEmpty(
  z.object({
    position_sec: num,
    max_position_sec: num,
    watched_sec: num,
    percent: num,
    completed: flag,
  }),
);

export const lessonItemSchema = z.object({
  id: num,
  code: str,
  track: str,
  section_id: optNum,
  order: num,
  title: str,
  title_ru: optStr,
  summary: str,
  summary_ru: optStr,
  aspect: aspectSchema,
  duration_sec: optNum,
  poster_url: optStr,
  poster_small_url: optStr,
  has_captions: flag,
  is_new: flag,
  is_updated: flag,
  is_outdated: flag,
  recorded_for: optStr,
  tags: list(z.string()),
  contexts: list(z.string()),
  progress: progressSchema,
});
export type LessonItem = Camelized<z.infer<typeof lessonItemSchema>>;

/** `{count, results}`; yalang' massiv ham qabul qilinadi. */
export const lessonListSchema = z.preprocess(
  (raw) => (Array.isArray(raw) ? { count: raw.length, results: raw } : raw),
  z.object({ count: num, results: list(lessonItemSchema) }),
);
export type LessonList = Camelized<z.infer<typeof lessonListSchema>>;

const renditionSchema = z.object({ id: str, width: num, height: num, bitrate: num, url: str });

/** `playback` — havolalar to'liq (sxema va host bilan), sayt manzil yasamaydi (194 §3). */
export const playbackSchema = z.object({
  media_id: num,
  revision: num,
  duration_sec: num,
  width: num,
  height: num,
  aspect: aspectSchema,
  hls_url: str,
  mp4_url: optStr,
  poster_url: optStr,
  poster_small_url: optStr,
  renditions: list(renditionSchema),
  storyboard: z.object({ vtt_url: str, interval_sec: num }).nullable().catch(null),
  captions: list(z.object({ lang: str, label: str, url: str })),
  chapters: list(z.object({ t: num, title: str })),
  expires_at: optStr,
});
export type Playback = Camelized<z.infer<typeof playbackSchema>>;
export type Chapter = Playback["chapters"][number];

const neighbourSchema = z.object({
  id: num,
  code: str,
  title: str,
  title_ru: optStr,
  duration_sec: optNum,
  poster_small_url: optStr,
  hls_url: optStr,
});

/** `GET /api/academy/lessons/{id}/` — pleyer uchun (183 B.3-3). Keshlanmaydi: ichida shaxsiy jarayon. */
export const lessonDetailSchema = lessonItemSchema.extend({
  section: z
    .object({ id: num, title: str, title_ru: optStr, position: num, lessons_total: num })
    .nullable()
    .catch(null),
  prev: neighbourSchema.nullable().catch(null),
  next: neighbourSchema.nullable().catch(null),
  playback: playbackSchema.nullable().catch(null),
});
export type LessonDetail = Camelized<z.infer<typeof lessonDetailSchema>>;
export type LessonNeighbour = NonNullable<LessonDetail["next"]>;

/** `POST seen/` → `{unseen_count: 0}`. */
export const seenResultSchema = z.object({ unseen_count: num });

/** `POST lessons/{id}/progress/` → darsning yangi jarayoni va bo'lim/jami sonlari (194 §3, sayt qo'shmaydi). */
export const progressResultSchema = z.object({
  progress: progressSchema,
  section: z
    .object({ id: num, ...countsShape })
    .nullable()
    .catch(null),
  totals: z.object(countsShape).nullable().catch(null),
});
export type ProgressResult = Camelized<z.infer<typeof progressResultSchema>>;
export type LessonProgress = ProgressResult["progress"];
