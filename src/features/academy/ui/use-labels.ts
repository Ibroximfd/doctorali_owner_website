"use client";

import { useTranslations } from "next-intl";

import { toAppError } from "@/shared/lib/app-error";

import { apiErrorKey, mediaErrorKey, skipReasonKey, type ApiErrorKey } from "../model/academy.rules";
import { isAcademyTrack } from "../model/academy.schema";
import { LESSON_STATUSES, MEDIA_STATUSES } from "../model/manage.schema";

const isOneOf = <Value extends string>(list: readonly Value[], value: string): value is Value =>
  (list as readonly string[]).includes(value);

/** Server kodlari → o'qiladigan matn (yo'nalish, holat, xato sababi). Notanish kod — o'zi. */
export const useAcademyLabels = () => {
  const t = useTranslations("academy");
  return {
    track: (key: string) => (isAcademyTrack(key) ? t(`tracks.${key}`) : key),
    lessonStatus: (status: string) =>
      isOneOf(LESSON_STATUSES, status) ? t(`manage.lessonStatus.${status}`) : status,
    mediaStatus: (status: string, progress: number) =>
      isOneOf(MEDIA_STATUSES, status) ? t(`manage.mediaStatus.${status}`, { progress }) : status,
    mediaError: (code: string | null) => t(`mediaError.${mediaErrorKey(code)}`),
    skipReason: (code: string) => t(`manage.skip.${skipReasonKey(code)}`),
    error: (error: unknown) => t(`errors.${apiErrorKey(toAppError(error))}`),
    errorKey: (key: ApiErrorKey) => t(`errors.${key}`),
  };
};
