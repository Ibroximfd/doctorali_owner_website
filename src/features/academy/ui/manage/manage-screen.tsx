"use client";

import { useTranslations } from "next-intl";

import { useCanAct } from "@/shared/stores/session-store";
import { Chip } from "@/shared/ui/chip";
import { ForbiddenState } from "@/shared/ui/states";

import { MANAGE_TABS, useManageTab, useMediaStatusLive } from "../../hooks/use-manage";
import { AcademyTabs } from "../academy-tabs";
import { BulkUpload } from "./bulk-upload";
import { ImportPanel } from "./import-panel";
import { LessonEditor } from "./lesson-editor";
import { LessonsPanel } from "./lessons-panel";
import { ReportPanel } from "./report-panel";
import { SectionsPanel } from "./sections-panel";
import { StorageCard } from "./storage-card";

/**
 * «Qo'llanma» → «Boshqaruv» (hujjat 194 §7): darslar, bo'limlar, ko'p video yuklash, ro'yxatni
 * kiritish, hisobot va disk. Faqat egasi — kuzatuvchiga «ruxsat yo'q» (server ham `403` beradi).
 */
export const ManageScreen = () => {
  const canAct = useCanAct();
  if (!canAct) return <ForbiddenState />;
  return <ManageContent />;
};

const ManageContent = () => {
  const t = useTranslations("academy.manage.tabs");
  const { tab, setTab } = useManageTab();
  useMediaStatusLive();

  return (
    <>
      <AcademyTabs active="manage" />
      <StorageCard />
      <div role="group" aria-label={t("label")} className="mb-4 flex flex-wrap gap-1.5">
        {MANAGE_TABS.map((key) => (
          <Chip key={key} size="lg" pressed={key === tab} onClick={() => void setTab(key)}>
            {t(key)}
          </Chip>
        ))}
      </div>
      {tab === "lessons" ? <LessonsPanel /> : null}
      {tab === "sections" ? <SectionsPanel /> : null}
      {tab === "upload" ? <BulkUpload /> : null}
      {tab === "import" ? <ImportPanel /> : null}
      {tab === "report" ? <ReportPanel /> : null}
      <LessonEditor />
    </>
  );
};
