import { formatClock } from "./academy.rules";
import type { Aspect, Playback } from "./academy.schema";

/**
 * Pleyerning toza qoidalari — komponentsiz, testlanadi (184 §4, §10). CRM pleyeridan ko'chirilgan
 * (`mehrigiyo_crm_next/src/features/academy/player/player-logic.ts`); farqi — media manzili va
 * yozuvlar (matnlar `messages/*\/academy.json` da).
 */

export type Rendition = Playback["renditions"][number];

// ── Media manzili ───────────────────────────────────────────────────────────

/**
 * Video havolasi (`.m3u8`, `.m4s`, `.vtt`) — serverdagidek, to'liq manzil (194 §3). Owner panelida
 * `/media/` video proxy'si yo'q: brauzer media hostidan to'g'ridan-to'g'ri oladi (CORS ochiq,
 * 194 §11; CSP `media-src`/`connect-src` da shu host). Rasm — `mediaUrl()` (`/api/media/` proxy).
 */
export const academyMediaUrl = (url: string | null | undefined): string | null => {
  const value = (url ?? "").trim();
  return value === "" ? null : value;
};

// ── Sifat ───────────────────────────────────────────────────────────────────

/** Pog'ona nomi — qisqa tomon bo'yicha («720p», 9:16 da «540p»). */
export const renditionLabel = (rendition: Pick<Rendition, "id" | "width" | "height">): string => {
  const short = Math.min(rendition.width || Infinity, rendition.height || Infinity);
  if (Number.isFinite(short) && short > 0) return `${short}p`;
  return /^\d+$/.test(rendition.id) ? `${rendition.id}p` : rendition.id;
};

/**
 * `hls.js` pog'onasini server pog'onasiga moslash — o'lcham bo'yicha (`master.m3u8` dagi
 * `RESOLUTION`). Topilmasa `-1` (avto).
 */
export const levelIndexFor = (
  levels: readonly { width: number; height: number }[],
  rendition: Pick<Rendition, "width" | "height">,
): number => {
  const exact = levels.findIndex((level) => level.width === rendition.width && level.height === rendition.height);
  if (exact >= 0) return exact;
  const short = Math.min(rendition.width, rendition.height);
  return levels.findIndex((level) => Math.min(level.width, level.height) === short);
};

// ── Tezlik ──────────────────────────────────────────────────────────────────

export const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;

/** «1,25×» — ikki tilda ham vergul bilan. */
export const rateLabel = (rate: number): string => `${String(rate).replace(".", ",")}×`;

/** `<` / `>` — qo'shni tezlik. */
export const stepRate = (current: number, direction: 1 | -1): number => {
  const index = PLAYBACK_RATES.findIndex((rate) => rate >= current - 0.001);
  const base = index < 0 ? PLAYBACK_RATES.length - 1 : index;
  const next = Math.min(PLAYBACK_RATES.length - 1, Math.max(0, base + direction));
  return PLAYBACK_RATES[next] ?? 1;
};

// ── Sekin internet ──────────────────────────────────────────────────────────

/** 4 soniya kutish — sifat pasayadi; 15 soniya — «Qayta urinish» taklifi. */
export const STALL_DOWNGRADE_MS = 4_000;
export const STALL_OFFER_MS = 15_000;

export type StallStage = "none" | "downgrade" | "offer";

export const stallStage = (waitingSince: number | null, now: number): StallStage => {
  if (waitingSince === null) return "none";
  const waited = now - waitingSince;
  if (waited >= STALL_OFFER_MS) return "offer";
  if (waited >= STALL_DOWNGRADE_MS) return "downgrade";
  return "none";
};

// ── Klaviatura ──────────────────────────────────────────────────────────────

export type PlayerAction =
  | { type: "toggle-play" }
  | { type: "seek-by"; seconds: number }
  | { type: "seek-percent"; percent: number }
  | { type: "volume-by"; delta: number }
  | { type: "toggle-mute" }
  | { type: "fullscreen" }
  | { type: "theater" }
  | { type: "captions" }
  | { type: "rate"; direction: 1 | -1 }
  | { type: "next" }
  | { type: "prev" }
  | { type: "close" };

/** Yozuv maydonida yorliqlar ishlamaydi (izoh yozayotganda «K» to'xtatmasin). */
export const isTypingTarget = (target: EventTarget | null): boolean => {
  if (!target || typeof (target as HTMLElement).tagName !== "string") return false;
  const element = target as HTMLElement;
  const tag = element.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || element.isContentEditable === true;
};

type KeyInput = Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey" | "target">;

const KEY_ACTIONS: Readonly<Record<string, PlayerAction>> = {
  " ": { type: "toggle-play" },
  k: { type: "toggle-play" },
  j: { type: "seek-by", seconds: -10 },
  l: { type: "seek-by", seconds: 10 },
  ArrowLeft: { type: "seek-by", seconds: -5 },
  ArrowRight: { type: "seek-by", seconds: 5 },
  ArrowUp: { type: "volume-by", delta: 0.05 },
  ArrowDown: { type: "volume-by", delta: -0.05 },
  m: { type: "toggle-mute" },
  f: { type: "fullscreen" },
  t: { type: "theater" },
  c: { type: "captions" },
  "<": { type: "rate", direction: -1 },
  ",": { type: "rate", direction: -1 },
  ">": { type: "rate", direction: 1 },
  ".": { type: "rate", direction: 1 },
  Escape: { type: "close" },
};

/**
 * Klaviatura xaritasi (184 §4). Ctrl/⌘/Alt bilan bosilgani — saytniki (`⌘K` …), pleyer tegmaydi.
 */
export const playerActionFor = (event: KeyInput): PlayerAction | null => {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (isTypingTarget(event.target)) return null;
  const key = event.key;
  if (event.shiftKey && (key === "N" || key === "n")) return { type: "next" };
  if (event.shiftKey && (key === "P" || key === "p")) return { type: "prev" };
  if (/^[0-9]$/.test(key)) return { type: "seek-percent", percent: Number(key) * 10 };
  return KEY_ACTIONS[key.length === 1 ? key.toLowerCase() : key] ?? null;
};

// ── Vaqt ────────────────────────────────────────────────────────────────────

/** Pleyer soati: yo'q/manfiy vaqt — «0:00» (ro'yxatdagi «—» emas). */
export const playerClock = (seconds: number): string =>
  formatClock(Number.isFinite(seconds) && seconds > 0 ? seconds : 0);

/** Hozirgi bob — vaqt bo'yicha oxirgi boshlangani. */
export const chapterAt = <T extends { t: number }>(chapters: readonly T[], time: number): T | null => {
  let current: T | null = null;
  for (const chapter of chapters) {
    if (chapter.t <= time + 0.01) current = chapter;
    else break;
  }
  return current;
};

// ── Kadrlar (storyboard) ────────────────────────────────────────────────────

export type StoryboardCue = { start: number; end: number; url: string; x: number; y: number; w: number; h: number };

const parseVttTime = (value: string): number => {
  const parts = value.trim().split(":").map(Number);
  if (parts.some((part) => Number.isNaN(part))) return Number.NaN;
  return parts.reduce((total, part) => total * 60 + part, 0);
};

const RELATIVE_BASE = "https://media.local";

/**
 * `storyboard.vtt` — har satrda rasm va `#xywh=x,y,w,h` (B.4.3). Nisbiy rasm manzili VTT fayl
 * manziliga nisbatan ochiladi.
 */
export const parseStoryboardVtt = (text: string, vttUrl: string): StoryboardCue[] => {
  const cues: StoryboardCue[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    if (!line.includes("-->")) return;
    const [from = "", to = ""] = line.split("-->");
    const target = (lines[index + 1] ?? "").trim();
    const match = /^(.*)#xywh=(\d+),(\d+),(\d+),(\d+)$/.exec(target);
    if (!match) return;
    const start = parseVttTime(from);
    const end = parseVttTime(to);
    if (Number.isNaN(start) || Number.isNaN(end)) return;
    const [, image = "", x = "0", y = "0", w = "0", h = "0"] = match;
    let url = image;
    try {
      url = new URL(image, new URL(vttUrl, `${RELATIVE_BASE}/`)).toString();
      if (url.startsWith(`${RELATIVE_BASE}/`)) url = url.slice(RELATIVE_BASE.length);
    } catch {
      // manzil ochilmasa — o'zicha qoladi
    }
    cues.push({ start, end, url, x: Number(x), y: Number(y), w: Number(w), h: Number(h) });
  });
  return cues;
};

export const storyboardCueAt = (cues: readonly StoryboardCue[], time: number): StoryboardCue | null =>
  cues.find((cue) => time >= cue.start && time < cue.end) ?? null;

export const isPortrait = (aspect: Aspect): boolean => aspect === "9:16";
