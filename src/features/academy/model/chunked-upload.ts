import { toAppError, type AppError } from "@/shared/lib/app-error";

/**
 * Video bo'laklab yuklanadi (hujjat 194 §7.1): `POST uploads/` → `PUT uploads/{id}/` (bo'lak,
 * `Content-Range`) … → `POST uploads/{id}/complete/`. Uzilsa — `GET uploads/{id}/` dagi `received`
 * dan davom etadi. Tarmoq qatlami (`transport`) tashqaridan beriladi: mantiq toza va testlanadi.
 */

/** Server bermasa (davom ettirishda `create` javobi yo'q) — 8 MB (194 §7.1). */
export const DEFAULT_CHUNK_SIZE = 8 * 1024 * 1024;

/** Vaqtinchalik xatoda qayta urinish oralig'i — o'sib boradi. */
export const RETRY_DELAYS_MS: readonly number[] = [1_000, 3_000, 8_000];

/** Muddat o'tgan yoki nazorat yig'indisi mos kelmagan yuklash boshidan — eng ko'pi shuncha marta. */
const MAX_RESTARTS = 2;

export type UploadSession = { uploadId: string; chunkSize: number; received: number };

export type UploadTransport = {
  create: (file: { filename: string; size: number; contentType: string }) => Promise<UploadSession>;
  status: (uploadId: string) => Promise<{ received: number; size: number; status: string }>;
  /** `start` — bo'lakning boshlanish bayti, `total` — fayl hajmi (`Content-Range: bytes a-b/total`). */
  putChunk: (uploadId: string, chunk: Blob, start: number, total: number) => Promise<{ received: number }>;
  complete: (uploadId: string) => Promise<void>;
};

export type UploadProgress = { uploadId: string; received: number; size: number; chunkSize: number };

/** Yuklash uzildi (internet, server) — `uploadId` va `received` bilan keyin davom ettiriladi. */
export class UploadInterruptedError extends Error {
  constructor(
    readonly uploadId: string,
    readonly received: number,
    readonly chunkSize: number,
    readonly reason: AppError,
  ) {
    super("upload_interrupted");
    this.name = "UploadInterruptedError";
  }
}

/** Qayta urinib bo'lmaydigan xato: fayl katta, disk to'lgan, ruxsat yo'q va h.k. */
export class UploadFailedError extends Error {
  constructor(readonly reason: AppError) {
    super(reason.code ?? reason.kind);
    this.name = "UploadFailedError";
  }
}

/** Server rad etgan, qayta urinish foydasiz holatlar (194 §9). */
const FATAL_CODES = new Set([
  "file_too_large",
  "disk_full",
  "permission_denied",
  "validation_error",
  "not_found",
]);

/** Vaqtinchalik xato: internet, server, tezlik chegarasi; BFF ning `upload_retry` (token yangilandi). */
export const isTransient = (error: AppError): boolean => {
  if (error.code && FATAL_CODES.has(error.code)) return false;
  if (error.code === "upload_retry") return true;
  return error.kind === "offline" || error.kind === "server" || error.kind === "rate-limited";
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** `409 upload_offset_mismatch {received}` — `received` tanada yoki `fields` ichida. */
export const receivedOf = (error: AppError): number | null => {
  const fromFields = error.fields.received;
  const fromBody = isRecord(error.body) ? error.body.received : undefined;
  const value = typeof fromFields === "number" ? fromFields : fromBody;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

const abortError = (): DOMException => new DOMException("upload_aborted", "AbortError");

export type UploadOptions = {
  file: Blob;
  filename: string;
  transport: UploadTransport;
  /** Uzilgan yuklashni davom ettirish (oldingi `UploadInterruptedError`). */
  resume?: { uploadId: string; chunkSize: number } | null;
  onProgress?: (progress: UploadProgress) => void;
  signal?: AbortSignal;
  retryDelaysMs?: readonly number[];
  /** Testlarda kutishsiz. */
  wait?: (ms: number) => Promise<void>;
};

const defaultWait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Faylni to'liq yuklaydi va `uploadId` ni qaytaradi (`complete/` o'tgan). */
export const uploadInChunks = async ({
  file,
  filename,
  transport,
  resume = null,
  onProgress,
  signal,
  retryDelaysMs = RETRY_DELAYS_MS,
  wait = defaultWait,
}: UploadOptions): Promise<string> => {
  const size = file.size;
  let session: UploadSession = { uploadId: "", chunkSize: DEFAULT_CHUNK_SIZE, received: 0 };
  let restarts = 0;

  const guard = () => {
    if (signal?.aborted) throw abortError();
  };

  /** Vaqtinchalik xatoda kutib, qayta urinadi; tugasa — oxirgi xatoni otadi. */
  const withRetry = async <Result>(step: () => Promise<Result>): Promise<Result> => {
    for (let attempt = 0; ; attempt += 1) {
      guard();
      try {
        return await step();
      } catch (raw) {
        const error = toAppError(raw);
        const delay = retryDelaysMs[attempt];
        if (!isTransient(error) || delay === undefined) throw error;
        await wait(delay);
      }
    }
  };

  /** Xatoni chaqiruvchiga: vaqtinchalik bo'lsa — davom ettirsa bo'ladigan uzilish. */
  const surface = (error: AppError): Error =>
    isTransient(error) && session.uploadId !== ""
      ? new UploadInterruptedError(session.uploadId, session.received, session.chunkSize, error)
      : new UploadFailedError(error);

  const report = () =>
    onProgress?.({ uploadId: session.uploadId, received: session.received, size, chunkSize: session.chunkSize });

  const start = async () => {
    const created = await withRetry(() =>
      transport.create({ filename, size, contentType: file.type || "application/octet-stream" }),
    );
    session = { ...created, chunkSize: created.chunkSize > 0 ? created.chunkSize : DEFAULT_CHUNK_SIZE };
    report();
  };

  const restart = async (error: AppError) => {
    restarts += 1;
    if (restarts > MAX_RESTARTS) throw new UploadFailedError(error);
    session = { uploadId: "", chunkSize: session.chunkSize, received: 0 };
    try {
      await start();
    } catch (raw) {
      if (raw instanceof DOMException && raw.name === "AbortError") throw raw;
      throw surface(toAppError(raw));
    }
  };

  try {
    if (resume) {
      const status = await withRetry(() => transport.status(resume.uploadId));
      session = { uploadId: resume.uploadId, chunkSize: resume.chunkSize, received: status.received };
      report();
    } else {
      await start();
    }
  } catch (raw) {
    if (raw instanceof UploadFailedError || (raw instanceof DOMException && raw.name === "AbortError"))
      throw raw;
    const error = toAppError(raw);
    // davom ettiriladigan yuklash serverda yo'q (muddati o'tgan) — boshidan
    if (resume && (error.code === "upload_expired" || error.kind === "not-found")) await restart(error);
    else throw surface(error);
  }

  for (;;) {
    while (session.received < size) {
      guard();
      const from = session.received;
      const to = Math.min(from + session.chunkSize, size);
      try {
        const result = await withRetry(() =>
          transport.putChunk(session.uploadId, file.slice(from, to), from, size),
        );
        session = { ...session, received: result.received };
        report();
      } catch (raw) {
        if (raw instanceof DOMException && raw.name === "AbortError") throw raw;
        const error = toAppError(raw);
        if (error.code === "upload_offset_mismatch") {
          // server boshqa joyda turibdi — o'sha joydan davom (takror bo'lak xato emas)
          session = { ...session, received: receivedOf(error) ?? (await transport.status(session.uploadId)).received };
          report();
          continue;
        }
        if (error.code === "upload_expired") {
          await restart(error);
          continue;
        }
        throw surface(error);
      }
    }

    try {
      await withRetry(() => transport.complete(session.uploadId));
      return session.uploadId;
    } catch (raw) {
      if (raw instanceof DOMException && raw.name === "AbortError") throw raw;
      const error = toAppError(raw);
      if (error.code === "upload_incomplete") {
        session = { ...session, received: receivedOf(error) ?? (await transport.status(session.uploadId)).received };
        report();
        continue;
      }
      // fayl serverda buzilgan yoki yo'qolgan — boshidan (194 §7.1, 4-qadam)
      if (error.code === "upload_checksum_mismatch" || error.code === "upload_expired") {
        await restart(error);
        continue;
      }
      throw surface(error);
    }
  }
};
