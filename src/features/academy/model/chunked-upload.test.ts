import { describe, expect, it, vi } from "vitest";

import { AppError } from "@/shared/lib/app-error";

import {
  isTransient,
  receivedOf,
  uploadInChunks,
  UploadFailedError,
  UploadInterruptedError,
  type UploadTransport,
} from "./chunked-upload";

const SIZE = 25;
const CHUNK = 10;

const blob = (size = SIZE) => new Blob([new Uint8Array(size)], { type: "video/mp4" });

/** Server o'rnida: qabul qilingan baytlarni sanaydi; `fail` — bir martalik xatolar navbati. */
const fakeServer = () => {
  let received = 0;
  let created = 0;
  const putFailures: AppError[] = [];
  const completeFailures: AppError[] = [];
  const calls: { start: number; size: number; total: number }[] = [];

  const transport: UploadTransport = {
    create: vi.fn(async () => {
      created += 1;
      received = 0;
      return { uploadId: `u${created}`, chunkSize: CHUNK, received: 0 };
    }),
    status: vi.fn(async () => ({ received, size: SIZE, status: "uploading" })),
    putChunk: vi.fn(async (_id: string, chunk: Blob, start: number, total: number) => {
      calls.push({ start, size: chunk.size, total });
      const failure = putFailures.shift();
      if (failure) throw failure;
      received = start + chunk.size;
      return { received };
    }),
    complete: vi.fn(async () => {
      const failure = completeFailures.shift();
      if (failure) throw failure;
    }),
  };

  return {
    transport,
    calls,
    putFailures,
    completeFailures,
    setReceived: (value: number) => (received = value),
    created: () => created,
  };
};

const noWait = async () => {};

describe("uploadInChunks", () => {
  it("bo'laklab yuklaydi, har bo'lakda Content-Range ma'lumoti to'g'ri", async () => {
    const server = fakeServer();
    const progress: number[] = [];
    const id = await uploadInChunks({
      file: blob(),
      filename: "KUR-01-01.mp4",
      transport: server.transport,
      onProgress: (event) => progress.push(event.received),
      wait: noWait,
    });
    expect(id).toBe("u1");
    expect(server.calls).toEqual([
      { start: 0, size: 10, total: SIZE },
      { start: 10, size: 10, total: SIZE },
      { start: 20, size: 5, total: SIZE },
    ]);
    expect(progress).toEqual([0, 10, 20, 25]);
    expect(server.transport.complete).toHaveBeenCalledWith("u1");
  });

  it("uzilgan yuklash serverdagi `received` dan davom etadi", async () => {
    const server = fakeServer();
    server.setReceived(20);
    const id = await uploadInChunks({
      file: blob(),
      filename: "a.mp4",
      transport: server.transport,
      resume: { uploadId: "u-old", chunkSize: CHUNK },
      wait: noWait,
    });
    expect(id).toBe("u-old");
    expect(server.transport.create).not.toHaveBeenCalled();
    expect(server.calls).toEqual([{ start: 20, size: 5, total: SIZE }]);
  });

  it("offset mos kelmasa — server aytgan joydan davom", async () => {
    const server = fakeServer();
    server.putFailures.push(
      new AppError("unknown", undefined, "upload_offset_mismatch", { received: 0 }, { received: 0 }),
    );
    await uploadInChunks({ file: blob(), filename: "a.mp4", transport: server.transport, wait: noWait });
    expect(server.calls.map((call) => call.start)).toEqual([0, 0, 10, 20]);
  });

  it("muddati o'tgan yuklash boshidan", async () => {
    const server = fakeServer();
    server.putFailures.push(new AppError("unknown", undefined, "upload_expired"));
    const id = await uploadInChunks({ file: blob(), filename: "a.mp4", transport: server.transport, wait: noWait });
    expect(server.created()).toBe(2);
    expect(id).toBe("u2");
  });

  it("nazorat yig'indisi mos kelmasa — boshidan", async () => {
    const server = fakeServer();
    server.completeFailures.push(new AppError("validation", undefined, "upload_checksum_mismatch"));
    const id = await uploadInChunks({ file: blob(), filename: "a.mp4", transport: server.transport, wait: noWait });
    expect(id).toBe("u2");
  });

  it("fayl katta yoki disk to'lgan — qayta urinmaydi", async () => {
    const server = fakeServer();
    server.putFailures.push(new AppError("unknown", undefined, "file_too_large"));
    await expect(
      uploadInChunks({ file: blob(), filename: "a.mp4", transport: server.transport, wait: noWait }),
    ).rejects.toBeInstanceOf(UploadFailedError);
    expect(server.transport.putChunk).toHaveBeenCalledTimes(1);
  });

  it("vaqtinchalik xatoda qayta urinadi, tugasa — davom ettiriladigan uzilish", async () => {
    const server = fakeServer();
    const wait = vi.fn(noWait);
    // birinchi bo'lak o'tadi, ikkinchisi doim internet xatosi
    server.transport.putChunk = vi.fn(async (_id: string, chunk: Blob, start: number) => {
      if (start === 0) {
        server.setReceived(chunk.size);
        return { received: chunk.size };
      }
      throw new AppError("offline");
    });
    const error = await uploadInChunks({
      file: blob(),
      filename: "a.mp4",
      transport: server.transport,
      retryDelaysMs: [1, 2],
      wait,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(UploadInterruptedError);
    expect(error).toMatchObject({ uploadId: "u1", received: 10, chunkSize: CHUNK });
    expect(wait).toHaveBeenCalledTimes(2);
  });

  it("bekor qilinsa — AbortError", async () => {
    const server = fakeServer();
    const controller = new AbortController();
    controller.abort();
    await expect(
      uploadInChunks({
        file: blob(),
        filename: "a.mp4",
        transport: server.transport,
        signal: controller.signal,
        wait: noWait,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("xato turlari", () => {
  it("vaqtinchalik va qat'iy xatolar", () => {
    expect(isTransient(new AppError("offline"))).toBe(true);
    expect(isTransient(new AppError("server"))).toBe(true);
    expect(isTransient(new AppError("unauthorized", undefined, "upload_retry"))).toBe(true);
    expect(isTransient(new AppError("server", undefined, "disk_full"))).toBe(false);
    expect(isTransient(new AppError("validation"))).toBe(false);
  });

  it("`received` tanadan yoki `fields` dan", () => {
    expect(receivedOf(new AppError("unknown", undefined, "x", { received: 30 }))).toBe(30);
    expect(receivedOf(new AppError("unknown", undefined, "x", {}, { received: 12 }))).toBe(12);
    expect(receivedOf(new AppError("unknown"))).toBeNull();
  });
});
