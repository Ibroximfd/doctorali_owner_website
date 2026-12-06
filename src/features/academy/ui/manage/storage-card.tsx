"use client";

import { HardDrive, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { formatNumber } from "@/shared/lib/format";
import { Banner } from "@/shared/ui/banner";
import { Card, CardBody, CardHeader } from "@/shared/ui/card";
import { KvList } from "@/shared/ui/kv-list";
import { BlockSkeleton, QueryState } from "@/shared/ui/states";

import { useStorageQuery } from "../../hooks/use-manage";
import { formatBytes } from "../../model/academy.rules";
import type { AcademyStorage } from "../../model/manage.schema";

/** Disk kartasi (`storage/`, hujjat 194 §7): videolar hajmi, bo'sh joy, yuklash ochiqmi. */
export const StorageCard = () => {
  const storage = useStorageQuery();
  return (
    <QueryState query={storage} skeleton={<BlockSkeleton className="mb-4 h-24" />}>
      {(data) => <StorageContent storage={data} />}
    </QueryState>
  );
};

const StorageContent = ({ storage }: { storage: AcademyStorage }) => {
  const t = useTranslations("academy.manage.storage");
  const locale = useLocale();

  return (
    <div className="mb-4 flex flex-col gap-3">
      {storage.acceptingUploads ? null : (
        <Banner icon={TriangleAlert}>{t("stopped", { gb: storage.minFreeGb ?? 0 })}</Banner>
      )}
      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <HardDrive aria-hidden className="text-ink-3 size-5" />
              {t("title")}
            </span>
          }
          description={
            storage.estimateBytesPerMinute
              ? t("estimate", { size: formatBytes(storage.estimateBytesPerMinute, locale) })
              : undefined
          }
        />
        <CardBody>
          <KvList
            rows={[
              { key: "used", label: t("used"), value: formatBytes(storage.usedBytes, locale) },
              { key: "free", label: t("free"), value: formatBytes(storage.freeBytesOnDisk, locale) },
              { key: "sources", label: t("sources"), value: formatBytes(storage.sourcesBytes, locale) },
              { key: "lessons", label: t("lessonsWithMedia"), value: formatNumber(storage.lessonsWithMedia) },
              { key: "processing", label: t("processing"), value: formatNumber(storage.mediaProcessing) },
            ]}
          />
        </CardBody>
      </Card>
    </div>
  );
};
