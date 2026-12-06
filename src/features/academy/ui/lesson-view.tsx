"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronLeft, ChevronRight, CircleCheck, Clapperboard, SearchX, TriangleAlert } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, type ReactNode } from "react";
import { toast } from "sonner";

import { toAppError } from "@/shared/lib/app-error";
import { cn } from "@/shared/lib/cn";
import { Banner } from "@/shared/ui/banner";
import { Button } from "@/shared/ui/button";
import { Card, CardBody, CardHeader } from "@/shared/ui/card";
import { Meter } from "@/shared/ui/meter";
import { Pill } from "@/shared/ui/pill";
import { mediaUrl } from "@/shared/ui/product-thumb";
import { BlockSkeleton, ListSkeleton, QueryState, StateBlock } from "@/shared/ui/states";

import { academyKeys, useApplyLessonProgress, useLessonQuery, useLessonsQuery } from "../hooks/use-academy";
import { usePlayerPrefs } from "../hooks/use-player-prefs";
import { formatClock, pickText } from "../model/academy.rules";
import type { Chapter, LessonDetail, LessonItem, LessonNeighbour, ProgressResult } from "../model/academy.schema";
import { isPortrait } from "../model/player-logic";
import { LessonFeedback } from "./lesson-feedback";
import { VideoPlayer, type PlayerHandle } from "./player/video-player";
import { Poster } from "./poster";

type LessonViewProps = { lessonId: number; onOpen: (id: number) => void; onBack: () => void };

/**
 * Dars sahifasi (`?dars=118`, hujjat 184 §2–4): pleyer (CRM dan ko'chirilgan), tavsif, boblar,
 * oldingi/keyingi, fikr va bo'lim darslari. Ruxsat yo'q yoki o'chirilgan dars — `404` (borligi
 * aytilmaydi).
 */
export const LessonView = ({ lessonId, onOpen, onBack }: LessonViewProps) => {
  const t = useTranslations("academy.lesson");
  const lesson = useLessonQuery(lessonId);
  useRefreshHomeAfterOpen(lesson.data?.id);
  const isNotFound = lesson.data === undefined && lesson.isError && toAppError(lesson.error).kind === "not-found";

  return (
    <div className="flex flex-col gap-4">
      <Button intent="ghost" size="sm" className="self-start" onClick={onBack}>
        <ArrowLeft aria-hidden />
        {t("back")}
      </Button>
      {isNotFound ? (
        <Card>
          <StateBlock
            icon={SearchX}
            title={t("notFoundTitle")}
            description={t("notFoundDescription")}
            action={
              <Button size="sm" onClick={onBack}>
                {t("back")}
              </Button>
            }
          />
        </Card>
      ) : (
        <QueryState query={lesson} skeleton={<LessonSkeleton />}>
          {(data) => <LessonContent lesson={data} onOpen={onOpen} onBack={onBack} />}
        </QueryState>
      )}
    </div>
  );
};

/** Dars ochilganda serverda `is_new`/`is_updated` o'chadi — bosh sahifa va menyu soni yangilansin. */
const useRefreshHomeAfterOpen = (openedId: number | undefined) => {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (openedId === undefined) return;
    void queryClient.invalidateQueries({ queryKey: academyKeys.home() });
    void queryClient.invalidateQueries({ queryKey: [...academyKeys.all, "lessons"], refetchType: "none" });
  }, [openedId, queryClient]);
};

const LessonSkeleton = () => (
  <div className="grid gap-4 xl:grid-cols-3" aria-busy>
    <div className="flex flex-col gap-3 xl:col-span-2">
      <BlockSkeleton className="aspect-video" />
      <BlockSkeleton className="h-6 w-2/3" />
      <BlockSkeleton className="h-4 w-1/2" />
    </div>
    <ListSkeleton rows={5} />
  </div>
);

const LessonContent = ({
  lesson,
  onOpen,
  onBack,
}: {
  lesson: LessonDetail;
  onOpen: (id: number) => void;
  onBack: () => void;
}) => {
  const t = useTranslations("academy.lesson");
  const [prefs] = usePlayerPrefs();
  const player = useRef<PlayerHandle>(null);
  const applyProgress = useApplyLessonProgress(lesson.id, lesson.progress.completed);
  const { playback, next, prev } = lesson;
  // «kino» rejimi: pleyer butun kenglikda, qolgani pastda (tik videoda ma'nosi yo'q)
  const isTheater = prefs.theater && !isPortrait(lesson.aspect);

  const onProgress = (result: ProgressResult) => {
    if (applyProgress(result)) toast.success(t("completedToast"), { description: t("completedToastHint") });
  };

  const details = (
    <LessonDetails lesson={lesson} onOpen={onOpen} onSeek={(seconds) => player.current?.seekTo(seconds)} />
  );
  const sidebar = <SectionLessons lesson={lesson} onOpen={onOpen} />;

  return (
    <div className="flex flex-col gap-4">
      {/* pleyer daraxtda bir joyda turadi — «kino» rejimi uni qayta qurmaydi (video uzilmaydi) */}
      <div className={cn("grid items-start gap-4", !isTheater && "xl:grid-cols-3")}>
        <div className={cn("flex min-w-0 flex-col gap-4", !isTheater && "xl:col-span-2")}>
          {playback ? (
            <VideoPlayer
              key={`${lesson.id}-${playback.mediaId}`}
              ref={player}
              lesson={lesson}
              playback={playback}
              onNext={next ? () => onOpen(next.id) : null}
              onPrev={prev ? () => onOpen(prev.id) : null}
              onClose={onBack}
              onProgress={onProgress}
            />
          ) : (
            <PreparingPoster lesson={lesson} />
          )}
          {isTheater ? null : details}
        </div>
        {isTheater ? null : sidebar}
      </div>
      {isTheater ? (
        <div className="grid items-start gap-4 xl:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-4 xl:col-span-2">{details}</div>
          {sidebar}
        </div>
      ) : null}
    </div>
  );
};

/** Sarlavha, belgilar, tavsif, boblar, oldingi/keyingi va fikr. */
const LessonDetails = ({
  lesson,
  onOpen,
  onSeek,
}: {
  lesson: LessonDetail;
  onOpen: (id: number) => void;
  onSeek: (seconds: number) => void;
}) => {
  const t = useTranslations("academy.lesson");
  const locale = useLocale();
  const summary = pickText(locale, lesson.summary, lesson.summaryRu);
  const chapters = lesson.playback?.chapters ?? [];

  return (
    <>
      <div>
        <p className="text-ink-3 text-2xs num font-semibold">
          {lesson.code}
          {lesson.section
            ? ` · ${pickText(locale, lesson.section.title, lesson.section.titleRu)} · ${t("positionInSection", {
                position: lesson.section.position,
                total: lesson.section.lessonsTotal,
              })}`
            : null}
        </p>
        <h2 className="font-display mt-1 text-2xl leading-tight text-balance">
          {pickText(locale, lesson.title, lesson.titleRu)}
        </h2>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="num text-ink-3 text-xs">{formatClock(lesson.durationSec)}</span>
          {lesson.isNew ? <Pill intent="info">{t("new")}</Pill> : null}
          {lesson.isUpdated ? <Pill intent="info">{t("updated")}</Pill> : null}
          {lesson.progress.completed ? <Pill intent="good">{t("completed")}</Pill> : null}
          {lesson.recordedFor ? <Pill>{t("recordedFor", { version: lesson.recordedFor })}</Pill> : null}
        </div>
      </div>

      {lesson.isOutdated ? <Banner icon={TriangleAlert}>{t("outdatedHint")}</Banner> : null}

      {summary ? (
        <Card>
          <CardHeader title={t("summary")} />
          <CardBody>
            <p className="text-ink-2 text-sm whitespace-pre-line">{summary}</p>
          </CardBody>
        </Card>
      ) : null}

      {chapters.length > 0 ? <ChapterList chapters={chapters} onSeek={onSeek} /> : null}

      <Neighbours prev={lesson.prev} next={lesson.next} onOpen={onOpen} />
      <LessonFeedback key={lesson.id} lessonId={lesson.id} />
    </>
  );
};

/** Video hali qayta ishlanmoqda — pleyer o'rnida, muqova xira fonda. */
const PreparingPoster = ({ lesson }: { lesson: LessonDetail }) => {
  const t = useTranslations("academy.lesson");
  const poster = mediaUrl(lesson.posterUrl ?? lesson.posterSmallUrl);

  return (
    <div
      className={cn(
        "bg-player text-player-ink relative grid place-items-center overflow-hidden rounded-2xl",
        isPortrait(lesson.aspect) ? "mx-auto aspect-9/16 w-full max-w-sm" : "aspect-video w-full",
      )}
    >
      {poster ? <Image src={poster} alt="" fill unoptimized sizes="100vw" className="object-cover opacity-40" /> : null}
      <div className="relative flex flex-col items-center gap-2 p-6 text-center">
        <Clapperboard aria-hidden className="size-9" />
        <p className="text-base font-semibold">{t("processingTitle")}</p>
        <p className="text-player-ink-2 max-w-xs text-sm">{t("processingDescription")}</p>
      </div>
    </div>
  );
};

/** Bo'lim darslari — server tartibida; bitta darsli bo'limda ko'rsatilmaydi. */
const SectionLessons = ({ lesson, onOpen }: { lesson: LessonDetail; onOpen: (id: number) => void }) => {
  const t = useTranslations("academy.lesson");
  const locale = useLocale();
  const sectionId = lesson.section?.id ?? lesson.sectionId ?? null;
  const lessons = useLessonsQuery(sectionId === null ? null : { section: sectionId });

  if (sectionId === null) return null;
  if (lessons.isPending) return <ListSkeleton rows={5} />;
  const items = lessons.data?.results ?? [];
  if (items.length <= 1) return null;

  return (
    <Card>
      <CardHeader
        title={lesson.section ? pickText(locale, lesson.section.title, lesson.section.titleRu) : t("sectionLessons")}
      />
      <CardBody flush>
        <ol aria-label={t("sectionLessons")} className="flex flex-col gap-1 px-2 pb-2">
          {items.map((item, index) => (
            <li key={item.id}>
              <SectionLessonRow item={item} index={index} isCurrent={item.id === lesson.id} onOpen={onOpen} />
            </li>
          ))}
        </ol>
      </CardBody>
    </Card>
  );
};

const SectionLessonRow = ({
  item,
  index,
  isCurrent,
  onOpen,
}: {
  item: LessonItem;
  index: number;
  isCurrent: boolean;
  onOpen: (id: number) => void;
}) => {
  const t = useTranslations("academy.lesson");
  const locale = useLocale();
  const { progress } = item;

  return (
    <button
      type="button"
      aria-current={isCurrent ? "true" : undefined}
      onClick={() => (isCurrent ? undefined : onOpen(item.id))}
      className={cn(
        "focus-visible:ring-accent/40 flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors focus-visible:ring-3 focus-visible:outline-none",
        isCurrent ? "bg-accent-soft" : "hover:bg-surface-2",
      )}
    >
      <span className="num text-ink-3 text-2xs w-5 shrink-0 text-right font-semibold">{index + 1}</span>
      <Poster src={item.posterSmallUrl ?? item.posterUrl} aspect={item.aspect} className="w-24 shrink-0 rounded-lg" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className={cn("line-clamp-2 text-sm", isCurrent ? "text-accent font-semibold" : "font-medium")}>
          {pickText(locale, item.title, item.titleRu)}
        </span>
        <span className="text-ink-3 num flex items-center gap-1 text-xs">
          {progress.completed ? <CircleCheck aria-label={t("completed")} className="text-good size-3.5" /> : null}
          {formatClock(item.durationSec)}
        </span>
        {progress.percent > 0 && !progress.completed ? (
          <Meter value={progress.percent} ariaLabel={t("progress", { percent: progress.percent })} className="h-1" />
        ) : null}
      </span>
    </button>
  );
};

const ChapterList = ({ chapters, onSeek }: { chapters: readonly Chapter[]; onSeek: (seconds: number) => void }) => {
  const t = useTranslations("academy.lesson");

  return (
    <Card>
      <CardHeader title={t("chapters")} />
      <CardBody flush>
        <ol className="flex flex-col px-2 pb-2">
          {chapters.map((chapter) => (
            <li key={`${chapter.t}-${chapter.title}`}>
              <button
                type="button"
                onClick={() => onSeek(chapter.t)}
                className="hover:bg-surface-2 focus-visible:ring-accent/40 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm focus-visible:ring-3 focus-visible:outline-none"
              >
                <span className="num text-accent w-12 shrink-0 text-xs font-semibold">{formatClock(chapter.t)}</span>
                <span className="min-w-0 flex-1">{chapter.title}</span>
              </button>
            </li>
          ))}
        </ol>
      </CardBody>
    </Card>
  );
};

const Neighbours = ({
  prev,
  next,
  onOpen,
}: {
  prev: LessonNeighbour | null;
  next: LessonNeighbour | null;
  onOpen: (id: number) => void;
}) => {
  const t = useTranslations("academy.lesson");
  const locale = useLocale();
  if (!prev && !next) return null;

  const link = (neighbour: LessonNeighbour, label: string, icon: ReactNode, isNext: boolean) => (
    <Button
      className={cn("h-auto py-2.5", isNext ? "justify-end text-right md:col-start-2" : "justify-start text-left")}
      onClick={() => onOpen(neighbour.id)}
    >
      {isNext ? null : icon}
      <span className="min-w-0">
        <span className="text-ink-3 text-2xs block">{label}</span>
        <span className="block truncate">{pickText(locale, neighbour.title, neighbour.titleRu)}</span>
      </span>
      {isNext ? icon : null}
    </Button>
  );

  return (
    <div className="grid gap-2 md:grid-cols-2">
      {prev ? link(prev, t("prev"), <ChevronLeft aria-hidden />, false) : null}
      {next ? link(next, t("next"), <ChevronRight aria-hidden />, true) : null}
    </div>
  );
};
