"use client";

import { RotateCcw, Trash2, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { toast } from "sonner";

import { formatDateTime } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { DrawerSection } from "@/shared/ui/drawer";
import { Pill } from "@/shared/ui/pill";
import { ListSkeleton, QueryState } from "@/shared/ui/states";

import {
  useDeleteMedia,
  useLessonMediaQuery,
  useRetryMedia,
  useStorageQuery,
  useUploadCaptions,
  useUploadPoster,
} from "../../hooks/use-manage";
import { useUploadQueue } from "../../hooks/use-upload-queue";
import { VIDEO_ACCEPT, formatBytes, formatClock, mediaStatusIntent } from "../../model/academy.rules";
import type { ManageLesson, Media, MediaChange } from "../../model/manage.schema";
import { useAcademyLabels } from "../use-labels";
import { ChangeSelect } from "./change-select";
import { UploadList } from "./upload-list";

/** Darsning fayllari (194 §7): video yuklash/almashtirish, videolar ro'yxati, subtitr, muqova. */
export const LessonFiles = ({ lesson }: { lesson: ManageLesson }) => {
  const t = useTranslations("academy.manage.editor");

  return (
    <DrawerSection title={t("files")}>
      <div className="flex flex-col gap-4">
        <VideoUpload lesson={lesson} />
        <MediaList lessonId={lesson.id} />
        <div className="grid gap-3 md:grid-cols-2">
          <SingleFileUpload kind="captions" lessonId={lesson.id} accept=".vtt,text/vtt" />
          <SingleFileUpload kind="poster" lessonId={lesson.id} accept="image/jpeg,image/png,.jpg,.jpeg,.png" />
        </div>
      </div>
    </DrawerSection>
  );
};

const VideoUpload = ({ lesson }: { lesson: ManageLesson }) => {
  const t = useTranslations("academy.manage.editor");
  const queue = useUploadQueue();
  const accepting = useStorageQuery().data?.acceptingUploads ?? true;
  const [change, setChange] = useState<MediaChange>("fix");
  const inputId = useId();
  const hasVideo = lesson.media.length > 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        {hasVideo ? (
          <ChangeSelect id={`${inputId}-change`} value={change} onChange={setChange} className="min-w-0 flex-1" />
        ) : null}
        <input
          id={inputId}
          type="file"
          accept={VIDEO_ACCEPT}
          disabled={!accepting}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) queue.addForLesson(file, lesson.id, change);
            event.target.value = "";
          }}
        />
        <Button asChild intent="primary" aria-disabled={!accepting}>
          <label htmlFor={inputId}>
            <Upload aria-hidden />
            {t(hasVideo ? "replaceVideo" : "uploadVideo")}
          </label>
        </Button>
      </div>
      {queue.pending ? <p className="text-warn text-xs">{t("keepOpen")}</p> : null}
      <UploadList queue={queue} />
    </div>
  );
};

const MediaList = ({ lessonId }: { lessonId: number }) => {
  const t = useTranslations("academy.manage.editor");
  const media = useLessonMediaQuery(lessonId);

  return (
    <QueryState
      query={media}
      skeleton={<ListSkeleton rows={2} />}
      isEmpty={(list) => list.length === 0}
      empty={<p className="text-ink-3 text-sm">{t("noMedia")}</p>}
    >
      {(list) => (
        <ul className="flex flex-col divide-y rounded-2xl border">
          {list.map((item) => (
            <MediaRow key={item.id} media={item} />
          ))}
        </ul>
      )}
    </QueryState>
  );
};

const MediaRow = ({ media }: { media: Media }) => {
  const t = useTranslations("academy.manage.editor");
  const labels = useAcademyLabels();
  const locale = useLocale();
  const retry = useRetryMedia();
  const remove = useDeleteMedia();
  const [confirm, setConfirm] = useState(false);

  return (
    <li className="flex flex-col gap-1.5 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Pill intent={mediaStatusIntent(media.status)}>{labels.mediaStatus(media.status, media.progress)}</Pill>
        {media.isActive ? <Pill intent="good">{t("mediaActive")}</Pill> : null}
        <span className="num text-ink-3 text-xs">{formatClock(media.durationSec)}</span>
        <span className="num text-ink-3 text-xs">{formatBytes(media.sizeBytes, locale)}</span>
        {media.createdAt ? (
          <span className="num text-ink-3 text-xs">{formatDateTime(media.createdAt, locale === "ru" ? "ru" : "uz")}</span>
        ) : null}
        <span className="ml-auto inline-flex gap-1">
          {media.status === "failed" ? (
            <Button
              size="sm"
              disabled={retry.isPending}
              onClick={() =>
                retry.mutate(media.id, {
                  onSuccess: () => toast.success(t("mediaRetried")),
                  onError: (error) => toast.error(labels.error(error)),
                })
              }
            >
              <RotateCcw aria-hidden />
              {t("mediaRetry")}
            </Button>
          ) : null}
          <Button size="icon" intent="ghost" className="size-7" aria-label={t("mediaDelete")} onClick={() => setConfirm(true)}>
            <Trash2 aria-hidden />
          </Button>
        </span>
      </div>
      {media.status === "failed" ? <p className="text-crit text-xs">{labels.mediaError(media.errorCode)}</p> : null}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t("mediaDeleteTitle")}
        description={t("mediaDeleteDescription")}
        confirmLabel={t("mediaDelete")}
        pendingLabel={t("deleting")}
        isPending={remove.isPending}
        error={remove.error ? labels.error(remove.error) : undefined}
        onConfirm={() =>
          remove.mutate(media.id, {
            onSuccess: () => {
              setConfirm(false);
              toast.success(t("mediaDeleted"));
            },
          })
        }
      />
    </li>
  );
};

/** Subtitr (`.vtt`, ≤ 1 MB) yoki muqova (jpg/png, ≤ 10 MB) — bitta fayl, multipart. */
const SingleFileUpload = ({
  kind,
  lessonId,
  accept,
}: {
  kind: "captions" | "poster";
  lessonId: number;
  accept: string;
}) => {
  const t = useTranslations("academy.manage.editor");
  const labels = useAcademyLabels();
  const captions = useUploadCaptions();
  const poster = useUploadPoster();
  const upload = kind === "captions" ? captions : poster;
  const inputId = useId();

  return (
    <div className="flex flex-col gap-1.5 rounded-2xl border px-4 py-3">
      <p className="text-ink-2 text-xs font-semibold">{t(kind)}</p>
      <input
        id={inputId}
        type="file"
        accept={accept}
        className="sr-only"
        disabled={upload.isPending}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          upload.mutate(
            { lessonId, file },
            {
              onSuccess: () => toast.success(t(`${kind}Done`)),
              onError: (error) => toast.error(labels.error(error)),
            },
          );
        }}
      />
      <Button asChild size="sm" className="self-start" aria-disabled={upload.isPending}>
        <label htmlFor={inputId}>
          <Upload aria-hidden />
          {upload.isPending ? t("uploading") : t(`${kind}Upload`)}
        </label>
      </Button>
    </div>
  );
};
