import { parseJson } from "@/shared/lib/envelope";
import { apiGet, apiPutBytes, apiSend, apiSendForm } from "@/shared/lib/http";

import type { UploadTransport } from "../model/chunked-upload";
import {
  attachedMediaSchema,
  bulkResultSchema,
  chunkResultSchema,
  importResultSchema,
  manageLessonListSchema,
  manageLessonSchema,
  manageSectionListSchema,
  manageSectionSchema,
  mediaListSchema,
  mediaSchema,
  reportSchema,
  storageSchema,
  uploadCreatedSchema,
  uploadStatusSchema,
  type AcademyReport,
  type AcademyStorage,
  type BulkAction,
  type BulkResult,
  type ImportResult,
  type LessonPayload,
  type ManageLesson,
  type ManageSection,
  type Media,
  type MediaChange,
  type SectionPayload,
} from "../model/manage.schema";

/** «Qo'llanma» boshqaruvi — `/api/owner/academy/…` (hujjat 194 §7), faqat egasi. */

const BASE = "academy/";

/** Bo'lak 8 MB: sekin internetda ham sig'sin — BFF oqimli yo'li ham shuncha kutadi. */
export const CHUNK_TIMEOUT_MS = 120_000;
/** Muqova (10 MB gacha), subtitr va butun ro'yxatni kiritish. */
const FILE_TIMEOUT_MS = 60_000;

export const loadSections = async (): Promise<ManageSection[]> =>
  parseJson(manageSectionListSchema, await apiGet(`${BASE}sections/`));

export const createSection = async (body: SectionPayload): Promise<ManageSection> =>
  parseJson(manageSectionSchema, await apiSend("post", `${BASE}sections/`, body));

export const updateSection = async ({ id, body }: { id: number; body: Partial<SectionPayload> }) =>
  parseJson(manageSectionSchema, await apiSend("patch", `${BASE}sections/${id}/`, body));

export const deleteSection = async (id: number): Promise<void> => {
  await apiSend("delete", `${BASE}sections/${id}/`);
};

export const reorderSections = async (ids: readonly number[]): Promise<void> => {
  await apiSend("post", `${BASE}sections/reorder/`, { ids });
};

export type ManageLessonsParams = { track?: string; section?: number; status?: string; q?: string };

export const loadLessons = async (params: ManageLessonsParams): Promise<ManageLesson[]> =>
  parseJson(manageLessonListSchema, await apiGet(`${BASE}lessons/`, params));

export const loadLesson = async (id: number): Promise<ManageLesson> =>
  parseJson(manageLessonSchema, await apiGet(`${BASE}lessons/${id}/`));

export const createLesson = async (body: LessonPayload): Promise<ManageLesson> =>
  parseJson(manageLessonSchema, await apiSend("post", `${BASE}lessons/`, body));

export const updateLesson = async ({ id, body }: { id: number; body: Partial<LessonPayload> }) =>
  parseJson(manageLessonSchema, await apiSend("patch", `${BASE}lessons/${id}/`, body));

/** Qoralama o'chadi (fayllari bilan); chop etilgan yoki arxiv — arxivlanadi (194 §7). */
export const deleteLesson = async (id: number): Promise<void> => {
  await apiSend("delete", `${BASE}lessons/${id}/`);
};

export const reorderLessons = async ({ section, ids }: { section: number; ids: readonly number[] }) => {
  await apiSend("post", `${BASE}lessons/reorder/`, { section, ids });
};

export const bulkLessons = async ({ action, ids }: { action: BulkAction; ids: readonly number[] }): Promise<BulkResult> =>
  parseJson(bulkResultSchema, await apiSend("post", `${BASE}lessons/${action}/`, { ids }));

export const loadLessonMedia = async (lessonId: number): Promise<Media[]> =>
  parseJson(mediaListSchema, await apiGet(`${BASE}lessons/${lessonId}/media/`));

export const loadMedia = async (mediaId: number): Promise<Media> =>
  parseJson(mediaSchema, await apiGet(`${BASE}media/${mediaId}/`));

/** Yuklangan faylni darsga biriktiradi → `202 {media}`, o'girish navbatga qo'yiladi. */
export const attachMedia = async ({
  lessonId,
  uploadId,
  change,
}: {
  lessonId: number;
  uploadId: string;
  change: MediaChange;
}): Promise<Media> =>
  parseJson(
    attachedMediaSchema,
    await apiSend("post", `${BASE}lessons/${lessonId}/media/`, { upload_id: uploadId, change }),
  );

/** Kod bo'yicha biriktirish (`KUR-02-03_uz.mp4`) — ko'p fayl yuklashda. */
export const attachMediaByCode = async ({
  code,
  uploadId,
  change,
}: {
  code: string;
  uploadId: string;
  change: MediaChange;
}): Promise<Media> =>
  parseJson(
    attachedMediaSchema,
    await apiSend("post", `${BASE}media/by-code/`, { upload_id: uploadId, code, change }),
  );

export const retryMedia = async (mediaId: number): Promise<void> => {
  await apiSend("post", `${BASE}media/${mediaId}/retry/`);
};

export const deleteMedia = async (mediaId: number): Promise<void> => {
  await apiSend("delete", `${BASE}media/${mediaId}/`);
};

const sendFile = async (path: string, file: File): Promise<void> => {
  const form = new FormData();
  form.append("file", file);
  await apiSendForm(path, form, { timeoutMs: FILE_TIMEOUT_MS });
};

/** O'zbekcha subtitr (`.vtt`, ≤ 1 MB). */
export const uploadCaptions = ({ lessonId, file }: { lessonId: number; file: File }) =>
  sendFile(`${BASE}lessons/${lessonId}/captions/`, file);

/** Muqova (jpg/png, ≤ 10 MB). */
export const uploadPoster = ({ lessonId, file }: { lessonId: number; file: File }) =>
  sendFile(`${BASE}lessons/${lessonId}/poster/`, file);

/** Ssenariylardan tayyorlangan ro'yxat — hamma bo'lim va dars qoralama bo'lib (183 B.5). */
export const importManifest = async (manifest: unknown): Promise<ImportResult> =>
  parseJson(
    importResultSchema,
    await apiSend("post", `${BASE}import/`, manifest, { timeoutMs: FILE_TIMEOUT_MS }),
  );

export type ReportParams = { track?: string; from?: string; to?: string };

export const loadReport = async (params: ReportParams): Promise<AcademyReport> =>
  parseJson(reportSchema, await apiGet(`${BASE}report/`, params));

export const loadStorage = async (): Promise<AcademyStorage> =>
  parseJson(storageSchema, await apiGet(`${BASE}storage/`));

/**
 * Bo'lakli yuklashning tarmoq qatlami. Yo'llar `/api/owner/academy/uploads/…` — panelda bular
 * alohida oqimli BFF yo'lidan o'tadi (`src/app/api/owner/academy/uploads`).
 */
export const uploadTransport: UploadTransport = {
  create: async ({ filename, size, contentType }) => {
    const created = parseJson(
      uploadCreatedSchema,
      await apiSend("post", `${BASE}uploads/`, { filename, size, content_type: contentType }),
    );
    return { uploadId: created.uploadId, chunkSize: created.chunkSize, received: created.received };
  },
  status: async (uploadId) =>
    parseJson(uploadStatusSchema, await apiGet(`${BASE}uploads/${encodeURIComponent(uploadId)}/`)),
  putChunk: async (uploadId, chunk, start, total) =>
    parseJson(
      chunkResultSchema,
      await apiPutBytes(
        `${BASE}uploads/${encodeURIComponent(uploadId)}/`,
        chunk,
        { "content-range": `bytes ${start}-${start + chunk.size - 1}/${total}` },
        CHUNK_TIMEOUT_MS,
      ),
    ),
  complete: async (uploadId) => {
    await apiSend("post", `${BASE}uploads/${encodeURIComponent(uploadId)}/complete/`, undefined, {
      timeoutMs: CHUNK_TIMEOUT_MS,
    });
  },
};

/** Biriktirilmagan yuklashni bekor qilish (`204`); server baribir 24 soatda o'chiradi. */
export const cancelUpload = async (uploadId: string): Promise<void> => {
  await apiSend("delete", `${BASE}uploads/${encodeURIComponent(uploadId)}/`);
};
