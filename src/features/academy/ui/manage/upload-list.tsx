"use client";

import { Play, RotateCcw, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/shared/ui/button";
import { Meter } from "@/shared/ui/meter";
import { Pill } from "@/shared/ui/pill";

import type { UploadQueue } from "../../hooks/use-upload-queue";
import { useMediaStatuses } from "../../hooks/use-manage";
import { formatBytes, mediaStatusIntent } from "../../model/academy.rules";
import type { Media } from "../../model/manage.schema";
import { uploadPercent, type UploadItem } from "../../model/upload-queue";
import { useAcademyLabels } from "../use-labels";

/**
 * Yuklash navbati ro'yxati: har faylda yuklash foizi, keyin serverdagi o'girish foizi; uzilgani —
 * «Davom ettirish», xatosi — sababi bilan.
 */
export const UploadList = ({ queue }: { queue: UploadQueue }) => {
  const mediaIds = queue.items.flatMap((item) => (item.mediaId === null ? [] : [item.mediaId]));
  const statuses = useMediaStatuses(mediaIds);
  if (queue.items.length === 0) return null;

  return (
    <ul className="flex flex-col divide-y rounded-2xl border">
      {queue.items.map((item) => (
        <UploadRow
          key={item.id}
          item={item}
          media={item.mediaId === null ? undefined : statuses.get(item.mediaId)}
          queue={queue}
        />
      ))}
    </ul>
  );
};

const UploadRow = ({ item, media, queue }: { item: UploadItem; media: Media | undefined; queue: UploadQueue }) => {
  const t = useTranslations("academy.manage.upload");
  const labels = useAcademyLabels();
  const locale = useLocale();
  const percent = uploadPercent(item);
  const target = item.target?.kind === "code" ? item.target.code : null;

  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-semibold" title={item.file.name}>
          {item.file.name}
        </span>
        {target ? <span className="num text-ink-3 text-xs">{target}</span> : null}
        <span className="num text-ink-3 text-xs">{formatBytes(item.file.size, locale)}</span>
        <StatusPill item={item} media={media} />
        <RowActions item={item} queue={queue} />
      </div>
      {item.status === "uploading" || item.status === "interrupted" ? (
        <Meter
          value={percent}
          tone={item.status === "interrupted" ? "warn" : "accent"}
          ariaLabel={t("status.uploading", { percent })}
        />
      ) : null}
      {media && media.status === "processing" ? (
        <Meter value={media.progress} ariaLabel={labels.mediaStatus(media.status, media.progress)} />
      ) : null}
      {item.error ? <p className="text-crit text-xs">{labels.errorKey(item.error)}</p> : null}
      {media?.status === "failed" ? <p className="text-crit text-xs">{labels.mediaError(media.errorCode)}</p> : null}
      {item.status === "unmatched" ? <p className="text-ink-3 text-xs">{t("unmatchedHint")}</p> : null}
    </li>
  );
};

const StatusPill = ({ item, media }: { item: UploadItem; media: Media | undefined }) => {
  const t = useTranslations("academy.manage.upload");
  const labels = useAcademyLabels();
  // biriktirilgach holat — serverdagi video holati
  if (item.status === "attached" && media)
    return <Pill intent={mediaStatusIntent(media.status)}>{labels.mediaStatus(media.status, media.progress)}</Pill>;

  const intent =
    item.status === "failed" || item.status === "unmatched"
      ? "crit"
      : item.status === "interrupted"
        ? "warn"
        : item.status === "attached"
          ? "good"
          : item.status === "cancelled"
            ? "neutral"
            : "info";
  return <Pill intent={intent}>{t(`status.${item.status}`, { percent: uploadPercent(item) })}</Pill>;
};

const RowActions = ({ item, queue }: { item: UploadItem; queue: UploadQueue }) => {
  const t = useTranslations("academy.manage.upload");
  const name = item.file.name;

  if (item.status === "waiting" || item.status === "uploading")
    return (
      <Button size="icon" intent="ghost" className="size-7" aria-label={t("cancel", { name })} onClick={() => queue.cancel(item.id)}>
        <X aria-hidden />
      </Button>
    );
  if (item.status === "interrupted" || item.status === "failed")
    return (
      <span className="inline-flex gap-1">
        <Button size="sm" onClick={() => queue.resume(item.id)}>
          {item.status === "interrupted" ? <Play aria-hidden /> : <RotateCcw aria-hidden />}
          {t(item.status === "interrupted" ? "resume" : "retry")}
        </Button>
        <Button size="icon" intent="ghost" className="size-7" aria-label={t("cancel", { name })} onClick={() => queue.cancel(item.id)}>
          <X aria-hidden />
        </Button>
      </span>
    );
  if (item.status === "attaching") return null;
  return (
    <Button size="icon" intent="ghost" className="size-7" aria-label={t("remove", { name })} onClick={() => queue.remove(item.id)}>
      <X aria-hidden />
    </Button>
  );
};
