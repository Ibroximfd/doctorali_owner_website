"use client";

import { CircleCheck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Meter } from "@/shared/ui/meter";
import { Pill } from "@/shared/ui/pill";

import { formatClock, pickText } from "../model/academy.rules";
import type { LessonItem } from "../model/academy.schema";
import { Poster } from "./poster";

/** Dars kartasi: muqova, davomiylik, belgilar va serverdagi ko'rish foizi. */
export const LessonCard = ({ lesson, onOpen }: { lesson: LessonItem; onOpen: (id: number) => void }) => {
  const t = useTranslations("academy.lesson");
  const locale = useLocale();
  const title = pickText(locale, lesson.title, lesson.titleRu);
  const { progress } = lesson;

  return (
    <button
      type="button"
      onClick={() => onOpen(lesson.id)}
      className="group hover:bg-surface-2 focus-visible:ring-accent/40 flex w-full flex-col gap-2 rounded-2xl p-2 text-left transition-colors focus-visible:ring-3 focus-visible:outline-none"
    >
      <Poster src={lesson.posterSmallUrl ?? lesson.posterUrl} aspect={lesson.aspect}>
        <span className="bg-player/80 text-player-ink text-2xs num absolute right-1.5 bottom-1.5 rounded-md px-1.5 py-0.5 font-semibold">
          {formatClock(lesson.durationSec)}
        </span>
        {lesson.isNew || lesson.isUpdated ? (
          <span className="absolute top-1.5 left-1.5">
            <Pill intent="info">{t(lesson.isNew ? "new" : "updated")}</Pill>
          </span>
        ) : null}
      </Poster>
      <div className="flex min-w-0 items-start gap-1.5 px-1">
        <div className="min-w-0 flex-1">
          <p className="text-ink-3 text-2xs num font-semibold">{lesson.code}</p>
          <p className="line-clamp-2 text-sm font-semibold">{title}</p>
        </div>
        {progress.completed ? (
          <CircleCheck aria-label={t("completed")} className="text-good mt-0.5 size-4.5 shrink-0" />
        ) : null}
      </div>
      {lesson.isOutdated ? (
        <span className="px-1">
          <Pill intent="warn">{t("outdated")}</Pill>
        </span>
      ) : null}
      {progress.percent > 0 && !progress.completed ? (
        <Meter
          value={progress.percent}
          ariaLabel={t("progress", { percent: progress.percent })}
          className="mx-1 h-1"
        />
      ) : null}
    </button>
  );
};
