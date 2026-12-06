import { z } from "zod";

import { formatClock, parseClock, splitList } from "./academy.rules";
import type { LessonPayload, ManageLesson, Media } from "./manage.schema";
import { isMediaBusy } from "./manage.schema";

/**
 * Dars oynasi formasi (hujjat 194 §7): maydonlar matn ko'rinishida, yuborishda simdagi shaklga
 * (`LessonPayload`) keltiriladi. Xato matnlari — tarjima kalitlari (`academy.manage.editor.errors`).
 */

const LESSON_CODE = /^[A-Z]{2,6}-\d{2}-\d{2}$/i;
const BUILD = /^\d*$/;

export type ChapterParse = { chapters: { t: number; title: string }[]; badLine: number | null };

/** «0:45 Bob nomi» qatorlari → boblar; o'qilmagan birinchi qator raqami (1 dan) `badLine` da. */
export const parseChapters = (text: string): ChapterParse => {
  const chapters: { t: number; title: string }[] = [];
  const lines = text.split("\n");
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (line === "") continue;
    const match = /^(\S+)\s+(.+)$/.exec(line);
    const seconds = match?.[1] ? parseClock(match[1]) : null;
    const title = match?.[2]?.trim() ?? "";
    if (seconds === null || title === "") return { chapters, badLine: index + 1 };
    chapters.push({ t: seconds, title });
  }
  return { chapters, badLine: null };
};

export const lessonFormSchema = z
  .object({
    code: z.string().trim(),
    section: z.string().min(1, "required"),
    title: z.string().trim().min(1, "required"),
    titleRu: z.string().trim(),
    summary: z.string().trim(),
    summaryRu: z.string().trim(),
    aspect: z.enum(["16:9", "9:16"]),
    chapters: z.string(),
    tags: z.string(),
    contexts: z.string(),
    permissions: z.string(),
    sections: z.string(),
    recordedFor: z.string().trim(),
    isPublic: z.boolean(),
    isOutdated: z.boolean(),
    minBuild: z.string().trim().regex(BUILD, "buildFormat"),
    maxBuild: z.string().trim().regex(BUILD, "buildFormat"),
  })
  .superRefine((values, ctx) => {
    if (parseChapters(values.chapters).badLine !== null)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["chapters"], message: "chapterFormat" });
  });

/** Yaratishda kod majburiy va shakli qat'iy (`KUR-02-03`); keyin o'zgarmaydi. */
export const lessonCreateSchema = lessonFormSchema.superRefine((values, ctx) => {
  if (values.code === "") ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["code"], message: "required" });
  else if (!LESSON_CODE.test(values.code))
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["code"], message: "codeFormat" });
});

export type LessonFormValues = z.infer<typeof lessonFormSchema>;

/**
 * Yo'nalishning sukut formati (183 B.1 jadvali, 5-qaror): kuryer ilovasi — `9:16`, saytlar — `16:9`.
 * Yangi dars formasida bo'lim tanlanganda shu qo'yiladi (egasi o'zgartirsa — o'zgarmaydi).
 */
export const defaultAspectFor = (track: string | null | undefined): LessonFormValues["aspect"] =>
  track === "courier" ? "9:16" : "16:9";

export const emptyLessonForm = (section: number | null, track?: string | null): LessonFormValues => ({
  code: "",
  section: section === null ? "" : String(section),
  title: "",
  titleRu: "",
  summary: "",
  summaryRu: "",
  aspect: defaultAspectFor(track),
  chapters: "",
  tags: "",
  contexts: "",
  permissions: "",
  sections: "",
  recordedFor: "",
  isPublic: false,
  isOutdated: false,
  minBuild: "",
  maxBuild: "",
});

const joinList = (items: readonly string[]): string => items.join(", ");

export const lessonToForm = (lesson: ManageLesson): LessonFormValues => ({
  code: lesson.code,
  section: lesson.sectionId === null ? "" : String(lesson.sectionId),
  title: lesson.title,
  titleRu: lesson.titleRu ?? "",
  summary: lesson.summary,
  summaryRu: lesson.summaryRu ?? "",
  aspect: lesson.aspect,
  chapters: lesson.chapters.map((chapter) => `${formatClock(chapter.t)} ${chapter.title}`).join("\n"),
  tags: joinList(lesson.tags),
  contexts: joinList(lesson.contexts),
  permissions: joinList(lesson.requires.permissions),
  sections: joinList(lesson.requires.sections),
  recordedFor: lesson.recordedFor ?? "",
  isPublic: lesson.isPublic,
  isOutdated: lesson.isOutdated,
  minBuild: lesson.minBuild === null ? "" : String(lesson.minBuild),
  maxBuild: lesson.maxBuild === null ? "" : String(lesson.maxBuild),
});

const buildOf = (text: string): number | null => (text === "" ? null : Number(text));

/** Forma → simdagi tana. `code` faqat yaratishda yuboriladi. */
export const formToPayload = (values: LessonFormValues, isCreating: boolean): LessonPayload => ({
  ...(isCreating ? { code: values.code.trim().toUpperCase() } : {}),
  section: Number(values.section),
  title: values.title,
  title_ru: values.titleRu,
  summary: values.summary,
  summary_ru: values.summaryRu,
  aspect: values.aspect,
  recorded_for: values.recordedFor,
  tags: splitList(values.tags),
  contexts: splitList(values.contexts),
  is_public: values.isPublic,
  is_outdated: values.isOutdated,
  requires: { permissions: splitList(values.permissions), sections: splitList(values.sections) },
  min_build: buildOf(values.minBuild),
  max_build: buildOf(values.maxBuild),
  chapters: parseChapters(values.chapters).chapters,
});

/** Server maydon nomi → forma maydoni (`fields` xatolari maydon ostida chiqsin). */
export const FORM_FIELD_OF: Readonly<Record<string, keyof LessonFormValues>> = {
  code: "code",
  section: "section",
  title: "title",
  title_ru: "titleRu",
  summary: "summary",
  summary_ru: "summaryRu",
  aspect: "aspect",
  chapters: "chapters",
  tags: "tags",
  contexts: "contexts",
  requires: "permissions",
  recorded_for: "recordedFor",
  min_build: "minBuild",
  max_build: "maxBuild",
};

/**
 * Jadvalda ko'rsatiladigan video: o'girilayotgani (kuzatish uchun), bo'lmasa faoli, bo'lmasa
 * oxirgisi (xato bo'lgan). Tanlash — ko'rsatish qoidasi, son hisoblanmaydi.
 */
export const currentMedia = (media: readonly Media[]): Media | null =>
  media.find((item) => isMediaBusy(item.status)) ??
  media.find((item) => item.isActive) ??
  media[media.length - 1] ??
  null;
