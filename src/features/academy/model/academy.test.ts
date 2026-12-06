import { describe, expect, it } from "vitest";

import { AppError } from "@/shared/lib/app-error";

import {
  apiErrorKey,
  formatClock,
  lessonCodeFromFileName,
  mediaErrorKey,
  parseClock,
  pickText,
  skipReasonKey,
  splitList,
} from "./academy.rules";
import {
  currentMedia,
  defaultAspectFor,
  emptyLessonForm,
  formToPayload,
  lessonCreateSchema,
  parseChapters,
} from "./lesson-form";
import type { Media } from "./manage.schema";
import {
  hasPendingUploads,
  nextToStart,
  uploadPercent,
  uploadQueueReducer,
  type UploadItem,
} from "./upload-queue";

describe("academy.rules", () => {
  it("ruscha matn bo'lmasa — o'zbekchasi", () => {
    expect(pickText("ru", "Kirish", "Вход")).toBe("Вход");
    expect(pickText("ru", "Kirish", null)).toBe("Kirish");
    expect(pickText("uz", "Kirish", "Вход")).toBe("Kirish");
  });

  it("vaqt yozuvi va o'qilishi", () => {
    expect(formatClock(null)).toBe("—");
    expect(formatClock(65)).toBe("1:05");
    expect(parseClock("1:23")).toBe(83);
    expect(parseClock("83")).toBe(83);
    expect(parseClock("1:02:05")).toBe(3725);
    expect(parseClock("1:75")).toBeNull();
    expect(parseClock("abc")).toBeNull();
  });

  it("fayl nomidan dars kodi", () => {
    expect(lessonCodeFromFileName("KUR-02-03_uz.mp4")).toBe("KUR-02-03");
    expect(lessonCodeFromFileName("papka/crm-01-01.MOV")).toBe("CRM-01-01");
    expect(lessonCodeFromFileName("LOG-10-02.m4v")).toBe("LOG-10-02");
    expect(lessonCodeFromFileName("KUR-02-03.avi")).toBeNull();
    expect(lessonCodeFromFileName("video.mp4")).toBeNull();
  });

  it("ro'yxat ajratiladi", () => {
    expect(splitList("a, b\n c,,")).toEqual(["a", "b", "c"]);
  });

  it("xato kodlari tarjima kalitiga", () => {
    expect(mediaErrorKey("no_audio")).toBe("no_audio");
    expect(mediaErrorKey("boshqa")).toBe("unknown");
    expect(mediaErrorKey(null)).toBe("unknown");
    expect(skipReasonKey("lesson_not_ready")).toBe("lesson_not_ready");
    expect(skipReasonKey("x")).toBe("unknown");
    expect(apiErrorKey(new AppError("validation", undefined, "code_exists"))).toBe("code_exists");
    expect(apiErrorKey(new AppError("offline"))).toBe("offline");
    expect(apiErrorKey(new AppError("forbidden"))).toBe("permission_denied");
    expect(apiErrorKey(new AppError("rate-limited"))).toBe("throttled");
    expect(apiErrorKey(new AppError("server"))).toBe("unknown");
  });

  it("197 §8: xotira yetmasa — o'z matni; band videoni qayta urinish — `media_busy`", () => {
    expect(mediaErrorKey("out_of_memory")).toBe("out_of_memory");
    // `409` ning turi `unknown` — matn kod bo'yicha tanlanadi
    expect(apiErrorKey(new AppError("unknown", undefined, "media_busy"))).toBe("media_busy");
  });
});

describe("lesson-form", () => {
  it("boblar qatorlari", () => {
    expect(parseChapters("0:00 Kirish\n\n1:30 Asosiy")).toEqual({
      chapters: [
        { t: 0, title: "Kirish" },
        { t: 90, title: "Asosiy" },
      ],
      badLine: null,
    });
    expect(parseChapters("0:00 Kirish\nbuzuq").badLine).toBe(2);
  });

  it("yo'nalishga qarab sukut formati", () => {
    expect(defaultAspectFor("courier")).toBe("9:16");
    expect(defaultAspectFor("crm_seller")).toBe("16:9");
    expect(defaultAspectFor(null)).toBe("16:9");
    expect(emptyLessonForm(3, "courier")).toMatchObject({ section: "3", aspect: "9:16" });
    expect(emptyLessonForm(null).section).toBe("");
  });

  it("yaratishda kod majburiy va shakli qat'iy", () => {
    const base = { ...emptyLessonForm(1, "courier"), title: "Sinov" };
    expect(lessonCreateSchema.safeParse({ ...base, code: "KUR-01-01" }).success).toBe(true);
    expect(lessonCreateSchema.safeParse({ ...base, code: "" }).success).toBe(false);
    expect(lessonCreateSchema.safeParse({ ...base, code: "KUR-1-1" }).success).toBe(false);
  });

  it("forma → simdagi tana", () => {
    const values = {
      ...emptyLessonForm(4, "courier"),
      code: "kur-01-02",
      title: "Sinov",
      tags: "a, b",
      chapters: "0:10 Bob",
      minBuild: "12",
    };
    const payload = formToPayload(values, true);
    expect(payload).toMatchObject({
      code: "KUR-01-02",
      section: 4,
      aspect: "9:16",
      tags: ["a", "b"],
      chapters: [{ t: 10, title: "Bob" }],
      min_build: 12,
      max_build: null,
    });
    expect(formToPayload(values, false)).not.toHaveProperty("code");
  });

  it("jadvaldagi video: o'girilayotgani, keyin faoli, keyin oxirgisi", () => {
    const media = (id: number, status: string, isActive = false) => ({ id, status, isActive }) as Media;
    expect(currentMedia([media(1, "ready", true), media(2, "processing")])?.id).toBe(2);
    expect(currentMedia([media(1, "ready", true), media(2, "failed")])?.id).toBe(1);
    expect(currentMedia([media(1, "failed"), media(2, "failed")])?.id).toBe(2);
    expect(currentMedia([])).toBeNull();
  });
});

describe("upload-queue", () => {
  const file = (size: number) => new File([new Uint8Array(size)], "KUR-01-01.mp4", { type: "video/mp4" });
  const entry = (id: string, status: UploadItem["status"] = "waiting"): UploadItem => ({
    id,
    file: file(100),
    target: { kind: "lesson", lessonId: 1 },
    change: "fix",
    status,
    received: 0,
    uploadId: null,
    chunkSize: null,
    mediaId: null,
    error: null,
  });

  it("bo'sh o'rin soni qadar boshlaydi", () => {
    const items = [entry("a", "uploading"), entry("b"), entry("c"), entry("d")];
    expect(nextToStart(items, 2).map((item) => item.id)).toEqual(["b"]);
    expect(nextToStart([entry("a", "uploading"), entry("b", "attaching"), entry("c")], 2)).toEqual([]);
  });

  it("holatlar ketma-ketligi", () => {
    let items = uploadQueueReducer([], { type: "add", items: [entry("a")] });
    items = uploadQueueReducer(items, { type: "start", id: "a" });
    items = uploadQueueReducer(items, { type: "progress", id: "a", uploadId: "u1", received: 40, chunkSize: 8 });
    expect(items[0]).toMatchObject({ status: "uploading", uploadId: "u1", received: 40 });
    expect(uploadPercent(items[0]!)).toBe(40);
    expect(hasPendingUploads(items)).toBe(true);

    items = uploadQueueReducer(items, {
      type: "interrupted",
      id: "a",
      uploadId: "u1",
      received: 48,
      chunkSize: 8,
      error: "offline",
    });
    expect(items[0]).toMatchObject({ status: "interrupted", received: 48, error: "offline" });
    items = uploadQueueReducer(items, { type: "resume", id: "a" });
    expect(items[0]).toMatchObject({ status: "waiting", uploadId: "u1", received: 48, error: null });

    items = uploadQueueReducer(items, { type: "attaching", id: "a", uploadId: "u1" });
    expect(items[0]?.received).toBe(100);
    items = uploadQueueReducer(items, { type: "attached", id: "a", mediaId: 9 });
    expect(items[0]).toMatchObject({ status: "attached", mediaId: 9 });
    expect(hasPendingUploads(items)).toBe(false);
    expect(uploadQueueReducer(items, { type: "clearFinished" })).toEqual([]);
  });

  it("xato — keyingi urinish boshidan; kodsiz fayl qayta navbatga tushmaydi", () => {
    const failed = uploadQueueReducer([{ ...entry("a", "uploading"), uploadId: "u1", received: 50 }], {
      type: "failed",
      id: "a",
      error: "file_too_large",
    });
    expect(failed[0]).toMatchObject({ status: "failed", uploadId: null, received: 0 });

    const unmatched = { ...entry("b", "failed"), target: null };
    expect(uploadQueueReducer([unmatched], { type: "resume", id: "b" })[0]?.status).toBe("failed");
  });
});
