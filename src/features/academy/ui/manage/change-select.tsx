"use client";

import { useTranslations } from "next-intl";

import { Field, Select } from "@/shared/ui/input";

import { MEDIA_CHANGES, type MediaChange } from "../../model/manage.schema";

type ChangeSelectProps = {
  id: string;
  value: MediaChange;
  onChange: (value: MediaChange) => void;
  className?: string;
};

/** Video almashtirish turi: `fix` — mazmun o'sha; `new_revision` — ko'rganlarga «Yangilandi». */
export const ChangeSelect = ({ id, value, onChange, className }: ChangeSelectProps) => {
  const t = useTranslations("academy.manage.change");
  return (
    <Field id={id} label={t("label")} className={className}>
      <Select
        id={id}
        value={value}
        onChange={(event) => onChange(MEDIA_CHANGES.find((item) => item === event.target.value) ?? "fix")}
      >
        {MEDIA_CHANGES.map((change) => (
          <option key={change} value={change}>
            {t(change)}
          </option>
        ))}
      </Select>
    </Field>
  );
};
