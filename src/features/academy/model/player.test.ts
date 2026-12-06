import { describe, expect, it } from "vitest";

import {
  academyMediaUrl,
  chapterAt,
  isPortrait,
  levelIndexFor,
  parseStoryboardVtt,
  playerActionFor,
  playerClock,
  rateLabel,
  renditionLabel,
  stallStage,
  STALL_DOWNGRADE_MS,
  STALL_OFFER_MS,
  stepRate,
  storyboardCueAt,
} from "./player-logic";
import { DEFAULT_PLAYER_PREFS, parsePlayerPrefs } from "./player-prefs";
import { MAX_PLAYED_PER_EVENT, ProgressTracker, resumePosition } from "./progress-reporter";

/** Soat — testda qo'lda suriladi. */
const clock = (start = Date.UTC(2026, 11, 5, 9, 0, 0)) => {
  let now = start;
  return { now: () => now, advance: (ms: number) => (now += ms) };
};

/** `from` dan `to` gacha har `step` soniyada `timeupdate` — oxirgi xabarni qaytaradi. */
const play = (tracker: ProgressTracker, from: number, to: number, step = 0.25, rate = 1) => {
  const events = [];
  for (let time = from; time <= to + 1e-9; time += step) {
    const event = tracker.onTime(time, true, rate);
    if (event) events.push(event);
  }
  return events;
};

describe("ProgressTracker", () => {
  it("15 soniya ijrodan keyin tick yuboradi", () => {
    const tracker = new ProgressTracker(clock().now);
    const events = play(tracker, 0, 15.5);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: "tick", playedSec: 15, positionSec: 15 });
  });

  it("to'xtab turganda hech narsa yig'ilmaydi", () => {
    const tracker = new ProgressTracker(clock().now);
    tracker.onTime(0, false);
    tracker.onTime(10, false);
    expect(tracker.onPause(10).playedSec).toBe(0);
  });

  it("sudrab o'tilgan qism ijro hisoblanmaydi", () => {
    const tracker = new ProgressTracker(clock().now);
    play(tracker, 0, 5);
    tracker.onTime(100, true);
    const event = tracker.onSeek(100);
    expect(event).toMatchObject({ kind: "seek", playedSec: 5, positionSec: 100 });
  });

  it("o'tkazishdan keyin yangi joydan hisoblaydi", () => {
    const tracker = new ProgressTracker(clock().now);
    tracker.onSeek(60);
    play(tracker, 60, 64);
    expect(tracker.onPause(64).playedSec).toBe(4);
  });

  it("2× tezlikda sakrash chegarasi ham kengayadi", () => {
    const tracker = new ProgressTracker(clock().now);
    const events = play(tracker, 0, 16, 4, 2);
    expect(events[0]).toMatchObject({ kind: "tick", playedSec: 16 });
  });

  it("bitta xabarda 60 soniyadan ko'p yubormaydi", () => {
    const tracker = new ProgressTracker(clock().now);
    const events = play(tracker, 0, 200, 2);
    expect(events.length).toBeGreaterThan(0);
    for (const event of events) expect(event.playedSec).toBeLessThanOrEqual(MAX_PLAYED_PER_EVENT);
  });

  it("kasr qism keyingi xabarga o'tadi", () => {
    const tracker = new ProgressTracker(clock().now);
    play(tracker, 0, 2.5);
    expect(tracker.onPause(2.5).playedSec).toBe(2);
    tracker.resetClock(2.5);
    play(tracker, 2.5, 5);
    expect(tracker.onPause(5).playedSec).toBe(3);
  });

  it("pauzadan keyin oldingi joydan sakrash hisoblanmaydi", () => {
    const tracker = new ProgressTracker(clock().now);
    play(tracker, 0, 3);
    tracker.onPause(3);
    tracker.onTime(3.25, true);
    expect(tracker.onPause(3.25).playedSec).toBe(0);
  });

  it("tugaganda va chiqishda yuboradi", () => {
    const tracker = new ProgressTracker(clock().now);
    play(tracker, 0, 4);
    expect(tracker.onEnded(4)).toMatchObject({ kind: "ended", playedSec: 4, positionSec: 4 });
    expect(tracker.onLeave(4)).toMatchObject({ kind: "leave", playedSec: 0 });
  });

  it("manfiy joy 0 ga keltiriladi", () => {
    const tracker = new ProgressTracker(clock().now);
    expect(tracker.onPause(-3).positionSec).toBe(0);
  });

  it("client_ts har xabarda noyob", () => {
    const time = clock();
    const tracker = new ProgressTracker(time.now);
    const first = tracker.onPause(1).clientTs;
    const second = tracker.onPause(1).clientTs;
    expect(second).not.toBe(first);
    expect(Date.parse(second) - Date.parse(first)).toBe(1);
    time.advance(5_000);
    expect(Date.parse(tracker.onPause(1).clientTs) - Date.parse(second)).toBeGreaterThan(1);
  });
});

describe("resumePosition", () => {
  it("5 soniya orqadan davom etadi", () => {
    expect(resumePosition({ positionSec: 50, completed: false }, 200)).toBe(45);
    expect(resumePosition({ positionSec: 3, completed: false }, 200)).toBe(0);
  });

  it("tugagan yoki oxiriga yetgan dars — boshidan", () => {
    expect(resumePosition({ positionSec: 120, completed: true }, 200)).toBe(0);
    expect(resumePosition({ positionSec: 198, completed: false }, 200)).toBe(0);
    expect(resumePosition({ positionSec: 0, completed: false }, 200)).toBe(0);
  });

  it("davomiylik noma'lum bo'lsa ham orqadan", () => {
    expect(resumePosition({ positionSec: 30, completed: false }, 0)).toBe(25);
  });
});

describe("academyMediaUrl", () => {
  it("video manzili o'zgarmaydi", () => {
    expect(academyMediaUrl("https://api.example.uz/media/academy/1/master.m3u8")).toBe(
      "https://api.example.uz/media/academy/1/master.m3u8",
    );
    expect(academyMediaUrl("  /media/a.vtt  ")).toBe("/media/a.vtt");
  });

  it("bo'sh qiymat — null", () => {
    expect(academyMediaUrl(null)).toBeNull();
    expect(academyMediaUrl(undefined)).toBeNull();
    expect(academyMediaUrl("   ")).toBeNull();
  });
});

describe("sifat", () => {
  it("pog'ona nomi qisqa tomon bo'yicha", () => {
    expect(renditionLabel({ id: "720", width: 1280, height: 720 })).toBe("720p");
    expect(renditionLabel({ id: "540", width: 540, height: 960 })).toBe("540p");
    expect(renditionLabel({ id: "480", width: 0, height: 0 })).toBe("480p");
    expect(renditionLabel({ id: "hd", width: 0, height: 0 })).toBe("hd");
  });

  it("hls.js pog'onasini o'lcham bo'yicha topadi", () => {
    const levels = [
      { width: 640, height: 360 },
      { width: 1280, height: 720 },
      { width: 1920, height: 1080 },
    ];
    expect(levelIndexFor(levels, { width: 1280, height: 720 })).toBe(1);
    expect(levelIndexFor(levels, { width: 1270, height: 720 })).toBe(1);
    expect(levelIndexFor(levels, { width: 400, height: 240 })).toBe(-1);
  });
});

describe("tezlik", () => {
  it("qo'shni tezlikka o'tadi va chegarada to'xtaydi", () => {
    expect(stepRate(1, 1)).toBe(1.25);
    expect(stepRate(1, -1)).toBe(0.75);
    expect(stepRate(0.75, -1)).toBe(0.75);
    expect(stepRate(2, 1)).toBe(2);
    expect(stepRate(5, 1)).toBe(2);
  });

  it("yozuvi vergul bilan", () => {
    expect(rateLabel(1.25)).toBe("1,25×");
    expect(rateLabel(1)).toBe("1×");
  });
});

describe("stallStage", () => {
  it("kutish davomiyligiga qarab bosqich", () => {
    expect(stallStage(null, 10_000)).toBe("none");
    expect(stallStage(0, STALL_DOWNGRADE_MS - 1)).toBe("none");
    expect(stallStage(0, STALL_DOWNGRADE_MS)).toBe("downgrade");
    expect(stallStage(0, STALL_OFFER_MS)).toBe("offer");
  });
});

describe("playerActionFor", () => {
  const key = (value: string, extra: Partial<KeyboardEvent> = {}) =>
    playerActionFor({ key: value, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, target: null, ...extra });

  it("asosiy tugmalar", () => {
    expect(key(" ")).toEqual({ type: "toggle-play" });
    expect(key("K")).toEqual({ type: "toggle-play" });
    expect(key("j")).toEqual({ type: "seek-by", seconds: -10 });
    expect(key("ArrowRight")).toEqual({ type: "seek-by", seconds: 5 });
    expect(key("ArrowDown")).toEqual({ type: "volume-by", delta: -0.05 });
    expect(key("5")).toEqual({ type: "seek-percent", percent: 50 });
    expect(key(">")).toEqual({ type: "rate", direction: 1 });
    expect(key("Escape")).toEqual({ type: "close" });
  });

  it("Shift+N / Shift+P — keyingi va oldingi dars", () => {
    expect(key("N", { shiftKey: true })).toEqual({ type: "next" });
    expect(key("p", { shiftKey: true })).toEqual({ type: "prev" });
  });

  it("modifikatorli va yozuv maydonidagi bosish — pleyerniki emas", () => {
    expect(key("k", { metaKey: true })).toBeNull();
    expect(key("k", { ctrlKey: true })).toBeNull();
    const input = { tagName: "INPUT", isContentEditable: false } as unknown as EventTarget;
    expect(key("k", { target: input })).toBeNull();
    expect(key("q")).toBeNull();
  });
});

describe("vaqt va boblar", () => {
  it("pleyer soati", () => {
    expect(playerClock(Number.NaN)).toBe("0:00");
    expect(playerClock(-4)).toBe("0:00");
    expect(playerClock(196)).toBe("3:16");
    expect(playerClock(3725)).toBe("1:02:05");
  });

  it("hozirgi bob", () => {
    const chapters = [
      { t: 0, title: "Kirish" },
      { t: 30, title: "Asosiy" },
      { t: 90, title: "Xulosa" },
    ];
    expect(chapterAt(chapters, 0)?.title).toBe("Kirish");
    expect(chapterAt(chapters, 45)?.title).toBe("Asosiy");
    expect(chapterAt(chapters, 200)?.title).toBe("Xulosa");
    expect(chapterAt([{ t: 10, title: "Kech" }], 5)).toBeNull();
  });

  it("format yo'nalishi", () => {
    expect(isPortrait("9:16")).toBe(true);
    expect(isPortrait("16:9")).toBe(false);
  });
});

describe("parseStoryboardVtt", () => {
  const vtt = [
    "WEBVTT",
    "",
    "00:00:00.000 --> 00:00:05.000",
    "sprite-0.jpg#xywh=0,0,160,90",
    "",
    "00:00:05.000 --> 00:00:10.000",
    "sprite-0.jpg#xywh=160,0,160,90",
    "",
    "00:00:10.000 --> buzuq",
    "sprite-0.jpg#xywh=320,0,160,90",
  ].join("\n");

  it("nisbiy rasmni VTT manziliga nisbatan ochadi", () => {
    const cues = parseStoryboardVtt(vtt, "https://api.example.uz/media/academy/7/storyboard.vtt");
    expect(cues).toHaveLength(2);
    expect(cues[1]).toEqual({
      start: 5,
      end: 10,
      url: "https://api.example.uz/media/academy/7/sprite-0.jpg",
      x: 160,
      y: 0,
      w: 160,
      h: 90,
    });
  });

  it("nisbiy VTT manzilida yo'l nisbiy qoladi", () => {
    const cues = parseStoryboardVtt(vtt, "/media/academy/7/storyboard.vtt");
    expect(cues[0]?.url).toBe("/media/academy/7/sprite-0.jpg");
  });

  it("vaqt bo'yicha kadr", () => {
    const cues = parseStoryboardVtt(vtt, "/media/academy/7/storyboard.vtt");
    expect(storyboardCueAt(cues, 6)?.x).toBe(160);
    expect(storyboardCueAt(cues, 12)).toBeNull();
  });
});

describe("parsePlayerPrefs", () => {
  it("buzuq yoki bo'sh qiymat — sukut", () => {
    expect(parsePlayerPrefs(null)).toEqual(DEFAULT_PLAYER_PREFS);
    expect(parsePlayerPrefs("{")).toEqual(DEFAULT_PLAYER_PREFS);
    expect(parsePlayerPrefs("null")).toEqual(DEFAULT_PLAYER_PREFS);
  });

  it("notanish tezlik va chegaradan tashqari ovoz to'g'rilanadi", () => {
    expect(
      parsePlayerPrefs(JSON.stringify({ quality: "720", rate: 3, volume: 4, muted: true, captions: "ha", theater: true })),
    ).toEqual({ quality: "720", rate: 1, volume: 1, muted: true, captions: false, theater: true });
    expect(parsePlayerPrefs(JSON.stringify({ rate: 1.5, volume: -1 }))).toMatchObject({ rate: 1.5, volume: 0 });
  });
});
