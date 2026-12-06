import type { MockContext } from "../engine";
import { mockError, mockResponse, type MockHandler } from "../types";

/**
 * «Qo'llanma» (hujjat 183/194): o'qish yo'llari `academy-api/` ostida (`/api/academy/…`),
 * boshqaruv — `academy/` (`/api/owner/academy/…`). Holat server xotirasida: bo'lim, dars, video,
 * yuklash. Video o'girilishi har so'rovda 25% oshadi — demo da foiz ko'rinsin.
 */

const MEDIA_BASE = "https://media.example.test/media/academy";

/** Backend `204` qaytaradi; namuna rejimida (msw) tanasiz javob yasalmaydi — `200` + belgi. */
const DELETED = { ok: true };

type Section = { id: number; track: string; title: string; title_ru: string; description: string; order: number };

type Media = {
  id: number;
  lesson_id: number;
  status: "uploaded" | "processing" | "ready" | "failed";
  progress: number;
  error_code: string | null;
  duration_sec: number | null;
  size_bytes: number | null;
  is_active: boolean;
  created_at: string;
};

type Lesson = {
  id: number;
  code: string;
  section: number;
  order: number;
  title: string;
  title_ru: string;
  summary: string;
  summary_ru: string;
  aspect: "16:9" | "9:16";
  status: "draft" | "published" | "archived";
  revision: number;
  is_outdated: boolean;
  is_public: boolean;
  recorded_for: string;
  min_build: number | null;
  max_build: number | null;
  contexts: string[];
  tags: string[];
  requires: { permissions: string[]; sections: string[] };
  chapters: { t: number; title: string }[];
  duration_sec: number | null;
  /** ko'ruvchi tomoni (bitta foydalanuvchi) */
  opened: boolean;
  position_sec: number;
  completed: boolean;
};

type Upload = { id: string; filename: string; size: number; received: number; status: "open" | "complete" };

const TRACKS = [
  { key: "owner", title: "Egasi", title_ru: "Владелец" },
  { key: "seller", title: "Sotuvchi", title_ru: "Продавец" },
  { key: "courier", title: "Kuryer", title_ru: "Курьер" },
] as const;

const SECTIONS_SEED: readonly Section[] = [
  { id: 1, track: "owner", title: "Panel bilan tanishuv", title_ru: "Знакомство с панелью", description: "", order: 1 },
  { id: 2, track: "owner", title: "Moliya va hisobotlar", title_ru: "Финансы и отчёты", description: "", order: 2 },
  { id: 3, track: "seller", title: "Lid bilan ishlash", title_ru: "Работа с лидом", description: "", order: 1 },
  { id: 4, track: "courier", title: "Kun boshi", title_ru: "Начало дня", description: "", order: 1 },
];

const lessonSeed = (
  id: number,
  code: string,
  section: number,
  order: number,
  title: string,
  title_ru: string,
  extra: Partial<Lesson> = {},
): Lesson => ({
  id,
  code,
  section,
  order,
  title,
  title_ru,
  summary: `${title} — qisqacha tavsif.`,
  summary_ru: "",
  aspect: "16:9",
  status: "published",
  revision: 1,
  is_outdated: false,
  is_public: false,
  recorded_for: "",
  min_build: null,
  max_build: null,
  contexts: [],
  tags: [],
  requires: { permissions: [], sections: [] },
  chapters: [
    { t: 0, title: "Kirish" },
    { t: 45, title: "Asosiy qism" },
  ],
  duration_sec: 196,
  opened: false,
  position_sec: 0,
  completed: false,
  ...extra,
});

const LESSONS_SEED: readonly Lesson[] = [
  lessonSeed(101, "OWN-01-01", 1, 1, "Bosh sahifa", "Главная страница", { opened: true, completed: true, position_sec: 196 }),
  lessonSeed(102, "OWN-01-02", 1, 2, "Davr va filial filtri", "Фильтр периода и филиала", {
    opened: true,
    position_sec: 80,
  }),
  lessonSeed(103, "OWN-01-03", 1, 3, "Signallar", "Сигналы", { is_outdated: true, recorded_for: "1.4" }),
  lessonSeed(104, "OWN-02-01", 2, 1, "Kassa va qarzlar", "Касса и долги", { duration_sec: 241 }),
  lessonSeed(105, "OWN-02-02", 2, 2, "Excel hisobot", "Отчёт Excel", { status: "draft", duration_sec: null }),
  lessonSeed(201, "SOT-01-01", 3, 1, "Lidni ochish", "Открыть лид", { duration_sec: 150 }),
  lessonSeed(301, "KUR-01-01", 4, 1, "Ilovaga kirish", "Вход в приложение", { aspect: "9:16", duration_sec: 95 }),
];

type State = {
  sections: Section[];
  lessons: Lesson[];
  media: Media[];
  uploads: Map<string, Upload>;
  feedback: number;
  unseen: number;
  nextId: number;
};

const seedState = (now: Date): State => ({
  sections: SECTIONS_SEED.map((section) => ({ ...section })),
  lessons: LESSONS_SEED.map((lesson) => ({ ...lesson, chapters: [...lesson.chapters] })),
  media: LESSONS_SEED.filter((lesson) => lesson.status === "published").map((lesson, index) => ({
    id: 900 + index,
    lesson_id: lesson.id,
    status: "ready",
    progress: 100,
    error_code: null,
    duration_sec: lesson.duration_sec,
    size_bytes: 48_000_000,
    is_active: true,
    created_at: now.toISOString(),
  })),
  uploads: new Map(),
  feedback: 0,
  unseen: 3,
  nextId: 1000,
});

let state: State | null = null;
const current = (ctx: MockContext): State => (state ??= seedState(ctx.now));

/** Testlar orasida namuna holatini tiklash. */
export const resetAcademyMock = (): void => {
  state = null;
};

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

const text = (value: unknown, fallback = ""): string => (typeof value === "string" ? value : fallback);
const ids = (value: unknown): number[] =>
  Array.isArray(value) ? value.filter((item): item is number => typeof item === "number") : [];

const sectionOf = (s: State, lesson: Lesson): Section | undefined =>
  s.sections.find((section) => section.id === lesson.section);
const trackOf = (s: State, lesson: Lesson): string => sectionOf(s, lesson)?.track ?? "owner";
const activeMedia = (s: State, lesson: Lesson): Media | undefined =>
  s.media.find((media) => media.lesson_id === lesson.id && media.is_active && media.status === "ready");

const sortLessons = (s: State, lessons: readonly Lesson[]): Lesson[] =>
  [...lessons].sort(
    (a, b) =>
      (sectionOf(s, a)?.order ?? 0) - (sectionOf(s, b)?.order ?? 0) || a.section - b.section || a.order - b.order,
  );

/* ---------- o'qish (ko'ruvchi) ---------- */

const visible = (s: State): Lesson[] => s.lessons.filter((lesson) => lesson.status === "published");

const percentOf = (lesson: Lesson): number =>
  lesson.completed ? 100 : lesson.duration_sec ? Math.round((lesson.position_sec / lesson.duration_sec) * 100) : 0;

const counts = (lessons: readonly Lesson[]) => {
  const completed = lessons.filter((lesson) => lesson.completed).length;
  return {
    lessons_total: lessons.length,
    lessons_completed: completed,
    percent: lessons.length ? Math.round((completed / lessons.length) * 100) : 0,
    duration_sec_total: lessons.reduce((sum, lesson) => sum + (lesson.duration_sec ?? 0), 0),
  };
};

const posterOf = (lesson: Lesson, small: boolean) =>
  `${MEDIA_BASE}/${lesson.code}/r${lesson.revision}/${small ? "poster_320.webp" : "poster.jpg"}`;

const lessonItem = (s: State, lesson: Lesson) => ({
  id: lesson.id,
  code: lesson.code,
  track: trackOf(s, lesson),
  section_id: lesson.section,
  order: lesson.order,
  title: lesson.title,
  title_ru: lesson.title_ru,
  summary: lesson.summary,
  summary_ru: lesson.summary_ru,
  aspect: lesson.aspect,
  duration_sec: lesson.duration_sec,
  poster_url: posterOf(lesson, false),
  poster_small_url: posterOf(lesson, true),
  has_captions: false,
  is_new: !lesson.opened,
  is_updated: false,
  is_outdated: lesson.is_outdated,
  recorded_for: lesson.recorded_for || null,
  tags: lesson.tags,
  contexts: lesson.contexts,
  progress: { position_sec: lesson.position_sec, percent: percentOf(lesson), completed: lesson.completed },
});

const home = (ctx: MockContext) => {
  const s = current(ctx);
  const lessons = visible(s);
  const started = sortLessons(s, lessons).find((lesson) => lesson.position_sec > 0 && !lesson.completed);
  return {
    title: "Qo'llanma",
    title_ru: "Руководство",
    unseen_count: s.unseen,
    totals: counts(lessons),
    continue: started
      ? {
          lesson_id: started.id,
          code: started.code,
          title: started.title,
          title_ru: started.title_ru,
          position_sec: started.position_sec,
          duration_sec: started.duration_sec ?? 0,
          poster_small_url: posterOf(started, true),
          aspect: started.aspect,
        }
      : null,
    tracks: TRACKS.map((track) => {
      const trackLessons = lessons.filter((lesson) => trackOf(s, lesson) === track.key);
      return {
        ...track,
        is_own: track.key === "owner",
        partial: false,
        aspect: track.key === "courier" ? "9:16" : "16:9",
        ...counts(trackLessons),
        sections: s.sections
          .filter((section) => section.track === track.key)
          .sort((a, b) => a.order - b.order)
          .map((section) => {
            const inSection = trackLessons.filter((lesson) => lesson.section === section.id);
            return {
              id: section.id,
              title: section.title,
              title_ru: section.title_ru,
              order: section.order,
              ...counts(inSection),
              has_new: inSection.some((lesson) => !lesson.opened),
            };
          }),
      };
    }),
  };
};

const readList = (ctx: MockContext) => {
  const s = current(ctx);
  const track = ctx.searchParams.get("track");
  const section = Number(ctx.searchParams.get("section") ?? Number.NaN);
  const query = (ctx.searchParams.get("q") ?? "").trim().toLowerCase();
  const onlyUnfinished = ctx.searchParams.get("only") === "unfinished";
  const results = sortLessons(s, visible(s))
    .filter((lesson) => !track || trackOf(s, lesson) === track)
    .filter((lesson) => Number.isNaN(section) || lesson.section === section)
    .filter((lesson) => !onlyUnfinished || !lesson.completed)
    .filter(
      (lesson) =>
        !query ||
        [lesson.code, lesson.title, lesson.title_ru].some((value) => value.toLowerCase().includes(query)),
    )
    .map((lesson) => lessonItem(s, lesson));
  return { count: results.length, results };
};

const neighbour = (lesson: Lesson | undefined) =>
  lesson
    ? {
        id: lesson.id,
        code: lesson.code,
        title: lesson.title,
        title_ru: lesson.title_ru,
        duration_sec: lesson.duration_sec,
        poster_small_url: posterOf(lesson, true),
        hls_url: null,
      }
    : null;

const readDetail = (ctx: MockContext) => {
  const s = current(ctx);
  const lesson = visible(s).find((item) => item.id === Number(ctx.params.id));
  if (!lesson) return mockError(404, "not_found");
  const media = activeMedia(s, lesson);
  const siblings = sortLessons(s, visible(s)).filter((item) => item.section === lesson.section);
  const index = siblings.findIndex((item) => item.id === lesson.id);
  const section = sectionOf(s, lesson);
  const detail = {
    ...lessonItem(s, lesson),
    section: section
      ? {
          id: section.id,
          title: section.title,
          title_ru: section.title_ru,
          position: index + 1,
          lessons_total: siblings.length,
        }
      : null,
    prev: neighbour(siblings[index - 1]),
    next: neighbour(siblings[index + 1]),
    playback: media
      ? {
          media_id: media.id,
          revision: lesson.revision,
          duration_sec: lesson.duration_sec ?? 0,
          width: lesson.aspect === "9:16" ? 720 : 1280,
          height: lesson.aspect === "9:16" ? 1280 : 720,
          aspect: lesson.aspect,
          hls_url: `${MEDIA_BASE}/${lesson.code}/r${lesson.revision}/master.m3u8`,
          mp4_url: `${MEDIA_BASE}/${lesson.code}/r${lesson.revision}/fallback.mp4`,
          poster_url: posterOf(lesson, false),
          poster_small_url: posterOf(lesson, true),
          renditions: [],
          storyboard: null,
          captions: [],
          chapters: lesson.chapters,
          expires_at: null,
        }
      : null,
  };
  lesson.opened = true;
  return detail;
};

/* ---------- boshqaruv (egasi) ---------- */

const manageLesson = (s: State, lesson: Lesson) => ({
  ...lesson,
  track: trackOf(s, lesson),
  published_at: lesson.status === "published" ? "2026-12-01T09:00:00Z" : null,
  media: s.media.filter((media) => media.lesson_id === lesson.id),
});

const manageSection = (s: State, section: Section) => ({
  ...section,
  lessons_total: s.lessons.filter((lesson) => lesson.section === section.id).length,
});

const findLesson = (ctx: MockContext): Lesson | undefined =>
  current(ctx).lessons.find((lesson) => lesson.id === Number(ctx.params.id));

const applyLesson = (lesson: Lesson, body: Record<string, unknown>): void => {
  const strings = ["title", "title_ru", "summary", "summary_ru", "recorded_for"] as const;
  for (const key of strings) if (typeof body[key] === "string") lesson[key] = body[key];
  if (typeof body.section === "number") lesson.section = body.section;
  if (body.aspect === "9:16" || body.aspect === "16:9") lesson.aspect = body.aspect;
  if (typeof body.is_public === "boolean") lesson.is_public = body.is_public;
  if (typeof body.is_outdated === "boolean") lesson.is_outdated = body.is_outdated;
  if (Array.isArray(body.tags)) lesson.tags = body.tags.filter((item) => typeof item === "string");
  if (Array.isArray(body.contexts)) lesson.contexts = body.contexts.filter((item) => typeof item === "string");
  if (Array.isArray(body.chapters))
    lesson.chapters = body.chapters.map(record).map((item) => ({ t: Number(item.t) || 0, title: text(item.title) }));
  if ("min_build" in body) lesson.min_build = typeof body.min_build === "number" ? body.min_build : null;
  if ("max_build" in body) lesson.max_build = typeof body.max_build === "number" ? body.max_build : null;
  const requires = record(body.requires);
  if (Array.isArray(requires.permissions) || Array.isArray(requires.sections))
    lesson.requires = {
      permissions: Array.isArray(requires.permissions) ? requires.permissions.map(String) : [],
      sections: Array.isArray(requires.sections) ? requires.sections.map(String) : [],
    };
};

const createLesson = (ctx: MockContext) => {
  const s = current(ctx);
  const body = record(ctx.body);
  const code = text(body.code).trim().toUpperCase();
  if (!code || typeof body.section !== "number" || !text(body.title).trim())
    return mockResponse(400, {
      code: "validation_error",
      detail: "validation_error",
      fields: {
        ...(code ? {} : { code: ["required"] }),
        ...(typeof body.section === "number" ? {} : { section: ["required"] }),
        ...(text(body.title).trim() ? {} : { title: ["required"] }),
      },
    });
  if (s.lessons.some((lesson) => lesson.code === code)) return mockError(409, "code_exists");
  const lesson = lessonSeed(s.nextId++, code, body.section, 99, "", "", {
    status: "draft",
    duration_sec: null,
    chapters: [],
    summary: "",
    opened: true,
  });
  applyLesson(lesson, body);
  s.lessons.push(lesson);
  return mockResponse(201, manageLesson(s, lesson));
};

const bulk = (action: "publish" | "unpublish" | "archive") => (ctx: MockContext) => {
  const s = current(ctx);
  const done: number[] = [];
  const skipped: { id: number; code: string; lesson_code: string | null }[] = [];
  for (const id of ids(record(ctx.body).ids)) {
    const lesson = s.lessons.find((item) => item.id === id);
    if (!lesson) skipped.push({ id, code: "not_found", lesson_code: null });
    else if (action === "publish" && !activeMedia(s, lesson))
      skipped.push({ id, code: "lesson_not_ready", lesson_code: lesson.code });
    else {
      lesson.status = action === "publish" ? "published" : action === "unpublish" ? "draft" : "archived";
      done.push(id);
    }
  }
  return { done, skipped };
};

const attach = (s: State, lesson: Lesson, uploadId: string, now: Date) => {
  const upload = s.uploads.get(uploadId);
  if (upload?.status !== "complete") return mockError(409, "upload_incomplete");
  const media: Media = {
    id: s.nextId++,
    lesson_id: lesson.id,
    status: "processing",
    progress: 0,
    error_code: null,
    duration_sec: null,
    size_bytes: upload.size,
    is_active: false,
    created_at: now.toISOString(),
  };
  s.media.push(media);
  s.uploads.delete(uploadId);
  return mockResponse(202, { media });
};

/** Har o'qishda o'girish 25% oldinga — tayyor bo'lsa faol video almashadi. */
const advance = (s: State, media: Media): Media => {
  if (media.status !== "processing" && media.status !== "uploaded") return media;
  media.progress = Math.min(100, media.progress + 25);
  if (media.progress === 100) {
    media.status = "ready";
    media.duration_sec = 180;
    for (const other of s.media) if (other.lesson_id === media.lesson_id) other.is_active = other.id === media.id;
    const lesson = s.lessons.find((item) => item.id === media.lesson_id);
    if (lesson) lesson.duration_sec = 180;
  }
  return media;
};

const CONTENT_RANGE = /^bytes (\d+)-(\d+)\/(\d+)$/;

const putChunk = (ctx: MockContext) => {
  const upload = current(ctx).uploads.get(ctx.params.id ?? "");
  if (!upload) return mockError(410, "upload_expired");
  const range = CONTENT_RANGE.exec(text(record(ctx.body).content_range));
  const start = Number(range?.[1] ?? upload.received);
  const end = Number(range?.[2] ?? upload.size - 1);
  if (start < upload.received) return { received: upload.received };
  if (start !== upload.received)
    return mockResponse(409, { code: "upload_offset_mismatch", detail: "upload_offset_mismatch", received: upload.received });
  upload.received = Math.min(upload.size, end + 1);
  return { received: upload.received };
};

export const academyHandlers: readonly MockHandler[] = [
  // o'qish — `/api/academy/…`
  { method: "GET", path: "academy-api/", resolve: home },
  { method: "GET", path: "academy-api/lessons/", resolve: readList },
  { method: "GET", path: "academy-api/lessons/:id/", resolve: readDetail },
  {
    method: "POST",
    path: "academy-api/seen/",
    resolve: (ctx) => {
      current(ctx).unseen = 0;
      return { unseen_count: 0 };
    },
  },
  {
    method: "POST",
    path: "academy-api/lessons/:id/feedback/",
    resolve: (ctx) => {
      current(ctx).feedback += 1;
      return mockResponse(201, { ok: true });
    },
  },

  // boshqaruv — `/api/owner/academy/…`
  {
    method: "GET",
    path: "academy/sections/",
    resolve: (ctx) => {
      const s = current(ctx);
      return [...s.sections].sort((a, b) => a.order - b.order).map((section) => manageSection(s, section));
    },
  },
  {
    method: "POST",
    path: "academy/sections/",
    resolve: (ctx) => {
      const s = current(ctx);
      const body = record(ctx.body);
      if (!text(body.title).trim())
        return mockResponse(400, { code: "validation_error", detail: "validation_error", fields: { title: ["required"] } });
      const track = text(body.track, "owner");
      const section: Section = {
        id: s.nextId++,
        track,
        title: text(body.title),
        title_ru: text(body.title_ru),
        description: text(body.description),
        order: s.sections.filter((item) => item.track === track).length + 1,
      };
      s.sections.push(section);
      return mockResponse(201, manageSection(s, section));
    },
  },
  {
    method: "PATCH",
    path: "academy/sections/:id/",
    resolve: (ctx) => {
      const s = current(ctx);
      const section = s.sections.find((item) => item.id === Number(ctx.params.id));
      if (!section) return mockError(404, "not_found");
      const body = record(ctx.body);
      for (const key of ["title", "title_ru", "description"] as const)
        if (typeof body[key] === "string") section[key] = body[key];
      return manageSection(s, section);
    },
  },
  {
    method: "DELETE",
    path: "academy/sections/:id/",
    resolve: (ctx) => {
      const s = current(ctx);
      const id = Number(ctx.params.id);
      if (s.lessons.some((lesson) => lesson.section === id)) return mockError(409, "section_not_empty");
      s.sections = s.sections.filter((section) => section.id !== id);
      return DELETED;
    },
  },
  {
    method: "POST",
    path: "academy/sections/reorder/",
    resolve: (ctx) => {
      const s = current(ctx);
      ids(record(ctx.body).ids).forEach((id, index) => {
        const section = s.sections.find((item) => item.id === id);
        if (section) section.order = index + 1;
      });
      return { ok: true };
    },
  },
  {
    method: "GET",
    path: "academy/lessons/",
    resolve: (ctx) => {
      const s = current(ctx);
      const track = ctx.searchParams.get("track");
      const section = Number(ctx.searchParams.get("section") ?? Number.NaN);
      const status = ctx.searchParams.get("status");
      const query = (ctx.searchParams.get("q") ?? "").trim().toLowerCase();
      return sortLessons(s, s.lessons)
        .filter((lesson) => !track || trackOf(s, lesson) === track)
        .filter((lesson) => Number.isNaN(section) || lesson.section === section)
        .filter((lesson) => !status || lesson.status === status)
        .filter(
          (lesson) => !query || [lesson.code, lesson.title].some((value) => value.toLowerCase().includes(query)),
        )
        .map((lesson) => manageLesson(s, lesson));
    },
  },
  { method: "POST", path: "academy/lessons/", resolve: createLesson },
  {
    method: "GET",
    path: "academy/lessons/:id/",
    resolve: (ctx) => {
      const lesson = findLesson(ctx);
      return lesson ? manageLesson(current(ctx), lesson) : mockError(404, "not_found");
    },
  },
  {
    method: "PATCH",
    path: "academy/lessons/:id/",
    resolve: (ctx) => {
      const lesson = findLesson(ctx);
      if (!lesson) return mockError(404, "not_found");
      applyLesson(lesson, record(ctx.body));
      return manageLesson(current(ctx), lesson);
    },
  },
  {
    method: "DELETE",
    path: "academy/lessons/:id/",
    resolve: (ctx) => {
      const s = current(ctx);
      const lesson = findLesson(ctx);
      if (!lesson) return mockError(404, "not_found");
      if (lesson.status === "draft") {
        s.lessons = s.lessons.filter((item) => item.id !== lesson.id);
        s.media = s.media.filter((media) => media.lesson_id !== lesson.id);
        return DELETED;
      }
      lesson.status = "archived";
      return manageLesson(s, lesson);
    },
  },
  {
    method: "POST",
    path: "academy/lessons/reorder/",
    resolve: (ctx) => {
      const s = current(ctx);
      ids(record(ctx.body).ids).forEach((id, index) => {
        const lesson = s.lessons.find((item) => item.id === id);
        if (lesson) lesson.order = index + 1;
      });
      return { ok: true };
    },
  },
  { method: "POST", path: "academy/lessons/publish/", resolve: bulk("publish") },
  { method: "POST", path: "academy/lessons/unpublish/", resolve: bulk("unpublish") },
  { method: "POST", path: "academy/lessons/archive/", resolve: bulk("archive") },
  {
    method: "GET",
    path: "academy/lessons/:id/media/",
    resolve: (ctx) => {
      const s = current(ctx);
      return s.media.filter((media) => media.lesson_id === Number(ctx.params.id)).map((media) => advance(s, media));
    },
  },
  {
    method: "POST",
    path: "academy/lessons/:id/media/",
    resolve: (ctx) => {
      const lesson = findLesson(ctx);
      if (!lesson) return mockError(404, "not_found");
      return attach(current(ctx), lesson, text(record(ctx.body).upload_id), ctx.now);
    },
  },
  {
    method: "POST",
    path: "academy/media/by-code/",
    resolve: (ctx) => {
      const s = current(ctx);
      const body = record(ctx.body);
      const lesson = s.lessons.find((item) => item.code === text(body.code).toUpperCase());
      if (!lesson) return mockError(404, "not_found");
      const result = attach(s, lesson, text(body.upload_id), ctx.now);
      const json = record(result.json);
      return result.status === 202
        ? mockResponse(202, { lesson_id: lesson.id, lesson_code: lesson.code, media: json.media })
        : result;
    },
  },
  {
    method: "GET",
    path: "academy/media/:id/",
    resolve: (ctx) => {
      const s = current(ctx);
      const media = s.media.find((item) => item.id === Number(ctx.params.id));
      return media ? advance(s, media) : mockError(404, "not_found");
    },
  },
  {
    method: "POST",
    path: "academy/media/:id/retry/",
    resolve: (ctx) => {
      const media = current(ctx).media.find((item) => item.id === Number(ctx.params.id));
      if (!media) return mockError(404, "not_found");
      Object.assign(media, { status: "processing", progress: 0, error_code: null });
      return mockResponse(202, { media });
    },
  },
  {
    method: "DELETE",
    path: "academy/media/:id/",
    resolve: (ctx) => {
      const s = current(ctx);
      const media = s.media.find((item) => item.id === Number(ctx.params.id));
      if (!media) return mockError(404, "not_found");
      const lesson = s.lessons.find((item) => item.id === media.lesson_id);
      if (media.status === "processing") return mockError(409, "media_busy");
      if (media.is_active && lesson?.status !== "draft") return mockError(409, "media_active");
      s.media = s.media.filter((item) => item.id !== media.id);
      return DELETED;
    },
  },
  { method: "POST", path: "academy/lessons/:id/captions/", resolve: () => mockResponse(201, { ok: true }) },
  { method: "POST", path: "academy/lessons/:id/poster/", resolve: () => mockResponse(201, { ok: true }) },
  {
    method: "POST",
    path: "academy/import/",
    resolve: (ctx) => {
      const lessons = Array.isArray(record(ctx.body).lessons) ? (record(ctx.body).lessons as unknown[]) : [];
      const s = current(ctx);
      const codes = lessons.map((item) => text(record(item).code).toUpperCase()).filter(Boolean);
      const existing = codes.filter((code) => s.lessons.some((lesson) => lesson.code === code));
      return {
        sections: { created: 0, updated: 0, skipped: 0 },
        lessons: {
          created: codes.length - existing.length,
          updated: existing.length,
          skipped: lessons.length - codes.length > 0 ? [{ code: "—", reason: "code_missing" }] : [],
        },
      };
    },
  },
  {
    method: "GET",
    path: "academy/report/",
    resolve: (ctx) => {
      const s = current(ctx);
      const track = ctx.searchParams.get("track");
      return {
        lessons: sortLessons(s, visible(s))
          .filter((lesson) => !track || trackOf(s, lesson) === track)
          .map((lesson, index) => ({
            id: lesson.id,
            code: lesson.code,
            title: lesson.title,
            title_ru: lesson.title_ru,
            viewers: 12 - index,
            completed: 8 - index,
            avg_watched_percent: 74 - index * 3,
            helpful_yes: 5,
            helpful_no: index % 2,
          })),
      };
    },
  },
  {
    method: "GET",
    path: "academy/storage/",
    resolve: (ctx) => {
      const s = current(ctx);
      return {
        used_bytes: 336_000_000,
        sources_bytes: 0,
        lessons_with_media: new Set(s.media.filter((media) => media.status === "ready").map((m) => m.lesson_id)).size,
        media_processing: s.media.filter((media) => media.status === "processing").length,
        free_bytes_on_disk: 52_000_000_000,
        min_free_gb: 5,
        accepting_uploads: true,
        estimate_bytes_per_minute: 16_000_000,
        storage_backend: "local",
      };
    },
  },
  {
    method: "POST",
    path: "academy/uploads/",
    resolve: (ctx) => {
      const body = record(ctx.body);
      const size = Number(body.size) || 0;
      if (size > 500 * 1024 * 1024) return mockResponse(413, { code: "file_too_large", detail: "file_too_large" });
      const id = `up-${current(ctx).nextId++}`;
      current(ctx).uploads.set(id, { id, filename: text(body.filename), size, received: 0, status: "open" });
      return mockResponse(201, { upload_id: id, chunk_size: 8 * 1024 * 1024, received: 0, expires_at: null });
    },
  },
  {
    method: "GET",
    path: "academy/uploads/:id/",
    resolve: (ctx) => {
      const upload = current(ctx).uploads.get(ctx.params.id ?? "");
      return upload ? { received: upload.received, size: upload.size, status: upload.status } : mockError(404, "not_found");
    },
  },
  { method: "PUT", path: "academy/uploads/:id/", resolve: putChunk },
  {
    method: "POST",
    path: "academy/uploads/:id/complete/",
    resolve: (ctx) => {
      const upload = current(ctx).uploads.get(ctx.params.id ?? "");
      if (!upload) return mockError(410, "upload_expired");
      if (upload.received < upload.size)
        return mockResponse(409, { code: "upload_incomplete", detail: "upload_incomplete", received: upload.received });
      upload.status = "complete";
      return { upload_id: upload.id, status: "complete" };
    },
  },
  {
    method: "DELETE",
    path: "academy/uploads/:id/",
    resolve: (ctx) => {
      current(ctx).uploads.delete(ctx.params.id ?? "");
      return DELETED;
    },
  },
];
