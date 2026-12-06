"use client";

import { GraduationCap, Play, Sparkles } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback } from "react";

import { Banner } from "@/shared/ui/banner";
import { Button } from "@/shared/ui/button";
import { Card, CardBody } from "@/shared/ui/card";
import { Chip } from "@/shared/ui/chip";
import { Meter } from "@/shared/ui/meter";
import { Pill } from "@/shared/ui/pill";
import { BlockSkeleton, EmptyState, NoResults, QueryState } from "@/shared/ui/states";

import type { LessonsParams } from "../api/academy.api";
import {
  useAcademyHomeQuery,
  useLessonFilters,
  useLessonsQuery,
  useMarkSeenOnOpen,
} from "../hooks/use-academy";
import { formatClock, pickText } from "../model/academy.rules";
import type {
  AcademyHome as Home,
  AcademySectionSummary,
  AcademyTrackSummary,
  ContinueLesson,
  LessonItem,
} from "../model/academy.schema";
import { LessonCard } from "./lesson-card";
import { Poster } from "./poster";
import { SearchBox } from "./search-box";

type OpenLesson = (id: number) => void;

/**
 * «Darslar» bosh sahifasi (hujjat 184 §2, 183 B.3-1): davom ettirish, umumiy holat, yo'nalishlar,
 * bo'limlar va dars kartalari. Tartib, foiz va ko'rinish — serverdan; sayt o'zi hisoblamaydi.
 */
export const AcademyHome = ({ onOpen }: { onOpen: OpenLesson }) => {
  const t = useTranslations("academy.home");
  const home = useAcademyHomeQuery();
  useMarkSeenOnOpen(home.data?.unseenCount);

  return (
    <QueryState
      query={home}
      skeleton={<HomeSkeleton />}
      isEmpty={(data) => data.tracks.length === 0}
      empty={<EmptyState title={t("emptyTitle")} description={t("emptyDescription")} />}
    >
      {(data) => <HomeContent home={data} onOpen={onOpen} />}
    </QueryState>
  );
};

const HomeSkeleton = () => (
  <div className="flex flex-col gap-4" aria-busy>
    <div className="grid gap-3 md:grid-cols-2">
      <BlockSkeleton className="h-32" />
      <BlockSkeleton className="h-32" />
    </div>
    <LessonGridSkeleton />
  </div>
);

const LessonGridSkeleton = () => (
  <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4" aria-busy>
    {Array.from({ length: 8 }, (_, index) => (
      <BlockSkeleton key={index} className="aspect-video" />
    ))}
  </div>
);

const HomeContent = ({ home, onOpen }: { home: Home; onOpen: OpenLesson }) => {
  const t = useTranslations("academy.home");
  const { filters, setFilters } = useLessonFilters();
  const fallback = home.tracks.find((track) => track.isOwn) ?? home.tracks[0];
  const selected = home.tracks.find((track) => track.key === filters.track) ?? fallback;
  const query = filters.q.trim();
  const isFiltered = query !== "" || filters.only === "unfinished";
  const params: LessonsParams | null = selected
    ? {
        track: selected.key,
        ...(query ? { q: query } : {}),
        ...(filters.only ? { only: filters.only } : {}),
      }
    : null;
  const lessons = useLessonsQuery(params);
  const commitSearch = useCallback((next: string) => void setFilters({ q: next || null }), [setFilters]);
  const clear = () => void setFilters({ q: null, only: null });

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 md:grid-cols-2">
        {home.continue ? <ContinueCard lesson={home.continue} onOpen={onOpen} /> : null}
        <TotalsCard totals={home.totals} />
      </div>

      {home.tracks.length > 1 ? (
        <div role="group" aria-label={t("tracksLabel")} className="flex flex-wrap gap-1.5">
          {home.tracks.map((track) => (
            <TrackChip
              key={track.key}
              track={track}
              pressed={track.key === selected?.key}
              onSelect={() => void setFilters({ track: track.key })}
            />
          ))}
        </div>
      ) : null}

      {selected?.partial ? <Banner icon={Sparkles}>{t("partial")}</Banner> : null}

      <div className="flex flex-wrap items-end gap-2">
        <SearchBox
          id="academy-search"
          label={t("searchLabel")}
          placeholder={t("searchPlaceholder")}
          value={filters.q}
          onCommit={commitSearch}
          className="min-w-0 flex-1 md:max-w-sm"
        />
        <Chip
          size="lg"
          pressed={filters.only === "unfinished"}
          onClick={() => void setFilters({ only: filters.only ? null : "unfinished" })}
        >
          {t("unfinished")}
        </Chip>
      </div>

      <QueryState
        query={lessons}
        skeleton={<LessonGridSkeleton />}
        isEmpty={(list) => list.results.length === 0}
        empty={
          isFiltered ? (
            <NoResults query={query || undefined} onClear={clear} />
          ) : (
            <EmptyState title={t("emptyTitle")} description={t("emptyDescription")} />
          )
        }
      >
        {(list) =>
          isFiltered || !selected ? (
            <LessonGrid lessons={list.results} onOpen={onOpen} />
          ) : (
            <SectionList sections={selected.sections} lessons={list.results} onOpen={onOpen} />
          )
        }
      </QueryState>
    </div>
  );
};

const TrackChip = ({
  track,
  pressed,
  onSelect,
}: {
  track: AcademyTrackSummary;
  pressed: boolean;
  onSelect: () => void;
}) => {
  const locale = useLocale();
  return (
    <Chip size="lg" pressed={pressed} onClick={onSelect}>
      {pickText(locale, track.title, track.titleRu)}
      <span className="num text-2xs opacity-75">
        {track.lessonsCompleted}/{track.lessonsTotal}
      </span>
    </Chip>
  );
};

const ContinueCard = ({ lesson, onOpen }: { lesson: ContinueLesson; onOpen: OpenLesson }) => {
  const t = useTranslations("academy.home");
  const locale = useLocale();

  return (
    <Card>
      <CardBody className="flex items-center gap-3.5">
        <Poster src={lesson.posterSmallUrl} aspect={lesson.aspect} className="w-32 shrink-0 md:w-40" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="text-2xs text-ink-3 font-semibold">{t("continueTitle")}</p>
          <p className="line-clamp-2 text-sm font-semibold">{pickText(locale, lesson.title, lesson.titleRu)}</p>
          <p className="text-ink-3 num text-xs">
            {t("continueAt", {
              position: formatClock(lesson.positionSec),
              duration: formatClock(lesson.durationSec),
            })}
          </p>
          <Button intent="primary" size="sm" className="self-start" onClick={() => onOpen(lesson.lessonId)}>
            <Play aria-hidden />
            {t("continueAction")}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
};

const TotalsCard = ({ totals }: { totals: Home["totals"] }) => {
  const t = useTranslations("academy.home");

  return (
    <Card>
      <CardBody className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <GraduationCap aria-hidden className="text-accent size-5" />
          <p className="text-sm font-semibold">{t("progressTitle")}</p>
          <span className="num text-ink-2 ml-auto text-sm font-semibold">{totals.percent}%</span>
        </div>
        <Meter value={totals.percent} ariaLabel={t("progressLabel")} />
        <div className="text-ink-3 flex flex-wrap gap-x-3 text-xs">
          <span className="num">
            {t("progressValue", { completed: totals.lessonsCompleted, total: totals.lessonsTotal })}
          </span>
          <span className="num">{t("progressDuration", { duration: formatClock(totals.durationSecTotal) })}</span>
        </div>
      </CardBody>
    </Card>
  );
};

const LessonGrid = ({ lessons, onOpen }: { lessons: readonly LessonItem[]; onOpen: OpenLesson }) => (
  <div className="grid grid-cols-2 gap-1 md:grid-cols-3 xl:grid-cols-4">
    {lessons.map((lesson) => (
      <LessonCard key={lesson.id} lesson={lesson} onOpen={onOpen} />
    ))}
  </div>
);

/** Bo'limlar serverdagi tartibda; darslar o'z bo'limi ostida (ro'yxat tartibi — serverniki). */
const SectionList = ({
  sections,
  lessons,
  onOpen,
}: {
  sections: readonly AcademySectionSummary[];
  lessons: readonly LessonItem[];
  onOpen: OpenLesson;
}) => (
  <div className="flex flex-col gap-6">
    {sections.map((section) => (
      <SectionBlock
        key={section.id}
        section={section}
        lessons={lessons.filter((lesson) => lesson.sectionId === section.id)}
        onOpen={onOpen}
      />
    ))}
  </div>
);

const SectionBlock = ({
  section,
  lessons,
  onOpen,
}: {
  section: AcademySectionSummary;
  lessons: readonly LessonItem[];
  onOpen: OpenLesson;
}) => {
  const t = useTranslations("academy.home");
  const locale = useLocale();

  return (
    <section aria-label={pickText(locale, section.title, section.titleRu)}>
      <div className="mb-2 flex flex-wrap items-center gap-2 px-2">
        <h2 className="font-display text-xl">{pickText(locale, section.title, section.titleRu)}</h2>
        <span className="num text-ink-3 text-xs">
          {t("sectionCount", { completed: section.lessonsCompleted, total: section.lessonsTotal })}
        </span>
        {section.hasNew ? <Pill intent="info">{t("newBadge")}</Pill> : null}
      </div>
      {lessons.length > 0 ? (
        <LessonGrid lessons={lessons} onOpen={onOpen} />
      ) : (
        <p className="text-ink-3 px-2 text-sm">{t("sectionEmpty")}</p>
      )}
    </section>
  );
};
