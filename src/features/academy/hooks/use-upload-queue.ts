"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";

import { toAppError } from "@/shared/lib/app-error";

import { attachMedia, attachMediaByCode, cancelUpload, uploadTransport } from "../api/manage.api";
import { apiErrorKey, lessonCodeFromFileName } from "../model/academy.rules";
import { UploadFailedError, UploadInterruptedError, uploadInChunks } from "../model/chunked-upload";
import type { MediaChange } from "../model/manage.schema";
import {
  hasPendingUploads,
  nextToStart,
  uploadQueueReducer,
  type UploadItem,
  type UploadTarget,
} from "../model/upload-queue";
import { useInvalidateManage } from "./use-manage";

const newId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const itemOf = (file: File, target: UploadTarget | null, change: MediaChange): UploadItem => ({
  id: newId(),
  file,
  target,
  change,
  status: target ? "waiting" : "unmatched",
  received: 0,
  uploadId: null,
  chunkSize: null,
  mediaId: null,
  error: null,
});

const isAbort = (error: unknown): boolean => error instanceof DOMException && error.name === "AbortError";

/**
 * Video yuklash navbati: bir vaqtda 2 ta, uzilsa o'z joyidan davom etadi (internet qaytganda
 * o'zi), yuklangach darsga biriktiriladi. Navbatda fayl bo'lsa sahifadan chiqishda ogohlantiradi.
 */
export const useUploadQueue = () => {
  const [items, dispatch] = useReducer(uploadQueueReducer, []);
  const controllers = useRef(new Map<string, AbortController>());
  const invalidate = useInvalidateManage();

  const run = useCallback(
    async (item: UploadItem) => {
      const target = item.target;
      if (!target) return;
      const controller = new AbortController();
      controllers.current.set(item.id, controller);
      dispatch({ type: "start", id: item.id });
      let uploadId = item.uploadId;
      try {
        uploadId = await uploadInChunks({
          file: item.file,
          filename: item.file.name,
          transport: uploadTransport,
          resume: item.uploadId && item.chunkSize ? { uploadId: item.uploadId, chunkSize: item.chunkSize } : null,
          signal: controller.signal,
          onProgress: (progress) => {
            uploadId = progress.uploadId;
            dispatch({ type: "progress", id: item.id, ...progress });
          },
        });
        dispatch({ type: "attaching", id: item.id, uploadId });
        const media =
          target.kind === "lesson"
            ? await attachMedia({ lessonId: target.lessonId, uploadId, change: item.change })
            : await attachMediaByCode({ code: target.code, uploadId, change: item.change });
        dispatch({ type: "attached", id: item.id, mediaId: media.id });
        void invalidate();
      } catch (error) {
        if (isAbort(error)) return;
        if (error instanceof UploadInterruptedError)
          dispatch({
            type: "interrupted",
            id: item.id,
            uploadId: error.uploadId,
            received: error.received,
            chunkSize: error.chunkSize,
            error: apiErrorKey(error.reason),
          });
        else
          dispatch({
            type: "failed",
            id: item.id,
            error: apiErrorKey(error instanceof UploadFailedError ? error.reason : toAppError(error)),
          });
      } finally {
        controllers.current.delete(item.id);
      }
    },
    [invalidate],
  );

  // bo'sh o'rin bo'lsa navbatdagini boshlaymiz
  useEffect(() => {
    for (const item of nextToStart(items)) void run(item);
  }, [items, run]);

  // internet qaytdi — uzilganlar o'z joyidan davom etadi
  useEffect(() => {
    const onOnline = () => {
      for (const item of items) if (item.status === "interrupted") dispatch({ type: "resume", id: item.id });
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [items]);

  const pending = hasPendingUploads(items);
  useEffect(() => {
    if (!pending) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [pending]);

  // ekrandan chiqildi — ketayotgan yuklashlar to'xtatiladi (server 24 soatda o'zi tozalaydi)
  useEffect(() => {
    const active = controllers.current;
    return () => {
      for (const controller of active.values()) controller.abort();
    };
  }, []);

  /** Bitta darsga (dars oynasidan). */
  const addForLesson = useCallback((file: File, lessonId: number, change: MediaChange) => {
    dispatch({ type: "add", items: [itemOf(file, { kind: "lesson", lessonId }, change)] });
  }, []);

  /** Ko'p fayl: kod fayl nomidan (`KUR-02-03_uz.mp4`), chiqmasa — «mos kelmadi». */
  const addByCode = useCallback((files: readonly File[], change: MediaChange) => {
    dispatch({
      type: "add",
      items: files.map((file) => {
        const code = lessonCodeFromFileName(file.name);
        return itemOf(file, code ? { kind: "code", code } : null, change);
      }),
    });
  }, []);

  const cancel = useCallback(
    (id: string) => {
      controllers.current.get(id)?.abort();
      const uploadId = items.find((item) => item.id === id)?.uploadId;
      // biriktirilmagan yuklash serverda bekor qilinadi (xato bo'lsa ham 24 soatda o'chadi)
      if (uploadId) void cancelUpload(uploadId).catch(() => undefined);
      dispatch({ type: "cancel", id });
    },
    [items],
  );

  const resume = useCallback((id: string) => dispatch({ type: "resume", id }), []);
  const remove = useCallback((id: string) => dispatch({ type: "remove", id }), []);
  const clearFinished = useCallback(() => dispatch({ type: "clearFinished" }), []);

  return { items, addForLesson, addByCode, cancel, resume, remove, clearFinished, pending };
};

export type UploadQueue = ReturnType<typeof useUploadQueue>;
