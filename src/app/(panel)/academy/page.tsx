import { getTranslations } from "next-intl/server";

import { AcademyScreen } from "@/features/academy/ui/academy-screen";
import { PageHeader } from "@/shared/ui/page-header";

/** «Qo'llanma» → «Darslar» (hujjat 184 §2): bosh sahifa yoki ochiq dars (`?dars=`). */
export default async function AcademyPage() {
  const t = await getTranslations("academy");

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <AcademyScreen />
    </>
  );
}
