"use client";

import { TriangleAlert, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type DragEvent } from "react";

import { cn } from "@/shared/lib/cn";
import { Banner } from "@/shared/ui/banner";
import { Button } from "@/shared/ui/button";
import { Card, CardBody, CardHeader } from "@/shared/ui/card";

import { useStorageQuery } from "../../hooks/use-manage";
import { useUploadQueue } from "../../hooks/use-upload-queue";
import { VIDEO_ACCEPT, isVideoFileName } from "../../model/academy.rules";
import type { MediaChange } from "../../model/manage.schema";
import { ChangeSelect } from "./change-select";
import { UploadList } from "./upload-list";

/**
 * Ko'p video yuklash (194 §7): dars kodi fayl nomidan (`KUR-02-03_uz.mp4` → `media/by-code/`),
 * mos kelmaganlari alohida ko'rsatiladi; bir vaqtda 2 ta, uzilsa o'z joyidan davom etadi.
 */
export const BulkUpload = () => {
  const t = useTranslations("academy.manage.upload");
  const queue = useUploadQueue();
  const accepting = useStorageQuery().data?.acceptingUploads ?? true;
  const [change, setChange] = useState<MediaChange>("fix");
  const [isOver, setIsOver] = useState(false);
  const inputId = useId();

  const add = (files: FileList | null) => {
    if (!files || !accepting) return;
    queue.addByCode([...files].filter((file) => isVideoFileName(file.name)), change);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsOver(false);
    add(event.dataTransfer.files);
  };

  const finished = queue.items.some((item) => ["attached", "cancelled", "unmatched"].includes(item.status));

  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="flex flex-col gap-4">
        {accepting ? null : <Banner icon={TriangleAlert}>{t("stopped")}</Banner>}
        <ChangeSelect id="academy-bulk-change" value={change} onChange={setChange} className="md:max-w-sm" />
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setIsOver(true);
          }}
          onDragLeave={() => setIsOver(false)}
          onDrop={onDrop}
          className={cn(
            "flex flex-col items-center gap-2 rounded-2xl border border-dashed px-4 py-8 text-center transition-colors",
            isOver ? "border-accent bg-accent-soft" : "border-border-strong",
          )}
        >
          <Upload aria-hidden className="text-ink-3 size-6" />
          <input
            id={inputId}
            type="file"
            multiple
            accept={VIDEO_ACCEPT}
            disabled={!accepting}
            className="sr-only"
            onChange={(event) => {
              add(event.target.files);
              event.target.value = "";
            }}
          />
          <Button asChild intent="primary" aria-disabled={!accepting}>
            <label htmlFor={inputId}>{t("pick")}</label>
          </Button>
          <p className="text-ink-3 text-xs">{t("dropHint")}</p>
        </div>

        {queue.items.length === 0 ? (
          <p className="text-ink-3 text-sm">{t("empty")}</p>
        ) : (
          <>
            <UploadList queue={queue} />
            {finished ? (
              <Button size="sm" intent="ghost" className="self-start" onClick={queue.clearFinished}>
                {t("clearFinished")}
              </Button>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
};
