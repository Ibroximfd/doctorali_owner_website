"use client";

import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { parseAsInteger, parseAsString, parseAsStringLiteral, useQueryState, useQueryStates } from "nuqs";
import { useCallback, useEffect, useRef } from "react";

import { toAppError } from "@/shared/lib/app-error";
import { subscribeLive } from "@/shared/lib/live-bus";

import {
  loadAcademyHome,
  loadLesson,
  loadLessons,
  markSeen,
  sendFeedback,
  type LessonsParams,
} from "../api/academy.api";
import type { AcademyHome, LessonDetail, LessonList, ProgressResult } from "../model/academy.schema";

export const academyKeys = {
  all: ["academy"] as const,
  home: () => [...academyKeys.all, "home"] as const,
  lessons: (params: LessonsParams) => [...academyKeys.all, "lessons", params] as const,
  lesson: (id: number) => [...academyKeys.all, "lesson", id] as const,
};

/** Ro'yxat 60 s yangi hisoblanadi (184 §6); menyudagi son ham shu so'rovdan. */
const HOME_STALE_MS = 60_000;
/** Soket bo'lmasa ham yangi darslar soni vaqti-vaqti bilan yangilanadi. */
const HOME_REFRESH_MS = 5 * 60_000;

export const useAcademyHomeQuery = (enabled = true) =>
  useQuery({
    queryKey: academyKeys.home(),
    queryFn: enabled ? loadAcademyHome : skipToken,
    staleTime: HOME_STALE_MS,
    refetchInterval: HOME_REFRESH_MS,
    // bo'lim backendda bo'lmasa (eski server) — menyu belgisi uchun qayta urinish shart emas
    retry: false,
  });

/** Menyudagi yangi darslar soni (`unseen_count`) — `app` qatlami qobiqqa uzatadi. */
export const useAcademyUnseenCount = (enabled: boolean): number =>
  useAcademyHomeQuery(enabled).data?.unseenCount ?? 0;

export const useLessonsQuery = (params: LessonsParams | null) =>
  useQuery({
    queryKey: academyKeys.lessons(params ?? {}),
    queryFn: params === null ? skipToken : () => loadLessons(params),
    staleTime: HOME_STALE_MS,
  });

/** Dars tafsiloti keshlanmaydi — ichida shaxsiy jarayon (183 B.3-3). */
export const useLessonQuery = (id: number | null) =>
  useQuery({
    queryKey: academyKeys.lesson(id ?? 0),
    queryFn: id === null ? skipToken : () => loadLesson(id),
    staleTime: 0,
    gcTime: 0,
    // yo'q yoki ochiq bo'lmagan dars (`404`) — qayta urinish befoyda
    retry: (count, error) => toAppError(error).kind !== "not-found" && count < 1,
  });

/** Ochiq dars URL da (`?dars=118`) — havola ulashiladi, «orqaga» ishlaydi (184 §2). */
export const useSelectedLesson = () => useQueryState("dars", parseAsInteger);

/** Yo'nalish, qidiruv va «Ko'rilmaganlar» filtri URL da. */
export const useLessonFilters = () => {
  const [filters, setFilters] = useQueryStates({
    track: parseAsString,
    q: parseAsString.withDefault(""),
    only: parseAsStringLiteral(["unfinished"] as const),
  });
  return { filters, setFilters };
};

/**
 * Bo'lim ochildi — menyudagi son nolga tushadi (`POST seen/`). Bir sahifa ochilishida bir marta,
 * faqat yangi dars bo'lsa.
 */
export const useMarkSeenOnOpen = (unseenCount: number | undefined) => {
  const queryClient = useQueryClient();
  const sent = useRef(false);
  const seen = useMutation({
    mutationFn: markSeen,
    onSuccess: (count) =>
      queryClient.setQueryData<AcademyHome>(academyKeys.home(), (data) =>
        data ? { ...data, unseenCount: count } : data,
      ),
  });
  const { mutate } = seen;
  useEffect(() => {
    if (sent.current || unseenCount === undefined || unseenCount === 0) return;
    sent.current = true;
    mutate();
  }, [mutate, unseenCount]);
};

export const useLessonFeedback = () => useMutation({ mutationFn: sendFeedback });

/**
 * Pleyer yuborgan jarayonga server javobi (194 §3) — sonlar SERVERDAN: ochiq dars va ro'yxatlardagi
 * shu darsning jarayoni almashtiriladi (sayt hisoblamaydi). Dars shu xabarda «ko'rildi» bo'lsa —
 * `true` (tabrik ko'rsatish uchun) va bosh sahifadagi jami sonlar qayta so'raladi.
 */
export const useApplyLessonProgress = (lessonId: number, wasCompleted: boolean) => {
  const queryClient = useQueryClient();
  const completed = useRef(wasCompleted);

  return useCallback(
    (result: ProgressResult): boolean => {
      const { progress } = result;
      queryClient.setQueryData<LessonDetail>(academyKeys.lesson(lessonId), (data) =>
        data ? { ...data, progress } : data,
      );
      queryClient.setQueriesData<LessonList>({ queryKey: [...academyKeys.all, "lessons"] }, (page) =>
        page
          ? { ...page, results: page.results.map((item) => (item.id === lessonId ? { ...item, progress } : item)) }
          : page,
      );
      const justCompleted = progress.completed && !completed.current;
      completed.current = progress.completed;
      if (justCompleted) void queryClient.invalidateQueries({ queryKey: academyKeys.home() });
      return justCompleted;
    },
    [lessonId, queryClient],
  );
};

/**
 * Jonli `academy_lessons_published` (194 §8): yangi dars chop etildi — bosh sahifa va
 * ro'yxatlar qayta so'raladi (menyudagi son ham).
 */
export const useAcademyLive = () => {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      subscribeLive((event) => {
        if (event.type === "academy_lessons_published")
          void queryClient.invalidateQueries({
            queryKey: academyKeys.all,
            // ochiq dars qayta so'ralmaydi — yangi havola ijro etilayotgan videoni qayta ulab yuborardi
            predicate: (query) => query.queryKey[1] !== "lesson",
          });
      }),
    [queryClient],
  );
};
