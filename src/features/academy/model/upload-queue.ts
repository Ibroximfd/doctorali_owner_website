import type { MediaChange } from "./manage.schema";
import type { ApiErrorKey } from "./academy.rules";

/**
 * Video yuklash navbati (hujjat 194 §7, §7.1) — toza holat mashinasi. Bir vaqtda ko'pi bilan
 * `UPLOAD_CONCURRENCY` ta fayl yuklanadi; uzilgani o'z joyidan davom etadi. Biriktirilgandan
 * keyingi o'girish holati (foiz, tayyor, xato) bu yerda saqlanmaydi — u serverdan o'qiladi.
 */

/** 194 §7: bir vaqtda 2 ta — server diski va operator interneti uchun. */
export const UPLOAD_CONCURRENCY = 2;

export type UploadItemStatus =
  /** navbatda */
  | "waiting"
  | "uploading"
  /** fayl yuklandi, darsga biriktirilmoqda */
  | "attaching"
  /** biriktirildi — keyingi holat serverdan (`media`) */
  | "attached"
  /** uzildi — `uploadId` va `received` dan davom ettiriladi */
  | "interrupted"
  | "failed"
  | "cancelled"
  /** fayl nomidan dars kodi chiqmadi (ko'p fayl yuklash) */
  | "unmatched";

export type UploadTarget =
  /** bitta darsga (`lessons/{id}/media/`) */
  | { kind: "lesson"; lessonId: number }
  /** kod bo'yicha (`media/by-code/`) */
  | { kind: "code"; code: string };

export type UploadItem = {
  id: string;
  file: File;
  target: UploadTarget | null;
  change: MediaChange;
  status: UploadItemStatus;
  /** serverga yetib borgan baytlar (server javobidan) */
  received: number;
  uploadId: string | null;
  chunkSize: number | null;
  mediaId: number | null;
  error: ApiErrorKey | null;
};

export type QueueAction =
  | { type: "add"; items: readonly UploadItem[] }
  | { type: "start"; id: string }
  | { type: "progress"; id: string; uploadId: string; received: number; chunkSize: number }
  | { type: "attaching"; id: string; uploadId: string }
  | { type: "attached"; id: string; mediaId: number }
  | { type: "interrupted"; id: string; uploadId: string; received: number; chunkSize: number; error: ApiErrorKey }
  | { type: "failed"; id: string; error: ApiErrorKey }
  /** uzilgan yoki xato bo'lganini qayta navbatga (uzilgani — o'sha joydan) */
  | { type: "resume"; id: string }
  | { type: "cancel"; id: string }
  | { type: "remove"; id: string }
  /** yakunlanganlarni ro'yxatdan olib tashlash */
  | { type: "clearFinished" };

const ACTIVE: readonly UploadItemStatus[] = ["uploading", "attaching"];
const FINISHED: readonly UploadItemStatus[] = ["attached", "cancelled", "unmatched"];

export const isActive = (item: UploadItem): boolean => ACTIVE.includes(item.status);

/** Sahifadan chiqishda ogohlantirish kerak: yuklanayotgan yoki navbatdagi fayl bor. */
export const hasPendingUploads = (items: readonly UploadItem[]): boolean =>
  items.some((item) => isActive(item) || item.status === "waiting");

/** Navbatdan boshlanadiganlari: bo'sh o'rin soni qadar, qo'shilgan tartibda. */
export const nextToStart = (items: readonly UploadItem[], concurrency = UPLOAD_CONCURRENCY): UploadItem[] => {
  const free = concurrency - items.filter(isActive).length;
  return free > 0 ? items.filter((item) => item.status === "waiting").slice(0, free) : [];
};

const item = (items: readonly UploadItem[], id: string): UploadItem | undefined =>
  items.find((entry) => entry.id === id);

const patch = (items: readonly UploadItem[], id: string, change: Partial<UploadItem>): UploadItem[] =>
  items.map((item) => (item.id === id ? { ...item, ...change } : item));

export const uploadQueueReducer = (items: readonly UploadItem[], action: QueueAction): UploadItem[] => {
  switch (action.type) {
    case "add":
      return [...items, ...action.items];
    case "start":
      return patch(items, action.id, { status: "uploading", error: null });
    case "progress":
      return patch(items, action.id, {
        uploadId: action.uploadId,
        received: action.received,
        chunkSize: action.chunkSize,
      });
    case "attaching":
      return patch(items, action.id, { status: "attaching", uploadId: action.uploadId, received: item(items, action.id)?.file.size ?? 0 });
    case "attached":
      return patch(items, action.id, { status: "attached", mediaId: action.mediaId });
    case "interrupted":
      return patch(items, action.id, {
        status: "interrupted",
        uploadId: action.uploadId,
        received: action.received,
        chunkSize: action.chunkSize,
        error: action.error,
      });
    case "failed":
      // xato — keyingi urinish boshidan (yuklash serverda yaroqsiz bo'lishi mumkin)
      return patch(items, action.id, { status: "failed", error: action.error, uploadId: null, received: 0 });
    case "resume":
      return items.map((item) =>
        item.id === action.id && (item.status === "interrupted" || item.status === "failed") && item.target
          ? { ...item, status: "waiting", error: null }
          : item,
      );
    case "cancel":
      return patch(items, action.id, { status: "cancelled" });
    case "remove":
      return items.filter((item) => item.id !== action.id);
    case "clearFinished":
      return items.filter((item) => !FINISHED.includes(item.status));
  }
};

/** Yuklash ulushi 0–100 (ko'rsatish uchun; server `received` iga ko'ra). */
export const uploadPercent = (item: Pick<UploadItem, "received" | "file">): number =>
  item.file.size > 0 ? Math.min(100, Math.floor((item.received / item.file.size) * 100)) : 0;
