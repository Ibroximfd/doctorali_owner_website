"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { cn } from "@/shared/lib/cn";
import { mediaUrl } from "@/shared/ui/product-thumb";

import type { Chapter } from "../../model/academy.schema";
import {
  academyMediaUrl,
  chapterAt,
  parseStoryboardVtt,
  playerClock,
  storyboardCueAt,
} from "../../model/player-logic";

type SeekBarProps = {
  duration: number;
  time: number;
  buffered: number;
  chapters: readonly Chapter[];
  storyboardUrl: string | null;
  onSeek: (seconds: number) => void;
};

/** Kadrlar fayli — media hostidan (CORS ochiq, CSP `connect-src`), bir marta. */
const loadStoryboard = async (vttUrl: string, signal: AbortSignal) => {
  const response = await fetch(vttUrl, { signal });
  return response.ok ? parseStoryboardVtt(await response.text(), vttUrl) : [];
};

/**
 * Vaqt chizig'i (184 §4, CRM pleyeridan): bosish yoki sudrash bilan o'tish, yuklangan qism, boblar
 * belgisi; ustida — vaqt, bob nomi va kadr (`storyboard`). Kadrlar fayli faqat chiziqqa birinchi
 * marta kirilganda yuklanadi; kadr rasmi — `/api/media/` orqali (boshqa rasmlar kabi).
 */
export const SeekBar = ({ duration, time, buffered, chapters, storyboardUrl, onSeek }: SeekBarProps) => {
  const t = useTranslations("academy.player");
  const barRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [isTouched, setTouched] = useState(false);

  const vttUrl = academyMediaUrl(storyboardUrl);
  const storyboard = useQuery({
    queryKey: ["academy", "storyboard", vttUrl],
    queryFn: ({ signal }) => (vttUrl ? loadStoryboard(vttUrl, signal) : []),
    enabled: isTouched && vttUrl !== null,
    staleTime: Infinity,
    retry: false,
  });

  const safeDuration = duration > 0 ? duration : 0;
  const timeAt = (clientX: number) => {
    const rect = barRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || safeDuration <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return ratio * safeDuration;
  };
  const percent = (seconds: number) => (safeDuration > 0 ? Math.min(100, (seconds / safeDuration) * 100) : 0);

  const shown = dragging ?? time;
  const preview = dragging ?? hover;
  const previewChapter = preview === null ? null : chapterAt(chapters, preview);
  const cue = preview === null ? null : storyboardCueAt(storyboard.data ?? [], preview);
  const cueImage = cue ? mediaUrl(cue.url) : null;

  return (
    <div className="group/seek relative py-2">
      {preview !== null ? (
        <div
          className="pointer-events-none absolute bottom-full mb-1 flex -translate-x-1/2 flex-col items-center gap-1"
          // joy — sichqoncha ostidagi vaqtdan hisoblanadi
          style={{ left: `${percent(preview)}%` }}
        >
          {cue && cueImage ? (
            <span
              aria-hidden
              className="border-player-ink/30 shadow-pop block overflow-hidden rounded-md border bg-no-repeat"
              // kadr — katta varaqdagi bitta katak (`#xywh`), o'lcham serverdagi VTT dan
              style={{
                width: cue.w,
                height: cue.h,
                backgroundImage: `url("${cueImage}")`,
                backgroundPosition: `-${cue.x}px -${cue.y}px`,
              }}
            />
          ) : null}
          <span className="bg-player text-player-ink shadow-pop rounded-md px-1.5 py-0.5 text-xs whitespace-nowrap tabular-nums">
            {playerClock(preview)}
            {previewChapter ? <span> · {previewChapter.title}</span> : null}
          </span>
        </div>
      ) : null}

      <div
        ref={barRef}
        role="slider"
        tabIndex={-1}
        aria-label={t("timeline")}
        aria-valuemin={0}
        aria-valuemax={Math.round(safeDuration)}
        aria-valuenow={Math.round(shown)}
        aria-valuetext={`${playerClock(shown)} / ${playerClock(safeDuration)}`}
        className="bg-player-ink/25 relative h-1 cursor-pointer touch-none rounded-full transition-all group-hover/seek:h-1.5"
        onPointerEnter={() => setTouched(true)}
        onPointerMove={(event) => {
          const at = timeAt(event.clientX);
          setHover(at);
          if (dragging !== null) setDragging(at);
        }}
        onPointerLeave={() => setHover(null)}
        onPointerDown={(event) => {
          setTouched(true);
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(timeAt(event.clientX));
        }}
        onPointerUp={(event) => {
          if (dragging === null) return;
          const at = timeAt(event.clientX);
          setDragging(null);
          onSeek(at);
        }}
        onPointerCancel={() => setDragging(null)}
      >
        <span
          aria-hidden
          className="bg-player-ink/40 absolute inset-y-0 left-0 rounded-full"
          style={{ width: `${percent(buffered)}%` }}
        />
        <span
          aria-hidden
          className="bg-accent absolute inset-y-0 left-0 rounded-full"
          style={{ width: `${percent(shown)}%` }}
        />
        {chapters
          .filter((chapter) => chapter.t > 0)
          .map((chapter) => (
            <span
              key={`${chapter.t}-${chapter.title}`}
              aria-hidden
              className="bg-player absolute inset-y-0 w-0.5"
              style={{ left: `${percent(chapter.t)}%` }}
            />
          ))}
        <span
          aria-hidden
          className={cn(
            "bg-accent shadow-pop absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform",
            dragging === null ? "scale-0 group-hover/seek:scale-100" : "scale-100",
          )}
          style={{ left: `${percent(shown)}%` }}
        />
      </div>
    </div>
  );
};
