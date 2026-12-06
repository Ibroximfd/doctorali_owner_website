import { parseJson } from "@/shared/lib/envelope";
import { academyGet, academySend } from "@/shared/lib/http";

import {
  academyHomeSchema,
  lessonDetailSchema,
  lessonListSchema,
  progressResultSchema,
  seenResultSchema,
  type AcademyHome,
  type LessonDetail,
  type LessonList,
  type ProgressResult,
} from "../model/academy.schema";
import type { ProgressEvent } from "../model/progress-reporter";

/** «Qo'llanma» o'qish yo'llari — `/api/academy/…` (hujjat 183 B.3, javob 194 §3), owner tokeni bilan. */

export const loadAcademyHome = async (): Promise<AcademyHome> =>
  parseJson(academyHomeSchema, await academyGet(""));

export type LessonsParams = {
  track?: string;
  section?: number;
  q?: string;
  /** `unfinished` — faqat ko'rilmaganlar. */
  only?: "unfinished";
};

/**
 * Ro'yxat `limit/offset` bilan (194 §3). Bitta yo'nalishda o'nlab dars — bitta so'rovda hammasi
 * kelsin (241 dars jami), sahifalash kerak emas.
 */
const LESSONS_LIMIT = 500;

export const loadLessons = async (params: LessonsParams): Promise<LessonList> =>
  parseJson(lessonListSchema, await academyGet("lessons/", { limit: LESSONS_LIMIT, ...params }));

export const loadLesson = async (id: number): Promise<LessonDetail> =>
  parseJson(lessonDetailSchema, await academyGet(`lessons/${id}/`));

/**
 * Ko'rish jarayoni (183 B.3-4, 194 §3). `keepalive` — sahifadan chiqishda oxirgi xabar ham yetib
 * borsin. «Ko'rildi» va foizni server hal qiladi.
 */
export const postProgress = async (
  lessonId: number,
  event: ProgressEvent,
  options: { keepalive?: boolean } = {},
): Promise<ProgressResult> =>
  parseJson(
    progressResultSchema,
    await academySend(
      "post",
      `lessons/${lessonId}/progress/`,
      {
        position_sec: event.positionSec,
        played_sec: event.playedSec,
        event: event.kind,
        client_ts: event.clientTs,
      },
      { keepalive: options.keepalive === true },
    ),
  );

/** Bo'lim ochildi — menyudagi yangi darslar soni nolga tushadi (183 B.3-5). */
export const markSeen = async (): Promise<number> =>
  parseJson(seenResultSchema, await academySend("post", "seen/")).unseenCount;

/** «Bu dars foydali bo'ldimi?» — odam boshiga har darsga bitta, qayta yuborilsa almashadi. */
export const sendFeedback = async ({
  lessonId,
  helpful,
  comment,
}: {
  lessonId: number;
  helpful: boolean;
  comment: string;
}): Promise<void> => {
  const text = comment.trim();
  await academySend("post", `lessons/${lessonId}/feedback/`, { helpful, ...(text ? { comment: text } : {}) });
};
