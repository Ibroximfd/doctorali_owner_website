import { getTranslations } from "next-intl/server";

import { ManageScreen } from "@/features/academy/ui/manage/manage-screen";
import { PageHeader } from "@/shared/ui/page-header";

/** «Qo'llanma» → «Boshqaruv» (hujjat 184 §7, 194 §7) — faqat egasi; kuzatuvchiga ruxsat yo'q holati. */
export default async function AcademyManagePage() {
  const t = await getTranslations("academy");

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <ManageScreen />
    </>
  );
}
