"use client";

import {
  Captions,
  CaptionsOff,
  LoaderCircle,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RectangleHorizontal,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
  WifiOff,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type Ref,
} from "react";

import { useOnline } from "@/shared/hooks/use-online";
import { cn } from "@/shared/lib/cn";
import { mediaUrl } from "@/shared/ui/product-thumb";

import { postProgress } from "../../api/academy.api";
import { useHlsSource } from "../../hooks/use-hls";
import { usePlayerPrefs } from "../../hooks/use-player-prefs";
import { pickText } from "../../model/academy.rules";
import type { LessonDetail, Playback, ProgressResult } from "../../model/academy.schema";
import {
  academyMediaUrl,
  chapterAt,
  isPortrait,
  playerActionFor,
  playerClock,
  rateLabel,
  stallStage,
  stepRate,
  type PlayerAction,
} from "../../model/player-logic";
import { ProgressTracker, resumePosition, type ProgressEvent } from "../../model/progress-reporter";
import { PlayerMenu } from "./player-menu";
import { SeekBar } from "./seek-bar";

/** Tashqaridan boshqarish — bob ro'yxatidan bosilganda shu joyga o'tish. */
export type PlayerHandle = { seekTo: (seconds: number) => void };

/** Boshqaruv qatori sichqoncha to'xtagach shuncha vaqtdan keyin yashirinadi. */
const CONTROLS_HIDE_MS = 2_500;
/** O'tkazishlar to'xtagach bitta xabar (sudrab o'tishda har qadamga emas). */
const SEEK_REPORT_DELAY_MS = 800;
/** Tugagach keyingi darsga o'tishdan oldingi sanoq. */
const NEXT_COUNTDOWN_SEC = 5;
/** Shu ulushdan o'tgach keyingi dars ro'yxati oldindan yuklanadi. */
const PREFETCH_AT = 0.8;
/** Bir zumlik belgi («+10 s», «80 %») qancha turadi. */
const FLASH_MS = 700;

const CONTROL =
  "text-player-ink grid size-9 shrink-0 place-items-center rounded-lg outline-none transition-colors hover:bg-player-ink/15 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40";

type FullscreenVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

/** Subtitr ko'rinishi — `<track>` ning o'zi videoda, holati shu yerda. */
const setCaptionsShown = (video: HTMLVideoElement | null, shown: boolean) => {
  const track = video?.textTracks[0];
  if (track) track.mode = shown ? "showing" : "hidden";
};

const noSubscribe = () => () => undefined;

/** «Kichik oyna» brauzerda bormi — serverda va gidratsiyada `false`. */
const usePipSupported = (): boolean =>
  useSyncExternalStore(
    noSubscribe,
    () => document.pictureInPictureEnabled === true,
    () => false,
  );

const readBuffered = (video: HTMLVideoElement): number => {
  const ranges = video.buffered;
  for (let index = 0; index < ranges.length; index += 1) {
    if (ranges.start(index) <= video.currentTime + 0.5 && ranges.end(index) >= video.currentTime)
      return ranges.end(index);
  }
  return 0;
};

type VideoPlayerProps = {
  lesson: LessonDetail;
  playback: Playback;
  onNext: (() => void) | null;
  onPrev: (() => void) | null;
  /** Esc — darsdan chiqish (to'liq ekranda emas). */
  onClose: () => void;
  /** Serverning javobi — dars va ro'yxat keshidagi jarayon shundan yangilanadi. */
  onProgress: (result: ProgressResult) => void;
  ref?: Ref<PlayerHandle>;
};

/**
 * «Qo'llanma» pleyeri (184 §4) — CRM pleyerining ko'chirmasi
 * (`mehrigiyo_crm_next/src/features/academy/player/video-player.tsx`): HLS + sifat, tezlik,
 * boblar, kadrlar, subtitr, klaviatura, kino rejimi, kichik oyna, to'liq ekran, sekin internet,
 * keyingi darsga sanoq va jarayonni serverga yozish. Har dars uchun qaytadan quriladi
 * (`key={lesson.id-media}`): manba, jarayon hisobi va sanoq bir darsga tegishli.
 */
export const VideoPlayer = ({ lesson, playback, onNext, onPrev, onClose, onProgress, ref }: VideoPlayerProps) => {
  const t = useTranslations("academy.player");
  const locale = useLocale();
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [prefs, updatePrefs] = usePlayerPrefs();
  const [startAt] = useState(() => resumePosition(lesson.progress, playback.durationSec));
  const source = useHlsSource(videoRef, { playback, startAt, quality: prefs.quality });
  const isOnline = useOnline();
  const pipSupported = usePipSupported();

  const [isPlaying, setPlaying] = useState(false);
  const [time, setTime] = useState(startAt);
  const [duration, setDuration] = useState(playback.durationSec);
  const [buffered, setBuffered] = useState(0);
  const [waitingSince, setWaitingSince] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [isEnded, setEnded] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isActive, setActive] = useState(true);
  const [isOverControls, setOverControls] = useState(false);
  const [isFullscreen, setFullscreen] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  // ── Jarayon serverga ──────────────────────────────────────────────────────
  const [tracker] = useState(() => new ProgressTracker());
  const startedRef = useRef(false);
  const positionRef = useRef(startAt);
  const prefetchedRef = useRef(false);
  const seekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerType = useRef<string>("mouse");
  const onProgressRef = useRef(onProgress);
  useEffect(() => {
    onProgressRef.current = onProgress;
  }, [onProgress]);

  const report = useCallback(
    (event: ProgressEvent | null, keepalive = false) => {
      if (!event) return;
      void postProgress(lesson.id, event, { keepalive }).then(
        (result) => onProgressRef.current(result),
        // bitta xabar yo'qolsa keyingisi joyni baribir yozadi
        () => undefined,
      );
    },
    [lesson.id],
  );

  // sahifadan chiqish va dars almashishi — oxirgi xabar `keepalive` bilan
  useEffect(() => {
    const leave = () => {
      if (startedRef.current) report(tracker.onLeave(positionRef.current), true);
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      if (seekTimer.current) clearTimeout(seekTimer.current);
      leave();
    };
  }, [report, tracker]);

  // ── Tanlovlar videoga ─────────────────────────────────────────────────────
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = prefs.volume;
    video.muted = prefs.muted;
    // manba almashganda tezlik `defaultPlaybackRate` ga qaytadi — ikkalasi ham
    video.defaultPlaybackRate = prefs.rate;
    video.playbackRate = prefs.rate;
  }, [prefs.volume, prefs.muted, prefs.rate, source.mode]);

  const caption = playback.captions[0] ?? null;
  useEffect(() => {
    setCaptionsShown(videoRef.current, prefs.captions);
  }, [prefs.captions, caption]);

  // ── Sekin internet (184 §4) ───────────────────────────────────────────────
  useEffect(() => {
    if (waitingSince === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [waitingSince]);
  const stall = isOnline ? stallStage(waitingSince, now) : "none";
  const isAutoQuality = !playback.renditions.some((item) => item.id === prefs.quality);
  const { stepDown, retry } = source;
  useEffect(() => {
    if (stall === "downgrade") stepDown();
  }, [stall, stepDown]);

  // ulanish tiklandi — to'xtagan joydan davom etadi
  const failedRef = useRef(source.failed);
  useEffect(() => {
    failedRef.current = source.failed;
  }, [source.failed]);
  useEffect(() => {
    const onOnline = () => {
      const video = videoRef.current;
      if (failedRef.current) retry();
      else if (startedRef.current && video?.paused === false) void video.play().catch(() => undefined);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [retry]);

  // ── Keyingi darsga sanoq ──────────────────────────────────────────────────
  useEffect(() => {
    if (countdown === null || !onNext) return;
    if (countdown <= 0) {
      onNext();
      return;
    }
    const timer = setTimeout(() => setCountdown((value) => (value === null ? null : value - 1)), 1_000);
    return () => clearTimeout(timer);
  }, [countdown, onNext]);

  // ── To'liq ekran ──────────────────────────────────────────────────────────
  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const container = containerRef.current;
    const video = videoRef.current as FullscreenVideo | null;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else if (container?.requestFullscreen) void container.requestFullscreen().catch(() => undefined);
    // iPhone: faqat videoning o'zi to'liq ekranga chiqadi
    else video?.webkitEnterFullscreen?.();
  }, []);

  // ── Amallar ───────────────────────────────────────────────────────────────
  const showFlash = (text: string) => {
    setFlash(text);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), FLASH_MS);
  };

  const poke = () => {
    setActive(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setActive(false), CONTROLS_HIDE_MS);
  };

  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (flashTimer.current) clearTimeout(flashTimer.current);
    },
    [],
  );

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused || video.ended) {
      if (video.ended) video.currentTime = 0;
      setCountdown(null);
      void video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  };

  const seekTo = (seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    const limit = Number.isFinite(video.duration) ? video.duration : duration;
    video.currentTime = Math.min(Math.max(0, seconds), Math.max(0, limit - 0.25));
    setTime(video.currentTime);
    setCountdown(null);
  };

  useImperativeHandle(ref, () => ({ seekTo }));

  const setVolume = (volume: number) =>
    updatePrefs({ volume: Math.min(1, Math.max(0, volume)), muted: volume <= 0 });

  const run = (action: PlayerAction) => {
    const video = videoRef.current;
    switch (action.type) {
      case "toggle-play":
        togglePlay();
        break;
      case "seek-by":
        if (video) seekTo(video.currentTime + action.seconds);
        showFlash(t("seekBy", { sign: action.seconds > 0 ? "+" : "−", seconds: Math.abs(action.seconds) }));
        break;
      case "seek-percent":
        seekTo((duration * action.percent) / 100);
        break;
      case "volume-by": {
        const next = Math.round(((prefs.muted ? 0 : prefs.volume) + action.delta) * 100) / 100;
        setVolume(next);
        showFlash(`${Math.round(Math.min(1, Math.max(0, next)) * 100)} %`);
        break;
      }
      case "toggle-mute":
        updatePrefs({ muted: !prefs.muted, volume: prefs.volume > 0 ? prefs.volume : 1 });
        break;
      case "fullscreen":
        toggleFullscreen();
        break;
      case "theater":
        if (!isFullscreen) updatePrefs({ theater: !prefs.theater });
        break;
      case "captions":
        if (caption) updatePrefs({ captions: !prefs.captions });
        break;
      case "rate": {
        const rate = stepRate(prefs.rate, action.direction);
        updatePrefs({ rate });
        showFlash(rateLabel(rate));
        break;
      }
      case "next":
        onNext?.();
        break;
      case "prev":
        onPrev?.();
        break;
      case "close":
        if (!isFullscreen) onClose();
        break;
    }
  };

  // klaviatura: oyna darajasida, lekin menyu/oyna/yozuv maydoni ichida emas
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('[role="menu"],[role="dialog"],[role="listbox"],[role="alertdialog"]')) return;
      if ((event.key === " " || event.key === "Enter") && target?.closest("button,a,[role='slider']")) return;
      const action = playerActionFor(event);
      if (!action) return;
      event.preventDefault();
      runRef.current(action);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ── Video hodisalari ──────────────────────────────────────────────────────
  const next = lesson.next;
  const onTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    positionRef.current = video.currentTime;
    setTime(video.currentTime);
    setBuffered(readBuffered(video));
    report(tracker.onTime(video.currentTime, !video.paused && !video.seeking, video.playbackRate));
    const total = Number.isFinite(video.duration) ? video.duration : duration;
    if (!prefetchedRef.current && next?.hlsUrl && total > 0 && video.currentTime / total >= PREFETCH_AT) {
      prefetchedRef.current = true;
      const url = academyMediaUrl(next.hlsUrl);
      // faqat ro'yxat — keyingi dars bosilganda bir zumda boshlanadi
      if (url) void fetch(url, { priority: "low" }).catch(() => undefined);
    }
  };

  const onSeeked = () => {
    if (!videoRef.current || !startedRef.current) return;
    if (seekTimer.current) clearTimeout(seekTimer.current);
    seekTimer.current = setTimeout(() => {
      seekTimer.current = null;
      report(tracker.onSeek(positionRef.current));
    }, SEEK_REPORT_DELAY_MS);
  };

  const portrait = isPortrait(playback.aspect);
  const showControls = isActive || isOverControls || !isPlaying;
  const chapter = chapterAt(playback.chapters, time);
  const smallest = playback.renditions.at(-1) ?? null;
  const VolumeIcon = prefs.muted || prefs.volume === 0 ? VolumeX : prefs.volume < 0.5 ? Volume1 : Volume2;
  const isWaiting = waitingSince !== null && isPlaying;

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={t("region", { title: pickText(locale, lesson.title, lesson.titleRu) })}
      className={cn(
        "group/player bg-player text-player-ink relative isolate overflow-hidden rounded-2xl select-none",
        portrait ? "mx-auto aspect-9/16 w-full max-w-sm" : "aspect-video w-full",
        isFullscreen && "rounded-none",
        !showControls && "cursor-none",
      )}
      onPointerMove={poke}
      onPointerDown={(event) => {
        pointerType.current = event.pointerType;
        poke();
      }}
    >
      {/* subtitr va video boshqa hostdan (media serverida CORS ochiq, 194 §11) */}
      <video
        ref={videoRef}
        className="size-full object-contain"
        poster={mediaUrl(playback.posterUrl) ?? undefined}
        crossOrigin="anonymous"
        autoPlay
        playsInline
        preload="auto"
        onClick={() => {
          // telefonda birinchi teginish — boshqaruvni ko'rsatadi, to'xtatmaydi
          if (pointerType.current === "touch" && !isActive) return;
          togglePlay();
        }}
        onDoubleClick={toggleFullscreen}
        onPlay={() => {
          startedRef.current = true;
          setPlaying(true);
          setEnded(false);
          tracker.resetClock(videoRef.current?.currentTime ?? null);
          poke();
        }}
        onPause={() => {
          const video = videoRef.current;
          setPlaying(false);
          if (video && !video.ended && startedRef.current) report(tracker.onPause(video.currentTime));
        }}
        onTimeUpdate={onTimeUpdate}
        onSeeked={onSeeked}
        onProgress={() => {
          const video = videoRef.current;
          if (video) setBuffered(readBuffered(video));
        }}
        onDurationChange={() => {
          const video = videoRef.current;
          if (video && Number.isFinite(video.duration) && video.duration > 0) setDuration(video.duration);
        }}
        onWaiting={() => setWaitingSince((value) => value ?? Date.now())}
        onPlaying={() => setWaitingSince(null)}
        onCanPlay={() => setWaitingSince(null)}
        onEnded={() => {
          setEnded(true);
          setPlaying(false);
          setWaitingSince(null);
          report(tracker.onEnded(videoRef.current?.duration ?? duration));
          if (onNext) setCountdown(NEXT_COUNTDOWN_SEC);
        }}
      >
        {caption ? (
          <track
            kind="subtitles"
            src={academyMediaUrl(caption.url) ?? undefined}
            srcLang={caption.lang || "uz"}
            label={caption.label || t("captionsDefault")}
            default={prefs.captions}
          />
        ) : null}
      </video>

      {/* markazdagi holatlar: kutish, katta «ijro», bir zumlik belgi */}
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        {isWaiting && stall !== "offer" ? (
          <LoaderCircle aria-hidden className="text-player-ink size-12 animate-spin opacity-90" />
        ) : null}
        {!isPlaying && !isEnded && !source.failed && !isWaiting ? (
          <button
            type="button"
            aria-label={t("play")}
            onClick={togglePlay}
            className="bg-player/70 text-player-ink hover:bg-accent hover:text-accent-ink shadow-pop focus-visible:ring-accent pointer-events-auto grid size-16 place-items-center rounded-full backdrop-blur-sm transition-colors outline-none focus-visible:ring-2"
          >
            <Play aria-hidden className="ml-1 size-7 fill-current" />
          </button>
        ) : null}
        {flash ? (
          <span className="bg-player/80 shadow-pop absolute top-6 rounded-lg px-3 py-1.5 text-sm font-semibold tabular-nums">
            {flash}
          </span>
        ) : null}
      </div>

      {stall === "downgrade" && isAutoQuality && isWaiting ? (
        <StatusChip>{t("slow")}</StatusChip>
      ) : null}

      {isOnline ? null : (
        <StatusChip>
          <WifiOff aria-hidden className="size-3.5" />
          {t("offline")}
        </StatusChip>
      )}

      {source.failed || (stall === "offer" && isWaiting) ? (
        <Overlay>
          <p className="text-base font-semibold">{t(source.failed ? "failedTitle" : "stalledTitle")}</p>
          <p className="text-player-ink-2 max-w-xs text-center text-sm">
            {t(source.failed ? "failedHint" : "stalledHint")}
          </p>
          <div className="mt-1 flex flex-wrap justify-center gap-2">
            <OverlayButton isPrimary onClick={retry}>
              <RotateCcw aria-hidden className="size-4" />
              {t("retry")}
            </OverlayButton>
            {smallest && prefs.quality !== smallest.id ? (
              <OverlayButton
                onClick={() => {
                  updatePrefs({ quality: smallest.id });
                  if (source.failed) retry();
                }}
              >
                {t(source.failed ? "lowQualityOpen" : "lowQualityContinue")}
              </OverlayButton>
            ) : null}
          </div>
        </Overlay>
      ) : null}

      {isEnded ? (
        <Overlay>
          {next && countdown !== null ? (
            <>
              <p className="text-player-ink-2 text-xs tracking-wide uppercase">{t("next")}</p>
              <p className="max-w-sm text-center text-base font-semibold">
                {pickText(locale, next.title, next.titleRu)}
              </p>
              <p className="text-player-ink-2 text-sm tabular-nums">{t("countdown", { seconds: countdown })}</p>
              <div className="mt-1 flex flex-wrap justify-center gap-2">
                <OverlayButton isPrimary onClick={() => onNext?.()}>
                  <SkipForward aria-hidden className="size-4" />
                  {t("watchNow")}
                </OverlayButton>
                <OverlayButton onClick={() => setCountdown(null)}>{t("cancel")}</OverlayButton>
              </div>
            </>
          ) : (
            <>
              <p className="text-base font-semibold">{t(next ? "lessonEnded" : "sectionEnded")}</p>
              <div className="mt-1 flex flex-wrap justify-center gap-2">
                <OverlayButton isPrimary={!next} onClick={togglePlay}>
                  <RotateCcw aria-hidden className="size-4" />
                  {t("replay")}
                </OverlayButton>
                {next ? (
                  <OverlayButton isPrimary onClick={() => onNext?.()}>
                    <SkipForward aria-hidden className="size-4" />
                    {t("next")}
                  </OverlayButton>
                ) : null}
              </div>
            </>
          )}
        </Overlay>
      ) : null}

      {/* boshqaruv qatori */}
      <div
        className={cn(
          "from-player/95 via-player/60 absolute inset-x-0 bottom-0 bg-linear-to-t to-transparent px-3 pt-10 pb-2 transition-opacity duration-200",
          showControls ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onPointerEnter={() => setOverControls(true)}
        onPointerLeave={() => setOverControls(false)}
      >
        <SeekBar
          duration={duration}
          time={time}
          buffered={buffered}
          chapters={playback.chapters}
          storyboardUrl={playback.storyboard?.vttUrl ?? null}
          onSeek={seekTo}
        />
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            aria-label={t(isPlaying ? "pause" : "play")}
            title={t(isPlaying ? "pauseKey" : "playKey")}
            onClick={togglePlay}
            className={CONTROL}
          >
            {isPlaying ? (
              <Pause aria-hidden className="size-5 fill-current" />
            ) : (
              <Play aria-hidden className="size-5 fill-current" />
            )}
          </button>
          {onPrev ? (
            <button type="button" aria-label={t("prev")} title={t("prevKey")} onClick={onPrev} className={CONTROL}>
              <SkipBack aria-hidden className="size-5" />
            </button>
          ) : null}
          {onNext ? (
            <button type="button" aria-label={t("next")} title={t("nextKey")} onClick={onNext} className={CONTROL}>
              <SkipForward aria-hidden className="size-5" />
            </button>
          ) : null}

          <div className="group/volume flex items-center">
            <button
              type="button"
              aria-label={t(prefs.muted ? "unmute" : "mute")}
              title={t(prefs.muted ? "unmuteKey" : "muteKey")}
              onClick={() => run({ type: "toggle-mute" })}
              className={CONTROL}
            >
              <VolumeIcon aria-hidden className="size-5" />
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              aria-label={t("volume")}
              value={prefs.muted ? 0 : prefs.volume}
              onChange={(event) => setVolume(Number(event.target.value))}
              className={cn(
                "accent-accent h-1 w-0 cursor-pointer opacity-0 transition-all duration-200",
                "group-hover/volume:w-20 group-hover/volume:opacity-100 focus-visible:w-20 focus-visible:opacity-100",
                portrait && "hidden",
              )}
            />
          </div>

          <span className="ml-1.5 shrink-0 text-sm tabular-nums">
            {playerClock(time)} <span className="text-player-ink-2">/ {playerClock(duration)}</span>
          </span>
          {chapter && !portrait ? (
            <span className="text-player-ink-2 ml-2 truncate text-sm">· {chapter.title}</span>
          ) : null}

          <span className="flex-1" />

          {caption ? (
            <button
              type="button"
              aria-label={t("captions")}
              aria-pressed={prefs.captions}
              title={t("captionsKey")}
              onClick={() => run({ type: "captions" })}
              className={cn(CONTROL, prefs.captions && "text-accent")}
            >
              {prefs.captions ? (
                <Captions aria-hidden className="size-5" />
              ) : (
                <CaptionsOff aria-hidden className="size-5" />
              )}
            </button>
          ) : null}
          <PlayerMenu
            renditions={source.mode === "file" ? [] : playback.renditions}
            quality={prefs.quality}
            levelLabel={source.levelLabel}
            rate={prefs.rate}
            onQuality={(quality) => updatePrefs({ quality })}
            onRate={(rate) => updatePrefs({ rate })}
            buttonClass={CONTROL}
          />
          {!isFullscreen && !portrait ? (
            <button
              type="button"
              aria-label={t("theater")}
              aria-pressed={prefs.theater}
              title={t("theaterKey")}
              onClick={() => run({ type: "theater" })}
              className={cn(CONTROL, "max-lg:hidden", prefs.theater && "text-accent")}
            >
              <RectangleHorizontal aria-hidden className="size-5" />
            </button>
          ) : null}
          {pipSupported ? (
            <button
              type="button"
              aria-label={t("pip")}
              title={t("pip")}
              onClick={() => {
                const video = videoRef.current;
                if (!video) return;
                if (document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => undefined);
                else void video.requestPictureInPicture().catch(() => undefined);
              }}
              className={CONTROL}
            >
              <PictureInPicture2 aria-hidden className="size-5" />
            </button>
          ) : null}
          <button
            type="button"
            aria-label={t(isFullscreen ? "exitFullscreen" : "fullscreen")}
            title={t(isFullscreen ? "exitFullscreenKey" : "fullscreenKey")}
            onClick={toggleFullscreen}
            className={CONTROL}
          >
            {isFullscreen ? <Minimize aria-hidden className="size-5" /> : <Maximize aria-hidden className="size-5" />}
          </button>
        </div>
      </div>
    </div>
  );
};

/** Yuqoridagi kichik xabar (sekin internet, aloqa yo'q). */
const StatusChip = ({ children }: { children: ReactNode }) => (
  <p
    role="status"
    className="bg-player/85 shadow-pop absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full px-3 py-1 text-xs"
  >
    {children}
  </p>
);

const Overlay = ({ children }: { children: ReactNode }) => (
  <div className="bg-player/85 absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 p-6 backdrop-blur-sm">
    {children}
  </div>
);

const OverlayButton = ({
  isPrimary = false,
  onClick,
  children,
}: {
  isPrimary?: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      "focus-visible:ring-accent inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold transition-colors outline-none focus-visible:ring-2",
      isPrimary
        ? "bg-accent text-accent-ink hover:bg-accent/90"
        : "bg-player-ink/10 text-player-ink hover:bg-player-ink/20",
    )}
  >
    {children}
  </button>
);
