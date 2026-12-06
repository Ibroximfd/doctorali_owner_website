"use client";

import { skipToken, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
  useQueryState,
  useQueryStates,
} from "nuqs";
import { useEffect } from "react";

import { subscribeLive } from "@/shared/lib/live-bus";

import {
  bulkLessons,
  createLesson,
  createSection,
  deleteLesson,
  deleteMedia,
  deleteSection,
  importManifest,
  loadLesson,
  loadLessonMedia,
  loadLessons,
  loadMedia,
  loadReport,
  loadSections,
  loadStorage,
  reorderLessons,
  reorderSections,
  retryMedia,
  updateLesson,
  updateSection,
  uploadCaptions,
  uploadPoster,
  type ManageLessonsParams,
  type ReportParams,
} from "../api/manage.api";
import { LESSON_STATUSES, isMediaBusy, type ManageLesson, type Media } from "../model/manage.schema";
import { academyKeys } from "./use-academy";

export const manageKeys = {
  all: [...academyKeys.all, "manage"] as const,
  sections: () => [...manageKeys.all, "sections"] as const,
  lessons: (params: ManageLessonsParams) => [...manageKeys.all, "lessons", params] as const,
  lesson: (id: number) => [...manageKeys.all, "lesson", id] as const,
  lessonMedia: (lessonId: number) => [...manageKeys.all, "lesson-media", lessonId] as const,
  media: (mediaId: number) => [...manageKeys.all, "media", mediaId] as const,
  report: (params: ReportParams) => [...manageKeys.all, "report", params] as const,
  storage: () => [...manageKeys.all, "storage"] as const,
};

/** O'girilayotgan video bo'lsa — 3 s da bir so'raladi (WS kelmasa ham, 194 §7). */
export const MEDIA_POLL_MS = 3_000;

const hasBusyMedia = (lessons: readonly ManageLesson[] | undefined): boolean =>
  (lessons ?? []).some((lesson) => lesson.media.some((media) => isMediaBusy(media.status)));

export const MANAGE_TABS = ["lessons", "sections", "upload", "import", "report"] as const;
export type ManageTab = (typeof MANAGE_TABS)[number];

/** Boshqaruv ichki yorlig'i URL da (`?bolim=sections`) — havola ulashiladi. */
export const useManageTab = () => {
  const [tab, setTab] = useQueryState("bolim", parseAsStringLiteral(MANAGE_TABS).withDefault("lessons"));
  return { tab, setTab };
};

/** Jadval filtrlari URL da. */
export const useManageFilters = () => {
  const [filters, setFilters] = useQueryStates({
    track: parseAsString,
    section: parseAsInteger,
    status: parseAsStringLiteral(LESSON_STATUSES),
    q: parseAsString.withDefault(""),
  });
  return { filters, setFilters };
};

/** Ochiq dars oynasi: `?tahrir=118` yoki `?tahrir=new`. */
export const useEditedLesson = () => {
  const [value, setValue] = useQueryState("tahrir", parseAsString);
  const numeric = value === null ? Number.NaN : Number(value);
  const editing: number | "new" | null =
    value === "new" ? "new" : Number.isInteger(numeric) && numeric > 0 ? numeric : null;
  return {
    editing,
    open: (id: number | "new") => void setValue(String(id)),
    close: () => void setValue(null),
  };
};

export const useSectionsQuery = () => useQuery({ queryKey: manageKeys.sections(), queryFn: loadSections });

export const useManageLessonsQuery = (params: ManageLessonsParams) =>
  useQuery({
    queryKey: manageKeys.lessons(params),
    queryFn: () => loadLessons(params),
    placeholderData: (previous) => previous,
    refetchInterval: (query) => (hasBusyMedia(query.state.data) ? MEDIA_POLL_MS : false),
  });

export const useManageLessonQuery = (id: number | null) =>
  useQuery({
    queryKey: manageKeys.lesson(id ?? 0),
    queryFn: id === null ? skipToken : () => loadLesson(id),
  });

export const useLessonMediaQuery = (lessonId: number | null) =>
  useQuery({
    queryKey: manageKeys.lessonMedia(lessonId ?? 0),
    queryFn: lessonId === null ? skipToken : () => loadLessonMedia(lessonId),
    refetchInterval: (query) =>
      (query.state.data ?? []).some((media) => isMediaBusy(media.status)) ? MEDIA_POLL_MS : false,
  });

/**
 * Yuklash navbatidagi videolar holati (o'girish foizi, tayyor, xato) — serverdan, o'girilayotganlari
 * 3 s da bir. Natija `mediaId → Media`.
 */
export const useMediaStatuses = (mediaIds: readonly number[]): ReadonlyMap<number, Media> => {
  const results = useQueries({
    queries: mediaIds.map((mediaId) => ({
      queryKey: manageKeys.media(mediaId),
      queryFn: () => loadMedia(mediaId),
      refetchInterval: (query: { state: { data: Media | undefined } }) =>
        query.state.data === undefined || isMediaBusy(query.state.data.status) ? MEDIA_POLL_MS : false,
    })),
  });
  const statuses = new Map<number, Media>();
  results.forEach((result, index) => {
    const mediaId = mediaIds[index];
    if (mediaId !== undefined && result.data) statuses.set(mediaId, result.data);
  });
  return statuses;
};

export const useStorageQuery = () => useQuery({ queryKey: manageKeys.storage(), queryFn: loadStorage });

export const useReportQuery = (params: ReportParams) =>
  useQuery({
    queryKey: manageKeys.report(params),
    queryFn: () => loadReport(params),
    placeholderData: (previous) => previous,
  });

/** Boshqaruvdagi har o'zgarish — ro'yxatlar, disk va «Darslar» ko'rinishi qayta so'raladi. */
const useInvalidateAcademy = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: academyKeys.all });
};

const useManageMutation = <Variables, Result>(mutationFn: (variables: Variables) => Promise<Result>) => {
  const invalidate = useInvalidateAcademy();
  return useMutation({ mutationFn, onSuccess: () => void invalidate() });
};

export const useCreateSection = () => useManageMutation(createSection);
export const useUpdateSection = () => useManageMutation(updateSection);
export const useDeleteSection = () => useManageMutation(deleteSection);
export const useReorderSections = () => useManageMutation(reorderSections);

export const useCreateLesson = () => useManageMutation(createLesson);
export const useUpdateLesson = () => useManageMutation(updateLesson);
export const useDeleteLesson = () => useManageMutation(deleteLesson);
export const useReorderLessons = () => useManageMutation(reorderLessons);
export const useBulkLessons = () => useManageMutation(bulkLessons);

export const useRetryMedia = () => useManageMutation(retryMedia);
export const useDeleteMedia = () => useManageMutation(deleteMedia);
export const useUploadCaptions = () => useManageMutation(uploadCaptions);
export const useUploadPoster = () => useManageMutation(uploadPoster);
export const useImportManifest = () => useManageMutation(importManifest);

/** Yangi biriktirilgan video ro'yxatlarda ko'rinsin. */
export const useInvalidateManage = useInvalidateAcademy;

/**
 * Jonli `academy_media_status` (194 §8, faqat egasiga, har 5% da): o'sha video va darslar
 * ro'yxati qayta so'raladi — 3 s so'rovni kutmasdan.
 */
export const useMediaStatusLive = () => {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      subscribeLive((event) => {
        if (event.type !== "academy_media_status") return;
        const mediaId = event.payload.media_id;
        if (typeof mediaId === "number")
          void queryClient.invalidateQueries({ queryKey: manageKeys.media(mediaId) });
        void queryClient.invalidateQueries({ queryKey: [...manageKeys.all, "lessons"] });
        void queryClient.invalidateQueries({ queryKey: [...manageKeys.all, "lesson-media"] });
        void queryClient.invalidateQueries({ queryKey: manageKeys.storage() });
      }),
    [queryClient],
  );
};
